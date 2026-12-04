import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import https from 'node:https'
import http from 'node:http'

import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import postcss from 'postcss'
import { transform as lcssTransform } from 'lightningcss'
import { ProxyAgent, fetch as undiciFetch } from 'undici'
import { SocksProxyAgent } from 'socks-proxy-agent'

import { normalizeProxyPrefs } from './src/features/proxy/config.ts'
import { imageReferer } from './src/lib/imageProxy.ts'
import { planNodeUpstream } from './src/features/proxy/nodeAgent.ts'
import type { ProxyPrefs } from './src/features/proxy/types.ts'
import { type NewsSource } from './src/sources/registry.ts'
import { applyWebViewCssCompat } from './scripts/webview-css-compat.ts'

const { version: appVersion } = JSON.parse(readFileSync('./package.json', 'utf-8')) as {
  version: string
}

/** 构建年月戳，如 2026.08 */
function buildStamp(): string {
  const now = new Date()
  return `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}`
}

/**
 * 调试版要在「关于」页显示 5 位提交 hash，用于在同版本号的多次构建之间分辨。
 * 优先读 NEWSNOOK_COMMIT（CI 显式传入），否则退回本地 git；都拿不到就用空串。
 */
function buildCommit(): string {
  const fromEnv = process.env.NEWSNOOK_COMMIT?.trim()
  if (fromEnv) return fromEnv.slice(0, 5).toLowerCase()
  try {
    return execFileSync('git', ['rev-parse', '--short=5', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .trim()
      .slice(0, 5)
      .toLowerCase()
  } catch {
    return ''
  }
}

/** 渠道只由构建环境决定：默认正式版，`NEWSNOOK_CHANNEL=debug` 打调试版。 */
const appChannel = process.env.NEWSNOOK_CHANNEL === 'debug' ? 'debug' : 'stable'

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
const BILIBILI_PAGE_HOST_RE = /(?:^|\.)bilibili\.com$/i
const BILIBILI_ASSET_HOST_RE = /(?:^|\.)(?:hdslb\.com|bilivideo\.com)$/i

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

/** 浏览器经 POST /api/dev-proxy-prefs 同步到开发服务器内存 */
let activeDevProxyPrefs: ProxyPrefs | null = null

function tlsErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined
  const direct = (error as { code?: string }).code
  if (typeof direct === 'string') return direct
  const cause = (error as { cause?: { code?: string } }).cause
  return typeof cause?.code === 'string' ? cause.code : undefined
}

function isTlsCertError(error: unknown): boolean {
  const code = tlsErrorCode(error)
  return (
    code === 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY' ||
    code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    code === 'CERT_HAS_EXPIRED' ||
    code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
    code === 'SELF_SIGNED_CERT_IN_CHAIN' ||
    code === 'ERR_TLS_CERT_ALTNAME_INVALID'
  )
}

type UpstreamResult = {
  finalUrl?: string
  status: number
  contentType: string | null
  rangeHeaders: Record<string, string>
  buffer: Buffer
}

type UpstreamRequest = {
  method?: string
  headers: Record<string, string>
  body?: string
  sourceMeta?: { id?: string; group?: string }
}

/** 证书链不完整的站点（如晚点）Node fetch 会失败；回退到不校验证书的 https 请求。 */
function fetchInsecure(
  target: string,
  request: UpstreamRequest,
  redirectsLeft = 8,
  agent?: http.Agent | https.Agent,
): Promise<UpstreamResult> {
  return new Promise((resolve, reject) => {
    const url = new URL(target)
    const transport = url.protocol === 'http:' ? http : https
    const method = request.method ?? 'GET'
    const req = transport.request(
      url,
      {
        method,
        headers: request.headers,
        agent,
        ...(url.protocol === 'https:' ? { rejectUnauthorized: false } : {}),
      },
      (res) => {
        const status = res.statusCode ?? 0
        const location = res.headers.location
        if (REDIRECT_STATUSES.has(status) && location && redirectsLeft > 0) {
          res.resume()
          resolve(
            fetchInsecure(
              new URL(location, url).href,
              { method: 'GET', headers: request.headers },
              redirectsLeft - 1,
              agent,
            ),
          )
          return
        }

        const chunks: Buffer[] = []
        res.on('data', (chunk) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
        })
        res.on('end', () => {
          const contentType = res.headers['content-type']
          resolve({
            status,
            finalUrl: target,
            contentType: typeof contentType === 'string' ? contentType : null,
            rangeHeaders: Object.fromEntries(['content-range', 'accept-ranges'].flatMap(name => {
              const value = res.headers[name]
              return typeof value === 'string' ? [[name, value]] : []
            })),
            buffer: Buffer.concat(chunks),
          })
        })
      },
    )
    req.on('error', reject)
    req.end(request.body)
  })
}

