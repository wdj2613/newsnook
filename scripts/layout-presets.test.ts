/**
 * Layout preset contracts for the slimmed product.
 *
 * The fork ships no built-in RSS sources and no built-in taxonomy: every built-in preset resolves to
 * the single aggregate rail「全部」(mix), and all real content comes from user-added subscriptions and
 * user-created categories. These assertions lock that shape plus the snapshot lifecycle around it:
 * - normalize keeps only registered / custom ids and rejects crafted values
 * - legacy layouts are still materialized as custom categories instead of being guessed
 * - built-in presets all resolve to「我的订阅」/ mix and cannot drift into per-preset taxonomies
 * - snapshot <-> runtime round-trips, user presets, overrides and factory restore keep working
 */
import assert from 'node:assert/strict'

import {
  CATEGORIES,
  CATEGORY_TAXONOMY_VERSION,
  DEFAULT_PRESET_CATEGORY_IDS,
  duplicateCategorizedSourceIds,
  duplicateCategoryLabels,
  uncoveredSourceIds,
} from '../src/sources/categories'
import {
  DEFAULT_HIDDEN_CATEGORY_IDS,
  DEFAULT_PREFERENCES,
  addCustomCategory,
  addCustomSource,
  categorySourceIds,
  defaultFeedCategoryId,
  normalizePreferences,
  resetCategoryLayout,
  resolveCategory,
  visibleCategories,
  type Preferences,
} from '../src/sources/preferences'
import {
  BUILTIN_AI_ID,
  BUILTIN_DEFAULT_ID,
  BUILTIN_PRESETS,
  MIGRATE_LAYOUT_PRESET_ID,
  PRESETS_SCHEMA_VERSION,
  activatePreset,
  applySnapshotToPrefs,
  buildFreshInstallPresetsState,
  buildMigratedPresetsState,
  createBlankUserPreset,
  deleteUserPreset,
  duplicateCategoriesAcrossBuiltins,
  duplicateSourcesAcrossBuiltins,
  emptyLayoutSnapshot,
  findBuiltinPreset,
  isBuiltinOverridden,
  listResolvedBuiltins,
  normalizePresetsState,
  normalizeSnapshot,
  renameUserPreset,
  resolvePreset,
  restoreBuiltinFactory,
  saveAsUserPreset,
  snapshotFromRuntime,
  updateActiveSnapshot,
  updateUserPresetSnapshot,
} from '../src/sources/presets'
import { SOURCES } from '../src/sources/registry'

/** 「全部」是唯一的内置分类；其余分类只能来自用户自建。 */
const AGGREGATE_ID = 'mix'

/** 一条真实的自定义订阅源，供分类/迁移用例使用。 */
function withCustomSource(prefs: Preferences = DEFAULT_PREFERENCES) {
  return addCustomSource(prefs, {
    name: 'example.com',
    label: '示例',
    url: 'https://example.com/index.php',
  })
}

const visibleIds = (prefs: Preferences) => visibleCategories(prefs).map((category) => category.id)

// —— Snapshot normalize: 未注册 / 非法 id 一律剔除，输入不被就地改写 ——
const crafted = normalizeSnapshot({
  categoryTaxonomyVersion: CATEGORY_TAXONOMY_VERSION,
  categoryOrder: [AGGREGATE_ID, 'tech-digital', 'ghost-cat'],
  hiddenCategoryIds: [AGGREGATE_ID, 'ghost-cat'],
  categorySources: { [AGGREGATE_ID]: ['ithome', 'nope'], ghost: ['ithome'] },
  customCategories: [],
  enabledSourceIds: ['ithome', 'missing'],
})

assert.deepEqual(crafted.categoryOrder, [AGGREGATE_ID])
assert.ok(!crafted.hiddenCategoryIds.includes('ghost-cat'))
// 「全部」的信源由布局推导，不接受逐分类覆盖
assert.equal(Object.prototype.hasOwnProperty.call(crafted.categorySources, AGGREGATE_ID), false)
assert.deepEqual(crafted.enabledSourceIds, [])
assert.deepEqual(crafted.favoriteSourceIds, [])
assert.equal(crafted.categoryTaxonomyVersion, CATEGORY_TAXONOMY_VERSION)

