/**
 * 横滑契约：左右滑动沿轨道**整串频道**逐个切换（分组与订阅源都在其中），
 * 不再只能滑分组、订阅源必须手点。
 *
 * 两个层次：
 * 1. 真实渲染 ChannelRail，用几何桩驱动 followSwipe，检查指示器在分组与订阅源之间移动；
 * 2. 读源码断言 FeedScreen / App 的接线：顺序取自完整频道表、订阅源提交走统一入口、
 *    横滑不再因「选中了单个源」而关闭。
 *
 * 用法：npx tsx scripts/feed-channel-swipe.test.tsx
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseHTML } from 'linkedom'
import React, { act, createRef } from 'react'

import { feedChannelKey, type FeedChannel } from '../src/sources/feedChannels'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

const { window } = parseHTML('<!doctype html><html><body><div id="root"></div></body></html>')
Object.assign(globalThis, {
  window, document: window.document, Node: window.Node, Element: window.Element,
  HTMLElement: window.HTMLElement, React, IS_REACT_ACT_ENVIRONMENT: true,
})
const prototype = window.HTMLElement.prototype
Object.defineProperty(prototype, 'offsetWidth', { configurable: true, get() { return 80 } })
Object.defineProperty(prototype, 'offsetLeft', {
  configurable: true,
  get() {
    if (this.getAttribute('role') !== 'tab') return 0
    return Array.from(this.parentElement?.querySelectorAll('[role="tab"]') ?? []).indexOf(this) * 100 + 10
  },
})
Object.defineProperty(prototype, 'clientWidth', { configurable: true, get() { return 160 } })
Object.defineProperty(prototype, 'scrollWidth', { configurable: true, get() { return 580 } })

const { createRoot } = await import('react-dom/client')
const { ChannelRail } = await import('../src/components/ChannelRail')

const channels: FeedChannel[] = [
  { key: feedChannelKey('category', 'c-a'), kind: 'category', id: 'c-a', label: '分组甲', fixed: false, hidden: false },
  { key: feedChannelKey('category', 'c-b'), kind: 'category', id: 'c-b', label: '分组乙', fixed: false, hidden: false },
  { key: feedChannelKey('source', 's-1'), kind: 'source', id: 's-1', label: '订阅源一', fixed: false, hidden: false },
]

const indicatorX = (root: HTMLElement): number => {
  const indicator = root.querySelector('.will-change-transform') as HTMLElement | null
  assert.ok(indicator, 'must render a live indicator')
  const match = /translate3d\((-?[\d.]+)px/.exec(indicator.style.transform)
  assert.ok(match, `indicator transform must be a translate3d: ${indicator.style.transform}`)
  return Number(match[1])
}

const mounted: Array<() => Promise<void>> = []

/** 渲染一条轨道并返回指示器当前中心（tab 中心 = 50 + 100 * index，指示器宽 16 → x + 8）。 */
async function mount(options: {
  activeCategoryId: string
  selectedSourceId?: string | null
  onCategoryChange?: (id: string) => void
  onSelectChannel?: (channel: FeedChannel) => void
}) {
  const root = document.createElement('div')
  document.body.appendChild(root)
  const reactRoot = createRoot(root)
  const ref = createRef<{ followSwipe: (offset: number, width: number, ms?: number) => void }>()
  await act(async () => {
    reactRoot.render(
      <ChannelRail
        ref={ref as never}
        channels={channels}
        activeCategoryId={options.activeCategoryId}
        selectedSourceId={options.selectedSourceId ?? null}
        onCategoryChange={options.onCategoryChange ?? (() => {})}
        onSelectChannel={options.onSelectChannel}
      />,
    )
  })
  mounted.push(async () => { await act(async () => reactRoot.unmount()) })
  return { root, ref: ref as unknown as { current: { followSwipe: (o: number, w: number, m?: number) => void } } }
}

