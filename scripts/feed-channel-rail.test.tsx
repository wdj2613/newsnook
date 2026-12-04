/**
 * 首页频道轨契约：一行容纳 历史 / 全部 / 收藏 / 分组 / 未分组订阅源，
 * 右侧 ≡ 打开「我的频道」面板（点击进入频道、编辑隐藏、长按拖动排序）。
 *
 * 用法：npx tsx scripts/feed-channel-rail.test.tsx
 */
import assert from 'node:assert/strict'
import { parseHTML } from 'linkedom'
import React, { act } from 'react'

import { feedChannelKey, type FeedChannel, type FeedChannelKind } from '../src/sources/feedChannels'

const { window } = parseHTML('<html><body><div id="root"></div></body></html>')
Object.assign(globalThis, {
  window, document: window.document, Node: window.Node, Element: window.Element,
  HTMLElement: window.HTMLElement, MutationObserver: window.MutationObserver,
  React, IS_REACT_ACT_ENVIRONMENT: true,
})
Object.defineProperty(window, 'innerWidth', { configurable: true, value: 420 })
Object.defineProperty(window, 'innerHeight', { configurable: true, value: 820 })
/** 面板里每个 chip 的屏幕矩形：拖动落点判定是几何计算，必须给出真实布局盒。 */
const chipRects: Record<string, { left: number; width: number }> = {
  'category:c-a': { left: 0, width: 100 },
  'category:c-b': { left: 120, width: 100 },
  'source:s-1': { left: 0, width: 100 },
  'source:s-2': { left: 120, width: 100 },
}
Object.defineProperty(window.Element.prototype, 'getBoundingClientRect', {
  configurable: true,
  value(this: HTMLElement) {
    const key = this.dataset?.channelKey
    const box = key ? chipRects[key] : undefined
    const left = box?.left ?? 20
    const width = box?.width ?? 120
    return { x: left, y: 20, left, top: 20, right: left + width, bottom: 60, width, height: 40, toJSON() {} }
  },
})
const { createRoot } = await import('react-dom/client')
const { ChannelRail } = await import('../src/components/ChannelRail')
const root = createRoot(document.getElementById('root')!)

const channels: FeedChannel[] = [
  { key: feedChannelKey('category', 'ignored'), kind: 'category', id: 'ignored', label: '历史', fixed: true, hidden: false },
  { key: feedChannelKey('category', 'mix'), kind: 'category', id: 'mix', label: '全部', fixed: true, hidden: false },
  { key: feedChannelKey('category', 'c-a'), kind: 'category', id: 'c-a', label: '分组甲', fixed: false, hidden: false },
  { key: feedChannelKey('category', 'c-b'), kind: 'category', id: 'c-b', label: '分组乙', fixed: false, hidden: false },
  { key: feedChannelKey('source', 's-1'), kind: 'source', id: 's-1', label: '订阅源一', fixed: false, hidden: false },
  { key: feedChannelKey('source', 's-2'), kind: 'source', id: 's-2', label: '订阅源二', fixed: false, hidden: true },
]

const selectedCategories: string[] = []
const selectedSources: Array<string | null> = []
const hiddenToggles: string[] = []
const reorders: Array<{ kind: FeedChannelKind; fromId: string; toId: string }> = []

async function click(element: HTMLElement): Promise<void> {
  await act(async () => { element.click() })
}
const byText = (selector: string, text: string): HTMLElement | undefined =>
  [...document.querySelectorAll(selector)].find((item) => item.textContent?.includes(text)) as HTMLElement | undefined
const wait = (ms: number) => new Promise<void>((resolve) => { window.setTimeout(resolve, ms) })

function pointerEvent(type: string, init: { pointerId: number; clientX: number; clientY: number }): Event {
  const event = new window.Event(type, { bubbles: true, cancelable: true })
  for (const [key, value] of Object.entries({ ...init, isPrimary: true, pointerType: 'touch', button: 0 })) {
    Object.defineProperty(event, key, { value })
  }
  return event
}

/**
 * 受控壳：真实父组件才知道「当前只看哪个源 / 哪个分组」，
 * 因而「再点一次取消」只能在这一层成立。
 */
function Harness() {
  const [sourceId, setSourceId] = React.useState<string | null>(null)
  const [categoryId, setCategoryId] = React.useState('mix')
  return (
    <ChannelRail
      channels={channels}
      activeCategoryId={categoryId}
      selectedSourceId={sourceId}
      onCategoryChange={(id) => {
        selectedCategories.push(id)
        setCategoryId(id)
        setSourceId(null)
      }}
      onSelectChannel={(channel) => {
        // 频道的全局单源视图：作用域落到「全部」+ 该源（与 App 的 handleSelectChannel 同口径）
        selectedSources.push(channel.id)
        setCategoryId('mix')
        setSourceId(channel.id)
      }}
      counts={{ bySource: { 's-1': 3, 's-2': 0 }, total: 3 }}
      onToggleChannelHidden={(channel: FeedChannel) => hiddenToggles.push(channel.id)}
      onReorderChannel={(kind, fromId, toId) => reorders.push({ kind, fromId, toId })}
    />
  )
}