// 隐藏集合覆盖全部已知分类时不能把唯一分类也藏掉，否则首页轨道会空
const hiddenEverything = normalizeSnapshot({
  categoryTaxonomyVersion: CATEGORY_TAXONOMY_VERSION,
  categoryOrder: [AGGREGATE_ID],
  hiddenCategoryIds: [AGGREGATE_ID],
})
assert.deepEqual(hiddenEverything.hiddenCategoryIds, [])

console.log('layout-presets normalize: ok')

// —— 自定义源 / 自建分类：快照与运行态互转后不丢 ——
const { nextPrefs: prefsWithSource, newSourceId: customSourceId } = withCustomSource()
const { nextPrefs: prefsWithCategory, newCategoryId: customCategoryId } = addCustomCategory(
  prefsWithSource,
  { label: '我的订阅', short: '我的', sourceIds: [customSourceId] },
)

// 新建自建分类后不再把「全部」藏起来：两者并存，聚合栏排在最前
assert.deepEqual(visibleIds(prefsWithCategory), [AGGREGATE_ID, customCategoryId])
// `defaultFeedCategoryId` 只跳过「推荐 / 收藏」，不跳过「全部」；
// 因此「全部」排在最前时它就是默认焦点，这与精简后「首页即全部订阅」的设计一致。
assert.equal(defaultFeedCategoryId(visibleCategories(prefsWithCategory)), AGGREGATE_ID)

const customSnapshot = snapshotFromRuntime(prefsWithCategory, [customSourceId])
const savedCategory = customSnapshot.customCategories.find(
  (category) => category.id === customCategoryId,
)
assert.ok(savedCategory, '自建分类必须进入快照')
assert.deepEqual(savedCategory.sourceIds, [customSourceId])
assert.ok(customSnapshot.enabledSourceIds.includes(customSourceId))
assert.ok(!(AGGREGATE_ID in customSnapshot.categorySources), '「全部」不落逐分类信源表')

const restoredPrefs = applySnapshotToPrefs(prefsWithCategory, customSnapshot)
assert.deepEqual(categorySourceIds(customCategoryId, restoredPrefs), [customSourceId])
assert.equal(resolveCategory(customCategoryId, restoredPrefs).caption, '示例')

// 空自建分类仍是合法容器：切预设时不能被静默丢掉
const emptied = applySnapshotToPrefs(
  prefsWithCategory,
  normalizeSnapshot({
    ...customSnapshot,
    customCategories: customSnapshot.customCategories.map((category) => ({
      ...category,
      sourceIds: [],
    })),
  }),
)
assert.deepEqual(categorySourceIds(customCategoryId, emptied), [])

// 内置分类的显示名覆盖随快照往返
const renamedSnapshot = snapshotFromRuntime(
  { ...DEFAULT_PREFERENCES, categoryNames: { [AGGREGATE_ID]: { label: '全部订阅', short: '全部' } } },
  [],
)
const renamedRestored = applySnapshotToPrefs(DEFAULT_PREFERENCES, renamedSnapshot)
assert.equal(resolveCategory(AGGREGATE_ID, renamedRestored).label, '全部订阅')

console.log('layout-presets custom content: ok')

// —— 内置分类注册表：只剩聚合分类，且不再声称覆盖内置源 ——
assert.deepEqual(
  CATEGORIES.map((category) => category.id),
  [AGGREGATE_ID],
  '精简后内置分类只剩「全部」',
)
assert.equal(CATEGORIES[0].label, '全部')
assert.deepEqual(duplicateCategorizedSourceIds(), [])
assert.deepEqual(duplicateCategoryLabels(), [])
assert.deepEqual(uncoveredSourceIds(), [])
assert.deepEqual(SOURCES, [], '本分支不再内置任何订阅源')
// 默认布局引用的分类必须都还注册着——这里曾经写着已下线的 cn-headlines 等六个 id
assert.deepEqual(DEFAULT_PRESET_CATEGORY_IDS, [AGGREGATE_ID])
assert.deepEqual(
  DEFAULT_PRESET_CATEGORY_IDS.filter((id) =>
    CATEGORIES.some((category) => category.id === id),
  ),
  [AGGREGATE_ID],
)
assert.deepEqual(visibleIds(normalizePreferences({})), [AGGREGATE_ID])

console.log('layout-presets taxonomy: ok')

