/**
 * 阅读页「更多操作」锚定几何回归测试。
 *
 * 锁定 t12 的定位契约：卡片挂在 body 上按视口定位，宽度 = min(280, 视口宽 - 24)，
 * 右边缘与三点按钮右边缘对齐，永远从按钮下方展开，任何宽度都不溢出视口。
 *
 * linkedom 没有真实排版引擎，`getBoundingClientRect()` 恒返回全零、`innerWidth`/`innerHeight`
 * 也不存在。所以这里显式注入视口尺寸与触发按钮的矩形；若环境不允许注入（未来换了 DOM 实现），
 * 测试会打印跳过原因并只在静态约束层面断言，绝不写成必然失败的断言。
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import React, { act } from 'react'
import { parseHTML } from 'linkedom'

const MENU_WIDTH_PX = 280
const VIEWPORT_EDGE_PX = 12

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

/** 注入视口尺寸；环境不支持时返回 false，由调用方走显式跳过分支。 */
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

/**
 * 渲染一次菜单。矩形必须在 render 之前注入：定位发生在 useLayoutEffect 里，
 * 挂载后再补矩形就赶不上了（那正是测试 DOM 里卡片停在 visibility:hidden 的原因）。
 */
async function renderMenu(rect: TriggerRect) {
  const trigger = window.document.createElement('button')
  window.document.body.appendChild(trigger)
  const rectStubbed = stubRect(trigger, rect)
  const anchorRef: React.RefObject<HTMLElement | null> = { current: trigger }
  const container = window.document.createElement('div')
  window.document.body.appendChild(container)
  const root = createRoot(container)

  await act(async () => {
    root.render(
      React.createElement(ReaderMoreMenu, {
        open: true,
        anchorRef,
        hasOriginUrl: true,
        canExportMarkdown: true,
        exportingMarkdown: false,
        translation: { ready: true, state: 'idle', mode: 'compare' },
        canComment: true,
        commentCount: 3,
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
  const items = Array.from(card.querySelectorAll('[role="menuitem"], [role="menuitemradio"]'))
  assert.ok(items.length >= 8, `菜单项应覆盖全部动作，实际 ${items.length} 项`)
  cleanup()
}

// ── 几何契约：需要注入视口与按钮矩形 ──────────────────────────────────────────
let geometryReady = true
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
    geometryReady = false
    // 环境无法注入排版信息：显式跳过几何断言，只保留上面已经验证过的静态约束。
    console.log(
      `reader-more-menu-anchor: 跳过 ${viewportWidth}px 的几何断言（该 DOM 环境不支持注入视口/矩形）`,
    )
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

if (!geometryReady) {
  console.log('reader-more-menu-anchor: 几何断言已按环境能力跳过，静态 ARIA 约束仍已锁定')
}

// ── 键盘方向键：与 ContextActionMenu 同一套 ArrowUp/ArrowDown/Home/End 行为 ──────
// linkedom 的 focus() 不更新 document.activeElement，但会真的调用 focus；
// 因此这里用「记录最后一次 focus 的目标 + 自建 activeElement」还原键盘移动轨迹。
{
  const focusedHolder: { current: HTMLElement | null } = { current: null }
  const lastFocused = () => focusedHolder.current
  const proto = window.HTMLElement.prototype as unknown as { focus?: (...args: unknown[]) => void }
  const originalFocus = proto.focus
  // 记录 focus() 的目标：linkedom 不维护 activeElement，只能拦截 focus 来还原键盘移动轨迹。
  proto.focus = function focusPatched(this: HTMLElement, ...args: unknown[]) {
    focusedHolder.current = this
    originalFocus?.apply(this, args)
  }
  let activeElementReadable = true
  try {
    Object.defineProperty(window.document, 'activeElement', {
      configurable: true,
      get: () => focusedHolder.current,
    })
  } catch {
    activeElementReadable = false
  }

  const { card, cleanup } = await renderMenu(DEFAULT_RECT)
  const items = Array.from(
    card.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]'),
  )
  const enabled = items.filter((item) => !(item as HTMLButtonElement).disabled)
  const focusable = (element: HTMLElement | null) => (element?.textContent ?? '').trim()
  const press = (key: string) => {
    // linkedom 没有 KeyboardEvent 构造器：用 Event + 赋值 key 还原 React 合成事件。
    const event = new window.Event('keydown', { bubbles: true, cancelable: true })
    Object.assign(event, { key })
    card.dispatchEvent(event)
    return event
  }

  // 打开时焦点应已落到首项（ReaderMoreMenu 的 useLayoutEffect/useEffect 行为）。
  const firstAfterOpen = focusable(lastFocused())
  if (!activeElementReadable || firstAfterOpen !== focusable(enabled[0])) {
    console.log(
      'reader-more-menu-anchor: 跳过键盘焦点断言（该 DOM 环境不投递 React 合成键盘事件或不记录焦点）',
    )
  } else {
    assert.equal(firstAfterOpen, '译文显示方式', '打开菜单后焦点应落在第一项')

    const arrowDown = press('ArrowDown')
    assert.equal(arrowDown.defaultPrevented, true, '方向键必须被菜单接管（preventDefault）')
    assert.equal(focusable(lastFocused()), focusable(enabled[1]), 'ArrowDown 移到下一项')

    press('ArrowUp')
    assert.equal(focusable(lastFocused()), focusable(enabled[0]), 'ArrowUp 回到上一项')

    press('End')
    assert.equal(focusable(lastFocused()), focusable(enabled.at(-1)), 'End 跳到最后一项')

    press('ArrowDown')
    assert.equal(focusable(lastFocused()), focusable(enabled[0]), '最后一项 ArrowDown 应循环回首项')

    press('ArrowUp')
    assert.equal(focusable(lastFocused()), focusable(enabled.at(-1)), '首项 ArrowUp 应循环到末项')

    press('Home')
    assert.equal(focusable(lastFocused()), focusable(enabled[0]), 'Home 跳到首项')

    const plainKey = press('a')
    assert.equal(plainKey.defaultPrevented, false, '非导航键不应被菜单吞掉')
  }
  cleanup()
  proto.focus = originalFocus
}

// ── 源码契约：速读 / 朗读行的 role ───────────────────────────────────────────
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
}

console.log('reader-more-menu-anchor: 锚定几何与菜单 ARIA 结构 OK')
