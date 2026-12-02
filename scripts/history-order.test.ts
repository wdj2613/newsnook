/**
 * 首页「历史」分组排序契约（features: 归档时间表 + 分组排序）。
 *
 * 产品要求：历史分组按**加入时间**倒序，新归档的条目排最前，方便及时找回；
 * 普通分组仍按原文发布时间，不受影响。
 *
 * 覆盖：
 * 1. 归档时间表：首次归档写入、重复归档不刷新、脏数据丢弃、超限淘汰最老；
 * 2. 回填：用真实 readAt 补缺失项，不覆盖已有时间；
 * 3. 排序：有时间的按时间倒序在前，无时间的老数据按发布时间兜底在后，顺序稳定；
 * 4. 展示：日期分桶与行内时间标注都跟着归档时间走，缺时间才回落发布时间。
 *
 * 用法：npx tsx scripts/history-order.test.ts
 */
import assert from 'node:assert/strict'

const map = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value) },
    removeItem: (key: string) => { map.delete(key) },
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() { return map.size },
  },
})

const {
  backfillHistoryStamps,
  flushHistoryStamps,
  listHistoryStamps,
  resetHistoryStampsCache,
  stampHistoryEntries,
} = await import('../src/lib/historyStamps')
const { loadHistoryStamps, pruneHistoryStamps, saveHistoryStamps } = await import('../src/lib/storage')
const { sortArticles, sortHistoryArticles } = await import('../src/lib/feedPagination')
const { articleArchivedLabel, articleGroupBucket, dayBucket } = await import('../src/lib/time')
const typecheck = await import('../src/lib/types')
void typecheck

const article = (id: string, publishedAt: number, hasRealDate = true) => ({
  id,
  title: `标题 ${id}`,
  summary: '',
  publishedAt,
  hasRealDate,
  sourceId: 'src',
  sourceName: '站点',
  sourceLabel: 'RSS',
  sourceGroup: 'custom',
  originUrl: `https://example.org/${id}`,
})

// —— 1. 首次归档写入，重复归档不刷新 ——
const HOUR = 60 * 60 * 1000
const now = Date.UTC(2026, 11, 2, 4, 0, 0)

const first = stampHistoryEntries(['a'], now - 3 * HOUR)
assert.ok(first, '首次归档应写入时间')
assert.equal(first!['a'], now - 3 * HOUR, '写入的是传入的归档时刻')
assert.equal(stampHistoryEntries(['a'], now), null, '同一篇再次归档不刷新，列表不会跳动')
assert.equal(listHistoryStamps()['a'], now - 3 * HOUR, '内存表保持首次归档时间')

// 空 id 与空白 id 不入表
assert.equal(stampHistoryEntries([''], now), null, '空 id 不写入')
assert.equal(stampHistoryEntries([], now), null, '空列表不写入')

// 批量归档共用一个时刻
const batch = stampHistoryEntries(['b', 'c'], now - 2 * HOUR)
assert.equal(batch!['b'], now - 2 * HOUR)
assert.equal(batch!['c'], now - 2 * HOUR, '同一次批量归档共享时间戳')

// 流式归档（滚动离开屏幕）按批提交，互不覆盖
const later = stampHistoryEntries(['d'], now - HOUR)
assert.equal(later!['d'], now - HOUR)
assert.equal(later!['a'], now - 3 * HOUR, '新批次不覆盖旧条目的时间')

// —— 2. 落盘与读回 ——
flushHistoryStamps()
const persisted = loadHistoryStamps()
assert.deepEqual(
  Object.keys(persisted).sort(),
  ['a', 'b', 'c', 'd'],
  '时间表已落盘到本机键',
)
assert.equal(persisted['b'], now - 2 * HOUR, '读回的时间与写入一致')

// 脏数据不能污染时间表
map.set('newsnook:history-at:v1', JSON.stringify({ good: 1000, zero: 0, negative: -5, text: 'x', nil: null }))
resetHistoryStampsCache()
assert.deepEqual(loadHistoryStamps(), { good: 1000 }, '只保留正数时间戳')

// 坏 JSON 直接当作空表，不影响历史分组
map.set('newsnook:history-at:v1', '{oops')
assert.deepEqual(loadHistoryStamps(), {}, '坏数据回落为空表')
map.delete('newsnook:history-at:v1')
resetHistoryStampsCache()

