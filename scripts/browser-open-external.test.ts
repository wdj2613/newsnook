import assert from 'node:assert/strict'
import { mock } from 'node:test'

// Android 平台 + 系统浏览器插件桩：记录真正交给系统浏览器的 URL。
let platform = 'android'
let failExternal = false
const externalOpens: string[] = []
mock.module('@capacitor/core', { namedExports: {
  Capacitor: { getPlatform: () => platform },
} })
mock.module('@capacitor/browser', { namedExports: {
  Browser: {
    open: async ({ url }: { url: string }) => {
      if (failExternal) throw new Error('no system browser')
      externalOpens.push(url)
    },
  },
} })

// window 桩：Web 新标签页与内置浏览器兜底事件。
const windowOpens: string[] = []
const fallbackEvents: string[] = []
const fakeWindow = {
  CustomEvent: globalThis.CustomEvent,
  dispatchEvent: (event: Event) => {
    const detail = (event as CustomEvent<{ url?: string }>).detail
    fallbackEvents.push(detail?.url ?? '')
    return true
  },
  open: (url: string) => { windowOpens.push(url); return null },
}
Object.defineProperty(globalThis, 'window', { value: fakeWindow, configurable: true })

const { openContentLink, openSystemBrowser } = await import('../src/features/browser/browserOpen')

const settle = () => new Promise(resolve => setTimeout(resolve, 0))

try {
  // Android：链接交给系统浏览器，不再进内置浏览器
  openSystemBrowser('https://example.com/system')
  await settle()
  assert.deepEqual(externalOpens, ['https://example.com/system'])
  assert.equal(windowOpens.length, 0, 'Android 不得走 window.open')

  // 阅读器外链：相对地址按 baseUrl 解析后仍交给系统浏览器
  assert.equal(openContentLink('/news/1', { baseUrl: 'https://example.com/list/' }), true)
  await settle()
  assert.equal(externalOpens.at(-1), 'https://example.com/news/1')

  // 非 http(s) 链接不打开任何浏览器
  const before = externalOpens.length
  assert.equal(openContentLink('javascript:alert(1)'), false)
  assert.equal(openContentLink('mailto:a@b.c'), false)
  assert.equal(openContentLink('not a url'), false)
  await settle()
  assert.equal(externalOpens.length, before)

  // 系统浏览器不可用时回退内置浏览器，链接仍然可达
  failExternal = true
  openContentLink('https://example.com/fallback')
  await settle()
  assert.deepEqual(fallbackEvents, ['https://example.com/fallback'])
  failExternal = false

  // Web：仍走新标签页，不进内置浏览器
  platform = 'web'
  openSystemBrowser('https://example.com/web')
  assert.deepEqual(windowOpens, ['https://example.com/web'])
  assert.equal(openContentLink('/x', { baseUrl: 'https://example.com' }), true)
  assert.deepEqual(windowOpens, ['https://example.com/web', 'https://example.com/x'])
  assert.equal(fallbackEvents.length, 1, 'Web 端不应触发内置浏览器兜底')

  console.log('Browser external open: system browser default, fallback and web tab passed')
} finally {
  mock.restoreAll()
  delete (globalThis as Record<string, unknown>).window
}
