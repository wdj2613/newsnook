/**
 * 收藏页：标题栏 + 固定检索栏 + 平铺条目流。
 * 不做来源筛选、排序切换、批量选择与按天分桶，也没有来源角标；
 * 保留搜索、单条取消收藏（含撤销）、清空与空态。
 * 用法：npx tsx scripts/favorites-ui.test.tsx && npx tsx scripts/favorites.test.ts
 */
import assert from 'node:assert/strict'
import React, { act } from 'react'
import { parseHTML } from 'linkedom'
import type { Article } from '../src/lib/types'
import type { FavoriteEntry } from '../src/features/favorites/store'

const { window } = parseHTML('<html data-theme="light" data-accent="green"><body><div id="root"></div></body></html>')
Object.assign(globalThis, {
  window, document: window.document, Node: window.Node, Element: window.Element,
  HTMLElement: window.HTMLElement, MutationObserver: window.MutationObserver,
  React, IS_REACT_ACT_ENVIRONMENT: true,
})
Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) })
const { createRoot } = await import('react-dom/client')
const { FavoritesScreen } = await import('../src/screens/settings/FavoritesScreen')

const now = Date.now()
const article = (id: string, overrides: Partial<Article> = {}): Article => ({
  id,
  title: `收藏文章 ${id}`,
  summary: '这是一段用于搜索与摘要展示的收藏摘要。',
  publishedAt: now - 5000,
  hasRealDate: true,
  sourceId: 'feed-1',
  sourceName: '新能源观察',
  sourceLabel: '新能源观察',
  sourceGroup: 'custom',
  originUrl: `https://example.org/${id}`,
  ...overrides,
})
const entries: FavoriteEntry[] = [
  { article: article('a'), addedAt: now, origin: 'feed' },
  { article: article('b', { sourceLabel: '某站专栏', sourceGroup: 'special' }), addedAt: now - 3000, origin: 'cms' },
]

const root = createRoot(window.document.getElementById('root')!)
let opened = ''
let removed: string[] = []
let restored = 0
let cleared = 0

const renderScreen = async (items: FavoriteEntry[] = entries) => {
  await act(async () => root.render(
    <FavoritesScreen
      favorites={items}
      onOpen={(entry) => { opened = entry.article.id }}
      onRemove={(id) => { removed.push(id) }}
      onRestore={() => { restored++ }}
      onClear={() => { cleared++ }}
      onBack={() => {}}
    />,
  ))
}
const click = async (selector: string) => {
  const node = window.document.querySelector(selector)
  assert.ok(node, `缺少可点击元素：${selector}`)
  await act(async () => node!.dispatchEvent(new window.Event('click', { bubbles: true })))
}

