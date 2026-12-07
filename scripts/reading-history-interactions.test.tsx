import assert from 'node:assert/strict'
import React, { act } from 'react'
import { parseHTML } from 'linkedom'
import type { Article } from '../src/lib/types'
import type { ReadingHistoryEntry } from '../src/features/readingHistory/store'

const { window } = parseHTML('<html data-theme="light" data-accent="green"><body><div id="root"></div></body></html>')
Object.assign(globalThis, {
  window, document: window.document, Node: window.Node, Element: window.Element,
  HTMLElement: window.HTMLElement, MutationObserver: window.MutationObserver,
  React, IS_REACT_ACT_ENVIRONMENT: true,
})
Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) })
const { createRoot } = await import('react-dom/client')
const { HistoryScreen } = await import('../src/screens/settings/HistoryScreen')
const now = Date.now()
const article: Article = {
  id: 'test-article', title: '完整测试标题', summary: '测试摘要', publishedAt: now,
  hasRealDate: true, sourceId: 'test', sourceName: '测试订阅', sourceLabel: '测试订阅',
  sourceGroup: 'custom', originUrl: 'https://example.org/post',
}
const initial: ReadingHistoryEntry[] = [
  { key: 'first', kind: 'article', article, origin: 'feed', title: article.title,
    sourceLabel: article.sourceLabel, readAt: now, firstReadAt: now, visits: 1 },
  { key: 'second', kind: 'article', article, origin: 'feed', title: '第二篇记录',
    sourceLabel: article.sourceLabel, readAt: now - 1000, firstReadAt: now - 1000, visits: 2 },
]
const root = createRoot(window.document.getElementById('root')!)
let opened: string | undefined
let removed: string[] = []
let cleared = 0
const renderScreen = async (entries: ReadingHistoryEntry[] = initial) => {
  await act(async () => root.render(<HistoryScreen history={entries}
    onBack={() => {}}
    onOpen={(entry) => { opened = entry.key }}
    onRemove={(key) => { removed.push(key) }}
    onClear={() => { cleared++ }}
    onRestore={() => {}}
  />))
}
const click = async (selector: string) => {
  const target = window.document.querySelector(selector)
  assert.ok(target, `缺少交互控件: ${selector}`)
  await act(async () => { target.dispatchEvent(new window.Event('click', { bubbles: true, cancelable: true })) })
}
try {
  await renderScreen()
  await click('.history-archive-open')
  assert.equal(opened, 'first', '正常模式点击文章必须进入原业务阅读器')

  // 筛选、排序、选择与批量入口已全部移除，页面只剩搜索框。
  for (const gone of [
    '.history-archive-manage', '.history-archive-filter', '.history-archive-sort',
    '.history-archive-select-all', '.history-archive-delete-selected',
  ]) {
    assert.equal(window.document.querySelectorAll(gone).length, 0, `不应再渲染 ${gone}`)
  }
  assert.ok(window.document.querySelector('.history-archive-search'), '搜索框仍保留')
  assert.equal(window.document.querySelector('.titlebar-meta')?.textContent, '共 2 篇',
    '篇数小字一直是共享 .titlebar-meta（与大字同行）')

  // 搜索：只按关键词过滤当前平铺列表。
  const input = window.document.querySelector('.history-archive-search input') as HTMLInputElement
  await act(async () => {
    input.value = '第二篇'
    input.dispatchEvent(new window.Event('input', { bubbles: true, cancelable: true }))
  })
  assert.equal(window.document.querySelectorAll('.history-archive-entry').length, 1, '搜索应过滤到命中项')
  await act(async () => {
    input.value = ''
    input.dispatchEvent(new window.Event('input', { bubbles: true, cancelable: true }))
  })
  assert.equal(window.document.querySelectorAll('.history-archive-entry').length, 2, '清空关键词恢复全部')

  // 单条移除：条目右上「⋯」→ 二次确认。
  await click('.history-entry-more')
  assert.ok(window.document.body.textContent?.includes('移出阅读历史'), '单条移除仍需确认')
  await click('.ui-btn--danger')
  assert.deepEqual(removed, ['first'], '确认后回调既有业务移除该条')

  // 清空入口由共享 TitleBar 三点菜单承载。
  assert.equal(window.document.querySelector('.history-archive-header-more'), null,
    '页面不再自建私有更多按钮')
  await click('.titlebar-more-trigger')
  const menuItems = [...window.document.querySelectorAll('.titlebar-more-menu button')]
  assert.equal(menuItems.length, 1, '菜单只有「清空阅读记录」一项')
  assert.match(menuItems[0].textContent!, /清空阅读记录/)
  assert.ok(Array.from(menuItems[0].textContent!.trim()).length <= 6, '三点菜单文案不得超过六个字')
  await click('.titlebar-more-menu button')
  assert.ok(window.document.body.textContent?.includes('清空全部阅读记录'), '清空仍需确认')
  await click('.ui-btn--danger')
  assert.equal(cleared, 1, '清空回调仍存在')
} finally {
  await act(async () => root.unmount())
}
console.log('reading-history interactions: open, single remove, clear OK')
