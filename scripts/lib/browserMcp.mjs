// 浏览器测试的 MCP 执行后端。
//
// 本地不再安装 Playwright 浏览器：真实 Chromium 由已运行的浏览器 MCP 提供
// （默认 http://localhost:8932/mcp，可用 NEWSNOOK_MCP_URL 覆盖）。
// 测试脚本把「浏览器里的完整流程」写成一个 async 函数交给 run()，函数体在
// MCP 进程里对真实 page 执行，返回值回到 Node 侧再断言——断言仍然跑在
// node:assert 上，不因为换了执行器而放宽任何一条。
//
// 注意：MCP 的单次调用不保留闭包与 globalThis，只有 page 本身跨调用存活。
// 所以需要「中途挂起再放行」的用例必须在一次 run() 里完成，不能拆成多次调用。

const DEFAULT_ENDPOINT = 'http://localhost:8932/mcp'
const MCP_PROTOCOL_VERSION = '2024-11-05'
const RESULT_MARKER = '### Result\n'
const CODE_MARKER = '\n### Ran Playwright code'

/** 浏览器 MCP 的 HTTP 端点。 */
export function mcpEndpoint() {
  return process.env.NEWSNOOK_MCP_URL || DEFAULT_ENDPOINT
}

/**
 * 把一次 JSON-RPC 调用发到 MCP。MCP 用 SSE 回包，这里取出唯一的 data 行。
 * 通知（notification）不回包，MCP 回 202 且没有事件数据，这种情况返回 null。
 */
async function rpc(sessionId, payload, { timeoutMs }) {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  }
  if (sessionId) headers['mcp-session-id'] = sessionId
  const response = await fetch(mcpEndpoint(), {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) throw new Error(`browser MCP responded ${response.status}`)
  const body = await response.text()
  const data = body
    .split('\n')
    .filter(line => line.startsWith('data: '))
    .map(line => line.slice('data: '.length))
    .find(Boolean)
  if (!data) {
    // 通知没有回包；其它方法缺数据才算异常。
    if (payload.id === undefined) return null
    throw new Error('browser MCP returned no event data')
  }
  return JSON.parse(data)
}

async function initialize(timeoutMs) {
  const response = await fetch(mcpEndpoint(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'newsnook-tests', version: '1' },
      },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) throw new Error(`browser MCP responded ${response.status}`)
  const sessionId = response.headers.get('mcp-session-id')
  if (!sessionId) throw new Error('browser MCP did not return a session id')
  return sessionId
}

/**
 * MCP 的返回文本是「### Result\n<JSON>\n### Ran Playwright code…」。
 * 我们只取结果段；返回 undefined 时该段是字面量 undefined。
 */
function parseToolText(text) {
  const start = text.indexOf(RESULT_MARKER)
  if (start === -1) return text.trim()
  let body = text.slice(start + RESULT_MARKER.length)
  const end = body.indexOf(CODE_MARKER)
  if (end !== -1) body = body.slice(0, end)
  body = body.trim()
  if (body === 'undefined') return undefined
  try {
    return JSON.parse(body)
  } catch {
    return body
  }
}

/**
 * 探活：能否与浏览器 MCP 建立会话。
 * 返回 false 只表示「这台机器上没接 MCP」，由调用方决定跳过并打印提示。
 */
export async function probeBrowserMcp({ timeoutMs = 4000 } = {}) {
  let sessionId
  try {
    sessionId = await initialize(timeoutMs)
    await rpc(sessionId, { jsonrpc: '2.0', method: 'notifications/initialized' }, { timeoutMs })
    return true
  } catch {
    return false
  }
}

/**
 * 建一个隔离的浏览器会话。同一个会话内 page 会跨调用存活，
 * 因此 run() 可以在同一页上连续执行多段流程。
 */
export async function createBrowserSession({ label = 'newsnook', timeoutMs = 180000 } = {}) {
  const sessionId = await initialize(30000)
  await rpc(sessionId, { jsonrpc: '2.0', method: 'notifications/initialized' }, { timeoutMs })
  let nextId = 2
  let closed = false

  return {
    /**
     * 在真实 page 上执行 fn(page, arg)。
     * fn 会被序列化成源码交给 MCP，所以只能使用 page 上的 API，不能引用外部闭包变量；
     * 需要的数据一律通过 arg 传进去。
     */
    async run(fn, arg) {
      if (closed) throw new Error('browser session already closed')
      const source = fn.toString()
      const call =
        arg === undefined
          ? `(${source})(page)`
          : `(${source})(page, ${JSON.stringify(arg)})`
      const payload = {
        jsonrpc: '2.0',
        id: nextId++,
        method: 'tools/call',
        params: {
          name: 'browser_run_code_unsafe',
          arguments: { code: `async (page) => { return await ${call} }` },
        },
      }
      const message = await rpc(sessionId, payload, { timeoutMs })
      if (message.error) throw new Error(`browser MCP error: ${message.error.message || JSON.stringify(message.error)}`)
      const result = message.result
      const text = result?.content?.map(part => part.text || '').join('\n') || ''
      if (result?.isError) throw new Error(`${label}: ${parseToolText(text) || text}`)
      return parseToolText(text)
    },

    async close() {
      if (closed) return
      closed = true
      try {
        await rpc(sessionId, {
          jsonrpc: '2.0',
          id: nextId++,
          method: 'tools/call',
          params: { name: 'browser_close', arguments: {} },
        }, { timeoutMs: 15000 })
      } catch {
        // 关闭失败不影响结果，MCP 侧会在空闲后自行回收。
      }
    },
  }
}

/**
 * 没有 MCP 时的统一跳过文案：说清缺什么、怎么补，而不是把环境缺失报成缺陷。
 */
export function skipNotice(name) {
  return `${name}: skipped (no browser MCP at ${mcpEndpoint()}); start the browser MCP or set NEWSNOOK_MCP_URL to enable`
}
