/**
 * 列表/详情时间文案：只能展示真实发布时间，不能把抓取时间伪装成「刚刚」。
 * 另有共享整分钟时钟的取值/对齐断言：文案只在整分钟边界前进，切换页面不重算。
 * 用法：npx tsx scripts/article-time.test.ts
 */
import assert from 'node:assert/strict'

import { articleRelativeTime, minuteStamp, nextMinuteDelay, relativeTime } from '../src/lib/time'

const now = Date.parse('2026-08-04T12:00:00+08:00')
const fetchedAt = now
const publishedTwoHoursAgo = now - 2 * 60 * 60 * 1000
const publishedInFourDays = now + 4 * 24 * 60 * 60 * 1000

assert.equal(
  articleRelativeTime({ publishedAt: publishedTwoHoursAgo, hasRealDate: true }, now),
  relativeTime(publishedTwoHoursAgo, now),
)

assert.equal(
  articleRelativeTime({ publishedAt: fetchedAt, hasRealDate: false }, now),
  '时间以原文为准',
)

// 无真实日期时，即使 publishedAt≈now，也不能显示「刚刚」
assert.notEqual(
  articleRelativeTime({ publishedAt: fetchedAt, hasRealDate: false }, now),
  '刚刚',
)

// 预告稿 / 无年份解析落到未来时，应显示绝对日期，而不是「刚刚」
assert.equal(relativeTime(publishedInFourDays, now), '8 月 8 日')
assert.notEqual(relativeTime(publishedInFourDays, now), '刚刚')

// ── 共享整分钟时钟 ────────────────────────────────────────────────
const halfPast = Date.parse('2026-08-04T12:00:30+08:00')
const almostNext = Date.parse('2026-08-04T12:00:59.999+08:00')

// 同一分钟内的任意时刻都归到同一个整分钟快照：切换页面读到的是同一个值
assert.equal(minuteStamp(now), now)
assert.equal(minuteStamp(halfPast), now)
assert.equal(minuteStamp(almostNext), now)

// 快照永远不晚于当前时刻，且差距不足一分钟
for (const sample of [now, halfPast, almostNext]) {
  const stamp = minuteStamp(sample)
  assert.ok(stamp <= sample, 'minuteStamp 不能落到未来')
  assert.ok(sample - stamp < 60_000, 'minuteStamp 最多回落不到一分钟')
}

// 续排延迟：整分钟边界等满一分钟，最后一毫秒只等 1ms，绝不返回 0 或负数
assert.equal(nextMinuteDelay(now), 60_000)
assert.equal(nextMinuteDelay(halfPast), 30_000)
assert.equal(nextMinuteDelay(almostNext), 1)
assert.equal(nextMinuteDelay(now + 1), 59_999)

// 文案对齐后不掉档：整分钟快照与真实时刻算出的文案一致（不会差一分钟）
assert.equal(
  articleRelativeTime({ publishedAt: publishedTwoHoursAgo, hasRealDate: true }, minuteStamp(almostNext)),
  '2 小时前',
)

console.log('article-time: all ok')
