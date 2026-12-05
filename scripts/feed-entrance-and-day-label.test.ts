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
  /articles\.slice\(0, 8\)/,
  '邻页预览仍只渲染前 8 条，避免横滑拖拽时三页 DOM 爆炸',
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

assert.equal(feedEntranceMode(false, false), 'instant', '首次挂载（含从「我的」切回）必须直接就绪')
assert.equal(feedEntranceMode(true, true), 'instant', '切换频道时整页换新，必须直接就绪')
assert.equal(feedEntranceMode(true, false), 'stagger', '同一频道内内容更新才保留错落入场')

assert.ok(
  feedSource.includes('feedEntranceMode('),
  'FeedScreen 入场判断必须走 feedEntranceMode，避免重新挂载重播动画',
)
assert.match(
  feedSource,
  /feedEntranceMode\(\s*entranceSeededRef\.current,\s*entranceChannelRef\.current !== activeChannelKey,/,
  '入场必须按频道 key 判断：订阅源共用 mix 分组，按 categoryId 会把源间横滑误判成同页更新',
)
assert.ok(
  !feedSource.includes('entranceCategoryRef'),
  '不得再按 categoryId 判断入场，否则订阅源之间横滑会重播下滑动画',
)

console.log('feed-entrance-and-day-label: 日期行已移除，横滑切频道不再重播入场动画')
