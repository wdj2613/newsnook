/**
 * 首页两个观感回归：
 *
 * 1. 横滑邻页预览的日期行必须与正式列表同款类名 —— 正式列表的
 *    `editorial-feed-day` 会被编辑式排版放大到 18px，预览层少了这个类就会在
 *    滑入瞬间让「今天 / 昨天 / 更早」由小突然变大。
 * 2. 从「我的」切回「速闻」是重新挂载，列表不得再播一次由下往上的入场动画：
 *    首次挂载与切页直接标为已露出，只有同一分组内内容更新才保留错落。
 *
 * 用法：node --import tsx scripts/feed-entrance-and-day-label.test.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { feedEntranceMode } from '../src/lib/motion'

const feedSource = readFileSync(resolve('src/screens/FeedScreen.tsx'), 'utf8')
const watchSource = readFileSync(resolve('src/features/sourceWatch/WatchArticleFeed.tsx'), 'utf8')
const magazineCss = readFileSync(resolve('src/styles/editorial-magazine.css'), 'utf8')

// —— 1. 日期标题：预览层与正式列表同款类名 ——

/** 取组件源码：从邻页预览组件（CategoryPeek / ChannelPeek）到 `export const FeedScreen` */
const peekStart = feedSource.search(/const (?:CategoryPeek|ChannelPeek) = memo/)
const peekEnd = feedSource.indexOf('export const FeedScreen')
assert.ok(peekStart >= 0 && peekEnd > peekStart, 'FeedScreen 里应能找到邻页预览（CategoryPeek / ChannelPeek）组件')
const peekSource = feedSource.slice(peekStart, peekEnd)

for (const marker of ['editorial-feed-day-group', 'editorial-feed-day ', 'editorial-feed-rows']) {
  assert.ok(
    peekSource.includes(marker),
    `邻页预览缺少 ${marker.trim()}：日期标题会与正式列表字号不一致`,
  )
}
assert.ok(
  !/className="page-x flex items-center gap-2\.5 pt-5 pb-2"/.test(peekSource),
  '邻页预览的日期行不能退回不带 editorial-feed-day 的裸容器',
)
// 分桶尺子必须同源：预览层也要走 articleGroupBucket，否则历史分组的标签会对不上
assert.ok(
  peekSource.includes('articleGroupBucket('),
  '邻页预览必须用 articleGroupBucket 分桶，与正式列表一致',
)
assert.ok(
  !peekSource.includes('dayBucket('),
  '邻页预览不能再用只按发布时间分桶的 dayBucket',
)

// 正式列表侧不能把这几个类删掉，否则「对齐」就不再成立
for (const marker of ['editorial-feed-day-group', 'editorial-feed-day ', 'editorial-feed-rows']) {
  assert.ok(feedSource.includes(marker), `正式列表缺少 ${marker.trim()}`)
}
// 关注收件箱复用同一套日期行，也必须保留
assert.ok(watchSource.includes('editorial-feed-day '), '关注收件箱的日期行应继续复用 editorial-feed-day')

// 放大规则的来源：日期标题必须用六档字号里的 heading（16px），测试的假设才站得住
assert.match(
  magazineCss,
  /html \.editorial-feed-day > span:first-child \{[\s\S]*?font-size: 16\.0px !important;/,
  'editorial-magazine.css 应把日期标题放大到 heading 档 16px（本测试的前提）',
)

// —— 2. 列表入场：重新挂载不播动画 ——

assert.equal(feedEntranceMode(false, false), 'instant', '首次挂载（含从「我的」切回）必须直接就绪')
assert.equal(feedEntranceMode(true, true), 'instant', '切换分类时整页换新，必须直接就绪')
assert.equal(feedEntranceMode(true, false), 'stagger', '同一分组内内容更新才保留错落入场')

assert.ok(
  feedSource.includes('feedEntranceMode('),
  'FeedScreen 入场判断必须走 feedEntranceMode，避免重新挂载重播动画',
)

// —— 3. 邻页 / 正页的日期行共用同一套 CSS 选择器 ——

const dayLabelSelectorRule = magazineCss.match(/html \.editorial-feed-day > span:first-child \{[\s\S]*?\}/)
assert.ok(dayLabelSelectorRule, '缺少日期标题样式规则')
assert.ok(
  !dayLabelSelectorRule[0].includes('feed-day-group >'),
  '日期标题样式必须按 .editorial-feed-day 命中，不要依赖分组容器的层级',
)

console.log('feed-entrance-and-day-label: 邻页日期字号与正页对齐，切回速闻不再重播列表入场')
