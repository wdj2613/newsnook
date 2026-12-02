import assert from 'node:assert/strict'
import { onRequest } from '../functions/api/[[path]].ts'

console.log('--- 测试 1: OPTIONS 预检请求与 CORS 响应头 ---')
{
  const req = new Request('https://news.aizeek.com/api/feed/netease', { method: 'OPTIONS' })
  const res = await onRequest({
    request: req,
    params: { path: ['feed', 'netease'] },
    functionPath: '/api/feed/netease',
    waitUntil: () => {},
    next: async () => new Response(),
    env: {},
    data: {},
  })
  assert.equal(res.status, 204)
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*')
  assert.match(res.headers.get('Access-Control-Allow-Methods') ?? '', /GET/)
  console.log('✓ OPTIONS 预检请求测试通过')
}

console.log('--- 测试 2: /api/dev-proxy-prefs 兼容响应 ---')
{
  const req = new Request('https://news.aizeek.com/api/dev-proxy-prefs', { method: 'POST' })
  const res = await onRequest({
    request: req,
    params: { path: ['dev-proxy-prefs'] },
    functionPath: '/api/dev-proxy-prefs',
    waitUntil: () => {},
    next: async () => new Response(),
    env: {},
    data: {},
  })
  assert.equal(res.status, 204)
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*')
  console.log('✓ dev-proxy-prefs 测试通过')
}

console.log('--- 测试 3: /api/feed/:id 路由（内置源已移除后的实际行为） ---')
{
  // 精简分支已清空内置源注册表：/api/feed 上不再有可解析的源，任何 id 都必须 404。
  // 真实抓取路径改为 /api/page（见测试 4），自建源在 Web 端本来就绕过 /api/feed。
  for (const sourceId of ['non-existent-source', 'netease', 'latepost', 'thepaper-bookreview']) {
    const response = await onRequest({
      request: new Request(`https://news.aizeek.com/api/feed/${sourceId}`),
      params: { path: ['feed', sourceId] },
      functionPath: `/api/feed/${sourceId}`,
      waitUntil: () => {},
      next: async () => new Response(),
      env: {},
      data: {},
    })
    assert.equal(response.status, 404, `${sourceId} 不在内置源里，必须 404`)
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*', '错误响应也要带 CORS 头')
    assert.match(await response.text(), /Unknown source/)
  }

  // 缺少 sourceId 时仍然是 400，而不是 404。
  const missing = await onRequest({
    request: new Request('https://news.aizeek.com/api/feed/'),
    params: { path: ['feed'] },
    functionPath: '/api/feed',
    waitUntil: () => {},
    next: async () => new Response(),
    env: {},
    data: {},
  })
  assert.equal(missing.status, 400)
  assert.match(await missing.text(), /Missing source id/)
}

console.log('--- 测试 3b: /api/feed 转发契约仍在（防止后续重新引入内置源时退化）---')
{
  // 源数据已移除，但转发实现必须保留：重新注册内置源时 POST body、桌面 UA、分页
  // 与上游 Content-Type 透传都要立刻可用，因此这里静态守住这些契约。
  const { readFileSync } = await import('node:fs')
  const edge = readFileSync('functions/api/[[path]].ts', 'utf8')
  assert.match(edge, /const source = findSource\(sourceId\)/, '仍按 id 从注册表解析源')
  assert.match(edge, /offsetPageRequest\(source, page\)/, '分页仍走上游 offset/cursor 策略')
  assert.match(edge, /'User-Agent': userAgentFor\(source\)/, '转发时使用源自带 UA')
  assert.match(edge, /source\.requestBodyType === 'json'/, 'JSON 源必须保留 application/json 请求体')
  assert.match(edge, /encodeFormBody\(paged\.requestForm/, '表单源必须编码 requestForm')
  assert.match(edge, /respHeaders\.set\('X-NewsNook-Upstream-Url', upstream\.url\)/, '必须回传上游真实地址')
  assert.match(edge, /redirect: 'follow'/, '上游重定向由边缘代理跟随')
  assert.match(edge, /Cache-Control', 'no-store'/, '代理响应不得被缓存')
}

console.log('--- 测试 4: /api/page 正文抓取代理 ---')
{
  const originalFetch = globalThis.fetch
  let capturedUrl = ''
  let capturedHeaders: Record<string, string> = {}

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input)
      capturedHeaders = (init?.headers as Record<string, string>) || {}
      return new Response('<html><body><h1>Hello News</h1></body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
    }) as typeof fetch

    const reqPage = new Request('https://news.aizeek.com/api/page?url=https%3A%2F%2Fexample.com%2Fnews%2F123')
    const resPage = await onRequest({
      request: reqPage,
      params: { path: ['page'] },
      functionPath: '/api/page',
      waitUntil: () => {},
      next: async () => new Response(),
      env: {},
      data: {},
    })

    assert.equal(resPage.status, 200)
    assert.equal(resPage.headers.get('Access-Control-Allow-Origin'), '*')
    assert.equal(capturedUrl, 'https://example.com/news/123')
    assert.equal(capturedHeaders.Referer, 'https://example.com/')

    const reqBilibili = new Request(
      'https://news.aizeek.com/api/page?url=https%3A%2F%2Fwww.bilibili.com%2Fvideo%2FBV1TEST123&ua=' +
        encodeURIComponent('Mozilla/5.0 (Linux; Android 14) Chrome/126 Mobile Safari/537.36'),
    )
    await onRequest({
      request: reqBilibili,
      params: { path: ['page'] },
      functionPath: '/api/page',
      waitUntil: () => {},
      next: async () => new Response(),
      env: {},
      data: {},
    })
    assert.equal(capturedHeaders.Referer, 'https://www.bilibili.com/')
    assert.match(
      capturedHeaders['User-Agent'] ?? '',
      /Windows NT 10\.0/,
      '服务端抓 Bilibili 页面时不应沿用移动 UA 进入 H5/挑战壳',
    )
  } finally {
    globalThis.fetch = originalFetch
  }
  console.log('✓ /api/page 代理测试通过')
}

