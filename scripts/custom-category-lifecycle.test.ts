import assert from 'node:assert/strict'

import {
  DEFAULT_PREFERENCES,
  addCustomCategory,
  addCustomSource,
  allRegisteredCategories,
  categorySourceIds,
  deleteCustomCategory,
  describeSources,
  isCategoryVisible,
  normalizePreferences,
  orderedCategories,
  renameCategory,
  resetCategoryLayout,
  resolveCategory,
  updateCustomCategory,
  visibleCategories,
} from '../src/sources/preferences'

console.log('Testing custom category lifecycle...')

// 1. Initial state
assert.equal(DEFAULT_PREFERENCES.customCategories?.length ?? 0, 0)
const initialRegistered = allRegisteredCategories(DEFAULT_PREFERENCES)
const initialCount = initialRegistered.length

// 2. Add custom category
// 内置源已移除：分类里的信源必须是真实注册的源，这里先建三个自建源。
const seedOne = addCustomSource(DEFAULT_PREFERENCES, { name: '示例一', label: '示例一', url: 'https://one.example/feed.xml' })
const seedTwo = addCustomSource(seedOne.nextPrefs, { name: '示例二', label: '示例二', url: 'https://two.example/feed.xml' })
const seedThree = addCustomSource(seedTwo.nextPrefs, { name: '示例三', label: '示例三', url: 'https://three.example/feed.xml' })
const seedFour = addCustomSource(seedThree.nextPrefs, { name: '示例四', label: '示例四', url: 'https://four.example/feed.xml' })
const [srcA, srcB, srcC, srcD] = [seedOne, seedTwo, seedThree, seedFour].map((item) => item.newSourceId)
const seededPrefs = seedFour.nextPrefs

const { nextPrefs: prefsWithCustom, newCategoryId } = addCustomCategory(seededPrefs, {
  label: '深度专栏',
  short: '专栏',
  sourceIds: [srcA, srcB, srcC],
})

assert.ok(newCategoryId.startsWith('custom_'))
assert.equal(prefsWithCustom.customCategories?.length, 1)
assert.equal(prefsWithCustom.customCategories[0].label, '深度专栏')
assert.equal(prefsWithCustom.customCategories[0].short, '专栏')
assert.deepEqual(prefsWithCustom.customCategories[0].sourceIds, [srcA, srcB, srcC])

// Check registered and visible categories
const registeredAfterAdd = allRegisteredCategories(prefsWithCustom)
assert.equal(registeredAfterAdd.length, initialCount + 1)
assert.ok(registeredAfterAdd.some((c) => c.id === newCategoryId && c.isCustom))

const visibleAfterAdd = visibleCategories(prefsWithCustom)
assert.ok(visibleAfterAdd.some((c) => c.id === newCategoryId))
assert.ok(isCategoryVisible(newCategoryId, prefsWithCustom))

// 3. Update custom category
const updatedPrefs = updateCustomCategory(prefsWithCustom, newCategoryId, {
  label: '全球极客精选',
  short: '极客',
  sourceIds: [srcB, srcC, srcD],
})

const updatedCategory = updatedPrefs.customCategories?.find((c) => c.id === newCategoryId)
assert.ok(updatedCategory)
assert.equal(updatedCategory.label, '全球极客精选')
assert.equal(updatedCategory.short, '极客')
assert.deepEqual(updatedCategory.sourceIds, [srcB, srcC, srcD])

// 4. Persistence & Normalization roundtrip
const serialized = JSON.stringify(updatedPrefs)
const parsed = JSON.parse(serialized)
const normalized = normalizePreferences(parsed)

assert.equal(normalized.customCategories?.length, 1)
assert.equal(normalized.customCategories[0].id, newCategoryId)
assert.equal(normalized.customCategories[0].label, '全球极客精选')

// 5. Reset category layout (without deleting custom categories)
const resetSoft = resetCategoryLayout(updatedPrefs, { removeCustom: false })
assert.equal(resetSoft.customCategories?.length, 1)
assert.ok(orderedCategories(resetSoft).some((c) => c.id === newCategoryId))