try {
  // 1. 激活分组乙时，指示器停在分组乙（index 1 → center 150 → x 142）
  const groupView = await mount({ activeCategoryId: 'c-b' })
  assert.equal(indicatorX(groupView.root), 142, '指示器必须停在当前分组 tab 下')

  // 往左滑 = 看下一个频道：目标正是轨道上的订阅源一（index 2 → center 250）
  await act(async () => groupView.ref.current.followSwipe(-40, 360))
  const towardSource = indicatorX(groupView.root)
  assert.ok(
    towardSource > 142 && towardSource < 242,
    `分组往左滑必须朝订阅源方向移动（得到 ${towardSource}）`,
  )
  await act(async () => groupView.ref.current.followSwipe(0, 360, 0))
  assert.equal(indicatorX(groupView.root), 142, '松手回弹后指示器回到当前分组')

  // 2. 只看订阅源时，指示器停在订阅源（index 2 → center 250 → x 242），横滑仍然可用
  const sourceView = await mount({ activeCategoryId: 'mix', selectedSourceId: 's-1' })
  assert.equal(indicatorX(sourceView.root), 242, '选中订阅源时指示器必须停在源下（横滑不再被关闭）')
  await act(async () => sourceView.ref.current.followSwipe(40, 360))
  const towardGroup = indicatorX(sourceView.root)
  assert.ok(
    towardGroup < 242 && towardGroup > 142,
    `订阅源往右滑必须朝上一个分组方向移动（得到 ${towardGroup}）`,
  )
  await act(async () => sourceView.ref.current.followSwipe(0, 360, 0))

  // 3. 频道轨不再用竖线分隔分组段与订阅源段
  assert.equal(
    sourceView.root.querySelector('.editorial-channel-divider'),
    null,
    '频道轨不再渲染分组/订阅源分隔线',
  )
} finally {
  while (mounted.length) await mounted.pop()!()
}

/* ---- 源码契约 ---- */
const feedSource = read('../src/screens/FeedScreen.tsx')
const appSource = read('../src/App.tsx')
const railSource = read('../src/components/ChannelRail.tsx')

// 横滑顺序来自完整频道表（分组 + 订阅源），不是只筛分组
assert.match(feedSource, /const swipeChannels = useMemo<FeedChannel\[\]>/, '横滑必须基于完整频道表')
assert.match(feedSource, /channels\.filter\(\(channel\) => !channel\.hidden\)/, '频道表只过滤隐藏项，不得再按 kind 筛')
assert.doesNotMatch(feedSource, /swipeCategories/, '旧「只滑分组」的顺序来源必须删除')
assert.match(feedSource, /swipeChannels\[direction === 'next'/, '相邻频道必须从整串频道里取')
assert.doesNotMatch(
  feedSource,
  /const swipeEnabled =[\s\S]{0,160}!selectedSourceId/,
  '选中单个订阅源时不得再关闭横滑',
)
assert.match(
  feedSource,
  /if \(target\.kind === 'source'\) onSelectChannel\?\.\(target\)/,
  '滑到订阅源必须走频道统一入口（全局单源视图），不能只给当前分组塞筛选',
)
assert.match(feedSource, /articlesForChannel\(channel\)/, '邻页预览必须按频道取数（订阅源也能预览）')

// 轨道的跟手插值必须按整串频道算，而不是只数分组
assert.match(railSource, /trackChannels\[targetIndex\]\.key/, '指示器目标必须取自整串频道')
assert.match(railSource, /const activeIndex = trackChannels\.findIndex/, '横滑索引必须按整串频道计算')

// App：统一入口把订阅源落到「全部 + 该源」，并按频道取预览数据
assert.match(appSource, /const handleSelectChannel = useCallback/, 'App 必须提供频道统一入口')
assert.match(appSource, /channelViewState\(channel\)/, '频道入口必须按统一口径解析视图作用域')
assert.match(appSource, /onSelectChannel=\{handleSelectChannel\}/, 'FeedScreen 必须拿到统一入口')
assert.match(appSource, /articlesForChannel=\{articlesForChannel\}/, 'FeedScreen 必须拿到按频道的邻页取数')

console.log('feed channel swipe: whole-rail swiping across groups and sources OK')