console.log('--- 测试 5: /api/image 防盗链 Referer 处理 ---')
{
  const originalFetch = globalThis.fetch
  let capturedWechatHeaders: Record<string, string> = {}
  let capturedOtherHeaders: Record<string, string> = {}
  let capturedNeteaseHeaders: Record<string, string> = {}
  let capturedBilibiliHeaders: Record<string, string> = {}
  let capturedNeteaseUrl = ''

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('qpic.cn')) {
        capturedWechatHeaders = (init?.headers as Record<string, string>) || {}
      } else if (url.includes('126.net')) {
        capturedNeteaseUrl = url
        capturedNeteaseHeaders = (init?.headers as Record<string, string>) || {}
      } else if (url.includes('hdslb.com')) {
        capturedBilibiliHeaders = (init?.headers as Record<string, string>) || {}
      } else {
        capturedOtherHeaders = (init?.headers as Record<string, string>) || {}
      }
      return new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' },
      })
    }) as typeof fetch

    // 微信图床（不能带 Referer）
    const reqWechat = new Request(
      'https://news.aizeek.com/api/image?url=https%3A%2F%2Fmmbiz.qpic.cn%2Fmmbiz_jpg%2Fabc%2F0',
    )
    await onRequest({
      request: reqWechat,
      params: { path: ['image'] },
      functionPath: '/api/image',
      waitUntil: () => {},
      next: async () => new Response(),
      env: {},
      data: {},
    })
    assert.equal(capturedWechatHeaders.Referer, undefined)

    // 普通图床（携带源站 Referer）
    const reqOther = new Request(
      'https://news.aizeek.com/api/image?url=https%3A%2F%2Fcdn.example.com%2Fphoto.jpg',
    )
    await onRequest({
      request: reqOther,
      params: { path: ['image'] },
      functionPath: '/api/image',
      waitUntil: () => {},
      next: async () => new Response(),
      env: {},
      data: {},
    })
    assert.equal(capturedOtherHeaders.Referer, 'https://cdn.example.com/')

    // 网易图片必须升级 HTTPS，并使用网易门户 Referer 绕过 ws.126.net 防盗链。
    const reqNetease = new Request(
      'https://news.aizeek.com/api/image?url=http%3A%2F%2Fdingyue.ws.126.net%2Fcover.jpg',
    )
    await onRequest({
      request: reqNetease,
      params: { path: ['image'] },
      functionPath: '/api/image',
      waitUntil: () => {},
      next: async () => new Response(),
      env: {},
      data: {},
    })
    assert.equal(capturedNeteaseUrl, 'https://dingyue.ws.126.net/cover.jpg')
    assert.equal(capturedNeteaseHeaders.Referer, 'https://www.163.com/')

    const reqBilibili = new Request(
      'https://news.aizeek.com/api/image?url=' +
        encodeURIComponent('https://i1.hdslb.com/bfs/archive/example.jpg'),
    )
    await onRequest({
      request: reqBilibili,
      params: { path: ['image'] },
      functionPath: '/api/image',
      waitUntil: () => {},
      next: async () => new Response(),
      env: {},
      data: {},
    })
    assert.equal(
      capturedBilibiliHeaders.Referer,
      'https://www.bilibili.com/',
      'Bilibili CDN 代理必须使用门户 Referer，而不是 i1.hdslb.com 自身',
    )
  } finally {
    globalThis.fetch = originalFetch
  }
  console.log('✓ /api/image 防盗链策略测试通过')
}

console.log('所有 Cloudflare Pages Functions 代理测试全部通过！')
