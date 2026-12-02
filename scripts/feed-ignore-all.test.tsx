/**
 * 首页普通分组末端的「忽略全部」契约（src/screens/FeedScreen.tsx）。
 *
 * 产品要求：非「历史」分组把列表滑到最底下时，末端出现一个【忽略全部】按钮；
 * 二次确认后把上方所有文章一次性移进「历史」（复用滚动归档同一条通道）。
 *
 * 覆盖：
 * 1. 显示条件：普通分组有文章才出现；历史分组、空列表、单源页（未传回调）都不出现；
 * 2. 二次确认：点按钮先弹确认框，取消不归档；
 * 3. 确认后：回调收到当前列表全部 id（一次提交），列表清空后显示「已归入历史」空态。
 *
 * 用法：npx tsx scripts/feed-ignore-all.test.tsx
 */
import assert from 'node:assert/strict'
import { parseHTML } from 'linkedom'
import React, { act, useState } from 'react'

import type { Article } from '../src/lib/types'

const { window } = parseHTML('<html><body><div id="root"></div></body></html>')
window.requestAnimationFrame = (cb: FrameRequestCallback) => setTimeout(cb, 0) as unknown as number
window.cancelAnimationFrame = (id: number) => clearTimeout(id)
window.matchMedia = ((query: string) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {},
})) as unknown as typeof window.matchMedia
Object.assign(globalThis, {
  window,
  document: window.document,
  Node: window.Node,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  requestAnimationFrame: window.requestAnimationFrame,
  cancelAnimationFrame: window.cancelAnimationFrame,
  MutationObserver: window.MutationObserver,
  // animejs（列表入场动画）会 instanceof 这几个构造器
  NodeList: window.NodeList,
  HTMLCollection: window.NodeList,
  SVGElement: window.SVGElement,
  React,
  IS_REACT_ACT_ENVIRONMENT: true,
})

const { createRoot } = await import('react-dom/client')
const { FeedScreen } = await import('../src/screens/FeedScreen')

const now = Date.now()
const makeArticle = (id: string): Article => ({
  id,
  title: `标题 ${id}`,
  summary: '',
  publishedAt: now,
  hasRealDate: true,
  sourceId: 'src-1',
  sourceName: '示例源',
  sourceLabel: 'RSS',
  sourceGroup: 'custom',
  originUrl: `https://example.org/${id}`,
})

const noop = () => {}
const root = createRoot(document.getElementById('root')!)
const host = document.getElementById('root')!

function findByText(text: string): HTMLButtonElement | null {
  return (
    ([...host.querySelectorAll('button')] as HTMLButtonElement[]).find(
      (button) => (button.textContent ?? '').trim() === text,
    ) ?? null
  )
}

async function render(node: React.ReactElement) {
  await act(async () => {
    root.render(node)
  })
}

const articles = [makeArticle('a-1'), makeArticle('a-2'), makeArticle('a-3')]

// —— 1. 普通分组：有文章时末端出现按钮 ——
await render(
  <FeedScreen
    title="有所闻X"
    caption="全部"
    articles={articles}
    statuses={[]}
    refreshing={false}
    readIds={new Set()}
    laterIds={new Set()}
    categoryId="mix"
    onOpen={noop}
    onRefresh={async () => {}}
    onIgnoreArticles={noop}
  />,
)
const ignoreAll = findByText('忽略全部')
assert.ok(ignoreAll, '普通分组有文章时，列表末端必须出现「忽略全部」')
assert.ok(
  ignoreAll.parentElement?.textContent?.includes('3 篇'),
  '按钮附近应说明将移动多少篇，数量要与当前列表一致',
)

// —— 2. 历史分组：不出现（历史本身不参与归档） ——
await render(
  <FeedScreen
    title="有所闻X"
    caption="历史"
    articles={articles}
    statuses={[]}
    refreshing={false}
    readIds={new Set()}
    laterIds={new Set()}
    categoryId="ignored"
    onOpen={noop}
    onRefresh={async () => {}}
    onIgnoreArticles={noop}
  />,
)
assert.equal(findByText('忽略全部'), null, '历史分组不能出现「忽略全部」')

// —— 3. 空列表：不出现 ——
await render(
  <FeedScreen
    title="有所闻X"
    caption="全部"
    articles={[]}
    statuses={[]}
    refreshing={false}
    readIds={new Set()}
    laterIds={new Set()}
    categoryId="mix"
    onOpen={noop}
    onRefresh={async () => {}}
    onIgnoreArticles={noop}
  />,
)
assert.equal(findByText('忽略全部'), null, '没有文章时不出现「忽略全部」')