// —— 内置预设：八个入口但统一落到「我的订阅 / 全部」 ——
assert.equal(BUILTIN_PRESETS.length, 8)
// 「全部」是唯一的聚合分类，被所有内置入口共用是有意为之：它们不再切分内容
assert.deepEqual(duplicateCategoriesAcrossBuiltins(), [AGGREGATE_ID])
// 但仍然没有任何内置源被分配给多个预设
assert.deepEqual(duplicateSourcesAcrossBuiltins(), [])

for (const preset of BUILTIN_PRESETS) {
  assert.equal(preset.name, '我的订阅', `${preset.id} 必须使用统一的订阅名`)
  assert.equal(preset.builtin, true)
  assert.deepEqual(preset.snapshot.categoryOrder, [AGGREGATE_ID], `${preset.id} 只保留「全部」`)
  assert.deepEqual(preset.snapshot.hiddenCategoryIds, [], `${preset.id} 不能再隐藏分类`)
  assert.deepEqual(preset.snapshot.categorySources, {}, `${preset.id} 不分配内置源`)
  assert.deepEqual(preset.snapshot.customCategories, [])
  assert.deepEqual(preset.snapshot.enabledSourceIds, [])

  // 运行态投影同样只得到「全部」
  const runtime = applySnapshotToPrefs(DEFAULT_PREFERENCES, preset.snapshot)
  assert.deepEqual(visibleIds(runtime), [AGGREGATE_ID], `${preset.id} 的可见分类只有「全部」`)
  assert.equal(defaultFeedCategoryId(visibleCategories(runtime)), AGGREGATE_ID)
}

assert.deepEqual(
  listResolvedBuiltins(buildFreshInstallPresetsState()).map((preset) => preset.id),
  BUILTIN_PRESETS.map((preset) => preset.id),
)
assert.equal(findBuiltinPreset(BUILTIN_DEFAULT_ID)?.id, BUILTIN_DEFAULT_ID)
assert.equal(findBuiltinPreset('builtin-does-not-exist'), undefined)

console.log('layout-presets builtins: ok')

// —— 旧布局迁移：按用户原样物化为自建分类，且只保留仍存在的信源 ——
const legacyWithSource = normalizePreferences({
  categoryOrder: ['hot', 'tech', 'custom_keep'],
  hiddenCategoryIds: [AGGREGATE_ID],
  categorySources: { hot: [customSourceId], tech: [customSourceId] },
  customCategories: [
    {
      id: 'custom_keep',
      label: '我自己的',
      short: '自定义',
      caption: '',
      sourceIds: [customSourceId],
      isCustom: true,
    },
  ],
  customSources: prefsWithSource.customSources,
  favoriteSourceIds: [customSourceId],
})

assert.equal(legacyWithSource.categoryTaxonomyVersion, CATEGORY_TAXONOMY_VERSION)
assert.deepEqual(visibleIds(legacyWithSource), ['legacy-v1-hot', 'legacy-v1-tech', 'custom_keep'])
assert.equal(resolveCategory('legacy-v1-tech', legacyWithSource).label, '科技')
assert.deepEqual(categorySourceIds('legacy-v1-hot', legacyWithSource), [customSourceId])
assert.deepEqual(categorySourceIds('custom_keep', legacyWithSource), [customSourceId])
assert.deepEqual(legacyWithSource.favoriteSourceIds, [customSourceId])

const migratedRuntime = buildMigratedPresetsState(legacyWithSource, [customSourceId])
assert.equal(migratedRuntime.schemaVersion, PRESETS_SCHEMA_VERSION)
assert.equal(migratedRuntime.activePresetId, MIGRATE_LAYOUT_PRESET_ID)
assert.equal(migratedRuntime.userPresets.length, 1)
assert.equal(migratedRuntime.userPresets[0].name, '升级前布局')
assert.deepEqual(
  visibleIds(
    applySnapshotToPrefs(legacyWithSource, migratedRuntime.userPresets[0].snapshot),
  ),
  ['legacy-v1-hot', 'legacy-v1-tech', 'custom_keep'],
)

// 已下线内置源不再复活，但用户排布过的分类仍保留为（空的）自建分类，不静默消失
const legacyBuiltinOnly = normalizePreferences({
  categoryOrder: ['hot'],
  hiddenCategoryIds: [AGGREGATE_ID],
  categorySources: { hot: ['netease'] },
})
assert.deepEqual(
  visibleIds(legacyBuiltinOnly),
  ['legacy-v1-hot'],
  '旧内置源被下线后，用户排布过的分类要留成空容器',
)
assert.deepEqual(categorySourceIds('legacy-v1-hot', legacyBuiltinOnly), [], '下线源不得复活')

