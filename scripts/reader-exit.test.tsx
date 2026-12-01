/**
 * 阅读器退出：状态机真值表 + 源码接线契约。
 *
 * 退出动效有四条路径（动画结束、系统返回、右滑已提交、关闭动效），
 * 前景是「只导航一次、绝不停在中途」。这里把判定表穷举一遍，
 * 再锁住 App 必须走这张表，而不是各自内联一套 if。
 *
 * 用法：node --import tsx scripts/reader-exit.test.tsx
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { readerCloseAction, type ReaderCloseState } from '../src/lib/readerClose'
import { pageMotionActive } from '../src/lib/pageTransition'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const app = read('src/App.tsx')
const reader = read('src/screens/ReaderScreen.tsx')

const state = (patch: Partial<ReaderCloseState> = {}): ReaderCloseState => ({
  finalized: false,
  closing: false,
  motionActive: true,
  ...patch,
})

// 1. 正常关闭：有动效时先播动画。
assert.equal(readerCloseAction(state()), 'animate', '普通关闭应当播放退出动效')
assert.equal(
  readerCloseAction(state(), { animate: true }),
  'animate',
  '显式要求动效时同样先播动画',
)

// 2. 手势返回：已经滑出并置为 hidden，不能再播一次（否则页面先回位再消失）。
assert.equal(
  readerCloseAction(state(), { animate: false }),
  'finalize',
  '边缘右滑提交后必须同步收尾',
)
assert.equal(
  readerCloseAction(state({ closing: true }), { animate: false }),
  'finalize',
  '右滑发生在退出途中也必须直接收尾',
)

// 3. 关闭动效：没有 animationend 可等，必须同步收尾而不是靠兜底定时器。
assert.equal(
  readerCloseAction(state({ motionActive: false })),
  'finalize',
  '系统减少动效/墨水屏必须同步收尾',
)

// 4. 退出途中再次返回：立即收尾，不排第二次动画。
assert.equal(
  readerCloseAction(state({ closing: true })),
  'finalize',
  '退出动画途中再次返回必须立即收尾',
)

// 5. 已经收尾：不能再卸载一次（否则会把新打开的文章一起关掉）。
assert.equal(
  readerCloseAction(state({ finalized: true })),
  'ignore',
  '重复返回不得重复导航',
)
assert.equal(
  readerCloseAction(state({ finalized: true, closing: true, motionActive: false })),
  'ignore',
  '收尾是终态，任何条件都不能让它再跑一次',
)

// 6. 动画结束/兜底超时也要幂等：收尾闸门必须比卸载动作先落下。
const finalize = app.slice(
  app.indexOf('const finalizeReaderClose = useCallback'),
  app.indexOf('/**\n   * 关闭阅读器。'),
)
assert.match(finalize, /if \(readerFinalizedRef\.current\) return/, '收尾必须先看闸门')
assert.ok(
  finalize.indexOf('readerFinalizedRef.current = true') < finalize.indexOf('setReading(null)'),
  '闸门必须在卸载之前落下，否则二次调用会漏过去',
)
assert.match(finalize, /readerEntranceSeq\.current \+= 1/, '收尾必须让在途的进入序列作废')
assert.match(finalize, /recoverAppScrollAfterNavigation\(\)/, '卸载后必须恢复滚动与合成层残留')

// 7. App 必须走共享判定表，不得各自内联 if。
assert.match(app, /const action = readerCloseAction\(/, 'App 必须使用共享的退出判定')
assert.match(app, /if \(action === 'finalize'\)/, '必须处理同步收尾分支')
assert.match(app, /if \(action === 'ignore'\) return/, '必须处理重复返回分支')

// 8. 重开文章必须重置收尾闸门，否则第二次打开的文章永远关不掉。
const openArticle = app.slice(
  app.indexOf('const openArticle = useCallback'),
  app.indexOf('const toggleSource = useCallback'),
)
assert.match(openArticle, /readerFinalizedRef\.current = false/, '打开新文章必须重置收尾闸门')
assert.match(openArticle, /readerClosingRef\.current = false/, '打开新文章必须作废在途的退出动效')

// 9. 手势层不得再直接调用 onClose。
assert.match(
  reader,
  /onBack: \(\) => onClose\(\{ animate: false \}\)/,
  '边缘右滑提交后必须跳过退出动效',
)
assert.doesNotMatch(reader, /onBack: onClose\b/, '右滑不得直接调用 onClose')
// 直接当点击处理器传入会把 MouseEvent 当成 options 对象。
assert.doesNotMatch(reader, /onClick=\{onClose\}/, 'onClick 必须包一层，否则事件对象会被当成配置')
assert.doesNotMatch(reader, /onBackToList=\{onClose\}/, 'onBackToList 必须包一层，同上')

// 10. 退出途中切到后台必须立即收尾，否则 WebView 挂起后页面会冻在半透明状态。
assert.match(app, /window\.addEventListener\('pagehide', settle\)/, '必须监听 pagehide 兜底收尾')
assert.match(
  app,
  /document\.visibilityState === 'hidden'[\s\S]{0,80}settle\(\)/,
  'visible→hidden 时必须立即收尾',
)

// 11. 进入与退出共用同一个包装层：轻壳换真页不得重播。
assert.match(
  app,
  /<PageTransitionSurface\s+key=\{`reader:\$\{reading\.id\}`\}/,
  '阅读器包装层必须按文章 id 挂载',
)
assert.match(app, /leaving=\{readerClosing\}/, '包装层必须接收退出状态')
assert.match(app, /onLeaveEnd=\{handleReaderLeaveEnd\}/, '退出动效结束必须回到 App 收尾')
assert.match(
  app,
  /readerShellOnly \? \(\s*<ReaderEntranceShell/,
  '标题轻壳必须和真页在同一个包装层内，避免两次进入动效',
)

// 12. 页面级关键帧已经离开阅读器。
assert.doesNotMatch(reader, /@keyframes reader-in/, '阅读器不得再自带 reader-in 关键帧')
assert.doesNotMatch(reader, /animation: reduced \? undefined : 'reader-in/, '阅读器不得再内联进入动效')

// 13. 动效开关本身：默认播放，墨水屏/减少动效/调试关闭时同步。
const dataset: Record<string, string | undefined> = {}
const globals = globalThis as typeof globalThis & { document?: unknown; window?: unknown }
globals.document = { documentElement: { dataset } }
try {
  globals.window = { matchMedia: () => ({ matches: false }) }
  assert.equal(pageMotionActive(), true, '默认必须播放退出动效')
  globals.window = { matchMedia: () => ({ matches: true }) }
  assert.equal(pageMotionActive(), false, '系统「减少动效」必须让退出同步完成')
  globals.window = { matchMedia: () => ({ matches: false }) }
  dataset.eink = '1'
  assert.equal(pageMotionActive(), false, '墨水屏必须让退出同步完成')
  delete dataset.eink
  dataset.pageMotion = 'off'
  assert.equal(pageMotionActive(), false, '调试关闭必须让退出同步完成')
} finally {
  delete globals.document
  delete globals.window
}

console.log('reader-exit: single navigation, sync path for reduced motion/eink, swipe skip and pagehide settle OK')