async function fetchViaProxyUri(
  target: string,
  request: UpstreamRequest,
  proxyUri: string,
): Promise<UpstreamResult> {
  if (proxyUri.startsWith('socks')) {
    const agent = new SocksProxyAgent(proxyUri)
    try {
      return await fetchInsecure(target, request, 8, agent as http.Agent)
    } finally {
      agent.destroy()
    }
  }

  const dispatcher = new ProxyAgent(proxyUri)
  try {
    const upstream = await undiciFetch(target, {
      method: request.method ?? 'GET',
      redirect: 'follow',
      headers: request.headers,
      body: request.body,
      dispatcher,
    })
    return {
      status: upstream.status,
      finalUrl: upstream.url,
      contentType: upstream.headers.get('content-type'),
      rangeHeaders: Object.fromEntries(['content-range', 'accept-ranges'].flatMap(name => {
        const value = upstream.headers.get(name)
        return value ? [[name, value]] : []
      })),
      buffer: Buffer.from(await upstream.arrayBuffer()),
    }
  } finally {
    await dispatcher.close()
  }
}

async function fetchUpstream(target: string, request: UpstreamRequest): Promise<UpstreamResult> {
  const plan = planNodeUpstream(target, activeDevProxyPrefs ?? undefined, request.sourceMeta)
  const fetchUrl = plan.url
  const proxyUri = plan.proxyUri

  try {
    if (proxyUri) {
      const response = await fetchViaProxyUri(fetchUrl, request, proxyUri)
      return { ...response, finalUrl: fetchUrl === target ? response.finalUrl : undefined }
    }

    const upstream = await fetch(fetchUrl, {
      method: request.method ?? 'GET',
      redirect: 'follow',
      headers: request.headers,
      body: request.body,
    })
    return {
      status: upstream.status,
      finalUrl: fetchUrl === target ? upstream.url : undefined,
      contentType: upstream.headers.get('content-type'),
      rangeHeaders: Object.fromEntries(['content-range', 'accept-ranges'].flatMap(name => {
        const value = upstream.headers.get(name)
        return value ? [[name, value]] : []
      })),
      buffer: Buffer.from(await upstream.arrayBuffer()),
    }
  } catch (error) {
    if (!isTlsCertError(error)) throw error
    if (proxyUri?.startsWith('socks')) {
      const agent = new SocksProxyAgent(proxyUri)
      try {
        const result = await fetchInsecure(fetchUrl, request, 8, agent as http.Agent)
        return { ...result, finalUrl: fetchUrl === target ? result.finalUrl : undefined }
      } finally {
        agent.destroy()
      }
    }
    const result = await fetchInsecure(fetchUrl, request)
    return { ...result, finalUrl: fetchUrl === target ? result.finalUrl : undefined }
  }
}

function readRequestBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function encodeFormBody(form?: Record<string, string | number>): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(form ?? {})) {
    params.set(key, String(value))
  }
  return params.toString()
}

function feedRequestHeaders(
  source: NewsSource,
  method: string,
  resolveUa: (source: NewsSource) => string,
): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': resolveUa(source),
    Accept:
      'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html, application/json, */*',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    ...(source.requestHeaders ?? {}),
  }
  if (method === 'POST') {
    headers['Content-Type'] = source.requestBodyType === 'json'
      ? 'application/json; charset=UTF-8'
      : 'application/x-www-form-urlencoded; charset=UTF-8'
  }
  return headers
}

/**
 * Feed 代理改成请求时按 id 查 registry，而不是启动时冻结 proxy 表。
 * 只改 registry 时 Vite 往往会「重启」却不重算 server.proxy，新源会落到 SPA fallback。
 * 用 ssrLoadModule 取最新 registry，避免 Node 模块缓存卡住旧 SOURCES。
 */
