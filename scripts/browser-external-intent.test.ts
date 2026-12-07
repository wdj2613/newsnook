import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { shareTokenFromAppUrl } from '../src/lib/appDeepLink'
import { openBrowserWithUrl, type BrowserOpenDetail } from '../src/features/browser/browserOpen'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')

// 1. AndroidManifest.xml 验证：App 不再注册为系统浏览器
const manifestPath = path.join(rootDir, 'android/app/src/main/AndroidManifest.xml')
const manifestXml = fs.readFileSync(manifestPath, 'utf8')

// 通用 http/https 的 VIEW 处理必须已移除：否则外部应用点网页链接时，
// 系统仍会把 NewsNook 列进「用以下应用打开」，选它就会进内置浏览器。
assert.ok(
  !manifestXml.includes('<data android:scheme="http" />'),
  'AndroidManifest 不得再声明通用 http VIEW 处理'
)
assert.ok(
  !manifestXml.includes('<data android:scheme="https" />'),
  'AndroidManifest 不得再声明通用 https VIEW 处理'
)

// APP_BROWSER 分类必须已移除，App 不再出现在系统默认浏览器候选里
assert.ok(
  !manifestXml.includes('android.intent.category.APP_BROWSER'),
  'AndroidManifest 不得再声明 APP_BROWSER category'
)

// 站内分享短链的 autoVerify intent-filter 依然保留
assert.ok(
  manifestXml.includes('android:host="news.aizeek.com"') &&
  manifestXml.includes('android:pathPrefix="/a/"'),
  '分享短链 autoVerify intent-filter 必须完好保留'
)

// 自定义 scheme 深链（分享与登录回流）依然保留
assert.ok(
  manifestXml.includes('<data android:scheme="newsnook" android:host="a" />'),
  'newsnook://a 分享深链必须保留'
)
assert.ok(
  manifestXml.includes('<data android:scheme="newsnook" android:host="auth" />'),
  'newsnook://auth 登录回流深链必须保留'
)

// 链接默认出口必须是系统浏览器：openContentLink 不得再交回内置浏览器
const browserOpenSource = fs.readFileSync(
  path.join(rootDir, 'src/features/browser/browserOpen.ts'),
  'utf8',
)
assert.ok(
  browserOpenSource.includes("await import('@capacitor/browser')") &&
  browserOpenSource.includes('Browser.open({ url })'),
  '链接默认出口必须改用系统浏览器（@capacitor/browser）'
)
assert.equal(
  /export function openContentLink[\s\S]*?openBrowserWithUrl\(/.test(browserOpenSource),
  false,
  'openContentLink 不得再把链接交回内置浏览器',
)

// 2. 验证 openBrowserWithUrl 事件分发机制
{
  const received: BrowserOpenDetail[] = []
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<BrowserOpenDetail>).detail
    received.push(detail)
  }

  // Node 环境下模拟 window
  const originalWindow = globalThis.window
  const mockWindow = {
    CustomEvent: globalThis.CustomEvent,
    dispatchEvent: (event: Event) => listener(event),
  }
  Object.defineProperty(globalThis, 'window', { value: mockWindow, configurable: true })

  try {
    openBrowserWithUrl('https://example.com/test')
    assert.equal(received.length, 1)
    assert.equal(received[0].url, 'https://example.com/test')

    openBrowserWithUrl()
    assert.equal(received.length, 2)
    assert.equal(received[1].url, undefined)
  } finally {
    Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true })
  }
}

// 3. 验证 deep link 分流逻辑与防抖
{
  let lastHandledUrl = ''
  let lastHandledAt = 0
  const actions: { kind: 'sync' | 'article' | 'browser'; url: string }[] = []

  const routeUrl = (url: string, now = Date.now()) => {
    const trimmed = url?.trim()
    if (!trimmed) return false
    if (trimmed === lastHandledUrl && now - lastHandledAt < 1500) return false
    lastHandledUrl = trimmed
    lastHandledAt = now

    if (trimmed.toLowerCase().startsWith('newsnook://sync/')) {
      actions.push({ kind: 'sync', url: trimmed })
      return true
    }

    const token = shareTokenFromAppUrl(trimmed)
    if (token) {
      actions.push({ kind: 'article', url: trimmed })
      return true
    }

    if (/^https?:\/\//i.test(trimmed)) {
      actions.push({ kind: 'browser', url: trimmed })
      return true
    }

    return false
  }

  // 通用网页链接分流到浏览器
  assert.ok(routeUrl('https://github.com/torvalds/linux', 1000))
  assert.equal(actions.length, 1)
  assert.equal(actions[0].kind, 'browser')
  assert.equal(actions[0].url, 'https://github.com/torvalds/linux')

  // 1500ms 内重复链接被防抖过滤
  assert.equal(routeUrl('https://github.com/torvalds/linux', 1500), false)
  assert.equal(actions.length, 1)

  // 超过 1500ms 后的相同链接允许再次处理
  assert.ok(routeUrl('https://github.com/torvalds/linux', 3000))
  assert.equal(actions.length, 2)

  // 站内分享短链优先分流到阅读器，不进通用浏览器
  assert.ok(routeUrl('https://news.aizeek.com/a/some-token-value', 4000))
  assert.equal(actions.length, 3)
  assert.equal(actions[2].kind, 'article')

  // 同步路由不进通用浏览器
  assert.ok(routeUrl('newsnook://sync/account-sync', 5000))
  assert.equal(actions.length, 4)
  assert.equal(actions[3].kind, 'sync')

  // 非 http/https 且非站内 scheme 的输入被忽略
  assert.equal(routeUrl('javascript:alert(1)', 6000), false)
  assert.equal(actions.length, 4)
}

console.log('Browser external intent registration & routing tests passed.')
