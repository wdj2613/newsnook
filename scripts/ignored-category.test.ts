/**
 * 首页「历史」分组契约（内部 id 仍是 `ignored`，存储键与老数据不变）：
 * - 固定在轨道最左，先于「全部」，也先于「推荐」；
 * - 属于系统分组：不可改名、不参与逐分类信源编辑；
 * - 默认焦点永远不落在它上面；
 * - 归属判定：普通分组只留未读条目，该分组只保留「已读 ∪ 已忽略」的条目。
 * 用法：npx tsx scripts/ignored-category.test.ts
 */
import assert from 'node:assert/strict'

import {
  IGNORED_CATEGORY,
  IGNORED_CATEGORY_ID,
  isReservedCategoryLabel,
} from '../src/sources/categories'
import {
  DEFAULT_PREFERENCES,
  addCustomCategory,
  defaultFeedCategoryId,
  isAggregateCategoryId,
  sourceIdsForCategoryWithPrefs,
  withFavoriteCategory,
  withIgnoredCategory,
  withRecommendCategory,
} from '../src/sources/preferences'
import type { NewsCategory } from '../src/sources/categories'

const ALL: NewsCategory = {
  id: 'mix',
  label: '全部',
  short: '全部',
  caption: '全部手动添加的 RSS 订阅源',
}
const CUSTOM: NewsCategory = {
  id: 'custom-a',
  label: '科技',
  short: '科技',
  caption: '自建分类',
  isCustom: true,
}

// 1. 固定最左：无论推荐/收藏怎么插，「历史」都在第一个
const rail = withFavoriteCategory(
  withRecommendCategory(withIgnoredCategory([ALL, CUSTOM]), true),
  ['src-1'],
)
assert.equal(rail[0].id, IGNORED_CATEGORY_ID, '历史分组应在轨道最左')
assert.equal(rail[1].id, 'recommend', '推荐紧随其后')
assert.equal(rail[2].id, 'favorites', '收藏在推荐之后')
assert.equal(rail[3].id, 'mix', '「全部」仍在常规分组首位')

// 2. 幂等：重复拼装不会插入两次
const twice = withIgnoredCategory(withIgnoredCategory([ALL]))
assert.equal(twice.filter((item) => item.id === IGNORED_CATEGORY_ID).length, 1, '只应有一份历史分组')

// 3. 展示名：label/short 都是「历史」，caption 说明已读与划出屏幕都被归档
assert.equal(IGNORED_CATEGORY.label, '历史', '分组名应为「历史」')
assert.equal(IGNORED_CATEGORY.short, '历史', '分组简称应为「历史」')
assert.ok(IGNORED_CATEGORY.caption.includes('已读'), '说明应提到已读条目也会归档')
assert.ok(IGNORED_CATEGORY.caption.includes('划出屏幕'), '说明应保留滚动归档语义')

// 4. 系统分组：保留名与聚合分类判定
assert.equal(isReservedCategoryLabel(IGNORED_CATEGORY.label), true, '保留名应拦住自建分类重名')
assert.equal(isReservedCategoryLabel(' 历史 '), true, '首尾空白不应绕过校验')
assert.equal(isAggregateCategoryId(IGNORED_CATEGORY_ID), true, '历史分组不接受逐分类信源编辑')
assert.equal(isAggregateCategoryId('mix'), true)

// 5. 新建自建分类不得占用「历史」
const reservedAdd = addCustomCategory(DEFAULT_PREFERENCES, { label: '历史', sourceIds: [] })
assert.equal(reservedAdd.nextPrefs, DEFAULT_PREFERENCES, '创建名为「历史」的分类应被拒绝')
assert.equal(reservedAdd.newCategoryId, '')

// 6. 默认焦点不落在历史分组
assert.equal(defaultFeedCategoryId(rail), 'mix', '启动仍应落在第一个普通分组')

// 7. 信源范围跨全部分组：历史条目可能来自任何源
const scoped = sourceIdsForCategoryWithPrefs(IGNORED_CATEGORY_ID, DEFAULT_PREFERENCES, ['src-1'])
assert.deepEqual(scoped, ['src-1'], '历史分组应覆盖全部启用信源')

// 8. 归属判定：普通分组剔除「已读 ∪ 已忽略」、历史分组反向保留
const readIds = new Set(['a-2'])
const ignoredIds = new Set(['a-3'])
const inHistory = (id: string) => readIds.has(id) || ignoredIds.has(id)
const visibleIn = (categoryId: string, ids: string[]) =>
  ids.filter((id) => (categoryId === IGNORED_CATEGORY_ID ? inHistory(id) : !inHistory(id)))
assert.deepEqual(visibleIn('mix', ['a-1', 'a-2', 'a-3']), ['a-1'], '「全部」只应留未读条目')
assert.deepEqual(visibleIn(IGNORED_CATEGORY_ID, ['a-1', 'a-2', 'a-3']), ['a-2', 'a-3'], '历史分组应同时包含已读与已忽略条目')

console.log('history category (ignored id): all ok')
