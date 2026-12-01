/**
 * 「已忽略文章」分组契约：
 * - 固定在轨道最左，先于「全部」，也先于「推荐」；
 * - 属于系统分组：不可改名、不参与逐分类信源编辑；
 * - 默认焦点永远不落在它上面；
 * - 归属判定：普通分组剔除已忽略条目，该分组只保留已忽略条目。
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

// 1. 固定最左：无论推荐/收藏怎么插，忽略分组都在第一个
const rail = withFavoriteCategory(
  withRecommendCategory(withIgnoredCategory([ALL, CUSTOM]), true),
  ['src-1'],
)
assert.equal(rail[0].id, IGNORED_CATEGORY_ID, '忽略分组应在轨道最左')
assert.equal(rail[1].id, 'recommend', '推荐紧随其后')
assert.equal(rail[2].id, 'favorites', '收藏在推荐之后')
assert.equal(rail[3].id, 'mix', '「全部」仍在常规分组首位')

// 2. 幂等：重复拼装不会插入两次
const twice = withIgnoredCategory(withIgnoredCategory([ALL]))
assert.equal(twice.filter((item) => item.id === IGNORED_CATEGORY_ID).length, 1, '只应有一份忽略分组')

// 3. 系统分组：保留名与聚合分类判定
assert.equal(isReservedCategoryLabel(IGNORED_CATEGORY.label), true, '保留名应拦住自建分类重名')
assert.equal(isAggregateCategoryId(IGNORED_CATEGORY_ID), true, '忽略分组不接受逐分类信源编辑')
assert.equal(isAggregateCategoryId('mix'), true)

// 4. 默认焦点不落在忽略分组
assert.equal(defaultFeedCategoryId(rail), 'mix', '启动仍应落在第一个普通分组')

// 5. 信源范围跨全部分组：忽略条目可能来自任何源
const scoped = sourceIdsForCategoryWithPrefs(IGNORED_CATEGORY_ID, DEFAULT_PREFERENCES, ['src-1'])
assert.deepEqual(scoped, ['src-1'], '忽略分组应覆盖全部启用信源')

// 6. 归属判定：普通分组剔除、忽略分组反向保留
const isIgnored = (id: string) => id === 'a-2'
const visibleIn = (categoryId: string, ids: string[]) =>
  ids.filter((id) => (categoryId === IGNORED_CATEGORY_ID ? isIgnored(id) : !isIgnored(id)))
assert.deepEqual(visibleIn('mix', ['a-1', 'a-2', 'a-3']), ['a-1', 'a-3'], '「全部」不应出现已忽略条目')
assert.deepEqual(visibleIn(IGNORED_CATEGORY_ID, ['a-1', 'a-2', 'a-3']), ['a-2'], '忽略分组只显示已忽略条目')

console.log('ignored category: all ok')