// 旧版内置预设覆盖升级后落成用户预设，不静默改写用户布局
const migratedLegacyOverride = normalizePresetsState({
  activePresetId: 'builtin-tech',
  userPresets: [],
  builtinOverrides: {
    'builtin-tech': {
      categoryOrder: ['mix'],
      hiddenCategoryIds: [],
      categorySources: {},
      customCategories: [],
      enabledSourceIds: [],
      favoriteSourceIds: [],
    },
  },
})
assert.ok(migratedLegacyOverride)
assert.equal(migratedLegacyOverride.schemaVersion, PRESETS_SCHEMA_VERSION)
// 改过的旧内置预设不丢弃、也不并回内置：物化成用户预设并接着激活，用户布局原样保留
assert.equal(migratedLegacyOverride.userPresets.length, 1)
assert.match(migratedLegacyOverride.userPresets[0].name, /旧布局/)
assert.equal(migratedLegacyOverride.userPresets[0].builtin, false)
assert.equal(migratedLegacyOverride.activePresetId, migratedLegacyOverride.userPresets[0].id)
assert.deepEqual(migratedLegacyOverride.builtinOverrides, {})

// 没改过的旧内置预设没有布局可保留，直接回落到当前默认预设
const unmigratedLegacyBuiltin = normalizePresetsState({
  activePresetId: 'builtin-world',
  userPresets: [],
  builtinOverrides: {},
})
assert.ok(unmigratedLegacyBuiltin)
assert.equal(unmigratedLegacyBuiltin.activePresetId, BUILTIN_DEFAULT_ID)
assert.equal(unmigratedLegacyBuiltin.userPresets.length, 0)

console.log('layout-presets migration: ok')

// —— 预设生命周期 ——
const fresh = buildFreshInstallPresetsState()
assert.equal(fresh.schemaVersion, PRESETS_SCHEMA_VERSION)
assert.equal(fresh.activePresetId, BUILTIN_DEFAULT_ID)
assert.equal(fresh.userPresets.length, 0)
assert.equal(Object.keys(fresh.builtinOverrides).length, 0)

const defaultSnapshot = resolvePreset(fresh, BUILTIN_DEFAULT_ID)!.snapshot
assert.deepEqual(defaultSnapshot.categoryOrder, [AGGREGATE_ID])

const { state: afterSave, preset } = saveAsUserPreset(fresh, defaultSnapshot, '我的布局')
assert.equal(preset.builtin, false)
assert.equal(preset.name, '我的布局')
assert.equal(afterSave.activePresetId, preset.id)
assert.equal(afterSave.userPresets.length, 1)

// 只允许改用户预设；传入内置 id 时保持原状态不变
const untouched = updateUserPresetSnapshot(afterSave, BUILTIN_DEFAULT_ID, {
  ...preset.snapshot,
  categoryOrder: [AGGREGATE_ID],
})
assert.equal(untouched, afterSave)

const renamedUser = renameUserPreset(afterSave, preset.id, '晨读')
assert.equal(renamedUser.userPresets[0].name, '晨读')
assert.equal(renameUserPreset(fresh, BUILTIN_DEFAULT_ID, '不该生效'), fresh)

// 改内置 → 标记为已覆盖 → 恢复出厂
const editedBuiltin = updateActiveSnapshot(
  { ...fresh, activePresetId: BUILTIN_DEFAULT_ID },
  {
    ...findBuiltinPreset(BUILTIN_DEFAULT_ID)!.snapshot,
    categoryNames: { [AGGREGATE_ID]: { label: '全部订阅', short: '全部' } },
  },
)
assert.ok(isBuiltinOverridden(editedBuiltin, BUILTIN_DEFAULT_ID))

const restoredBuiltin = restoreBuiltinFactory(editedBuiltin, BUILTIN_DEFAULT_ID)!
assert.equal(restoredBuiltin.applied, true)
assert.ok(!isBuiltinOverridden(restoredBuiltin.state, BUILTIN_DEFAULT_ID))

