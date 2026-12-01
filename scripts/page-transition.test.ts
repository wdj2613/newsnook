/**
 * 页面切换动效：内核契约。
 *
 * 只做源码与纯函数检查——动效是否真的省，取决于这里锁死的三条：
 * 关键帧只碰 transform/opacity、fill-mode 不得把样式留在元素上、方向判定只能有一套。
 *
 * 用法：npx tsx scripts/page-transition.test.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { PAGE_EXIT_MS, routeTransition, routeTransitionKey, pageMotionActive } from '../src/lib/pageTransition'
import { settingsBackRoute, settingsRouteDepth, type SettingsRoute } from '../src/lib/settingsNavigation'

const read = (path: string) => readFileSync(resolve(path), 'utf8')
const css = read('src/styles/page-transition.css')

// 1. 关键帧只允许合成属性。布局/绘制属性哪怕只加一条，长列表也会整页重绘。
const keyframes = css.match(/@keyframes [\w-]+ \{(?:[^{}]|\{[^{}]*\})*\}/g) ?? []
assert.ok(keyframes.length >= 4, 'page-transition.css 必须定义进入/返回/淡入/退出四条关键帧')
for (const block of keyframes) {
  const body = block.slice(block.indexOf('{') + 1)
  for (const forbidden of ['filter', 'backdrop-filter', 'box-shadow', 'height', 'width', 'background', 'left', 'top']) {
    // 只匹配属性名，避免把 transform 里的 translate3d 误判成 top/left。
    assert.doesNotMatch(
      body,
      new RegExp(`(^|[\\s{;])${forbidden}\\s*:`, 'm'),
      `关键帧不得使用非合成属性 ${forbidden}：${block.slice(0, 40)}…`,
    )
  }
  assert.match(body, /transform|opacity/, '关键帧必须真的动起来')
}

// 2. fill-mode 只能是 backwards。both/forwards 会让包装层在结束后继续持有 transform，
//    从而成为后代 fixed 元素的包含块，并压掉边缘右滑/分类横滑的内联 transform。
assert.doesNotMatch(css, /animation:[^;]*\b(both|forwards)\b/, '页面切换不得使用 both/forwards，样式必须随动画一起脱离元素')
assert.match(css, /\[data-page-enter='forward'\]\s*\{[^}]*backwards/, '进入动画必须用 backwards 填充')

// 3. 三条抑制路径缺一不可：系统减少动效、墨水屏、运行时调试关闭。
assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\[data-page-enter\],[\s\S]*?animation: none/, '必须尊重减少动效')
assert.match(css, /html\[data-eink='1'\] \[data-page-enter\][\s\S]*?animation: none/, '墨水屏必须关闭页面切换')
assert.match(css, /html\[data-page-motion='off'\] \[data-page-enter\][\s\S]*?animation: none/, '必须保留运行时关闭动效的调试口')

// 4. 页面组件不得再自带页面级关键帧或内联页面切换动画（加载态脉冲不在此列）。
for (const file of [
  'src/screens/ReaderScreen.tsx',
  'src/components/SettingsShell.tsx',
  'src/screens/FeedScreen.tsx',
  'src/screens/MeScreen.tsx',
]) {
  const source = read(file)
  assert.doesNotMatch(source, /@keyframes/, `${file} 不得自带关键帧，页面切换统一走 page-transition.css`)
  assert.doesNotMatch(
    source,
    /style=\{\{[^}]*animation:\s*['"`](?:page-|reader-in)/,
    `${file} 不得内联页面切换动画`,
  )
  assert.doesNotMatch(
    source,
    /style=\{\{[^}]*animation:[^,}]*\bboth\b/,
    `${file} 的内联动画不得用 both 填充，否则样式会留在元素上`,
  )
}

// 5. 方向判定：深度、父级、同级三种情形都必须只有一套结论。
const chain: SettingsRoute[] = [
  { name: 'presets' },
  { name: 'categories', returnTo: 'presets' },
  { name: 'category-sources', categoryId: 'tech-media', returnTo: 'presets' },
  { name: 'categories', returnTo: 'presets' },
  { name: 'presets' },
]
assert.deepEqual(
  chain.map((route) => settingsRouteDepth(route)),
  [1, 1, 2, 1, 1],
  '一级页深度为 1，下钻页深度为 2',
)
assert.equal(settingsRouteDepth(null), 0, '没有设置页时深度为 0')

assert.equal(routeTransition(null, { name: 'about' }), 'forward', '从「我的」进任何设置页都是前进')
assert.equal(routeTransition({ name: 'about' }, null), 'back', '退出设置栈是返回')
assert.equal(routeTransition(null, null), 'none', '没有页面切换时不播动画')
assert.equal(routeTransition({ name: 'about' }, { name: 'about' }), 'none', '同一页重渲染不得重播动画')

for (let index = 1; index < chain.length; index += 1) {
  const from = chain[index - 1]
  const to = chain[index]
  // 同级之间按父子关系定方向：presets ↔ categories 互为父子。
  const expected = settingsBackRoute(to) != null &&
    routeTransitionKey(settingsBackRoute(to)!) === routeTransitionKey(from)
    ? 'forward'
    : 'back'
  assert.equal(routeTransition(from, to), expected, `${from.name} → ${to.name} 方向错误`)
  // 反向必须严格互逆，否则返回会朝前推。
  assert.equal(routeTransition(to, from), expected === 'forward' ? 'back' : 'forward', `${to.name} → ${from.name} 必须与正向互逆`)
}

// 同级下钻（about → changelog）按父子关系返回，而不是按深度。
const changelog: SettingsRoute = { name: 'changelog' }
const about: SettingsRoute = { name: 'about' }
assert.equal(routeTransition(about, changelog), 'forward', '进入更新日志是前进')
assert.deepEqual(settingsBackRoute(changelog), about, '更新日志的父页是「关于」')
assert.equal(routeTransition(changelog, about), 'back', '从更新日志返回是返回')

// 同级但非父子（about → storage，经侧栏直达）不得被判成返回。
assert.equal(routeTransition(about, { name: 'storage' }), 'forward', '同级跳转按前进处理')

// 路由键必须区分参数，否则切换分类源会被当成同一页而不重播动画。
assert.notEqual(
  routeTransitionKey({ name: 'category-sources', categoryId: 'a' }),
  routeTransitionKey({ name: 'category-sources', categoryId: 'b' }),
  '同一路由不同参数必须被视为不同页面',
)
assert.equal(routeTransitionKey(null), '', '没有路由时键为空')

// 6. 动效开关必须默认生效，且被墨水屏与调试口关闭。
const dataset: Record<string, string | undefined> = {}
const globals = globalThis as typeof globalThis & { document?: unknown; window?: unknown }
globals.document = { documentElement: { dataset } }
try {
  assert.equal(pageMotionActive(), true, '没有 matchMedia 的宿主默认播放动效，不得静默关掉动效')
  globals.window = { matchMedia: () => ({ matches: false }) }
  assert.equal(pageMotionActive(), true, '默认应播放页面切换动效')
  globals.window = { matchMedia: () => ({ matches: true }) }
  assert.equal(pageMotionActive(), false, '系统「减少动效」必须关闭动效')
  globals.window = { matchMedia: () => ({ matches: false }) }
  dataset.eink = '1'
  assert.equal(pageMotionActive(), false, '墨水屏必须关闭动效')
  delete dataset.eink
  dataset.pageMotion = 'off'
  assert.equal(pageMotionActive(), false, '调试口必须关闭动效')
} finally {
  delete globals.document
  delete globals.window
}

// 7. 阅读器退出时长必须由同一个常量与 CSS 对齐，兜底定时器才不会抢跑。
assert.equal(PAGE_EXIT_MS, 160, '退出时长必须导出供宿主复用')
assert.match(css, /--pt-exit: 160ms/, '--pt-exit 必须与 PAGE_EXIT_MS 一致')

console.log('page-transition: composited keyframes, backwards fill, three suppression paths and one direction rule OK')
