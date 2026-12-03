/**
 * 阅读页「更多操作」锚定几何 + 键盘导航回归测试。
 *
 * 锁定三件事：
 * 1. 定位契约：卡片挂在 body 上按视口定位，宽度 = min(280, 视口宽 - 24)，右边缘与三点按钮
 *    右边缘对齐，永远从按钮下方展开，任何宽度都不溢出视口。
 * 2. 方向键契约：ArrowDown/ArrowUp 循环、Home/End 跳首尾，并且**覆盖全部 menuitem\* 子角色**
 *    （menuitem / menuitemradio / menuitemcheckbox）——朗读行曾因选择器漏掉 menuitemcheckbox
 *    而无法用方向键到达，夹具里特意放了朗读项来拦这类回归。
 * 3. 跳过必须可见：注入失败在 CI / 非交互环境直接 assert.fail，只有本地交互式运行才允许跳过，
 *    且跳过时打印机器可读的 `skipped=true`，不让「跳过」被当成通过。
 *
 * linkedom 没有真实排版引擎，`getBoundingClientRect()` 恒返回全零、`innerWidth`/`innerHeight`
 * 也不存在，所以这里显式注入视口尺寸与触发按钮的矩形。
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import React, { act } from 'react'
import { parseHTML } from 'linkedom'

const MENU_WIDTH_PX = 280
const VIEWPORT_EDGE_PX = 12
/** 方向键选择器必须与组件同源：前缀匹配覆盖 menuitem / menuitemradio / menuitemcheckbox。 */
const NAV_ITEM_SELECTOR = '[role^="menuitem"]'

/**
 * 只有「本地交互式」运行才允许在注入失败时跳过；CI（process.env.CI）与非 TTY（例如各种
 * 无头 runner、npm script）一律硬失败，避免换 DOM 实现后静默变绿灯。
 */
const ALLOW_SKIP = !process.env.CI && Boolean(process.stdin.isTTY)

function skipOrFail(message: string) {
  if (!ALLOW_SKIP) {
    assert.fail(`${message}（CI/非交互环境不允许跳过，请修正注入方式而不是放宽断言）`)
  }
  console.log(`reader-more-menu-anchor: skipped=true reason="${message}"`)
}

const { window } = parseHTML('<html><body></body></html>')

const requestFrame = (callback: FrameRequestCallback) => {
  callback(0)
  return 0
}
Object.assign(window, {
  requestAnimationFrame: requestFrame,
  cancelAnimationFrame: () => {},
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
})
Object.assign(globalThis, {
  window,
  document: window.document,
  Node: window.Node,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  React,
  IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: requestFrame,
  cancelAnimationFrame: () => {},
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
})

const { ReaderMoreMenu } = await import('../src/components/ReaderMoreMenu')
const { createRoot } = await import('react-dom/client')

/** 注入视口尺寸；环境不支持时返回 false，由调用方交给 skipOrFail 决定跳过还是硬失败。 */
function setViewport(width: number, height: number): boolean {
  try {
    Object.defineProperty(window, 'innerWidth', { value: width, configurable: true, writable: true })
    Object.defineProperty(window, 'innerHeight', { value: height, configurable: true, writable: true })
    return window.innerWidth === width && window.innerHeight === height
  } catch {
    return false
  }
}

/** 让一个元素报告指定矩形；linkedom 的默认实现恒为零，必须显式覆盖。 */
function stubRect(
  element: Element,
  rect: { left: number; top: number; right: number; bottom: number },
): boolean {
  try {
    Object.defineProperty(element, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        ...rect,
        x: rect.left,
        y: rect.top,
        width: rect.right - rect.left,
        height: rect.bottom - rect.top,
        toJSON: () => rect,
      }),
    })
    return element.getBoundingClientRect().width === rect.right - rect.left
  } catch {
    return false
  }
}

interface TriggerRect {
  left: number
  top: number
  right: number
  bottom: number
}

interface RenderOptions {
  /** 模拟 ReaderScreen 接到菜单末尾的速读 / 朗读行（一条 menuitem、一条 menuitemcheckbox）。 */
  withReaderExtras?: boolean
  /** false 时「导出 Markdown」是 disabled：用来验证方向键跳过禁用项。 */
  canExportMarkdown?: boolean
}

/**
 * 渲染一次菜单。矩形必须在 render 之前注入：定位发生在 useLayoutEffect 里，
 * 挂载后再补矩形就赶不上了（那正是测试 DOM 里卡片停在 visibility:hidden 的原因）。
 */