function feedProxyPlugin(): Plugin {
  return {
    name: 'newsnook-feed-proxy',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathOnly = req.url?.split('?')[0] ?? ''
        const match = pathOnly.match(/^\/api\/feed\/([^/]+)$/)
        if (!match) {
          next()
          return
        }

        try {
          const registry = (await server.ssrLoadModule('/src/sources/registry.ts')) as {
            findSource: (id: string) => NewsSource | undefined
            userAgentFor: (source: NewsSource) => string
            offsetPageRequest: (
              source: NewsSource,
              page: number,
            ) => {
              url: string
              requestForm?: Record<string, string | number>
              requestJson?: Record<string, unknown>
            }
          }
          const source = registry.findSource(match[1])
          if (!source) {
            res.statusCode = 404
            res.end(`unknown source: ${match[1]}`)
            return
          }

          const incoming = new URL(req.url ?? '/', 'http://localhost')
          const pageRaw = incoming.searchParams.get('page')
          const page = pageRaw != null && pageRaw !== '' ? Number(pageRaw) : 0
          const paged = Number.isFinite(page)
            ? registry.offsetPageRequest(source, page)
            : { url: source.url, requestForm: source.requestForm, requestJson: source.requestJson }

          const method = (req.method ?? 'GET').toUpperCase()
          const wantPost = method === 'POST' || source.requestMethod === 'POST'
          let body: string | undefined
          if (wantPost) {
            // 优先用浏览器传来的 body；否则按翻页后的 requestForm 组装
            if (method === 'POST') {
              body = await readRequestBody(req)
            }
            if (!body) {
              body = source.requestBodyType === 'json'
                ? JSON.stringify(paged.requestJson ?? source.requestJson ?? {})
                : encodeFormBody(paged.requestForm ?? source.requestForm)
            }
          }

          const headers = feedRequestHeaders(source, wantPost ? 'POST' : 'GET', registry.userAgentFor)
          const upstream = await fetchUpstream(paged.url, {
            method: wantPost ? 'POST' : 'GET',
            headers,
            body,
            sourceMeta: { id: source.id, group: source.group },
          })

          if (upstream.finalUrl) res.setHeader('X-NewsNook-Upstream-Url', upstream.finalUrl)
          res.statusCode = upstream.status
          res.setHeader(
            'Content-Type',
            upstream.contentType || 'application/octet-stream',
          )
          res.setHeader('Cache-Control', 'no-store')
          res.end(upstream.buffer)
        } catch (error) {
          res.statusCode = 502
          res.end(error instanceof Error ? error.message : 'feed proxy failed')
        }
      })
    },
  }
}

/** 开发态：浏览器同步用户代理偏好，供 fetchUpstream 使用 */
function devProxyPrefsPlugin(): Plugin {
  return {
    name: 'newsnook-dev-proxy-prefs',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathOnly = req.url?.split('?')[0] ?? ''
        if (pathOnly !== '/api/dev-proxy-prefs') {
          next()
          return
        }

        if (req.method === 'OPTIONS') {
          res.statusCode = 204
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
          res.end()
          return
        }

        if (req.method !== 'POST') {
          res.statusCode = 405
          res.end('method not allowed')
          return
        }

        try {
          const raw = await readRequestBody(req)
          const parsed = JSON.parse(raw || '{}') as unknown
          activeDevProxyPrefs = normalizeProxyPrefs(parsed)
          res.statusCode = 204
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.end()
        } catch (error) {
          res.statusCode = 400
          res.end(error instanceof Error ? error.message : 'invalid prefs')
        }
      })
    },
  }
}

