/**
 * 频道轨上的订阅源长按管理：未分组订阅源作为独立频道出现在第一行，
 * 长按（移动端）或右键（桌面）弹出与旧信源芯片同一套动作菜单，
 * 「移动到分类」把源交给目标分组（加入后由分组代表，从轨道上消失）。
 *
 * 用法：npx tsx scripts/feed-channel-source-menu.test.tsx
 */
import assert from 'node:assert/strict'
import { parseHTML } from 'linkedom'
import React, { act } from 'react'

import { feedChannelKey, type FeedChannel } from '../src/sources/feedChannels'
import type { NewsCategory } from '../src/sources/categories'

const { window } = parseHTML('<html><body><div id="root"></div></body></html>')
Object.assign(globalThis, {
  window, document: window.document, Node: window.Node, Element: window.Element,
  HTMLElement: window.HTMLElement, MutationObserver: window.MutationObserver,
  React, IS_REACT_ACT_ENVIRONMENT: true,
})
Object.defineProperty(window, 'innerWidth', { configurable: true, value: 420 })
Object.defineProperty(window, 'innerHeight', { configurable: true, value: 820 })
Object.defineProperty(window.Element.prototype, 'getBoundingClientRect', {
  configurable: true,
  value: () => ({ x: 20, y: 20, left: 20, top: 20, right: 240, bottom: 140, width: 220, height: 120, toJSON() {} }),
})
const { createRoot } = await import('react-dom/client')
const { ChannelRail } = await import('../src/components/ChannelRail')
const root = createRoot(document.getElementById('root')!)

const channels: FeedChannel[] = [
  { key: feedChannelKey('category', 'ignored'), kind: 'category', id: 'ignored', label: '历史', fixed: true, hidden: false },
  { key: feedChannelKey('category', 'mix'), kind: 'category', id: 'mix', label: '全部', fixed: true, hidden: false },
  { key: feedChannelKey('source', 'custom_chips01'), kind: 'source', id: 'custom_chips01', label: '筛选芯片测试源', fixed: false, hidden: false },
]
const targets: NewsCategory[] = [
  { id: 'tech-media', label: '科技产业', short: '科技产业', caption: '' },
]
const moved: Array<{ sourceId: string; categoryId: string }> = []

async function click(element: HTMLElement): Promise<void> {
  await act(async () => { element.click() })
}
async function chooseOption(label: string): Promise<void> {
  const option = [...document.querySelectorAll('[role="option"]')].find((item) => item.textContent?.trim() === label)
  assert.ok(option, 'missing option: ' + label)
  await click(option as HTMLElement)
}

try {
  await act(async () => root.render(
    <ChannelRail
      channels={channels}
      activeCategoryId="mix"
      onCategoryChange={() => {}}
      moveTargetCategories={targets}
      onMoveSourceToCategory={(sourceId, categoryId) => moved.push({ sourceId, categoryId })}
    />,
  ))

  const tab = [...document.querySelectorAll('[role="tab"]')]
    .find((item) => item.textContent?.includes('筛选芯片测试源'))
  assert.ok(tab, '未分组订阅源必须作为独立频道出现在第一行')

  await act(async () => {
    const event = new window.Event('contextmenu', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clientX', { value: 90 })
    Object.defineProperty(event, 'clientY', { value: 120 })
    tab!.dispatchEvent(event)
  })

  const moveAction = [...document.querySelectorAll('[role="menuitem"]')]
    .find((item) => item.textContent?.includes('移动到分类'))
  assert.ok(moveAction, '长按菜单必须提供「移动到分类」')
  await click(moveAction as HTMLElement)
  await chooseOption('科技产业')
  assert.deepEqual(moved, [{ sourceId: 'custom_chips01', categoryId: 'tech-media' }])
} finally {
  await act(async () => root.unmount())
}
console.log('feed channel source menu: ok')