try {
  await renderScreen()

  // 1. 结构：统一外壳 + 固定检索栏 + 单独滚动的平铺列表
  const shell = window.document.querySelector('.history-archive-shell')
  assert.ok(shell, '收藏页必须复用档案页外壳样式隔离')
  const toolbar = window.document.querySelector('.history-archive-toolbar')
  const scroller = window.document.querySelector('.paper-settings-shell-scroll')
  assert.ok(toolbar && scroller, '必须存在固定检索工具栏和单独滚动的列表')
  assert.equal(toolbar!.closest('.paper-settings-shell-toolbar')?.nextElementSibling, scroller, '工具栏必须位于滚动列表之前')
  assert.ok(!scroller!.contains(toolbar), '搜索区不能随条目滚动消失')

  // 2. 标题栏：大字「收藏」+ 同行小字篇数 + 唯一三点菜单
  const titleNode = window.document.querySelector('.paper-settings-shell-title')!
  assert.equal(titleNode.textContent, '收藏', '标题只保留「收藏」这一档大字')
  const meta = window.document.querySelector('.titlebar-meta')
  assert.ok(meta, '同行小字必须是共享 .titlebar-meta')
  assert.equal(meta!.parentElement?.classList.contains('titlebar-main'), true, '同行小字与大字同属 .titlebar-main')
  assert.equal(meta!.querySelector('.history-archive-head-count'), null, '篇数不再包一层私有计数容器')
  assert.equal(meta!.textContent, '共 2 篇', '篇数应与标题同一行')
  const titleRow = titleNode.closest('.titlebar-row')!
  const trailing = titleRow.querySelector('.titlebar-trailing')
  assert.ok(trailing, '有清空入口时标题栏右侧必须渲染唯一动作位')
  assert.equal(trailing!.children.length, 1, '标题栏右侧只允许一个元素')
  assert.ok(trailing!.querySelector('.titlebar-more-trigger'), '唯一元素是三点菜单触发器')

  // 3. 只留搜索框：筛选、排序、选择、批量、天分组与来源角标全部移除
  assert.equal(
    (window.document.querySelector('.history-archive-search input') as HTMLInputElement).placeholder,
    '搜索收藏',
  )
  for (const gone of [
    '.history-archive-filter-scroll', '.history-archive-filters', '.history-archive-filter',
    '.history-archive-sortbar', '.history-archive-sort', '.history-archive-manage',
    '.history-archive-day', '.history-archive-day-count', '.history-archive-group',
    '.history-entry-source-sign', '.history-archive-check', '.history-archive-manage-footer',
    '.history-archive-select-all', '.history-archive-delete-selected',
  ]) {
    assert.equal(window.document.querySelectorAll(gone).length, 0, `不应再渲染 ${gone}`)
  }
  assert.equal(window.document.querySelectorAll('.history-archive-entry').length, 2)
  assert.equal(window.document.querySelectorAll('.history-entry-more').length, 2, '每条收藏应有独立更多操作')
  assert.equal(window.document.querySelectorAll('.history-archive-entry-tags').length, 0, '收藏页不应出现阅读痕迹')

  // 4. 搜索过滤
  const input = window.document.querySelector('.history-archive-search input') as HTMLInputElement
  await act(async () => {
    input.value = '某站专栏'
    input.dispatchEvent(new window.Event('input', { bubbles: true, cancelable: true }))
  })
  assert.equal(window.document.querySelectorAll('.history-archive-entry').length, 1, '搜索应命中来源名')

  // 5. 搜不到时的空态
  await act(async () => {
    input.value = '不可能出现的关键词'
    input.dispatchEvent(new window.Event('input', { bubbles: true, cancelable: true }))
  })
  const empty = window.document.querySelector('.history-archive-empty')
  assert.ok(empty, '搜不到时展示空态')
  assert.match(empty!.textContent!, /没有找到相关收藏/)
  await click('.history-archive-empty button')
  assert.equal(window.document.querySelectorAll('.history-archive-entry').length, 2, '清除搜索恢复全部')

  // 6. 打开与单条取消收藏（二次确认）
  await click('.history-archive-open')
  assert.equal(opened, 'a', '点击条目应打开对应文章')
  await click('.history-entry-more')
  const sheetButtons = [...window.document.querySelectorAll('.ui-btn--danger')]
  assert.ok(sheetButtons.length > 0, '单条移除需要二次确认')
  await act(async () => sheetButtons[0].dispatchEvent(new window.Event('click', { bubbles: true })))
  assert.deepEqual(removed, ['a'], '确认后取消收藏对应条目')

  // 7. 清空收藏：入口是共享 TitleBar 的三点菜单
  await click('.titlebar-more-trigger')
  assert.ok(window.document.querySelector('.titlebar-more-menu'), '三点菜单由 TitleBar 展开')
  const clearEntry = [...window.document.querySelectorAll('.titlebar-more-menu button')]
  assert.equal(clearEntry.length, 1, '菜单里只有「清空收藏」一项')
  assert.match(clearEntry[0].textContent!, /清空收藏/)
  assert.ok(Array.from(clearEntry[0].textContent!.trim()).length <= 6, '三点菜单文案不得超过六个字')
  await click('.titlebar-more-menu button')
  assert.equal(window.document.querySelector('.titlebar-more-menu'), null, '点中菜单项后菜单收起')
  const clearButtons = [...window.document.querySelectorAll('.ui-btn--danger')]
  await act(async () => clearButtons[0].dispatchEvent(new window.Event('click', { bubbles: true })))
  assert.equal(cleared, 1, '清空收藏需要确认后才执行')

  // 8. 空态
  await renderScreen([])
  assert.ok(window.document.querySelector('.history-archive-empty'), '没有收藏时展示空态')
  assert.match(window.document.querySelector('.history-archive-empty')!.textContent!, /暂无收藏/)
  assert.equal(window.document.querySelector('.history-archive-toolbar'), null, '空表时不显示检索栏')
  assert.equal(restored, 0, '未点撤销则不触发恢复')

  console.log('favorites UI: shell, toolbar, search, open, remove, clear, empty OK')
} finally {
  await act(async () => root.unmount())
}