/** 任意原文页 / 正文 API / 图片的开发态代理 */
function upstreamProxy(): Plugin {
  return {
    name: 'newsnook-upstream-proxy',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (
          !req.url?.startsWith('/api/page?') &&
          !req.url?.startsWith('/api/image?') &&
          !req.url?.startsWith('/api/media?') &&
          !req.url?.startsWith('/api/post?')
        ) {
          next()
          return
        }

        try {
          const incoming = new URL(req.url, 'http://localhost')
          const target = incoming.searchParams.get('url')
          if (!target) {
            res.statusCode = 400
            res.end('missing url')
            return
          }

          const targetUrl = new URL(target)
          const requestedUa = incoming.searchParams.get('ua')
          const requestedAccept = incoming.searchParams.get('accept')
          const isPost = incoming.pathname === '/api/post' || req.url.startsWith('/api/post?')
          const isImage = incoming.pathname === '/api/image' || req.url.startsWith('/api/image?')
          const isMedia = incoming.pathname === '/api/media' || req.url.startsWith('/api/media?')
          const isNetease = /(?:^|\.)(?:163\.com|netease\.com|126\.net)$/i.test(
            targetUrl.hostname,
          )
          const isBilibiliPage = BILIBILI_PAGE_HOST_RE.test(targetUrl.hostname)
          const isBilibiliAsset = BILIBILI_ASSET_HOST_RE.test(targetUrl.hostname)
          if (isImage && isNetease && targetUrl.protocol === 'http:') targetUrl.protocol = 'https:'

          if (isPost) {
            const body = await readRequestBody(req)
            const upstream = await fetchUpstream(target, {
              method: 'POST',
              headers: {
                'User-Agent': requestedUa || BROWSER_UA,
                'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
                Accept: '*/*',
                Referer: new URL(target).origin + '/',
              },
              body,
            })
            if (upstream.finalUrl) res.setHeader('X-NewsNook-Upstream-Url', upstream.finalUrl)
            res.statusCode = upstream.status
            res.setHeader(
              'Content-Type',
              upstream.contentType || 'text/plain; charset=utf-8',
            )
            res.setHeader('Cache-Control', 'no-store')
            res.setHeader('Access-Control-Allow-Origin', '*')
            res.end(upstream.buffer)
            return
          }

          // 网易 flv CDN：带 localhost Origin 会 403，代理侧不传 Origin，只带站点 Referer
          const headers: Record<string, string> = {
            // Bilibili server-side page fetch with a mobile UA is less stable and may return
            // a challenge/H5 shell. Use the same desktop browser UA as its official web player.
            'User-Agent':
              isNetease && !isMedia
                ? 'NewsApp'
                : isBilibiliPage
                  ? BROWSER_UA
                  : requestedUa || BROWSER_UA,
            Accept: isImage
              ? 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
              : isMedia
                ? '*/*'
                : requestedAccept ||
                  'text/html,application/xhtml+xml,application/xml,application/json;q=0.9,*/*;q=0.8',
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
          }
          const referer = isImage
            ? imageReferer(targetUrl.href)
            : isNetease
              ? isMedia ? 'https://3g.163.com/' : 'https://www.163.com/'
              : isBilibiliPage || isBilibiliAsset
                ? 'https://www.bilibili.com/'
                : targetUrl.hostname.endsWith('.translate.goog')
                  ? 'https://translate.google.com/'
                  : `${targetUrl.origin}/`
          if (referer) headers.Referer = referer

          const range = isMedia ? req.headers.range : undefined
          if (range) headers.Range = range
          const upstream = await fetchUpstream(targetUrl.href, { headers })
          if (upstream.finalUrl) res.setHeader('X-NewsNook-Upstream-Url', upstream.finalUrl)
          res.statusCode = upstream.status
          const contentType =
            upstream.contentType ||
            (isImage ? 'image/jpeg' : isMedia ? 'application/octet-stream' : 'text/html; charset=utf-8')
          res.setHeader('Content-Type', contentType)
          res.setHeader('Cache-Control', (isImage || isMedia) && !range && upstream.status !== 206 ? 'public, max-age=3600' : 'no-store')
          if (isMedia) {
            for (const [name, value] of Object.entries(upstream.rangeHeaders)) res.setHeader(name, value)
            res.setHeader('Access-Control-Expose-Headers', 'X-NewsNook-Upstream-Url, Content-Range, Accept-Ranges')
          }
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.end(upstream.buffer)
        } catch (error) {
          res.statusCode = 502
          res.end(error instanceof Error ? error.message : 'proxy failed')
        }
      })
    },
  }
}

/**
 * Tailwind 的 /alpha 语法会编译成 color-mix，旧 WebView 不认；这里改写成
 * rgb(var(--<token>-rgb) / alpha)。颜色名只允许语义层与迁移期别名。
 */