async function renderMenu(rect: TriggerRect, options: RenderOptions = {}) {
  const { withReaderExtras = false, canExportMarkdown = true } = options
  const trigger = window.document.createElement('button')
  window.document.body.appendChild(trigger)
  const rectStubbed = stubRect(trigger, rect)
  const anchorRef: React.RefObject<HTMLElement | null> = { current: trigger }
  const container = window.document.createElement('div')
  window.document.body.appendChild(container)
  const root = createRoot(container)

  const extraActions = withReaderExtras
    ? React.createElement(
        React.Fragment,
        null,
        React.createElement('button', { type: 'button', role: 'menuitem', key: 'speed-read' }, '速读'),
        React.createElement(
          'button',
          { type: 'button', role: 'menuitemcheckbox', 'aria-checked': false, key: 'read-aloud' },
          '朗读',
        ),
      )
    : undefined

  await act(async () => {
    root.render(
      React.createElement(ReaderMoreMenu, {
        open: true,
        anchorRef,
        hasOriginUrl: true,
        canExportMarkdown,
        exportingMarkdown: false,
        translation: { ready: true, state: 'idle', mode: 'compare' },
        canComment: true,
        commentCount: 3,
        extraActions,
        onClose() {},
        onShare() {},
        onCopyLink() {},
        onExportMarkdown() {},
        onOpenOriginal() {},
        onReextract() {},
        onTranslation() {},
        onComments() {},
        onSelectTranslationMode() {},
      }),
    )
  })

  const card = window.document.querySelector('[role="menu"]') as HTMLElement | null
  assert.ok(card, '开启后必须渲染 role="menu" 的卡片（测试夹具本身不依赖视口）')

  const cleanup = () => {
    act(() => root.unmount())
    trigger.remove()
    container.remove()
  }

  return { card, trigger, rectStubbed, cleanup }
}

const DEFAULT_RECT: TriggerRect = { left: 333, top: 13, right: 377, bottom: 57 }

// ── 静态约束：与视口无关的结构契约，任何 DOM 实现都应成立 ───────────────────────
{
  const { card, cleanup } = await renderMenu(DEFAULT_RECT)
  assert.ok(card.classList.contains('titlebar-more-menu'), '卡片必须复用共享 .titlebar-more-menu')
  assert.equal(card.getAttribute('aria-label'), '更多操作')

  // 菜单里不允许出现「无 role 的裸 button」：容器是 role="menu"，子项必须是 menuitem*。
  const bare = Array.from(card.querySelectorAll('button')).filter(
    (button) => !(button.getAttribute('role') ?? '').startsWith('menuitem'),
  )
  assert.deepEqual(
    bare.map((button) => button.textContent?.trim()),
    [],
    'role="menu" 内不得直接塞没有 menuitem* role 的 button',
  )
  const items = Array.from(card.querySelectorAll(NAV_ITEM_SELECTOR))
  assert.ok(items.length >= 8, `菜单项应覆盖全部动作，实际 ${items.length} 项`)
  cleanup()
}

// ── 几何契约：需要注入视口与按钮矩形 ──────────────────────────────────────────
for (const viewportWidth of [430, 390, 320, 300]) {
  const viewportHeight = 844
  const triggerRight = viewportWidth - 13
  const triggerBottom = 57
  const rect: TriggerRect = {
    left: triggerRight - 44,
    top: triggerBottom - 44,
    right: triggerRight,
    bottom: triggerBottom,
  }

  const viewportInjected = setViewport(viewportWidth, viewportHeight)
  const { card, rectStubbed, cleanup } = await renderMenu(rect)

  if (!viewportInjected || !rectStubbed) {
    skipOrFail(`无法注入 ${viewportWidth}px 的视口/按钮矩形，几何断言无法执行`)
    cleanup()
    continue
  }

  const style = card.style
  const left = Number.parseFloat(style.left)
  const top = Number.parseFloat(style.top)
  const width = Number.parseFloat(style.width)
  const maxHeight = Number.parseFloat(style.maxHeight)
  const expectedWidth = Math.min(MENU_WIDTH_PX, viewportWidth - VIEWPORT_EDGE_PX * 2)

  assert.equal(style.visibility, 'visible', `${viewportWidth}px：定位完成后卡片必须可见`)
  assert.ok(
    Math.abs(width - expectedWidth) < 0.5,
    `${viewportWidth}px：宽度应为 min(280, 视口-24)=${expectedWidth}，实际 ${style.width}`,
  )
  assert.ok(
    Math.abs(left + width - triggerRight) <= 1,
    `${viewportWidth}px：右边缘应贴合按钮右边缘 ${triggerRight}，实际 ${left + width}`,
  )
  assert.ok(
    top >= triggerBottom,
    `${viewportWidth}px：菜单必须从按钮下方展开（top=${top}，按钮 bottom=${triggerBottom}）`,
  )
  assert.ok(left >= 0, `${viewportWidth}px：left 不得为负（${left}）`)
  assert.ok(
    left + width <= viewportWidth,
    `${viewportWidth}px：右边缘不得溢出视口（${left + width} > ${viewportWidth}）`,
  )
  assert.ok(maxHeight > 0, `${viewportWidth}px：必须给出卡片内部滚动的高度上限`)
  assert.ok(
    top + maxHeight <= viewportHeight - VIEWPORT_EDGE_PX + 0.5,
    `${viewportWidth}px：卡片必须完整落在视口内（${top}+${maxHeight} > ${viewportHeight}）`,
  )
  cleanup()
}