// —— 3. 超限淘汰最老 ——
const many: Record<string, number> = {}
for (let i = 0; i < 10; i += 1) many[`k${i}`] = i + 1
const pruned = pruneHistoryStamps(many, 3)
assert.deepEqual(Object.keys(pruned).sort(), ['k7', 'k8', 'k9'], '只保留最近归档的三条')
assert.equal(Object.keys(pruneHistoryStamps({ a: 1 }, 3)).length, 1, '未超限不裁剪')
saveHistoryStamps(many)
assert.equal(Object.keys(loadHistoryStamps()).length, 10, '未超限时原样落盘')

// —— 4. 回填：只补缺失，不覆盖 ——
resetHistoryStampsCache()
stampHistoryEntries(['keep'], now - 5 * HOUR)
const backfilled = backfillHistoryStamps([
  { id: 'keep', readAt: now },
  { id: 'fill', readAt: now - 4 * HOUR },
  { id: 'bad', readAt: 0 },
  { id: '', readAt: now },
])
assert.ok(backfilled, '补了缺失项')
assert.equal(backfilled!['keep'], now - 5 * HOUR, '已有时间不被回填覆盖')
assert.equal(backfilled!['fill'], now - 4 * HOUR, '缺失项用真实 readAt 回填')
assert.ok(!('bad' in backfilled!), '无效时间不写入')
assert.equal(backfillHistoryStamps([{ id: 'keep', readAt: now }]), null, '无可补时不产生新表')

// —— 5. 排序：归档时间倒序在前，无时间的老数据按发布时间兜底在后 ——
const old = article('old', now - 30 * 24 * HOUR) // 一个月前发布
const fresh = article('fresh', now - 20 * 24 * HOUR) // 20 天前发布
const middle = article('middle', now - 10 * 24 * HOUR)
const legacy = article('legacy', now - 2 * 24 * HOUR) // 没有归档时间的老数据
const legacyNewer = article('legacy-newer', now - HOUR)

const input = [legacy, old, fresh, middle, legacyNewer]
const stamps = {
  old: now - 2 * HOUR, // 刚归档的老文章 → 应排最前
  fresh: now - 3 * HOUR,
  middle: now - 4 * HOUR,
}

const ordered = sortHistoryArticles(input, stamps)
assert.deepEqual(
  ordered.map((item) => item.id),
  ['old', 'fresh', 'middle', 'legacy-newer', 'legacy'],
  '归档时间倒序在前（老文章也能排最前），无归档时间的按发布时间排在后面',
)
assert.deepEqual(
  sortHistoryArticles(input, {}).map((item) => item.id),
  ['legacy-newer', 'legacy', 'middle', 'fresh', 'old'],
  '完全没有归档时间时退回发布时间排序（升级前的行为）',
)
assert.deepEqual(
  sortHistoryArticles(input, stamps).map((item) => item.id),
  ordered.map((item) => item.id),
  '同一份时间表重复排序结果一致',
)
assert.notEqual(sortHistoryArticles(input, stamps), input, '返回新数组，不改动入参')

// 普通分组不受影响：仍按发布时间
assert.deepEqual(
  sortArticles([...input]).map((item) => item.id),
  ['legacy-newer', 'legacy', 'middle', 'fresh', 'old'],
  '普通分组仍是原文发布时间倒序',
)

// 无真实日期的条目仍排在最后，不会被归档时间规则的兜底段打乱
const undated = { ...article('undated', now - 40 * 24 * HOUR), hasRealDate: false }
assert.equal(
  sortHistoryArticles([undated, legacyNewer], {}).at(-1)?.id,
  'undated',
  '无真实日期的条目仍在末尾',
)

// —— 6. 展示：分桶与行内标注跟着归档时间走 ——
assert.equal(articleGroupBucket(old, stamps.old, now), '今天', '按归档时间分桶，而不是发布时间')
assert.equal(articleGroupBucket(old, undefined, now), '更早', '没有归档时间时按发布时间分桶')
assert.equal(
  articleGroupBucket(legacyNewer, undefined, now),
  dayBucket(legacyNewer.publishedAt, now),
  '无时间戳老数据回落发布时间（同一个 dayBucket 口径，不随本机时区漂移）',
)

assert.equal(articleArchivedLabel(old, stamps.old, now), '2 小时前', '行内显示加入时间')
assert.equal(articleArchivedLabel(old, undefined, now), '11 月 2 日', '缺归档时间时显示原文时间')
assert.equal(
  articleArchivedLabel({ ...old, hasRealDate: false }, undefined, now),
  '时间以原文为准',
  '无真实日期且无归档时间的条目保持原提示',
)
assert.equal(
  articleArchivedLabel({ ...old, hasRealDate: false }, stamps.old, now),
  '2 小时前',
  '有归档时间时按归档时间显示，不再说「时间以原文为准」',
)

console.log('history-order: stamps, backfill, prune, archived-first sorting and display labels OK')