const semanticColorRgb: Record<string, string> = {
  canvas: 'surface-canvas-rgb',
  raised: 'surface-raised-rgb',
  sunken: 'surface-sunken-rgb',
  rule: 'rule-rgb',
  primary: 'text-primary-rgb',
  secondary: 'text-secondary-rgb',
  accent: 'accent-rgb',
  'accent-strong': 'accent-strong-rgb',
  danger: 'danger-rgb',
}

/**
 * 直接以语义令牌名书写的颜色（含组件局部别名）。旧 WebView 不支持 color-mix，
 * 构建期统一改写成 rgb(var(--<token>-rgb) / α)；wiki-* 在 wiki.css 里绑定了三元组。
 */
const semanticTokenRgb: Record<string, string> = {
  'surface-canvas': 'surface-canvas-rgb',
  'surface-raised': 'surface-raised-rgb',
  'surface-sunken': 'surface-sunken-rgb',
  rule: 'rule-rgb',
  'text-primary': 'text-primary-rgb',
  'text-secondary': 'text-secondary-rgb',
  accent: 'accent-rgb',
  'accent-strong': 'accent-strong-rgb',
  danger: 'danger-rgb',
  'wiki-bg': 'wiki-bg-rgb',
  'wiki-fg': 'wiki-fg-rgb',
  'wiki-edge': 'wiki-edge-rgb',
}

function rgbVariable(token: string): string | undefined {
  const direct = semanticTokenRgb[token]
  if (direct) return direct
  const stripped = token.startsWith('color-') ? token.slice(6) : token
  return semanticColorRgb[stripped] ?? semanticTokenRgb[stripped]
}

interface ColorAtom {
  token?: string
  fallback?: string
  hex?: string
  keyword?: 'white' | 'black' | 'transparent' | 'currentcolor'
  alpha: number
}

function parseColorAtom(part: string): ColorAtom | null {
  const percent = /^(.*?)\s+([0-9.]+)%$/.exec(part.trim())
  const value = (percent ? percent[1] : part).trim()
  const alpha = percent ? Number(percent[2]) / 100 : 1
  const variable = /^var\(--([a-z0-9-]+)(?:\s*,\s*([^)]+))?\)$/.exec(value)
  if (variable) return { token: variable[1], fallback: variable[2]?.trim(), alpha }
  if (/^#[0-9a-f]{3,8}$/i.test(value)) return { hex: value, alpha }
  const keyword = /^(white|black|transparent|currentcolor)$/i.exec(value)
  if (keyword) return { keyword: keyword[1].toLowerCase() as ColorAtom['keyword'], alpha }
  return null
}

function splitTopLevel(input: string, separator: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]
    if (char === '(') depth += 1
    else if (char === ')') depth -= 1
    else if (char === separator && depth === 0) {
      parts.push(input.slice(start, index))
      start = index + 1
    }
  }
  parts.push(input.slice(start))
  return parts
}

function hexToRgb(hex: string): [number, number, number] | null {
  let value = hex.replace('#', '')
  if (value.length === 3) value = value.split('').map((char) => char + char).join('')
  if (value.length !== 6 || !/^[0-9a-f]{6}$/i.test(value)) return null
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ]
}

const formatAlpha = (alpha: number) => String(Number(alpha.toFixed(4)))

function colorExpression(atom: ColorAtom, alpha = atom.alpha): string {
  if (atom.keyword === 'currentcolor') return 'currentcolor'
  if (atom.keyword === 'transparent') return 'transparent'
  if (atom.keyword === 'white' || atom.keyword === 'black') {
    const rgb = atom.keyword === 'white' ? '255 255 255' : '0 0 0'
    return alpha < 1 ? `rgb(${rgb} / ${formatAlpha(alpha)})` : `rgb(${rgb})`
  }
  if (atom.hex) {
    const rgb = hexToRgb(atom.hex)
    if (!rgb) return atom.hex
    return alpha < 1
      ? `rgb(${rgb.join(' ')} / ${formatAlpha(alpha)})`
      : atom.hex
  }
  if (atom.token) {
    const variable = rgbVariable(atom.token)
    if (variable) {
      return alpha < 1
        ? `rgb(var(--${variable}) / ${formatAlpha(alpha)})`
        : `rgb(var(--${variable}))`
    }
    // 未知令牌保留完整回退：优先用 var 里声明的 hex，其次保留原始变量（不丢样式）。
    if (atom.fallback) {
      const rgb = hexToRgb(atom.fallback)
      if (rgb) {
        return alpha < 1
          ? `rgb(${rgb.join(' ')} / ${formatAlpha(alpha)})`
          : atom.fallback
      }
    }
    return `var(--${atom.token})`
  }
  return 'transparent'
}