// 6. Reset category layout (with deleting custom categories)
const resetHard = resetCategoryLayout(updatedPrefs, { removeCustom: true })
assert.equal(resetHard.customCategories?.length, 0)
assert.equal(allRegisteredCategories(resetHard).length, initialCount)

// 7. Delete custom category explicitly
const deletedPrefs = deleteCustomCategory(updatedPrefs, newCategoryId)
assert.equal(deletedPrefs.customCategories?.length, 0)
assert.ok(!orderedCategories(deletedPrefs).some((c) => c.id === newCategoryId))
assert.ok(!deletedPrefs.categoryOrder.includes(newCategoryId))
assert.ok(!deletedPrefs.hiddenCategoryIds.includes(newCategoryId))

// 8. 自建信源挂到自建分类：摘要必须能解析 label，不能误显示「未选择信源」
const { nextPrefs: prefsWithRss, newSourceId: customRssId } = addCustomSource(DEFAULT_PREFERENCES, {
  name: 'example.com',
  label: '示例',
  url: 'https://example.com/index.php',
})
const { nextPrefs: prefsRssCategory, newCategoryId: rssCategoryId } = addCustomCategory(prefsWithRss, {
  label: '123214',
  short: '1232',
  sourceIds: [customRssId],
})
assert.equal(describeSources([customRssId]), '未选择信源')
assert.equal(describeSources([customRssId], prefsRssCategory.customSources), '示例')
const rssResolved = resolveCategory(rssCategoryId, prefsRssCategory)
assert.deepEqual(rssResolved.sourceIds, [customRssId])
assert.equal(rssResolved.caption, '示例')

// 9. 重命名是当前预设的显示覆盖，不改注册表 id / 信源归属。
//    内置分类已移除，这里用「全部」这一仅存的内置分类 + 一个自建分类分别验证。
const renamedBuiltinPrefs = normalizePreferences({
  ...DEFAULT_PREFERENCES,
  categoryNames: { mix: { label: '全部订阅', short: '订阅' } },
})
const renamedBuiltin = resolveCategory('mix', renamedBuiltinPrefs)
assert.equal(renamedBuiltin.id, 'mix', '重命名不得改注册表 id')
assert.equal(renamedBuiltin.label, '全部订阅')
assert.equal(renamedBuiltin.short, '订阅')
assert.deepEqual(
  categorySourceIds('mix', renamedBuiltinPrefs),
  categorySourceIds('mix', DEFAULT_PREFERENCES),
  '重命名不得改信源归属',
)

const renamedViaAction = renameCategory(DEFAULT_PREFERENCES, 'mix', '我的全部')
assert.equal(resolveCategory('mix', renamedViaAction).label, '我的全部')
assert.equal(resolveCategory('mix', renamedViaAction).short, '我的全部')

const currentPrefsWithoutNames = { ...DEFAULT_PREFERENCES } as Partial<typeof DEFAULT_PREFERENCES>
delete currentPrefsWithoutNames.categoryNames
assert.equal(
  resolveCategory('mix', currentPrefsWithoutNames as typeof DEFAULT_PREFERENCES).label,
  '全部',
  '没有 categoryNames 时应回落当前 taxonomy 注册表名称',
)

// 自建分类的重命名同样只改显示，id 与信源保持稳定。
const renamedCustom = renameCategory(prefsWithCustom, newCategoryId, '我的专栏')
const renamedCustomCategory = resolveCategory(newCategoryId, renamedCustom)
assert.equal(renamedCustomCategory.id, newCategoryId)
assert.equal(renamedCustomCategory.label, '我的专栏')
assert.deepEqual(
  renamedCustomCategory.sourceIds,
  [srcA, srcB, srcC],
  '重命名自建分类不得丢信源',
)

console.log('custom category lifecycle: all tests passed successfully!')