// 删除唯一用户预设后回落到默认内置
const afterDelete = deleteUserPreset({ ...fresh, activePresetId: preset.id, userPresets: [preset] }, preset.id)
assert.equal(afterDelete.activePresetId, BUILTIN_DEFAULT_ID)
assert.equal(afterDelete.userPresets.length, 0)

// 应用内置预设同样只得到「全部」
const activated = activatePreset(fresh, BUILTIN_AI_ID)!
assert.equal(activated.state.activePresetId, BUILTIN_AI_ID)
assert.deepEqual(
  visibleIds(applySnapshotToPrefs(DEFAULT_PREFERENCES, activated.snapshot)),
  [AGGREGATE_ID],
)

// 空白预设给一个空收件箱分类，并藏起「全部」避免两栏重复
const blank = createBlankUserPreset(fresh, '空白台')
assert.deepEqual(blank.preset.snapshot, emptyLayoutSnapshot())
assert.equal(blank.state.activePresetId, blank.preset.id)
assert.ok(blank.preset.snapshot.hiddenCategoryIds.includes(AGGREGATE_ID))
assert.equal(blank.preset.snapshot.customCategories[0]?.id, 'custom_inbox')
assert.deepEqual(blank.preset.snapshot.categoryOrder, ['custom_inbox'])

console.log('layout-presets lifecycle: ok')

// —— 回归：精简后默认布局 / 恢复默认 / 旧布局迁移都不能产出空轨道或丢用户数据 ——
// 1) 默认偏好直接可见「全部」。这里曾经因为 DEFAULT_HIDDEN_CATEGORY_IDS 派生为 ['mix']
//    而让 visibleCategories(DEFAULT_PREFERENCES) 返回空数组。
assert.deepEqual(visibleIds(DEFAULT_PREFERENCES), [AGGREGATE_ID])
assert.deepEqual(DEFAULT_HIDDEN_CATEGORY_IDS, [], '新装默认没有需要隐藏的分类')
assert.deepEqual(visibleIds(normalizePreferences(null)), [AGGREGATE_ID], '新装归一化后同样可见「全部」')
assert.equal(
  DEFAULT_PRESET_CATEGORY_IDS.every((id) => CATEGORIES.some((category) => category.id === id)),
  true,
  '默认布局引用的分类 id 必须都还在注册表里',
)

// 2) 恢复默认：轨道回到「全部」，且保留用户自建分类的信源（曾经被空表覆盖清掉）
const resetPrefs = resetCategoryLayout(prefsWithCategory)
assert.deepEqual(resetPrefs.categoryOrder, [AGGREGATE_ID])
assert.deepEqual(resetPrefs.hiddenCategoryIds, [])
assert.ok(visibleIds(resetPrefs).includes(customCategoryId), '恢复默认不应删掉自建分类')
assert.deepEqual(
  categorySourceIds(customCategoryId, resetPrefs),
  [customSourceId],
  '恢复默认不能抹掉自建分类已配的信源',
)
// 显式要求移除自建分类时，连信源一起清掉
const resetWithoutCustom = resetCategoryLayout(prefsWithCategory, { removeCustom: true })
assert.deepEqual(visibleIds(resetWithoutCustom), [AGGREGATE_ID])
assert.deepEqual(resetWithoutCustom.categorySources, {})

// 3) 旧布局迁移：只材料化用户真正排布过 / 改过的分类，且不再因为有源被下线就整条丢弃
const legacyMigrated = normalizePreferences({
  categoryOrder: ['hot', 'tech', 'custom_keep'],
  hiddenCategoryIds: [AGGREGATE_ID],
  categorySources: { hot: ['netease'], tech: ['ithome'] },
  categoryNames: { tech: { label: '我的科技', short: '科技' } },
  customCategories: [
    { id: 'custom_keep', label: '我自己的', short: '自定义', caption: '', sourceIds: [], isCustom: true },
  ],
})
assert.deepEqual(
  visibleIds(legacyMigrated),
  ['legacy-v1-hot', 'legacy-v1-tech', 'custom_keep'],
  '排布过的旧分类要保留成空分类，不能因为源已下线就整条消失',
)
assert.equal(
  legacyMigrated.customCategories.length,
  3,
  '不得把五十多个未排布过的旧内置分类一起材料化',
)
assert.equal(resolveCategory('legacy-v1-tech', legacyMigrated).label, '我的科技', '旧分类改名要跟着走')

console.log('layout-presets defaults & reset: ok')
console.log('layout-presets: all ok')
