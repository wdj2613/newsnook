/**
 * B-1 / B-2 / B-4：品牌图随强调色的一致性守卫。
 *
 * 1. BrandLogo 内联 SVG 只填 `var(--accent)`（与 theme.ts 注册表同源）；
 * 2. 空状态插画的强调部分只引 `--accent`（source-watch 的 --sw-accent 别名）；
 * 3. favicon 运行时 data URI 用当前 light `--accent`，静态兜底是默认绿；
 * 4. 品牌静态资产不再出现已下线的品牌蓝。
 *
 * 用法：npx tsx scripts/brand-accent-consistency.test.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseHTML } from 'linkedom'

import { ACCENTS, DEFAULT_ACCENT, brandLogo } from '../src/lib/theme'
import {
  accentFaviconDataUrl,
  accentFaviconSvg,
  applyAccentFavicon,
  currentAccentId,
  installAccentFavicon,
} from '../src/lib/brandFavicon'
import { BRAND_LOGO_PATH } from '../src/lib/theme'

const read = (path: string) => readFileSync(path, 'utf8')

// —— 1. BrandLogo：内联 SVG，只填 var(--accent) ——

const logo = brandLogo()
assert.equal(logo.fill, 'var(--accent)', '品牌标必须引用 --accent')

const brandLogoSource = read('src/components/BrandLogo.tsx')
assert.match(brandLogoSource, /brandLogo\(\)/, 'BrandLogo 必须复用 theme.ts 的品牌标定义')
assert.match(brandLogoSource, /fill=\{fill\}/, 'BrandLogo 的 path 填充色必须来自 brandLogo().fill')
assert.match(brandLogoSource, /data-brand-logo=/, '保留 data-brand-logo 供排版测试定位')
assert.doesNotMatch(brandLogoSource, /#007FFF/i, 'BrandLogo 不得再写死品牌蓝')
assert.doesNotMatch(brandLogoSource, /brandLogoSrc|logo-light\.svg|logo-dark\.svg/, '不得再引静态 logo 位图')
assert.doesNotMatch(brandLogoSource, /<img\b/, '品牌标必须是内联 SVG，切换强调色才能立即生效')

// —— 2. 空状态插画：强调部分只引 --accent ——

const watchCss = read('src/styles/source-watch.css')
assert.match(watchCss, /--sw-accent:\s*var\(--accent\)/, '空状态插画必须复用 --accent')
for (const rule of ['.sw-art-seal', '.sw-art-signal']) {
  const block = new RegExp(`\\${rule}[^{]*\\{[^}]*\\}`).exec(watchCss)?.[0] ?? ''
  assert.ok(block, `缺少空状态插画规则 ${rule}`)
  assert.match(block!, /var\(--sw-accent\)/, `${rule} 的强调色必须走 --sw-accent（= --accent）`)
}
for (const line of watchCss.split('\n').filter((item) => item.includes('.sw-art-'))) {
  assert.doesNotMatch(line, /#[0-9a-fA-F]{3,8}\b/, `空状态插画不得写死色值：${line.trim()}`)
}

// 全 App 统一空状态（EmptyState）只用中性令牌，不自绘第二种强调色
const componentCss = read('src/styles/components.css')
const emptyBlock = /\.ui-empty\s*\{[^}]*\}/.exec(componentCss)?.[0] ?? ''
const emptyIconBlock = /\.ui-empty-icon\s*\{[^}]*\}/.exec(componentCss)?.[0] ?? ''
assert.ok(emptyBlock && emptyIconBlock, '缺少统一空状态样式 .ui-empty / .ui-empty-icon')
for (const block of [emptyBlock, emptyIconBlock]) {
  assert.doesNotMatch(block, /#[0-9a-fA-F]{3,8}\b/, '空状态样式不得写死色值')
}
assert.match(emptyIconBlock, /var\(--surface-raised\)/, '空状态图标底必须是卡片色，不抢强调色')

const watchScreen = read('src/screens/settings/SourceWatchScreen.tsx')
const illustration = /function QuietIllustration\(\)[\s\S]*?\n}/.exec(watchScreen)?.[0] ?? ''
assert.ok(illustration, '缺少空状态插画组件 QuietIllustration')
assert.doesNotMatch(illustration, /fill="#|stroke="#/, '空状态插画的填充/描边必须来自 CSS 令牌')

// —— 3. favicon：运行时按当前强调色生成 data URI ——

for (const accent of ACCENTS) {
  const svg = accentFaviconSvg(accent.id)
  assert.ok(svg.includes(accent.light.accent), `${accent.id}: 标签图标必须使用浅色 --accent`)
  assert.ok(svg.includes('#FFFFFF'), `${accent.id}: 标签图标保留白色品牌标`)
  assert.ok(
    svg.includes('fill-rule="evenodd"') && svg.includes('clip-path="url(#clip)"'),
    `${accent.id}: 标签图标结构与静态 favicon 一致`,
  )
  const encoded = accentFaviconDataUrl(accent.id)
  assert.ok(encoded.startsWith('data:image/svg+xml;charset=utf-8,'), `${accent.id}: 必须是内联 data URI`)
  assert.ok(encoded.includes(encodeURIComponent(accent.light.accent)), `${accent.id}: data URI 必须编码颜色`)
}

const publicFavicon = read('public/favicon.svg')
const defaultAccent = ACCENTS.find((item) => item.id === DEFAULT_ACCENT)!
assert.ok(publicFavicon.includes(defaultAccent.light.accent), '静态 favicon 兜底必须是默认强调色')
assert.doesNotMatch(publicFavicon, /#007FFF/i, '静态 favicon 不得残留品牌蓝')
assert.doesNotMatch(publicFavicon, /linearGradient/i, 'favicon 是纯色圆角图标')
// 运行时 data URI 与静态兜底同构：同一个品牌 path、同一个 1080 视框与 1.18 缩放
assert.ok(publicFavicon.includes(`d="${BRAND_LOGO_PATH}"`), '静态 favicon 必须复用共享品牌路径')
assert.ok(publicFavicon.includes('viewBox="0 0 1080 1080"'), '静态 favicon 视框必须是 1080')
assert.ok(publicFavicon.includes('scale(1.18)'), '静态 favicon 品牌标缩放必须与运行时一致')
for (const accent of ACCENTS) {
  assert.ok(
    accentFaviconSvg(accent.id).includes(`d="${BRAND_LOGO_PATH}"`),
    `${accent.id}: data URI 必须复用共享品牌路径`,
  )
}
// logo-dark / logo-light 只作静态品牌资产：浅色界面用默认绿、深色界面用白标；
// 两者与 favicon / 内联 BrandLogo 共用同一品牌路径，不再出现品牌蓝。
for (const [file, fill] of [
  ['public/logo-dark.svg', defaultAccent.light.accent],
  ['public/logo-light.svg', '#FFFFFF'],
] as const) {
  const source = read(file)
  assert.ok(source.includes(`fill="${fill}"`), `${file} 品牌标填充应为 ${fill}`)
  assert.ok(source.includes(`d="${BRAND_LOGO_PATH}"`), `${file} 必须复用共享品牌路径`)
  assert.doesNotMatch(source, /#007FFF/i, `${file} 不得残留品牌蓝`)
}

// DOM：切换 data-accent 后 <link rel="icon"> 立即换成对应强调色的 data URI
const { window } = parseHTML(
  `<html data-accent="green"><head><link rel="icon" type="image/svg+xml" href="/favicon.svg"></head><body></body></html>`,
)
Object.defineProperty(globalThis, 'document', { value: window.document, configurable: true })

assert.equal(currentAccentId(), 'green')
applyAccentFavicon()
const link = window.document.querySelector('link[rel~="icon"]') as HTMLLinkElement
assert.ok(link.getAttribute('href')?.startsWith('data:image/svg+xml'), '首屏必须换成 data URI')

window.document.documentElement.dataset.accent = 'purple'
applyAccentFavicon()
const purple = ACCENTS.find((item) => item.id === 'purple')!
assert.equal(currentAccentId(), 'purple')
assert.ok(
  link.getAttribute('href')?.includes(encodeURIComponent(purple.light.accent)),
  '切换强调色后 favicon 必须同步',
)

// 未知值回落默认绿，不抛错
window.document.documentElement.dataset.accent = 'nope'
assert.equal(currentAccentId(), DEFAULT_ACCENT)

// —— 安装逻辑：共享观察器、立即应用、跟随 data-accent、最后释放才断开 ——

const bootstrapSource = read('src/BootstrapRoot.tsx')
assert.match(
  bootstrapSource,
  /import \{ installAccentFavicon \} from '\.\/lib\/brandFavicon'/,
  'BootstrapRoot 必须安装强调色 favicon',
)
assert.match(
  bootstrapSource,
  /applyAccent\(prefs\.accent\)[\s\S]{0,200}installAccentFavicon\(\)/,
  '必须在首次 applyAccent 之后调用 installAccentFavicon',
)
const themeSource = read('src/lib/theme.ts')
assert.doesNotMatch(themeSource, /brandLogoSrc|accentFaviconHref/, 'theme.ts 不得保留已无调用方的占位/死函数')

interface FakeObserver {
  callback: MutationCallback
  disconnected: boolean
  target: unknown
}
const fakeObservers: FakeObserver[] = []
class FakeMutationObserver {
  static instances(): FakeObserver[] {
    return fakeObservers
  }
  readonly state: FakeObserver
  constructor(callback: MutationCallback) {
    this.state = { callback, disconnected: false, target: null }
    fakeObservers.push(this.state)
  }
  observe(target: unknown): void {
    this.state.target = target
  }
  disconnect(): void {
    this.state.disconnected = true
  }
}
const hadObserver = 'MutationObserver' in globalThis
const originalObserver = (globalThis as { MutationObserver?: typeof MutationObserver }).MutationObserver
Object.defineProperty(globalThis, 'MutationObserver', {
  configurable: true,
  value: FakeMutationObserver,
})

window.document.documentElement.dataset.accent = 'green'
const releaseFirst = installAccentFavicon()
const releaseSecond = installAccentFavicon()
assert.equal(fakeObservers.length, 1, '重复安装必须共享一个观察器')
assert.equal(fakeObservers[0].target, window.document.documentElement, '观察器必须监听 <html>')
assert.ok(
  window.document.querySelector('link[rel~="icon"]')?.getAttribute('href')?.includes(
    encodeURIComponent(defaultAccent.light.accent),
  ),
  '安装时必须立即应用当前强调色',
)
const orange = ACCENTS.find((item) => item.id === 'orange')!
window.document.documentElement.dataset.accent = 'orange'
fakeObservers[0].callback([], fakeObservers[0] as unknown as MutationObserver)
assert.ok(
  window.document.querySelector('link[rel~="icon"]')?.getAttribute('href')?.includes(
    encodeURIComponent(orange.light.accent),
  ),
  'data-accent 变化后标签图标必须换成对应色',
)
releaseFirst()
assert.equal(fakeObservers[0].disconnected, false, '仍有调用方持有观察器时不得断开')
releaseSecond()
assert.equal(fakeObservers[0].disconnected, true, '最后一个调用方释放后必须断开')
releaseSecond()
assert.equal(fakeObservers[0].disconnected, true, '重复释放必须幂等')

if (hadObserver) {
  Object.defineProperty(globalThis, 'MutationObserver', { configurable: true, value: originalObserver })
} else {
  delete (globalThis as { MutationObserver?: unknown }).MutationObserver
}

// —— 4. B-1 / B-3 / B-4 / B-5 同色：品牌标、分享图、favicon、Android 图标 ——

for (const accent of ACCENTS) {
  assert.ok(
    read('android/app/src/main/res/values/accent_icons.xml')
      .toLowerCase()
      .includes(`<color name="ic_launcher_background_${accent.id}">${accent.light.accent.toLowerCase()}</color>`),
    `${accent.id}: Android 桌面图标必须与 BrandLogo 的浅色 --accent 同色`,
  )
  assert.ok(
    accentFaviconSvg(accent.id).includes(accent.light.accent),
    `${accent.id}: favicon 必须与 BrandLogo 同色`,
  )
}

// —— 5. 静态品牌资产不再出现品牌蓝 ——

for (const file of ['public/favicon.svg', 'public/logo-dark.svg']) {
  assert.doesNotMatch(read(file), /#007FFF/i, `${file} 不得残留品牌蓝`)
}
assert.doesNotMatch(read('scripts/generate-web-brand-icons.mjs'), /#007FFF/i, '图标生成脚本不得写回品牌蓝')

console.log('brand accent consistency: BrandLogo / empty-state art / favicon / static assets OK')