try {
  await act(async () => root.render(<Harness />))

  // 1. 一行顺序：历史 → 全部 → 分组 → 未分组订阅源（已隐藏的源不上轨道）
  const tabLabels = [...document.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent?.trim() ?? '')
  assert.equal(tabLabels.length, 5, '轨道只显示可见频道：历史 / 全部 / 两个分组 / 一个未分组源')
  assert.match(tabLabels[0], /^历史/)
  assert.match(tabLabels[1], /^全部/)
  assert.match(tabLabels[2], /^分组甲/)
  assert.match(tabLabels[3], /^分组乙/)
  assert.match(tabLabels[4], /^订阅源一/)
  assert.ok(!tabLabels.some((label) => label.includes('订阅源二')), '已隐藏的订阅源不得出现在轨道上')

  // 未读小字：> 0 才渲染
  assert.match(tabLabels[1], /全部\s*3/, '「全部」必须带未读合计')
  assert.match(tabLabels[4], /订阅源一\s*3/, '订阅源频道必须带自己的未读数')
  assert.equal(tabLabels[3], '分组乙', '分组不渲染未读小字')

  // 2. 点订阅源：只看该源（全局单源视图）；再点一次取消，回到「全部」
  const sourceTab = byText('[role="tab"]', '订阅源一')!
  await click(sourceTab)
  assert.deepEqual(selectedSources, ['s-1'], '点订阅源必须进入单源视图')
  assert.equal(
    document.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim(),
    '订阅源一3',
    '选中订阅源后指示器落在源上',
  )
  await click(byText('[role="tab"]', '订阅源一')!)
  assert.deepEqual(selectedCategories, ['mix'], '再点一次取消：回到「全部」')
  assert.deepEqual(selectedSources, ['s-1'], '取消不重新选择源')
  assert.equal(
    document.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim(),
    '全部3',
    '选中源并取消后，选中态回到当前分组',
  )

  // 3. 点分组：切换分组
  await click(byText('[role="tab"]', '分组甲')!)
  assert.deepEqual(selectedCategories, ['mix', 'c-a'])

  // 4. ≡ 打开「我的频道」面板：点频道即进入并收起
  const trigger = document.querySelector('[aria-label="我的频道"]') as HTMLElement
  assert.ok(trigger, '≡ 触发器必须存在')
  assert.equal(trigger.getAttribute('aria-expanded'), 'false')
  await click(trigger)
  assert.equal(
    (document.querySelector('[aria-label="我的频道"]') as HTMLElement).getAttribute('aria-expanded'),
    'true',
    '打开面板必须暴露 aria-expanded',
  )
  assert.ok(byText('h2', '我的频道'), '面板标题必须是「我的频道」')
  assert.ok(byText('span', '点击进入频道'), '浏览态提示必须是「点击进入频道」')
  assert.ok(!byText('[data-channel-key]', '订阅源二'), '浏览态不显示已隐藏频道')
  await click(byText('[data-channel-key]', '分组乙')!)
  assert.deepEqual(selectedCategories, ['mix', 'c-a', 'c-b'], '面板里点分组必须切换分组')
  assert.ok(!byText('h2', '我的频道'), '进入频道后面板必须收起')

  // 5. 编辑态：可隐藏 / 可恢复，固定频道只读
  await click(document.querySelector('[aria-label="我的频道"]') as HTMLElement)
  await click(byText('button', '编辑')!)
  assert.ok(byText('span', '长按调整顺序'), '编辑态提示必须换成「长按调整顺序」')
  assert.ok(byText('button', '完成'), '编辑态按钮必须换成「完成」')
  assert.ok(byText('[data-channel-key]', '订阅源二'), '编辑态必须列出已隐藏频道以便恢复')

  const historyChip = byText('[data-channel-key]', '历史') as HTMLButtonElement
  assert.ok(historyChip.disabled, '固定频道在编辑态必须只读')
  await click(historyChip)
  assert.deepEqual(hiddenToggles, [], '点固定频道不得触发隐藏')

  await click(byText('[data-channel-key]', '分组甲')!)
  assert.deepEqual(hiddenToggles, ['c-a'], '编辑态点非固定频道必须请求隐藏')
  await click(byText('[data-channel-key]', '订阅源二')!)
  assert.deepEqual(hiddenToggles, ['c-a', 's-2'], '编辑态点已隐藏频道必须请求恢复')

  // 6. 长按拖动排序：只在同段内换位，落点转成 onReorderChannel
  const from = byText('[data-channel-key]', '分组甲')!
  assert.ok(byText('[data-channel-key]', '分组乙'), '落点 chip 必须存在（几何判定用它的布局盒）')
  await act(async () => {
    from.dispatchEvent(pointerEvent('pointerdown', { pointerId: 7, clientX: 40, clientY: 30 }))
  })
  await act(async () => { await wait(420) })
  await act(async () => {
    window.dispatchEvent(pointerEvent('pointermove', { pointerId: 7, clientX: 160, clientY: 30 }))
  })
  await act(async () => {
    window.dispatchEvent(pointerEvent('pointerup', { pointerId: 7, clientX: 160, clientY: 30 }))
  })
  assert.deepEqual(reorders, [{ kind: 'category', fromId: 'c-a', toId: 'c-b' }],
    '长按拖动必须在段内换位并回调 onReorderChannel')
} finally {
  await act(async () => root.unmount())
}
console.log('feed channel rail: single-row channels, panel editing and drag reorder OK')
