/**
 * 首页频道轨的数据契约：未分组订阅源的顺序与隐藏、频道表顺序、偏好归一化与同步分区。
 *
 * 用法：npx tsx scripts/rail-channel-prefs.test.ts
 */
import assert from 'node:assert/strict'

import {
  DEFAULT_PREFERENCES,
  normalizePreferences,
  railSourceEntries,
  reorderRailSources,
  setRailSourceOrder,
  toggleRailSourceVisible,
} from '../src/sources/preferences'
import { channelViewState, feedChannels } from '../src/sources/feedChannels'
import { pickPreferenceKeys } from '../src/features/webdav/scopes'
import type { NewsSource } from '../src/sources/registry'

const source = (id: string, name: string): NewsSource => ({
  id,
  name,
  label: name,
  group: 'custom',
  kind: 'feed',
  url: `https://example.com/${id}.xml`,
  enabled: true,
  isCustom: true,
})

const prefs = normalizePreferences({
  ...DEFAULT_PREFERENCES,
  customSources: [source('s-1', '甲源'), source('s-2', '乙源'), source('s-3', '丙源')],
  customCategories: [
    { id: 'c-tech', label: '科技', short: '科技', caption: '', sourceIds: ['s-2'], isCustom: true },
  ],
  categoryOrder: ['mix', 'c-tech'],
  railSourceOrder: ['s-3', 's-1'],
  railHiddenSourceIds: ['s-3'],
})

// 1. 归入分组的源由分组代表：只有未分组源进轨道
assert.deepEqual(
  railSourceEntries(prefs).map((entry) => entry.source.id),
  ['s-3', 's-1'],
  '未分组源必须按 railSourceOrder 排序，且不包含已归入分组的源',
)
assert.deepEqual(
  railSourceEntries(prefs).map((entry) => entry.hidden),
  [true, false],
  '隐藏标记必须按 railHiddenSourceIds 解析',
)

// 2. 频道表顺序：历史 → 全部 →（收藏）→ 分组 → 未分组源
assert.deepEqual(
  feedChannels(prefs).map((channel) => channel.id),
  ['ignored', 'mix', 'c-tech', 's-3', 's-1'],
  '频道表必须是 历史 / 全部 / 分组 / 未分组源',
)
assert.deepEqual(
  feedChannels(prefs).map((channel) => channel.fixed),
  [true, true, false, false, false],
  '只有历史与全部是固定频道（无收藏时）',
)
assert.equal(
  feedChannels(prefs).find((channel) => channel.id === 's-3')?.hidden,
  true,
  '轨道频道必须带出隐藏标记，供轨道过滤与面板恢复',
)
assert.equal(
  feedChannels(prefs).find((channel) => channel.id === 'c-tech')?.hidden,
  false,
  '未隐藏的分组必须留在轨道上',
)
assert.ok(
  !feedChannels(prefs).some((channel) => channel.id === 's-2'),
  '已归入分组的源不得再作为独立频道出现',
)

// 收藏是动态固定频道：有收藏时才出现，且排在「全部」之后
const withFavorites = normalizePreferences({ ...prefs, favoriteSourceIds: ['s-1'] })
assert.deepEqual(
  feedChannels(withFavorites).map((channel) => channel.id).slice(0, 3),
  ['ignored', 'mix', 'favorites'],
  '收藏必须固定在「全部」之后',
)
assert.equal(
  feedChannels(withFavorites).find((channel) => channel.id === 'favorites')?.fixed,
  true,
  '收藏是固定频道：不可拖动、不可隐藏',
)

// 隐藏分组仍然算「已归入分组」：其成员不得回到轨道上（只影响显隐，不影响归属）
const hiddenGroup = normalizePreferences({ ...prefs, hiddenCategoryIds: ['c-tech'] })
assert.deepEqual(
  railSourceEntries(hiddenGroup).map((entry) => entry.source.id),
  ['s-3', 's-1'],
  '隐藏分组仍然代表其成员：组内源不得回到轨道上',
)

// 3. 轨道内换位 / 隐藏 / 恢复
assert.deepEqual(
  reorderRailSources(prefs, 's-1', 's-3').railSourceOrder,
  ['s-1', 's-3'],
  '段内换位必须抽出一项插入目标位',
)
assert.deepEqual(
  setRailSourceOrder(prefs, ['s-1']).railSourceOrder,
  ['s-1', 's-3'],
  '整表写入必须补齐未列出的未分组源',
)
assert.deepEqual(
  toggleRailSourceVisible(prefs, 's-1').railHiddenSourceIds,
  ['s-3', 's-1'],
  '隐藏必须追加',
)
assert.deepEqual(
  toggleRailSourceVisible(prefs, 's-3').railHiddenSourceIds,
  [],
  '再次点击必须恢复',
)

// 4. 归一化：未知 id 丢弃、旧数据缺键按空数组、不写迁移
const normalized = normalizePreferences({
  ...DEFAULT_PREFERENCES,
  customSources: [source('s-1', '甲源')],
  railSourceOrder: ['s-1', 'ghost', 's-1'],
  railHiddenSourceIds: ['ghost'],
})
assert.deepEqual(normalized.railSourceOrder, ['s-1'], '轨道顺序必须去重并丢弃未知源')
assert.deepEqual(normalized.railHiddenSourceIds, [], '隐藏表必须丢弃未知源')
const legacy = normalizePreferences({ ...DEFAULT_PREFERENCES, railSourceOrder: undefined, railHiddenSourceIds: undefined })
assert.deepEqual(legacy.railSourceOrder, [], '旧偏好缺键按空数组')
assert.deepEqual(legacy.railHiddenSourceIds, [], '旧偏好缺键按空数组')

// 5. 同步分区：两枚新键属于「订阅与分组」，不得混进设置分区
const subscriptionPart = pickPreferenceKeys(prefs, ['subscriptions'])
const settingsPart = pickPreferenceKeys(prefs, ['settings'])
assert.ok('railSourceOrder' in subscriptionPart, '轨道顺序必须随订阅分区同步')
assert.ok('railHiddenSourceIds' in subscriptionPart, '轨道隐藏必须随订阅分区同步')
assert.ok(!('railSourceOrder' in settingsPart), '轨道顺序不得混进设置分区')

// 6. 频道视图作用域：分组 = 该分组；订阅源 = 全局单源视图（作用域落在「全部」）
assert.deepEqual(
  channelViewState({ kind: 'category', id: 'c-tech' }),
  { categoryId: 'c-tech', sourceId: null },
  '分组频道必须切到该分组并清掉单源筛选',
)
assert.deepEqual(
  channelViewState({ kind: 'source', id: 's-1' }),
  { categoryId: 'mix', sourceId: 's-1' },
  '订阅源频道必须落到「全部 + 该源」，保证从任何分组滑过来都有内容',
)
assert.deepEqual(
  channelViewState({ kind: 'category', id: 'ignored' }),
  { categoryId: 'ignored', sourceId: null },
  '历史频道同样是纯分组视图',
)

console.log('rail channel prefs: ungrouped sources, order/hidden toggles, view scope and sync scope OK')