// —— 4. 单源页（未传归档回调）：不出现 ——
await render(
  <FeedScreen
    title="示例源"
    caption="example.org"
    articles={articles}
    statuses={[]}
    refreshing={false}
    readIds={new Set()}
    laterIds={new Set()}
    onOpen={noop}
    onRefresh={async () => {}}
  />,
)
assert.equal(findByText('忽略全部'), null, '未接线归档回调的列表（单源页）不出现「忽略全部」')

// —— 4b. 刷新中：入口仍在但禁用，避免按正在重建的列表归档 ——
await render(
  <FeedScreen
    title="有所闻X"
    caption="全部"
    articles={articles}
    statuses={[]}
    refreshing
    readIds={new Set()}
    laterIds={new Set()}
    categoryId="mix"
    onOpen={noop}
    onRefresh={async () => {}}
    onIgnoreArticles={noop}
  />,
)
const busyTrigger = findByText('忽略全部')
assert.ok(busyTrigger, '刷新中入口仍应可见，只是暂时不可用')
assert.equal(busyTrigger.disabled, true, '刷新中不能提交整屏归档')

// —— 5/6. 二次确认 + 一次性归档当前列表 ——
let archivedBatches: string[][] = []

let switchedCategory: string | null = null

function Harness({ initial }: { initial: Article[] }) {
  const [list, setList] = useState(initial)
  const [ignored, setIgnored] = useState<Set<string>>(() => new Set())
  return (
    <FeedScreen
      title="有所闻X"
      caption="全部"
      articles={list}
      statuses={[]}
      refreshing={false}
      readIds={new Set()}
      laterIds={new Set()}
      ignoredIds={ignored}
      categoryId="mix"
      onCategoryChange={(id) => {
        switchedCategory = id
      }}
      onOpen={noop}
      onRefresh={async () => {}}
      onIgnoreArticles={(ids) => {
        archivedBatches.push([...ids])
        setIgnored((prev) => new Set([...prev, ...ids]))
        setList((prev) => prev.filter((article) => !ids.includes(article.id)))
      }}
    />
  )
}

archivedBatches = []
switchedCategory = null
await render(<Harness initial={articles} />)

const trigger = findByText('忽略全部')
assert.ok(trigger, '确认流程：按钮应可见')
await act(async () => {
  trigger.click()
})
const dialog = host.querySelector('[role="dialog"]')
assert.ok(dialog, '点击后必须先弹主题内确认框，而不是直接归档')
assert.ok(dialog.textContent?.includes('忽略全部文章'), '确认框标题应说明操作')
assert.ok(dialog.textContent?.includes('3 篇文章'), '确认框应说明将移动的篇数')
assert.deepEqual(archivedBatches, [], '确认前不能归档')

const cancel = ([...dialog.querySelectorAll('button')] as HTMLButtonElement[]).find(
  (button) => (button.textContent ?? '').trim() === '取消',
)
assert.ok(cancel, '确认框必须有取消按钮')
await act(async () => {
  cancel.click()
})
assert.equal(host.querySelector('[role="dialog"]'), null, '取消后确认框应关闭')
assert.deepEqual(archivedBatches, [], '取消不应归档')

await act(async () => {
  findByText('忽略全部')!.click()
})
const confirm = ([...host.querySelectorAll('[role="dialog"] button')] as HTMLButtonElement[]).find(
  (button) => (button.textContent ?? '').trim() === '移到历史',
)
assert.ok(confirm, '确认按钮文案应为「移到历史」')
await act(async () => {
  confirm.click()
})

assert.deepEqual(
  archivedBatches,
  [['a-1', 'a-2', 'a-3']],
  '确认后应以一次调用把当前列表全部 id 交给归档通道',
)
assert.equal(host.querySelector('[role="dialog"]'), null, '归档后确认框应关闭')
assert.equal(findByText('忽略全部'), null, '列表清空后不再显示「忽略全部」')
assert.ok(
  host.textContent?.includes('这些文章都已归入「历史」'),
  '刚归档完的空态应说明已归入历史，而不是提示下拉刷新',
)
const goHistory = findByText('去历史看看')
assert.ok(goHistory, '空态应提供跳到历史分组的入口')
await act(async () => {
  goHistory.click()
})
assert.equal(switchedCategory, 'ignored', '「去历史看看」应切到历史分组')

console.log('feed ignore-all: all ok')
