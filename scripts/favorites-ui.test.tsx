/**
 * 收藏页：与阅读历史一致的结构（固定检索栏 + 按日期分组），
 * 去掉阅读痕迹、保留搜索 / 筛选 / 排序 / 单条移除 / 批量取消收藏。
 * 用法：npx tsx scripts/favorites-ui.test.tsx && npx tsx scripts/favorites-interactions.test.tsx
 */
import assert from 'node:assert/strict'
import React, { act } from 'react'
import { parseHTML } from 'linkedom'
import type { Article } from '../src/lib/types'
import type { FavoriteEntry } from '../src/features/favorites/store'

const { window } = parseHTML('<html data-theme="light" data-scheme="ink"><body><div id="root"></div></body></html>')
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
let batch: string[] = []
let restored = 0
let cleared = 0

const renderScreen = async (items: FavoriteEntry[] = entries) => {
  await act(async () => root.render(
    <FavoritesScreen
      favorites={items}
      onOpen={(entry) => { opened = entry.article.id }}
      onRemove={(id) => { removed.push(id) }}
      onBatchRemove={(ids) => { batch = ids }}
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

  // 1. 结构与阅读历史一致：统一外壳 + 固定工具栏 + 可滚动列表
  const shell = window.document.querySelector('.history-archive-shell')
  assert.ok(shell, '收藏页必须复用阅读历史的外壳样式隔离')
  const toolbar = window.document.querySelector('.history-archive-toolbar')
  const scroller = window.document.querySelector('.paper-settings-shell-scroll')
  assert.ok(toolbar && scroller, '必须存在固定检索工具栏和单独滚动的列表')
  assert.equal(toolbar!.closest('.paper-settings-shell-toolbar')?.nextElementSibling, scroller, '工具栏必须位于滚动列表之前')
  assert.ok(!scroller!.contains(toolbar), '搜索筛选区不能随条目滚动消失')

  // 2. 文案：标题、篇数、搜索占位与筛选
  const titleNode = window.document.querySelector('.paper-settings-shell-title')!
  assert.equal(titleNode.textContent, '收藏', '标题只保留「收藏」这一档大字，不再拼篇数')
  assert.ok(window.document.querySelector('.history-archive-head-count')?.textContent?.includes('共 2 篇'), '篇数应与标题同一行')
  // 篇数与大字必须同处一条 baseline 行（.titlebar-row 内的 .titlebar-main），
  // 而不是旧版标题下方的独立一行。
  const titleRow = titleNode.closest('.titlebar-row')
  assert.ok(titleRow, '标题必须位于共享 .titlebar-row 内')
  const meta = window.document.querySelector('.titlebar-meta')
  assert.ok(meta, '同行小字必须是共享 .titlebar-meta')
  assert.equal(meta!.parentElement?.classList.contains('titlebar-main'), true,
    '同行小字与大字同属 .titlebar-main，保证同一行基线')
  assert.equal(meta!.querySelector('.history-archive-head-count')?.textContent, '共 2 篇')
  // 标题栏右侧恰一个元素：三点菜单（清空收藏）；「选择/完成」已移入内容区工具条。
  const trailing = titleRow!.querySelector('.titlebar-trailing')
  assert.ok(trailing, '有清空入口时标题栏右侧必须渲染唯一动作位')
  assert.equal(trailing!.children.length, 1, '标题栏右侧只允许一个元素')
  assert.ok(trailing!.querySelector('.titlebar-more-trigger'), '唯一元素是三点菜单触发器')
  assert.equal(titleRow!.querySelectorAll('.settings-btn, button:not(.titlebar-back-button):not(.titlebar-more-trigger)').length, 0,
    '标题栏不得再出现「选择」等第二个按钮')
  assert.ok(window.document.querySelector('.history-archive-toolbar .history-archive-manage'),
    '「选择」入口移到了内容区工具条')
  assert.equal(
    (window.document.querySelector('.history-archive-search input') as HTMLInputElement).placeholder,
    '搜索收藏',
  )
  assert.equal(window.document.querySelectorAll('.history-archive-filter').length, 3, '全部 / 资讯 RSS / 专栏 CMS')
  assert.equal(window.document.querySelectorAll('.history-archive-entry').length, 2)
  assert.equal(window.document.querySelectorAll('.history-entry-more').length, 2, '每条收藏应有独立更多操作')
  assert.equal(window.document.querySelectorAll('.history-entry-source-sign').length, 2, '来源显示紧凑单字图标')

  // 3. 收藏页不显示阅读痕迹（翻看次数是历史页的概念）
  assert.equal(window.document.querySelectorAll('.history-archive-entry-tags').length, 0, '收藏页不应出现重温次数')

  // 4. 排序按钮在「收藏时间 / 发布时间」之间切换，不是「翻阅次数」
  const sortButton = window.document.querySelector('.history-archive-sort')!
  assert.match(sortButton.textContent!, /收藏时间/)
  await click('.history-archive-sort')
  assert.match(window.document.querySelector('.history-archive-sort')!.textContent!, /发布时间/)

  // 5. 搜索过滤
  const input = window.document.querySelector('.history-archive-search input') as HTMLInputElement
  await act(async () => {
    input.value = '某站专栏'
    input.dispatchEvent(new window.Event('input', { bubbles: true, cancelable: true }))
  })
  assert.equal(window.document.querySelectorAll('.history-archive-entry').length, 1, '搜索应命中来源名')
  assert.match(window.document.querySelector('.history-archive-sortbar')!.textContent!, /找到 1 篇/)

  // 6. 搜不到时的空态
  await act(async () => {
    input.value = '不可能出现的关键词'
    input.dispatchEvent(new window.Event('input', { bubbles: true, cancelable: true }))
  })
  assert.ok(window.document.querySelector('.history-archive-empty'), '搜不到时展示空态')
  await click('.history-archive-empty button')
  assert.equal(window.document.querySelectorAll('.history-archive-entry').length, 2, '清除筛选恢复全部')

  // 7. 打开与单条取消收藏
  await click('.history-archive-open')
  assert.equal(opened, 'a', '点击条目应打开对应文章')
  await click('.history-entry-more')
  const sheetButtons = [...window.document.querySelectorAll('.history-archive-sheet-danger')]
  assert.ok(sheetButtons.length > 0, '单条移除需要二次确认')
  await act(async () => sheetButtons[0].dispatchEvent(new window.Event('click', { bubbles: true })))
  assert.deepEqual(removed, ['a'], '确认后取消收藏对应条目')

  // 8. 批量取消收藏
  removed = []
  await click('.history-archive-manage')
  assert.ok(window.document.querySelector('.history-archive-check'), '管理模式有复选框')
  await click('.history-archive-select-all')
  assert.ok(window.document.querySelector('.history-archive-head-count')?.textContent?.includes('已选 2 篇'))
  await click('.history-archive-delete-selected')
  const confirmButtons = [...window.document.querySelectorAll('.history-archive-sheet-danger')]
  await act(async () => confirmButtons[0].dispatchEvent(new window.Event('click', { bubbles: true })))
  assert.deepEqual([...batch].sort(), ['a', 'b'], '批量取消收藏传递全部选中 id')

  // 9. 清空收藏走确认弹窗：入口是共享 TitleBar 的三点菜单（不再是页面私有的 .history-archive-header-more）
  assert.equal(window.document.querySelector('.history-archive-header-more'), null,
    '页面不再自建私有更多按钮，统一由 TitleBar 渲染')
  assert.equal(window.document.querySelector('.history-archive-menu'), null,
    '页面不再自建私有菜单容器')
  await click('.titlebar-more-trigger')
  assert.ok(window.document.querySelector('.titlebar-more-menu'), '三点菜单由 TitleBar 展开')
  const clearEntry = [...window.document.querySelectorAll('.titlebar-more-menu button')]
  assert.equal(clearEntry.length, 1, '菜单里只有「清空收藏」一项')
  assert.match(clearEntry[0].textContent!, /清空收藏/)
  await click('.titlebar-more-menu button')
  assert.equal(window.document.querySelector('.titlebar-more-menu'), null, '点中菜单项后菜单收起')
  const clearButtons = [...window.document.querySelectorAll('.history-archive-sheet-danger')]
  await act(async () => clearButtons[0].dispatchEvent(new window.Event('click', { bubbles: true })))
  assert.equal(cleared, 1, '清空收藏需要确认后才执行')

  // 10. 空态
  await renderScreen([])
  assert.ok(window.document.querySelector('.history-archive-empty'), '没有收藏时展示空态')
  assert.match(window.document.querySelector('.history-archive-empty')!.textContent!, /暂无收藏/)
  assert.equal(window.document.querySelector('.history-archive-toolbar'), null, '空表时不显示检索栏')

  console.log('favorites UI: shell, toolbar, search, filter, sort, open, remove, batch, clear, empty OK')
} finally {
  await act(async () => root.unmount())
}