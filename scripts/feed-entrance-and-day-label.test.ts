/**
 * 速闻列表的两条观感回归：
 *
 * 1. 列表不再渲染「今天 / 昨天 / 更早」日期行：正页与邻页预览都必须是同款
 *    平铺结构，否则横滑落位时会先看到日期行、随后又消失。
 * 2. 横滑切换任意频道（分组或订阅源）都不得重播列表入场动画：
 *    订阅源频道共用 `mix` 分组，入场必须按频道 key 判断而不是分类 id。
 *
 * 用法：node --import tsx scripts/feed-entrance-and-day-label.test.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { feedEntranceMode } from '../src/lib/motion'

const feedSource = readFileSync(resolve('src/screens/FeedScreen.tsx'), 'utf8')
const appSource = readFileSync(resolve('src/App.tsx'), 'utf8')
const watchSource = readFileSync(resolve('src/features/sourceWatch/WatchArticleFeed.tsx'), 'utf8')
const magazineCss = readFileSync(resolve('src/styles/editorial-magazine.css'), 'utf8')

// —— 1. 文章列表不再有日期文字 ——

/** 取组件源码：从邻页预览组件（CategoryPeek / ChannelPeek）到 `export const FeedScreen` */
const peekStart = feedSource.search(/const (?:CategoryPeek|ChannelPeek) = memo/)
const peekEnd = feedSource.indexOf('export const FeedScreen')
assert.ok(peekStart >= 0 && peekEnd > peekStart, 'FeedScreen 里应能找到邻页预览（CategoryPeek / ChannelPeek）组件')
const peekSource = feedSource.slice(peekStart, peekEnd)

assert.ok(
  !feedSource.includes('editorial-feed-day'),
  '速闻正页不得再渲染「今天 / 昨天 / 更早」日期行',
)
assert.ok(
  !peekSource.includes('editorial-feed-day'),
  '邻页预览也不得再渲染日期行，否则横滑落位会看到文字消失的跳变',
)
assert.ok(
  !feedSource.includes('articleGroupBucket'),
  '去掉日期文字后正页无需再按日期分桶',
)
assert.ok(feedSource.includes('editorial-feed-rows'), '正页应继续复用统一的卡片行容器')
assert.ok(peekSource.includes('editorial-feed-rows'), '邻页预览必须与正页共用同一套卡片行容器')
assert.match(
  peekSource,
  /articles\.slice\(startIndex, startIndex \+ 8\)/,
  '邻页预览仍只渲染 8 条，起点改为书签锚点，避免深层滚动时预览空白',
)
assert.ok(
  peekSource.includes('bookmark'),
  '邻页预览必须接收频道书签（滚动位置 + 锚点），否则切回深层滚动过的频道会先闪空白',
)
assert.doesNotMatch(
  peekSource,
  /translateY\(-\$\{scrollTop\}/,
  '预览不得再按 scrollTop 整体上移：只有 8 条内容时深层滚动会露出空白页',
)

// —— 1b. 日期口径：预览与正式列表必须都用归档时间 ——

assert.match(
  peekSource,
  /archivedAt=\{archivedStamps\?\.\[article\.id\]\}/,
  '邻页预览必须把归档时间传给行内日期，否则从「全部」滑到「历史」落位时日期会变',
)
assert.match(
  feedSource,
  /archivedStamps=\{archivedStampsFor\(prevChannel\)\}/,
  '左侧预览必须按频道传入归档时间表',
)
assert.match(
  feedSource,
  /archivedStamps=\{archivedStampsFor\(nextChannel\)\}/,
  '右侧预览必须按频道传入归档时间表',
)
assert.ok(
  feedSource.includes('onPrepareHistory'),
  '历史频道成为邻页时必须提前补齐归档时间（预览先看到的就是最终日期）',
)
assert.match(
  appSource,
  /onPrepareHistory=\{ensureHistoryStamps\}/,
  'App 必须把归档时间补齐入口交给 FeedScreen',
)
assert.match(
  appSource,
  /const ensureHistoryStamps = useCallback\(\(\) => \{[\s\S]*?backfillHistoryStamps\(/,
  '归档时间补齐必须收敛到 ensureHistoryStamps，由历史页与邻页预览共用',
)
assert.ok(
  feedSource.includes('groupStampOf('),
  '历史分组的行内时间仍应按归档时间显示',
)

// 关注动态列表本次保留日期行，因此共用样式不能删。
assert.ok(watchSource.includes('editorial-feed-day '), '关注动态列表的日期行应保持不变')
assert.match(
  magazineCss,
  /html \.editorial-feed-day > span:first-child \{[\s\S]*?font-size: 16\.0px !important;/,
  'editorial-magazine.css 应保留日期行样式（关注动态仍在使用）',
)

// —— 2. 列表入场：切频道直接就绪，不重播下滑动画 ——

assert.equal(
  feedEntranceMode(null, { channelKey: 'a', count: 3 }),
  'instant',
  '首次挂载（含从「我的」切回）必须直接就绪',
)
assert.equal(
  feedEntranceMode({ channelKey: 'a', count: 3 }, { channelKey: 'b', count: 3 }),
  'instant',
  '切换频道时整页换新，必须直接就绪',
)
assert.equal(
  feedEntranceMode({ channelKey: 'a', count: 0 }, { channelKey: 'a', count: 5 }),
  'instant',
  '空列表被第一次填满不播入场：切到冷门分组后数据晚到，列表不能从下方滑上来',
)
assert.equal(
  feedEntranceMode({ channelKey: 'a', count: 3 }, { channelKey: 'a', count: 6 }),
  'stagger',
  '同一频道且已有内容时才保留错落入场（刷新 / 分页 / 已读）',
)

assert.ok(
  feedSource.includes('feedEntranceMode('),
  'FeedScreen 入场判断必须走 feedEntranceMode，避免重新挂载重播动画',
)
assert.match(
  feedSource,
  /feedEntranceMode\(entranceStateRef\.current, next\)/,
  '入场必须按「频道 key + 上一次是否已有内容」判断：只看频道 key 会把数据晚到误判成同页更新',
)
assert.ok(
  feedSource.includes('swipePhaseRef'),
  '横滑手势期间必须禁止纵向入场，列表只做水平位移',
)
assert.match(
  feedSource,
  /revealItems\(listRef\.current, reduced, '\[data-reveal\]', \{ lift: false \}\)/,
  '速闻列表入场只淡入、不做 16px 上移：文章列表只允许左右滑动',
)
assert.ok(
  !feedSource.includes('entranceCategoryRef'),
  '不得再按 categoryId 判断入场，否则订阅源之间横滑会重播下滑动画',
)

console.log('feed-entrance-and-day-label: 日期行已移除，切频道与数据晚到都不再重播纵向入场')