// ── 键盘方向键：ArrowUp/ArrowDown 循环、Home/End 跳首尾、跳过 disabled ──────────
// linkedom 的 focus() 不更新 document.activeElement，但会真的调用 focus；
// 因此这里拦截 focus 记录目标，并自建 activeElement 还原键盘移动轨迹。
const focusedHolder: { current: HTMLElement | null } = { current: null }
const proto = window.HTMLElement.prototype as unknown as { focus?: (...args: unknown[]) => void }
const originalFocus = proto.focus
proto.focus = function focusPatched(this: HTMLElement, ...args: unknown[]) {
  focusedHolder.current = this
  originalFocus?.apply(this, args)
}
try {
  Object.defineProperty(window.document, 'activeElement', {
    configurable: true,
    get: () => focusedHolder.current,
  })
} catch {
  skipOrFail('该 DOM 环境不支持覆盖 document.activeElement，键盘断言无法执行')
}

const focusLabel = () => (focusedHolder.current?.textContent ?? '').trim()

function press(card: HTMLElement, key: string) {
  // linkedom 没有 KeyboardEvent 构造器：用 Event + 赋值 key 还原 React 合成事件。
  const event = new window.Event('keydown', { bubbles: true, cancelable: true })
  Object.assign(event, { key })
  card.dispatchEvent(event)
  return event
}

{
  // 夹具带速读（menuitem）与朗读（menuitemcheckbox），导出项置为 disabled。
  const { card, cleanup } = await renderMenu(DEFAULT_RECT, {
    withReaderExtras: true,
    canExportMarkdown: false,
  })

  // 用完整选择器独立枚举期望顺序，不复用组件里的那一份。
  const all = Array.from(card.querySelectorAll<HTMLButtonElement>(NAV_ITEM_SELECTOR))
  const expected = all.filter((item) => !item.disabled).map((item) => (item.textContent ?? '').trim())
  const disabled = all.filter((item) => item.disabled).map((item) => (item.textContent ?? '').trim())

  assert.ok(expected.includes('速读'), `方向键链路必须包含速读行，实际：${expected.join(' / ')}`)
  assert.ok(
    expected.includes('朗读'),
    `方向键链路必须包含朗读行（menuitemcheckbox），实际：${expected.join(' / ')}`,
  )
  assert.deepEqual(disabled, ['导出 Markdown'], '夹具里应恰有一个被禁用、需被跳过的菜单项')
  assert.equal(
    expected.at(-1),
    '朗读',
    `末项应是朗读（menuitemcheckbox），实际 ${expected.at(-1)}；可导航 ${expected.length}/${all.length}`,
  )

  assert.equal(focusLabel(), expected[0], '打开菜单后焦点应落在首项')

  const arrowDown = press(card, 'ArrowDown')
  assert.equal(arrowDown.defaultPrevented, true, '方向键必须被菜单接管（preventDefault）')
  assert.equal(focusLabel(), expected[1], 'ArrowDown 移到下一项')

  press(card, 'ArrowUp')
  assert.equal(focusLabel(), expected[0], 'ArrowUp 回到上一项')

  press(card, 'End')
  assert.equal(focusLabel(), '朗读', 'End 必须落在「朗读」（menuitemcheckbox 也要在方向键链路里）')

  press(card, 'ArrowDown')
  assert.equal(focusLabel(), expected[0], '朗读上按 ArrowDown 应循环回首项')

  press(card, 'ArrowUp')
  assert.equal(focusLabel(), '朗读', '首项按 ArrowUp 应循环到末项「朗读」')

  press(card, 'Home')
  assert.equal(focusLabel(), expected[0], 'Home 跳到首项')

  // 逐项走一遍，确认每个可用项都能到达，且从不落到 disabled 的「导出 Markdown」上。
  const visited: string[] = [focusLabel()]
  for (let step = 0; step < expected.length; step++) {
    press(card, 'ArrowDown')
    visited.push(focusLabel())
  }
  assert.deepEqual(
    visited,
    [...expected, expected[0]],
    'ArrowDown 应逐项经过全部可用项后回到首项',
  )
  assert.ok(!visited.includes('导出 Markdown'), '方向键不得停在 disabled 的导出项上')

  // 焦点在卡片本身（还没落到任何项）时按 ArrowUp：有意落末项，与 ContextActionMenu 的
  // 取模算式（落倒数第二）不同；这条断言把该语义固定下来。
  focusedHolder.current = card
  press(card, 'ArrowUp')
  assert.equal(focusLabel(), '朗读', '焦点在卡片上按 ArrowUp 应落到末项「朗读」')

  const plainKey = press(card, 'a')
  assert.equal(plainKey.defaultPrevented, false, '非导航键不应被菜单吞掉')

  console.log(
    `reader-more-menu-anchor: 方向键可导航 ${expected.length}/${all.length}` +
      `（跳过 disabled：${disabled.join(' / ')}）`,
  )
  cleanup()
}
proto.focus = originalFocus