/** 把一条 color-mix(...) 转成 Chrome 69 可解析的 rgb()/var()；无法理解时返回 null。 */
function convertColorMix(inner: string): string | null {
  const parts = splitTopLevel(inner, ',')
  if (parts.length !== 3) return null
  if (!/^\s*in\s+(?:oklab|srgb)\s*$/i.test(parts[0])) return null
  const first = parseColorAtom(parts[1])
  const second = parseColorAtom(parts[2])
  if (!first || !second) return null
  // 与透明混合保留第一色的 α；与白色混合近似为第一色实底（旧写法同此兜底）。
  if (second.keyword === 'white' || second.keyword === 'black') {
    return colorExpression(first, 1)
  }
  return colorExpression(first, first.alpha)
}

function replaceColorMixFunctions(input: string): string {
  let out = ''
  let index = 0
  while (index < input.length) {
    const start = input.indexOf('color-mix(', index)
    if (start < 0) {
      out += input.slice(index)
      break
    }
    out += input.slice(index, start)
    const open = start + 'color-mix'.length
    let depth = 0
    let cursor = open
    for (; cursor < input.length; cursor += 1) {
      if (input[cursor] === '(') depth += 1
      else if (input[cursor] === ')') {
        depth -= 1
        if (depth === 0) {
          cursor += 1
          break
        }
      }
    }
    if (depth !== 0) {
      out += input.slice(start)
      break
    }
    const converted = convertColorMix(input.slice(open + 1, cursor - 1))
    out += converted ?? input.slice(start, cursor)
    index = cursor
  }
  return out
}

