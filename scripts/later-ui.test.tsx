/**
 * 稍后读页：与收藏 / 阅读历史同一套结构 —— 标题栏 + 固定检索栏 + 平铺条目流。
 * 覆盖：搜索过滤、条目行结构、单条移出（二次确认）、空态与无结果态。
 * 用法：npx tsx scripts/later-ui.test.tsx
 */
import assert from 'node:assert/strict'
import React, { act } from 'react'
import { parseHTML } from 'linkedom'
import type { Article } from '../src/lib/types'

const { window } = parseHTML('<html data-theme="light" data-scheme="ink"><body><div id="root"></div></body></html>')
Object.assign(globalThis, {
  window, document: window.document, Node: window.Node, Element: window.Element,
  HTMLElement: window.HTMLElement, MutationObserver: window.MutationObserver,
  React, IS_REACT_ACT_ENVIRONMENT: true,
})
Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) })
const { createRoot } = await import('react-dom/client')
const { LaterScreen } = await import('../src/screens/settings/LaterScreen')

const now = Date.now()
const article = (id: string, overrides: Partial<Article> = {}): Article => ({
  id,
  title: `稍后读文章 ${id}`,
  summary: '这是一段用于搜索与摘要展示的稍后读摘要。',
  publishedAt: now - 3_600_000,
  hasRealDate: true,
  sourceId: 'feed-1',
  sourceName: '新能源观察',
  sourceLabel: '新能源观察',
  sourceGroup: 'custom',
  originUrl: `https://example.org/${id}`,
  ...overrides,
})
const items: Article[] = [
  article('a'),
  article('b', { sourceLabel: '某站专栏', sourceGroup: 'special' }),
]

const root = createRoot(window.document.getElementById('root')!)
let opened = ''
let removed: string[] = []

const renderScreen = async (later: Article[] = items) => {
  await act(async () => root.render(
    <LaterScreen
      later={later}
      onOpen={(entry) => { opened = entry.id }}
      onRemoveLater={(id) => { removed.push(id) }}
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
  assert.ok(window.document.querySelector('.history-archive-shell'), '稍后读必须复用档案页外壳样式隔离')
  const toolbar = window.document.querySelector('.history-archive-toolbar')
  const scroller = window.document.querySelector('.paper-settings-shell-scroll')
  assert.ok(toolbar && scroller, '必须存在固定检索工具栏和单独滚动的列表')
  assert.equal(toolbar!.closest('.paper-settings-shell-toolbar')?.nextElementSibling, scroller, '工具栏必须位于滚动列表之前')
  assert.ok(!scroller!.contains(toolbar), '搜索区不能随条目滚动消失')

  // 2. 标题栏：大字「稍后读」+ 同行小字篇数
  assert.equal(window.document.querySelector('.titlebar-title')?.textContent, '稍后读')
  const meta = window.document.querySelector('.titlebar-meta')
  assert.equal(meta?.textContent, '共 2 篇', '篇数应与标题同一行')
  assert.equal(window.document.querySelectorAll('.history-archive-entry').length, 2)

  // 3. 只留搜索框：与收藏 / 历史一致，没有筛选、排序、选择、批量与天分组
  assert.equal(
    (window.document.querySelector('.history-archive-search input') as HTMLInputElement).placeholder,
    '搜索稍后读',
  )
  for (const gone of [
    '.history-archive-filter', '.history-archive-sort', '.history-archive-manage',
    '.history-archive-day', '.history-entry-source-sign', '.history-archive-check',
    '.history-archive-manage-footer',
  ]) {
    assert.equal(window.document.querySelectorAll(gone).length, 0, `不应再渲染 ${gone}`)
  }
  assert.equal(window.document.querySelectorAll('.history-entry-more').length, 2, '每条应能单独移出')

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
  assert.match(empty!.textContent!, /没有找到相关文章/)
  await click('.history-archive-empty button')
  assert.equal(window.document.querySelectorAll('.history-archive-entry').length, 2, '清除搜索恢复全部')

  // 6. 打开与单条移出（二次确认）
  await click('.history-archive-open')
  assert.equal(opened, 'a', '点击条目应打开对应文章')
  await click('.history-entry-more')
  const sheetButtons = [...window.document.querySelectorAll('.history-archive-sheet-danger')]
  assert.ok(sheetButtons.length > 0, '单条移出需要二次确认')
  assert.ok(window.document.body.textContent?.includes('移出稍后读'), '确认框文案应为「移出稍后读」')
  await act(async () => sheetButtons[0].dispatchEvent(new window.Event('click', { bubbles: true })))
  assert.deepEqual(removed, ['a'], '确认后移出对应条目')

  // 7. 空态
  await renderScreen([])
  assert.ok(window.document.querySelector('.history-archive-empty'), '没有稍后读内容时展示空态')
  assert.match(window.document.querySelector('.history-archive-empty')!.textContent!, /暂无稍后读内容/)
  assert.equal(window.document.querySelector('.history-archive-toolbar'), null, '空表时不显示检索栏')

  console.log('later UI: shell, toolbar, search, open, remove, empty OK')
} finally {
  await act(async () => root.unmount())
}