// ── 源码契约：速读 / 朗读行的 role，以及方向键选择器不得回退成列举式 ─────────────
// 这两行由 ReaderScreen 自己拼（不是 ReaderMoreMenuItem）。朗读行在 scripts/reader-startup.test.tsx
// 的运行时断言里已被覆盖；速读行在那份测试里因 useSpeedRead 被 mock 成 available:false 而不渲染，
// 所以用源码契约锁定——与 scripts/read-aloud.test.ts、control-text-selection.test.ts 的既有做法一致。
{
  const readerSource = readFileSync(new URL('../src/screens/ReaderScreen.tsx', import.meta.url), 'utf8')
  const buttonSliceFrom = (marker: string) => {
    const start = readerSource.indexOf(marker)
    assert.ok(start >= 0, `ReaderScreen 里应存在 ${marker}`)
    const end = readerSource.indexOf('</button>', start)
    assert.ok(end > start, `${marker} 所在的按钮块应有闭合标签`)
    return readerSource.slice(start, end)
  }
  assert.match(
    buttonSliceFrom('aria-label={speedReadState'),
    /role="menuitem"/,
    '速读行必须带 role="menuitem"（它在 role="menu" 容器内）',
  )
  assert.match(
    buttonSliceFrom("readAloudBusy\n                  ? '暂停朗读'"),
    /role="menuitemcheckbox"/,
    '朗读行是开关动作，必须是 menuitemcheckbox（配 aria-checked，而不是 menuitem 配 aria-pressed）',
  )
  assert.match(
    buttonSliceFrom("readAloudBusy\n                  ? '暂停朗读'"),
    /aria-checked=\{readAloudBusy\}/,
    '朗读行的开关状态必须经 aria-checked 暴露',
  )

  // 选择器契约：列举式 [role="menuitem"], [role="menuitemradio"] 会漏掉朗读的 menuitemcheckbox，
  // 这里锁死「必须是前缀匹配，或至少同时列出 menuitemcheckbox」。
  const menuSource = readFileSync(
    new URL('../src/components/ReaderMoreMenu.tsx', import.meta.url),
    'utf8',
  )
  const selectorLine = menuSource
    .split('\n')
    .find((line) => line.includes('querySelectorAll') && line.includes('menuitem'))
  assert.ok(selectorLine, 'ReaderMoreMenu 的 moveFocus 必须按角色筛选菜单项')
  assert.ok(
    selectorLine.includes('[role^="menuitem"]') || selectorLine.includes('menuitemcheckbox'),
    `方向键选择器必须用 [role^="menuitem"] 前缀匹配（或显式包含 menuitemcheckbox），实际：${selectorLine.trim()}`,
  )
}

console.log('reader-more-menu-anchor: 锚定几何、方向键导航与菜单 ARIA 结构 OK')
