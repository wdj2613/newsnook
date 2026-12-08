/**
 * 主题与强调色契约（docs/design-system.md）：
 * 1. 5 种强调色注册表与 CSS 同步；
 * 2. 明暗 × 强调色对比度底线（文字 ≥ 4.5，图形 ≥ 3）；
 * 3. 旧 scheme 偏好迁移到 accent，customScheme 不再保留；
 * 4. 首屏脚本与 applyTheme / applyAccent 只写 data-theme / data-accent。
 *
 * 用法：npm run test:theme
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { parseHTML } from 'linkedom'

import { readAppStyles } from './helpers/readAppStyles'
import {
  ACCENTS,
  BRAND_LOGO_PATH,
  DEFAULT_ACCENT,
  THEME_SURFACE,
  applyAccent,
  applyTheme,
  brandLogo,
  isAccentId,
  nearestAccent,
  systemTheme,
  themeSurface,
  watchSystemTheme,
  type ResolvedTheme,
} from '../src/lib/theme'
import {
  DEFAULT_PREFERENCES,
  normalizePreferences,
  setAccent,
} from '../src/sources/preferences'

const RESOLVED: ResolvedTheme[] = ['light', 'dark']
const HEX = /^#[0-9a-f]{6}$/i

// —— 对比度工具（WCAG 2.x） ——

function channel(value: number): number {
  const c = value / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function luminance(hex: string): number {
  const value = hex.replace('#', '')
  const r = parseInt(value.slice(0, 2), 16)
  const g = parseInt(value.slice(2, 4), 16)
  const b = parseInt(value.slice(4, 6), 16)
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

// —— 1. 注册表 ——

assert.equal(ACCENTS.length, 5, '强调色必须恰好 5 种')
assert.deepEqual(
  ACCENTS.map((item) => item.id),
  ['green', 'blue', 'vermilion', 'purple', 'orange'],
)
assert.equal(new Set(ACCENTS.map((item) => item.id)).size, 5, '强调色 id 不得重复')
assert.ok(ACCENTS.every((item) => isAccentId(item.id)))
assert.ok(ACCENTS.every((item) => item.label), '每种强调色都要有中文名称')
assert.equal(DEFAULT_ACCENT, 'green', '默认强调色必须是绿色')

for (const item of ACCENTS) {
  for (const mode of RESOLVED) {
    const pair = item[mode]
    assert.match(pair.accent, HEX, `${item.id}/${mode} accent 应为 #rrggbb`)
    assert.match(pair.strong, HEX, `${item.id}/${mode} strong 应为 #rrggbb`)
    assert.ok(pair.accent && pair.strong)
  }
  // 需求文档只给非绿色强调色每档一个值：accent 与 strong 同值；
  // 绿色浅色保留「开关/图形 #0B9E58、实底 #08804A」两档。
  if (item.id === 'green') {
    assert.notEqual(item.light.accent, item.light.strong)
  } else {
    assert.equal(item.light.accent, item.light.strong, `${item.id} 浅色 accent 与 strong 应同值`)
  }
  assert.equal(item.dark.accent, item.dark.strong, `${item.id} 深色 accent 与 strong 应同值`)
  // 验收口径：5 色 × 明暗的实底/图形对比度 ≥ 4.5。
  // 绿色浅色的图形档是需求文档指定的 #0B9E58（3.3:1），仅用于开关/选中，不用于文字。
  const lightFloor = item.id === 'green' ? 3 : 4.5
  assert.ok(contrast(item.light.accent, '#FFFFFF') >= lightFloor, `${item.id} 浅色图形/实底对比度不足`)
  assert.ok(contrast(item.light.strong, '#FFFFFF') >= 4.5, `${item.id} 浅色主按钮文字对比度不足`)
  assert.ok(contrast(item.dark.accent, '#000000') >= 4.5, `${item.id} 深色图形/实底对比度不足`)
  assert.ok(contrast(item.dark.strong, '#000000') >= 4.5, `${item.id} 深色主按钮文字对比度不足`)
}

assert.equal(themeSurface('light'), '#FFFFFF')
assert.equal(themeSurface('dark'), '#1C1C1E')
assert.deepEqual(THEME_SURFACE, { light: '#FFFFFF', dark: '#1C1C1E' })

// —— 2. 中性色对比度 ——

const NEUTRAL = {
  light: { canvas: '#F2F1F6', raised: '#FFFFFF', sunken: '#F2F1F6', primary: '#1A1A1A', secondary: '#6E6E73' },
  dark: { canvas: '#000000', raised: '#1C1C1E', sunken: '#2C2C2E', primary: '#F2F2F2', secondary: '#A1A1A6' },
}
for (const mode of RESOLVED) {
  const n = NEUTRAL[mode]
  assert.ok(contrast(n.primary, n.canvas) >= 4.5, `${mode} 主文字在画布上对比度不足`)
  assert.ok(contrast(n.primary, n.raised) >= 4.5, `${mode} 主文字在卡片上对比度不足`)
  for (const surface of [n.canvas, n.raised, n.sunken]) {
    assert.ok(contrast(n.secondary, surface) >= 4.5, `${mode} 次级文字在 ${surface} 上不足 4.5`)
  }
}
for (const item of ACCENTS) {
  assert.ok(contrast(item.light.strong, NEUTRAL.light.raised) >= 4.5, `${item.id} 浅色 strong 在白卡上不足`)
  // 底栏 later 徽标：浅色 accent-strong 底 + accent-on 白字；深色 accent-strong 底 + accent-on 黑字
  assert.ok(
    contrast(item.light.strong, '#FFFFFF') >= 4.5,
    `${item.id} 浅色徽标/主按钮文字对比度不足`,
  )
  assert.ok(
    contrast(item.dark.strong, '#000000') >= 4.5,
    `${item.id} 深色徽标/主按钮文字对比度不足`,
  )
}

// 危险按钮：灰底（--surface-sunken）+ --danger 文字，明暗都要 ≥4.5
const DANGER = {
  light: { foreground: '#C6281C', background: NEUTRAL.light.sunken },
  dark: { foreground: '#FF6B60', background: NEUTRAL.dark.sunken },
}
for (const mode of RESOLVED) {
  assert.ok(
    contrast(DANGER[mode].foreground, DANGER[mode].background) >= 4.5,
    `${mode} danger 按钮文字对比度不足（${DANGER[mode].foreground} on ${DANGER[mode].background}）`,
  )
}
const dangerCss = readFileSync(resolve('src/styles/theme.css'), 'utf8')
assert.ok(dangerCss.includes('--danger: #c6281c'), '浅色 danger 必须使用达标红 #C6281C')
assert.ok(dangerCss.includes('--danger: #ff6b60'), '深色 danger 保持 #FF6B60')

// 底栏：当前项图标走 accent，文字走主文字色；later 徽标用 accent-strong + accent-on
const tabBar = readFileSync(resolve('src/components/TabBar.tsx'), 'utf8')
assert.match(tabBar, /bg-accent-strong/, '底栏 later 徽标底色必须是 accent-strong')
assert.match(tabBar, /text-accent-on/, '底栏徽标文字必须用 accent-on（浅色白/深色黑）')
assert.doesNotMatch(tabBar, /font-normal text-accent/, '底栏选中文字不得再用 accent 文字色')

// —— 3. 偏好迁移 ——

assert.equal(DEFAULT_PREFERENCES.accent, 'green')
assert.equal(normalizePreferences({}).accent, 'green')
assert.equal(normalizePreferences(null).accent, 'green')
assert.equal(normalizePreferences({ accent: 'blue' }).accent, 'blue')
assert.equal(normalizePreferences({ accent: 'nope' }).accent, 'green', '未知强调色应回落绿色')
assert.equal(normalizePreferences({ accent: 42 }).accent, 'green', '非字符串强调色应回落绿色')

// G-4：旧 scheme 七值映射
for (const [scheme, accent] of [
  ['ink', 'vermilion'],
  ['pearl', 'blue'],
  ['dusk', 'purple'],
  ['amber', 'orange'],
  ['celadon', 'green'],
  ['buer', 'green'],
  ['custom', 'green'],
] as const) {
  assert.equal(normalizePreferences({ scheme }).accent, accent, `旧方案 ${scheme} 应迁移为 ${accent}`)
}
assert.equal(normalizePreferences({ scheme: 'forest' }).accent, 'green', '未知旧方案应回落绿色')

// custom 方案：按旧 customScheme 的强调色取最近的 5 色之一
for (const [hex, accent] of [
  ['#1856F3', 'blue'],
  ['#8D314D', 'vermilion'],
  ['#7E3BA8', 'purple'],
  ['#9D5815', 'orange'],
  ['#0B9E58', 'green'],
  ['#08804A', 'green'],
] as const) {
  assert.equal(nearestAccent(hex), accent, `最近色映射错误：${hex}`)
  assert.equal(
    normalizePreferences({ scheme: 'custom', customScheme: { light: { accent: hex } } }).accent,
    accent,
    `旧 customScheme ${hex} 应迁移为 ${accent}`,
  )
  assert.equal(
    normalizePreferences({ scheme: 'custom', customScheme: { dark: { accent: hex } } }).accent,
    accent,
    `旧 customScheme 深色档 ${hex} 也应迁移`,
  )
}
assert.equal(nearestAccent('#zzzzzz'), undefined, '非法 hex 应返回 undefined')
assert.equal(normalizePreferences({ scheme: 'custom' }).accent, 'green', 'custom 缺配色应回落绿色')
assert.equal(normalizePreferences({ scheme: 'custom', customScheme: { light: { accent: '#zzzzzz' } } }).accent, 'green', '脏自定义强调色应回落绿色')

// 新字段优先于旧字段；旧 customScheme 不再保留
const migrated = normalizePreferences({ scheme: 'ink', accent: 'orange', customScheme: { light: { ink: '#000000' } } })
assert.equal(migrated.accent, 'orange')
assert.ok(!('scheme' in migrated), '归一化结果不得再保留 scheme')
assert.ok(!('customScheme' in migrated), '归一化结果不得再保留 customScheme')

const blue = setAccent(DEFAULT_PREFERENCES, 'blue')
assert.equal(blue.accent, 'blue')
assert.equal(blue.theme, DEFAULT_PREFERENCES.theme, '强调色与明暗正交')
assert.equal(setAccent(blue, 'blue'), blue, '重复设置同一强调色应幂等')
assert.equal(setAccent(blue, 'green').accent, 'green')
assert.equal(normalizePreferences(JSON.parse(JSON.stringify(blue))).accent, 'blue', '强调色应随偏好持久化往返')

// —— 4. CSS：5 个 [data-accent] 块、无旧令牌 ——

const css = readAppStyles()
assert.ok(!css.includes('data-scheme'), '样式不得再出现 data-scheme')
assert.ok(!css.includes('--tone-'), '样式不得再出现 --tone-*')
assert.ok(!css.includes('cinnabar'), '样式不得再出现 cinnabar')

for (const id of ACCENTS.map((item) => item.id)) {
  assert.ok(css.includes(`[data-accent='${id}']`), `样式缺少强调色块 ${id}`)
  assert.ok(css.includes(`[data-accent='${id}'][data-theme='dark']`), `样式缺少 ${id} 深色块`)
  for (const token of ['--accent:', '--accent-rgb:', '--accent-strong:', '--accent-on:']) {
    const blockStart = css.indexOf(`[data-accent='${id}'][data-theme='light']`)
    assert.ok(blockStart >= 0, `样式缺少 ${id} 浅色块`)
    const block = css.slice(blockStart, css.indexOf('\n}', blockStart))
    assert.ok(block.includes(token), `${id} 浅色块缺少 ${token}`)
  }
  const item = ACCENTS.find((accent) => accent.id === id)!
  const blockStart = css.indexOf(`[data-accent='${id}'][data-theme='light']`)
  const lightBlock = css.slice(blockStart, css.indexOf('\n}', blockStart))
  assert.match(lightBlock, new RegExp(`--accent:\\s*${item.light.accent.toLowerCase()}`), `${id} 浅色 --accent 必须取需求浅色列`)
  assert.match(lightBlock, new RegExp(`--accent-strong:\\s*${item.light.strong.toLowerCase()}`), `${id} 浅色 --accent-strong 必须取需求浅色列`)
}
for (const item of ACCENTS) {
  assert.ok(css.toLowerCase().includes(item.light.accent.toLowerCase()), `CSS 与注册表不同步：${item.light.accent}`)
  assert.ok(css.toLowerCase().includes(item.light.strong.toLowerCase()), `CSS 与注册表不同步：${item.light.strong}`)
  assert.ok(css.toLowerCase().includes(item.dark.accent.toLowerCase()), `CSS 与注册表不同步：${item.dark.accent}`)
}

// 中性色直接写在根节点，墨色值必须与文档一致
for (const value of ['#F2F1F6', '#FFFFFF', '#000000', '#1C1C1E', '#2C2C2E', '#6E6E73', '#A1A1A6', '#C6281C', '#FF6B60']) {
  assert.ok(css.toLowerCase().includes(value.toLowerCase()), `theme.css 缺少中性色 ${value}`)
}

// 品牌标志统一用强调色
const logo = brandLogo()
assert.equal(logo.path, BRAND_LOGO_PATH)
assert.equal(logo.fill, 'var(--accent)')

// —— 5. DOM：只写 data-theme / data-accent ——

const { document: testDocument } = parseHTML(
  '<html data-theme="light" data-accent="green"><head><meta name="theme-color" content="#000000"></head><body></body></html>',
)
Object.defineProperty(globalThis, 'document', { value: testDocument, configurable: true })

applyAccent('blue')
assert.equal(document.documentElement.dataset.accent, 'blue')
assert.equal(document.documentElement.dataset.scheme, undefined, '不得再写 data-scheme')
applyAccent('blue')

const dark = applyTheme('dark')
assert.equal(dark, 'dark')
assert.equal(document.documentElement.dataset.theme, 'dark')
assert.equal(
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.getAttribute('content'),
  '#1C1C1E',
  '深色状态栏/标题栏应使用卡片色',
)

const light = applyTheme('light')
assert.equal(light, 'light')
assert.equal(
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.getAttribute('content'),
  '#FFFFFF',
  '浅色状态栏/标题栏应为白色',
)

// —— 6. 首屏防闪脚本 ——

const html = readFileSync(resolve('index.html'), 'utf8')
assert.ok(html.includes("document.documentElement.dataset.accent"), '首屏脚本必须写 data-accent')
assert.ok(!html.includes('data-scheme'), '首屏脚本不得再写 data-scheme')
assert.ok(html.includes("var LEGACY = { ink: 'vermilion', pearl: 'blue', dusk: 'purple', amber: 'orange' }"), '首屏脚本必须迁移旧方案')
for (const id of ACCENTS.map((item) => item.id)) {
  assert.ok(html.includes(`${id}: 1`), `首屏强调色白名单缺少 ${id}`)
}

// 首屏脚本行为：在真实执行上下文中模拟旧 localStorage / 系统主题 / 私有浏览器
const bootScript = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1]
assert.ok(bootScript, 'index.html 缺少首屏内联脚本')
assert.ok(!bootScript!.includes('data-scheme'), '首屏脚本不得再写 data-scheme')

interface BootResult {
  theme?: string
  accent?: string
  scheme?: string
  boot?: string
}

function runBoot(
  saved: unknown,
  options: { systemDark?: boolean; hash?: string; nativeTheme?: string } = {},
): BootResult {
  const dataset: Record<string, string> = {}
  const sandbox: Record<string, unknown> = {
    console: { info() {}, warn() {}, error() {} },
    performance: { now: () => 0 },
    navigator: { userAgent: 'Mozilla/5.0 Chrome/120.0.0.0' },
    document: { documentElement: { dataset, innerHTML: '', title: '' } },
    localStorage: {
      getItem: (key: string) => (key === 'newsnook:preferences' && saved != null ? JSON.stringify(saved) : null),
    },
    window: {
      location: { hash: options.hash ?? '' },
      matchMedia: () => ({ matches: options.systemDark === true }),
      NewsNookNative: options.nativeTheme ? { getSystemTheme: () => options.nativeTheme } : undefined,
    },
  }
  sandbox.globalThis = sandbox
  runInNewContext(bootScript!, sandbox)
  return dataset
}

assert.deepEqual(runBoot({ theme: 'dark', accent: 'orange' }), { boot: 'splash', theme: 'dark', accent: 'orange' })
assert.deepEqual(runBoot({ theme: 'light', scheme: 'pearl' }), { boot: 'splash', theme: 'light', accent: 'blue' })
assert.equal(runBoot({ scheme: 'ink' }).accent, 'vermilion', '旧墨问应在首屏映射为朱红')
assert.equal(runBoot({ scheme: 'dusk' }).accent, 'purple')
assert.equal(runBoot({ scheme: 'amber' }).accent, 'orange')
assert.equal(runBoot({ scheme: 'celadon' }).accent, 'green')
assert.equal(runBoot({ scheme: 'buer' }).accent, 'green')
assert.equal(runBoot({ accent: 'nope' }).accent, 'green', '非法 accent 应兜底绿色')
assert.equal(runBoot({}).accent, 'green')
for (const [hex, accent] of [
  ['#1856F3', 'blue'],
  ['#8D314D', 'vermilion'],
  ['#7E3BA8', 'purple'],
  ['#9D5815', 'orange'],
  ['#0B9E58', 'green'],
] as const) {
  assert.equal(
    runBoot({ scheme: 'custom', customScheme: { light: { accent: hex } } }).accent,
    accent,
    `首屏旧自定义配色 ${hex} 应迁移为 ${accent}`,
  )
}
assert.equal(runBoot({ scheme: 'custom', customScheme: { dark: { accent: '#B97AE6' } } }).accent, 'purple')
assert.equal(runBoot({ scheme: 'custom' }).accent, 'green')
assert.equal(runBoot({}, { systemDark: true }).theme, 'dark', '跟随系统时首屏应解析系统深色')
assert.equal(runBoot({}, { systemDark: false }).theme, 'light')
assert.deepEqual(runBoot({}, { hash: '#private-browser' }), { boot: 'splash', theme: 'dark', accent: 'green' })
for (const result of [runBoot({}), runBoot({ scheme: 'pearl' }), runBoot({}, { hash: '#private-browser' })]) {
  assert.equal(result.scheme, undefined, '首屏脚本不得写 data-scheme')
}

// 首屏优先用 Android 原生 uiMode：WebView 的 prefers-color-scheme 要 76+，老内核/漏事件时会错。
assert.equal(runBoot({}, { systemDark: false, nativeTheme: 'dark' }).theme, 'dark', '首屏应优先使用原生系统明暗')
assert.equal(runBoot({}, { systemDark: true, nativeTheme: 'light' }).theme, 'light')
assert.equal(runBoot({ theme: 'dark' }, { systemDark: false, nativeTheme: 'light' }).theme, 'dark', '显式深色不受系统影响')
assert.equal(runBoot({ theme: 'light' }, { systemDark: true, nativeTheme: 'dark' }).theme, 'light')
assert.ok(bootScript!.includes('getSystemTheme'), '首屏脚本必须读取原生 getSystemTheme()')

// —— 7. 系统明暗：Android 原生桥优先，并响应原生派发的事件 ——

interface NativeBridgeWindow extends EventTarget {
  matchMedia: (query: string) => {
    matches: boolean
    addEventListener: () => void
    removeEventListener: () => void
  }
  NewsNookNative?: { getSystemTheme?: () => string }
}

const mediaQueries: string[] = []
const nativeWindow = new EventTarget() as unknown as NativeBridgeWindow
let nativeScheme = 'dark'
nativeWindow.matchMedia = (query: string) => {
  mediaQueries.push(query)
  return { matches: false, addEventListener: () => {}, removeEventListener: () => {} }
}
nativeWindow.NewsNookNative = { getSystemTheme: () => nativeScheme }
Object.defineProperty(globalThis, 'window', { value: nativeWindow, configurable: true })

const nativeDocument = new EventTarget() as unknown as EventTarget & { visibilityState: string }
nativeDocument.visibilityState = 'visible'
Object.defineProperty(globalThis, 'document', { value: nativeDocument, configurable: true })

assert.equal(systemTheme(), 'dark', 'Android 上应以原生 getSystemTheme() 为准')
nativeScheme = 'light'
assert.equal(systemTheme(), 'light', '原生值变化后解析应立刻跟随')
nativeScheme = 'dark'

let systemChanges = 0
const stopWatching = watchSystemTheme(() => {
  systemChanges += 1
})
assert.ok(mediaQueries.length > 0, 'Web 端仍保留 prefers-color-scheme 订阅')

nativeScheme = 'light'
nativeWindow.dispatchEvent(new Event('newsnook:system-theme'))
assert.equal(systemChanges, 1, '原生系统主题事件应触发重新解析')
assert.equal(systemTheme(), 'light', '事件后应解析出新的系统明暗')

nativeDocument.dispatchEvent(new Event('visibilitychange'))
assert.equal(systemChanges, 2, '页面回到可见时应补一次同步')
nativeDocument.visibilityState = 'hidden'
nativeDocument.dispatchEvent(new Event('visibilitychange'))
assert.equal(systemChanges, 2, '页面隐藏时不重复同步')

stopWatching()
nativeScheme = 'dark'
nativeWindow.dispatchEvent(new Event('newsnook:system-theme'))
assert.equal(systemChanges, 2, '取消订阅后不再响应原生事件')

// 原生侧契约：桥方法、事件名与 lifecycle 补同步都必须存在（无设备时靠源码门禁兜底）。
const mainActivity = readFileSync(
  resolve('android/app/src/main/java/com/yousuo/newsnook/MainActivity.java'),
  'utf8',
)
assert.match(mainActivity, /public String getSystemTheme\(\)/, 'MainActivity 必须向网页暴露系统明暗')
assert.match(mainActivity, /newsnook:system-theme/, 'MainActivity 必须在系统明暗变化时通知网页')
assert.match(mainActivity, /publishSystemThemeToWeb\(\)/, 'MainActivity 必须补同步系统明暗')
assert.match(
  mainActivity,
  /onResume\(\)[\s\S]*?publishSystemThemeToWeb\(\)[\s\S]*?\n    \}/,
  'onResume 必须补同步系统明暗（覆盖后台切换后返回）',
)

console.log('theme: 5 色注册表、明暗对比度、旧方案迁移、首屏防闪与原生系统明暗同步 OK')
