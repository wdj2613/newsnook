/**
 * 滚动归档判定（src/lib/feedArchive.ts）契约：
 * - 只有**整条完整**离开屏幕上方才可能归档，露一点也不行；
 * - 完整离开必须**持续超过 1 秒**，中途露出要重新计时；
 * - 按视觉行整行成组，卡片网格里并列的两条不会被拆开；
 * - 已读、已忽略的条目一律跳过。
 * 用法：npx tsx scripts/feed-archive.test.ts
 */
import assert from 'node:assert/strict'

import {
  ARCHIVE_DWELL_MS,
  groupByVisualRow,
  isFullyAbove,
  pickArchivable,
  updateOutSince,
  type ArchiveMeasurement,
} from '../src/lib/feedArchive'

const row = (id: string, top: number, height = 100): ArchiveMeasurement => ({
  id,
  top,
  bottom: top + height,
})
const spacer = (id: string): ArchiveMeasurement => ({ id, top: null, bottom: null })

// —— 1. 完整移出判定：底边必须不再露在屏幕里 ——
assert.equal(isFullyAbove(row('a', -300, 100)), true, '整条在屏幕上方 → 移出')
assert.equal(isFullyAbove(row('a', -100, 100)), true, '底边正好贴住顶端 → 移出')
assert.equal(isFullyAbove(row('a', -99, 100)), false, '还露 1px → 未移出')
assert.equal(isFullyAbove(row('a', 40)), false, '在屏幕内 → 未移出')
assert.equal(isFullyAbove(spacer('a')), false, '量不到高度的占位不算「完整移出」测量')

// 产品要求是「彻底移除屏幕」，因此半掩的行绝不参与归档
const halfVisible = [row('a', -50, 100), row('b', 60, 100)]
const halfGroups = groupByVisualRow(halfVisible)
const halfOut = updateOutSince(new Map([['a', 0]]), halfVisible, 5_000)
assert.equal(halfOut.has('a'), false, '重新露出后立刻清掉旧计时')
assert.deepEqual(
  pickArchivable(['a', 'b'], halfGroups, halfOut, new Set(), 9_000),
  [],
  'a 还露着半条时不能归档',
)

// —— 2. 停留时长：必须超过 1 秒 ——
assert.equal(ARCHIVE_DWELL_MS, 1000, '停留阈值是 1 秒')
const gone: ArchiveMeasurement[] = [row('a', -300, 100), row('b', 50, 100)]
const groups = groupByVisualRow(gone)

const started = updateOutSince(new Map(), gone, 1_000)
assert.equal(started.get('a'), 1_000, '首次完全移出时开始计时')
assert.equal(started.has('b'), false, '仍可见的条目不计时')

assert.deepEqual(
  pickArchivable(['a', 'b'], groups, started, new Set(), 1_500),
  [],
  '只离开 500ms，不归档',
)
assert.deepEqual(
  pickArchivable(['a', 'b'], groups, started, new Set(), 2_000),
  [],
  '刚好 1000ms 仍算「不超过 1s」，不归档',
)
assert.deepEqual(
  pickArchivable(['a', 'b'], groups, started, new Set(), 2_001),
  ['a'],
  '超过 1 秒才归档',
)

// 中途重新露出 → 计时清零，必须重新等满 1 秒
const revealed = updateOutSince(started, [row('a', 10, 100), row('b', 400, 100)], 3_000)
assert.equal(revealed.has('a'), false, '重新露出后计时被清空')
const reGone = updateOutSince(revealed, gone, 4_000)
assert.equal(reGone.get('a'), 4_000, '再次移出从头计时')

// —— 3. 整行成组：并列卡片不能被拆开 ——
const grid = [
  row('a', -300, 100),
  row('b', -300, 100),
  row('c', 40, 100),
  row('d', 40, 100),
]
const gridGroups = groupByVisualRow(grid)
assert.deepEqual(gridGroups, [['a', 'b'], ['c', 'd']], '同一 top 的卡片归为一行')

const gridOut = new Map([
  ['a', 0],
  ['b', 5_000],
])
assert.deepEqual(
  pickArchivable(['a', 'b', 'c', 'd'], gridGroups, gridOut, new Set(), 1_500),
  [],
  '同一行里有一条还没等满，整行都不归档',
)
assert.deepEqual(
  pickArchivable(['a', 'b', 'c', 'd'], gridGroups, gridOut, new Set(), 6_001),
  ['a', 'b'],
  '整行都到点后整行一起归档，仍在屏幕内的行不受影响',
)

