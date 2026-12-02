/**
 * 内置源与内置分类已随精简移除（`SOURCES` 为 `[]`，`CATEGORIES` 只剩「全部」），
 * 因此本用例改用**用户自建分类 + 自建源**，验证同一套产品逻辑仍然成立：
 * 「某信源已被其他分类引用」的提示（`sourceUsageByOtherCategories`）、
 * 分类的实际信源集合（`categorySourceIds`）与新分类创建（`addCustomCategory`）。
 *
 * 语义与旧用例逐条对应：排除自身、同一源被两个分类引用时映射里两项、
 * 隐藏分类后提示消失、两个分类同名 label 时各计一次。
 */
import assert from 'node:assert/strict'

import { findCategory } from '../src/sources/categories'
import {
  DEFAULT_PREFERENCES,
  addCustomCategory,
  addCustomSource,
  categorySourceIds,
  sourceUsageByOtherCategories,
} from '../src/sources/preferences'

console.log('Testing sourceUsageByOtherCategories...')

// 用户自建订阅源：真实路径走 addCustomSource，自带 custom_ 前缀的 id。
const withAlpha = addCustomSource(DEFAULT_PREFERENCES, {
  name: '示例资讯',
  label: '示例',
  url: 'https://example.com/alpha.xml',
})
const alphaSourceId = withAlpha.newSourceId
const withBeta = addCustomSource(withAlpha.nextPrefs, {
  name: '示例观察',
  label: '观察',
  url: 'https://example.com/beta.xml',
})
const betaSourceId = withBeta.newSourceId
const prefsWithSources = withBeta.nextPrefs
assert.ok(alphaSourceId.startsWith('custom_'))
assert.ok(betaSourceId.startsWith('custom_'))

// 自建分类「科技」独占两个源，自建分类「财经」只引用 alpha。
const { nextPrefs: prefsWithTech, newCategoryId: techCategoryId } = addCustomCategory(
  prefsWithSources,
  { label: '科技', short: '科技', sourceIds: [alphaSourceId, betaSourceId] },
)
const { nextPrefs: prefsWithOverlap, newCategoryId: financeCategoryId } = addCustomCategory(
  prefsWithTech,
  { label: '财经', short: '财经', sourceIds: [alphaSourceId] },
)

// 分类的默认信源集合：自建分类以自身 sourceIds 为唯一定义。
const techDefaults = categorySourceIds(techCategoryId, prefsWithOverlap)
assert.deepEqual(techDefaults, [alphaSourceId, betaSourceId])

// 编辑「科技」不得把自己算成占用：排除自身后只剩「财经」；未被别人引用的源不出现。
const techEditMap = sourceUsageByOtherCategories(prefsWithOverlap, techCategoryId)
assert.deepEqual(techEditMap[alphaSourceId], ['财经'])
assert.ok(!techEditMap[alphaSourceId]?.includes('科技'))
assert.equal(techEditMap[betaSourceId], undefined)

// 编辑「财经」排除自身，但仍看得到「科技」。
const financeEditMap = sourceUsageByOtherCategories(prefsWithOverlap, financeCategoryId)
assert.deepEqual(financeEditMap[alphaSourceId], ['科技'])
assert.ok(!financeEditMap[alphaSourceId]?.includes('财经'))

// 聚合分类「全部」不参与逐分类引用提示。
for (const labels of Object.values(financeEditMap)) {
  assert.ok(!labels.includes(findCategory('mix').label))
}

// 不传 excludeCategoryId：同一源出现在两个分类，映射里就是两项，且按首页轨道顺序。
const allCategoriesMap = sourceUsageByOtherCategories(prefsWithOverlap)
assert.equal(allCategoriesMap[alphaSourceId]?.length, 2)
assert.deepEqual(allCategoriesMap[alphaSourceId], ['科技', '财经'])

// 新建第三个分类也挂上同一个源：编辑它时，另外两个分类都提示为占用。
const { nextPrefs: prefsWithColumn, newCategoryId: columnCategoryId } = addCustomCategory(
  prefsWithOverlap,
  { label: '我的专栏', short: '专栏', sourceIds: [alphaSourceId] },
)
const threeCategoriesMap = sourceUsageByOtherCategories(prefsWithColumn)
assert.deepEqual(threeCategoriesMap[alphaSourceId], ['科技', '财经', '我的专栏'])

const editingColumnMap = sourceUsageByOtherCategories(prefsWithColumn, columnCategoryId)
assert.deepEqual(editingColumnMap[alphaSourceId], ['科技', '财经'])
assert.ok(!editingColumnMap[alphaSourceId]?.includes('我的专栏'))

// 自建分类按创建顺序排在轨道上，最早的「科技」是映射里的第一项。
assert.equal(allCategoriesMap[alphaSourceId]?.[0], '科技')

// 隐藏「财经」后，它的引用提示随之消失。
const prefsFinanceHidden = {
  ...prefsWithOverlap,
  hiddenCategoryIds: [...prefsWithOverlap.hiddenCategoryIds, financeCategoryId],
}
const hiddenFinanceMap = sourceUsageByOtherCategories(prefsFinanceHidden, techCategoryId)
assert.equal(hiddenFinanceMap[alphaSourceId], undefined)

// 两个自建分类取同名 label 时，各自计一次引用（提示里出现两条同名项）。
const { nextPrefs: prefsSameLabel } = addCustomCategory(prefsWithOverlap, {
  label: '科技',
  short: '科技2',
  sourceIds: [alphaSourceId],
})
const sameLabelMap = sourceUsageByOtherCategories(prefsSameLabel, financeCategoryId)
assert.equal(sameLabelMap[alphaSourceId]?.filter((label) => label === '科技').length, 2)

console.log('sourceUsageByOtherCategories: ok')