function colorMixToRgb(val: string): string {
  // Tailwind 阴影颜色是嵌套 color-mix（内层生成带 α 的色值，外层再乘 shadow-alpha）。
  // 旧 WebView 无法解析嵌套，直接降级为内层 rgb()。
  let css = val.replace(
    /color-mix\(\s*in\s+oklab\s*,\s*color-mix\(\s*in\s+oklab\s*,\s*var\(--color-([a-z0-9-]+)\)\s+([0-9.]+)%\s*,\s*transparent\s*\)\s+var\(--tw-shadow-alpha\)\s*,\s*transparent\s*\)/g,
    (_match, name: string, pct: string) => {
      const alpha = formatAlpha(Number(pct) / 100)
      if (name === 'black') return `rgb(0 0 0 / ${alpha})`
      if (name === 'white') return `rgb(255 255 255 / ${alpha})`
      const variable = rgbVariable(`color-${name}`)
      return variable ? `rgb(var(--${variable}) / ${alpha})` : 'currentcolor'
    },
  )
  // Tailwind 阴影的 `#hex var(--alpha)` 写法先降级为纯色。
  css = css.replace(
    /color-mix\(\s*in\s+oklab\s*,\s*(#[0-9a-fA-F]+)\s+var\([^)]+\)\s*,\s*transparent\s*\)/g,
    (_match, hex) => hex,
  )
  // 反复处理内层嵌套，直到没有 color-mix 或无法继续理解。
  for (let round = 0; round < 5; round += 1) {
    const next = replaceColorMixFunctions(css)
    if (next === css) break
    css = next
  }
  return css
}

function unlayerCssPlugin(): Plugin {
  const LOGICAL_PROPS_MAP: Record<string, string[]> = {
    'padding-inline': ['padding-left', 'padding-right'],
    'padding-inline-start': ['padding-left'],
    'padding-inline-end': ['padding-right'],
    'padding-block': ['padding-top', 'padding-bottom'],
    'padding-block-start': ['padding-top'],
    'padding-block-end': ['padding-bottom'],
    'margin-inline': ['margin-left', 'margin-right'],
    'margin-inline-start': ['margin-left'],
    'margin-inline-end': ['margin-right'],
    'margin-block': ['margin-top', 'margin-bottom'],
    'margin-block-start': ['margin-top'],
    'margin-block-end': ['margin-bottom'],
    'inset-inline': ['left', 'right'],
    'inset-inline-start': ['left'],
    'inset-inline-end': ['right'],
    'inset-block': ['top', 'bottom'],
    'inset-block-start': ['top'],
    'inset-block-end': ['bottom'],
    'border-inline': ['border-left', 'border-right'],
    'border-inline-width': ['border-left-width', 'border-right-width'],
    'border-inline-style': ['border-left-style', 'border-right-style'],
    'border-inline-color': ['border-left-color', 'border-right-color'],
    'border-inline-start': ['border-left'],
    'border-inline-start-width': ['border-left-width'],
    'border-inline-start-style': ['border-left-style'],
    'border-inline-start-color': ['border-left-color'],
    'border-inline-end': ['border-right'],
    'border-inline-end-width': ['border-right-width'],
    'border-inline-end-style': ['border-right-style'],
    'border-inline-end-color': ['border-right-color'],
    'border-block': ['border-top', 'border-bottom'],
    'border-block-width': ['border-top-width', 'border-bottom-width'],
    'border-block-style': ['border-top-style', 'border-bottom-style'],
    'border-block-color': ['border-top-color', 'border-bottom-color'],
    'border-block-start': ['border-top'],
    'border-block-start-width': ['border-top-width'],
    'border-block-start-style': ['border-top-style'],
    'border-block-start-color': ['border-top-color'],
    'border-block-end': ['border-bottom'],
    'border-block-end-width': ['border-bottom-width'],
    'border-block-end-style': ['border-bottom-style'],
    'border-block-end-color': ['border-bottom-color'],
    'border-start-start-radius': ['border-top-left-radius'],
    'border-start-end-radius': ['border-top-right-radius'],
    'border-end-start-radius': ['border-bottom-left-radius'],
    'border-end-end-radius': ['border-bottom-right-radius'],
    'scroll-margin-inline': ['scroll-margin-left', 'scroll-margin-right'],
    'scroll-margin-inline-start': ['scroll-margin-left'],
    'scroll-margin-inline-end': ['scroll-margin-right'],
    'scroll-margin-block': ['scroll-margin-top', 'scroll-margin-bottom'],
    'scroll-padding-inline': ['scroll-padding-left', 'scroll-padding-right'],
  }

  const unlayer = {
    postcssPlugin: 'postcss-unlayer-plugin',
    AtRule: {
      layer(atRule: any) {
        if (atRule.nodes && atRule.nodes.length > 0) {
          atRule.replaceWith(atRule.nodes)
        } else {
          atRule.remove()
        }
      },
      property(atRule: any) {
        atRule.remove()
      },
      supports(atRule: any) {
        if (typeof atRule.params === 'string' && atRule.params.includes('color-mix')) {
          atRule.walkDecls((decl: any) => {
            decl.value = colorMixToRgb(decl.value)
          })
          if (atRule.nodes && atRule.nodes.length > 0) {
            atRule.replaceWith(atRule.nodes)
          } else {
            atRule.remove()
          }
        }
      },
    },
    Declaration(decl: any) {
      if (LOGICAL_PROPS_MAP[decl.prop]) {
        const props = LOGICAL_PROPS_MAP[decl.prop]
        for (const p of props) {
          decl.cloneBefore({ prop: p, value: decl.value })
        }
        decl.remove()
        return
      }

      if (typeof decl.value === 'string') {
        if (decl.value.includes('color-mix')) {
          decl.value = colorMixToRgb(decl.value)
        }
        // 移除渐变中的 in oklab，防止 Chrome < 111 无法解析渐变
        if (decl.value.includes('in oklab')) {
          decl.value = decl.value.replace(/\s+in\s+oklab/g, '')
        }
        // 补充 -webkit-backdrop-filter 前缀以兼容旧版 WebView 毛玻璃
        if (decl.prop === 'backdrop-filter') {
          decl.cloneBefore({ prop: '-webkit-backdrop-filter' })
        }
      }
    },
  }

  return {
    name: 'vite-plugin-unlayer-css',
    enforce: 'post',
    async generateBundle(_, bundle) {
      for (const file of Object.values(bundle)) {
        if (
          file.type === 'asset' &&
          file.fileName.endsWith('.css') &&
          typeof file.source === 'string'
        ) {
          const res = await postcss([unlayer]).process(file.source, { from: undefined })
          const lowered = lcssTransform({
            filename: file.fileName,
            code: Buffer.from(res.css),
            targets: { chrome: 69 << 16 },
          })
          // Lower known theme colors; preserve other complete color-mix expressions.
          // A regex ending at the first ')' corrupts nested var() values and can
          // discard valid modern-browser styling or break final CSS compression.
          let css = colorMixToRgb(lowered.code.toString())
          const residualMix = css.indexOf('color-mix(')
          if (residualMix >= 0) {
            throw new Error(
              `[unlayer-css] 构建产物仍含 color-mix（Chrome 69 不支持）：${css.slice(Math.max(0, residualMix - 80), residualMix + 160)}`,
            )
          }

          // Flex gap polyfill: Chrome < 84 不支持 flex gap。
          // 为每个 .gap-* utility 追加精确的 margin fallback。
          const gapFallbacks: string[] = []
          css.replace(
            /\.(gap-[^\s{]+)\s*\{\s*(column-gap|row-gap|gap):\s*([^;}]+);?\s*\}/g,
            (_full, cls: string, prop: string, val: string) => {
              const sel = `.${cls}`.replace(/\\\./g, '\\.')
              if (prop === 'column-gap') {
                gapFallbacks.push(
                  `html[data-no-flex-gap="1"] ${sel} > * + * { margin-left: ${val.trim()}; }`,
                )
              } else if (prop === 'row-gap') {
                gapFallbacks.push(
                  `html[data-no-flex-gap="1"] ${sel} > * + * { margin-top: ${val.trim()}; }`,
                )
              } else {
                gapFallbacks.push(
                  `html[data-no-flex-gap="1"] ${sel} > * + * { margin-left: ${val.trim()}; }`,
                )
                // Use a stronger selector to override margin-left for .flex-col
                gapFallbacks.push(
                  `html[data-no-flex-gap="1"] .flex-col${sel} > * + * { margin-left: 0; margin-top: ${val.trim()}; }`,
                )
              }
              return ''
            },
          )
          if (gapFallbacks.length > 0) {
            css += '\n' + gapFallbacks.join('\n')
          }

          // lightningcss 不降级 :where()（Chrome 88+）；剥离 @property 后部分
          // Android WebView 又匹配不到 Tailwind 的 @supports 变量兜底 → divide-y 等失效
          file.source = applyWebViewCssCompat(css, { minify: true })
        }
      }
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    unlayerCssPlugin(),
    feedProxyPlugin(),
    upstreamProxy(),
    devProxyPrefsPlugin(),
  ],
  // 与 Android Gradle 同源：打包时把 package.json version 写进前端常量
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __APP_BUILD__: JSON.stringify(buildStamp()),
    __APP_CHANNEL__: JSON.stringify(appChannel),
    __APP_COMMIT__: JSON.stringify(buildCommit()),
  },
  server: {
    watch: {
      ignored: [
        '**/android/**',
        '**/third-party/**',
        '**/iosapp/**',
        '**/dist/**',
        '**/cloud/**',
        '**/.gradle/**',
        '**/build/**',
        '**/reports/**',
        '**/artifacts/**',
        '**/evidence/**',
        '**/logs/**',
        '**/promo-video/**',
        '**/video/**',
        '**/.superpowers/**',
        '**/.worktrees/**',
        '**/.cxx/**',
        '**/coverage/**',
        '**/.git/**',
      ],
    },
    warmup: {
      clientFiles: [
        './src/main.tsx',
        './src/App.tsx',
        './src/index.css',
      ],
    },
  },
  optimizeDeps: {
    entries: ['index.html'],
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react/jsx-dev-runtime',
      'lucide-react',
      'animejs',
      'dompurify',
      'marked',
      'driver.js',
      'opencc-js',
      'fast-xml-parser',
      '@mozilla/readability',
      'linkedom',
      'hls.js',
      'dashjs',
      'html-to-image',
    ],
  },
  build: {
    target: ['chrome69', 'es2020'],
    cssTarget: 'chrome69',
    // hls.js is loaded only when an HLS video is opened; keep first paint lean.
    chunkSizeWarningLimit: 550,
  },
})