// 头部必须连续：第一行没到点，后面的行再久也不越过它
const onePerRow = [['a'], ['b'], ['c'], ['d']]
assert.deepEqual(
  pickArchivable(['a', 'b', 'c', 'd'], onePerRow, new Map([['a', 9_000], ['b', 0]]), new Set(), 10_000),
  [],
  '第一行刚好 1 秒不算超过，后面更久的行也不越过它',
)
assert.deepEqual(
  pickArchivable(['a', 'b', 'c', 'd'], onePerRow, new Map([['a', 8_000], ['b', 8_500]]), new Set(), 10_000),
  ['a', 'b'],
  '连续的前缀一起归档，遇到没到点的行就停',
)

// —— 4. 跳过已读与已忽略 ——
const mixedOut = new Map([
  ['a', 0],
  ['b', 0],
])
assert.deepEqual(
  pickArchivable(['a', 'b'], gridGroups, mixedOut, new Set(['a']), 5_000),
  ['b'],
  '已读条目不出现在归档列表里',
)
assert.deepEqual(
  pickArchivable(['a', 'b'], gridGroups, mixedOut, new Set(['a', 'b']), 5_000),
  [],
  '都已读/已忽略时无需提交',
)

// 整行都在 skip 里时不该阻塞后面的行
const skipWholeRow = new Map([
  ['a', 0],
  ['b', 0],
  ['c', 0],
  ['d', 0],
])
assert.deepEqual(
  pickArchivable(['a', 'b', 'c', 'd'], gridGroups, skipWholeRow, new Set(['a', 'b']), 5_000),
  ['c', 'd'],
  '跳过的整行不阻塞后续归档',
)

// —— 5. 窗口化占位：位置未知时按邻居推断，宁可漏一轮也不误伤 ——
// 占位跟在已测量条目后面，沿用同一行，不会把一行拆开
const windowedSameRow: ArchiveMeasurement[] = [row('a', -300, 100), spacer('a-stub')]
assert.deepEqual(
  groupByVisualRow(windowedSameRow),
  [['a', 'a-stub']],
  '占位跟随前一条已测量的行',
)

// 后面的条目还在屏幕里 → 前面的占位位置未知，保守地不归档
const unknownBelow: ArchiveMeasurement[] = [spacer('far'), row('near', 90, 100)]
const unknownOut = updateOutSince(new Map(), unknownBelow, 1_000)
assert.equal(unknownOut.has('far'), false, '推断不出位置时不进入计时')
assert.deepEqual(
  pickArchivable(['far', 'near'], groupByVisualRow(unknownBelow), unknownOut, new Set(), 9_000),
  [],
  '位置未知的占位不能越过仍在屏幕内的条目归档',
)

// 后面的条目已经在视口上方 → 前面的占位必然也在上方，可以归档
const knownAbove: ArchiveMeasurement[] = [
  { ...spacer('far-1'), assumedAbove: true },
  { ...spacer('far-2'), assumedAbove: true },
  row('measured', -120, 100),
]
const aboveOut = updateOutSince(new Map(), knownAbove, 1_000)
assert.equal(aboveOut.get('far-1'), 1_000, '已确认在上方的占位正常计时')
assert.deepEqual(
  pickArchivable(
    ['far-1', 'far-2', 'measured'],
    groupByVisualRow(knownAbove),
    aboveOut,
    new Set(),
    5_000,
  ),
  ['far-1', 'far-2', 'measured'],
  '远端占位不会漏归档',
)

// —— 6. 单列列表：每条自成一行 ——
const single = [row('a', -300), row('b', -150), row('c', 40)]
const singleGroups = groupByVisualRow(single)
assert.deepEqual(singleGroups, [['a'], ['b'], ['c']], '单列布局每条一行')
const singleOut = updateOutSince(new Map(), single, 0)
assert.deepEqual(
  pickArchivable(['a', 'b', 'c'], singleGroups, singleOut, new Set(), 1_001),
  ['a', 'b'],
  '整块滑出的连续前缀一次归档',
)

console.log('feed-archive: full-exit + 1s dwell + whole-row grouping OK')
