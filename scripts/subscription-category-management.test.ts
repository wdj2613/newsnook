import assert from 'node:assert/strict'

import {
  DEFAULT_PREFERENCES,
  addCustomCategory,
  addCustomSource,
  addSourcesToCategory,
  categoriesForSource,
  categorySourceIds,
  moveSourceBetweenCategories,
  moveSourcesToCategory,
  normalizePreferences,
  removeCategorySource,
  toggleCategorySource,
  updateCustomCategory,
  deleteCustomSource,
} from '../src/sources/preferences'
import { setCustomSourcesPaused } from '../src/features/feedDiscovery/subscriptionActions'
import { applySnapshotToPrefs, snapshotFromRuntime } from '../src/sources/presets'

function addSource(prefs: typeof DEFAULT_PREFERENCES, name: string, url: string, categoryId?: string) {
  return addCustomSource(prefs, { name, label: name, url }, categoryId)
}

// 内置分类已移除：这里先建两个用户自建分类，作为「分类归属 / 移动」的目标。
const { nextPrefs: withMedia, newCategoryId: techMedia } = addCustomCategory(DEFAULT_PREFERENCES, {
  label: '科技媒体',
  short: '科技',
})
const { nextPrefs: withWorld, newCategoryId: worldZh } = addCustomCategory(withMedia, {
  label: '中文公共',
  short: '中文',
})
const first = addSource(withWorld, 'Alpha', 'https://alpha.example/feed.xml', techMedia)
const second = addSource(first.nextPrefs, 'Beta', 'https://beta.example/feed.xml', worldZh)
const third = addSource(second.nextPrefs, 'Gamma', 'https://gamma.example/feed.xml')
const alphaId = first.newSourceId
const betaId = second.newSourceId
const gammaId = third.newSourceId

// Add is additive, deduplicated, and preserves existing category membership.
const added = addSourcesToCategory(third.nextPrefs, [alphaId, alphaId, gammaId, 'missing'], worldZh)
assert.deepEqual(categorySourceIds(techMedia, added), categorySourceIds(techMedia, third.nextPrefs))
assert.ok(categorySourceIds(worldZh, added).includes(alphaId))
assert.ok(categorySourceIds(worldZh, added).includes(gammaId))
assert.equal(categorySourceIds(worldZh, added).filter((id) => id === alphaId).length, 1)
// 顺序由 categoryOrder 决定：后创建的分类排在后面
assert.deepEqual(categoriesForSource(added, alphaId), [techMedia, worldZh])
assert.strictEqual(addSourcesToCategory(added, [alphaId], worldZh), added, 'adding an existing member is a no-op')
assert.strictEqual(addSourcesToCategory(added, [alphaId], 'mix'), added, 'aggregate categories cannot be targets')
assert.strictEqual(addSourcesToCategory(added, [alphaId], 'missing-category'), added)

// Moving a source between two categories removes only the source category membership.
const movedOne = moveSourceBetweenCategories(added, alphaId, techMedia, worldZh)
assert.ok(!categorySourceIds(techMedia, movedOne).includes(alphaId))
assert.ok(categorySourceIds(worldZh, movedOne).includes(alphaId))
assert.ok(categorySourceIds(worldZh, movedOne).includes(betaId))
assert.deepEqual(categoriesForSource(movedOne, alphaId), [worldZh])
assert.strictEqual(moveSourceBetweenCategories(movedOne, alphaId, 'mix', techMedia), movedOne)
assert.strictEqual(moveSourceBetweenCategories(movedOne, alphaId, worldZh, worldZh), movedOne)
assert.strictEqual(moveSourceBetweenCategories(movedOne, 'missing', worldZh, techMedia), movedOne)

// Batch move is exclusive across all ordinary categories, but leaves aggregate data derived.
const custom = addCustomCategory(added, {
  label: '个人精选',
  short: '精选',
  sourceIds: [alphaId, betaId],
})
const customCategoryId = custom.newCategoryId
const beforeCustom = categorySourceIds(customCategoryId, custom.nextPrefs)
assert.ok(beforeCustom.includes(alphaId))
const customWithGamma = toggleCategorySource(custom.nextPrefs, customCategoryId, gammaId)
assert.ok(customWithGamma.customCategories?.find((category) => category.id === customCategoryId)?.sourceIds?.includes(gammaId))
const customWithoutGamma = removeCategorySource(customWithGamma, customCategoryId, gammaId)
assert.ok(!customWithoutGamma.customCategories?.find((category) => category.id === customCategoryId)?.sourceIds?.includes(gammaId))
const movedBatch = moveSourcesToCategory(custom.nextPrefs, [alphaId, gammaId, alphaId, 'missing'], techMedia)
assert.deepEqual(categoriesForSource(movedBatch, alphaId), [techMedia])
assert.deepEqual(categoriesForSource(movedBatch, gammaId), [techMedia])
assert.ok(!categorySourceIds(customCategoryId, movedBatch).includes(alphaId))
assert.ok(categorySourceIds(customCategoryId, movedBatch).includes(betaId))
assert.ok(categorySourceIds(worldZh, movedBatch).includes(betaId))
assert.ok(categorySourceIds(techMedia, movedBatch).includes(alphaId))
assert.strictEqual(moveSourcesToCategory(movedBatch, [alphaId], 'mix'), movedBatch)
assert.strictEqual(moveSourcesToCategory(movedBatch, ['missing'], techMedia), movedBatch)

// Moving the last source out leaves a valid empty custom category, not the first built-in category.
const emptyCustom = moveSourcesToCategory(custom.nextPrefs, [alphaId, betaId], techMedia)
assert.deepEqual(categorySourceIds(customCategoryId, emptyCustom), [])
assert.deepEqual(categoriesForSource(emptyCustom, alphaId), [techMedia])
assert.ok(emptyCustom.customCategories?.some((category) => category.id === customCategoryId))
const normalizedEmpty = normalizePreferences(JSON.parse(JSON.stringify(emptyCustom)))
assert.deepEqual(categorySourceIds(customCategoryId, normalizedEmpty), [])
assert.ok(normalizedEmpty.customCategories?.some((category) => category.id === customCategoryId), 'empty custom category survives preferences normalization')
const renamedEmpty = updateCustomCategory(normalizedEmpty, customCategoryId, { label: '空分类' })
assert.equal(renamedEmpty.customCategories?.find((category) => category.id === customCategoryId)?.label, '空分类')
const afterDeletingUnrelatedSource = deleteCustomSource(emptyCustom, gammaId)
assert.ok(afterDeletingUnrelatedSource.customCategories?.some((category) => category.id === customCategoryId), 'deleting another source preserves an already-empty category')
const emptySnapshot = snapshotFromRuntime(emptyCustom, [])
const restoredEmptySnapshot = applySnapshotToPrefs(emptyCustom, emptySnapshot)
assert.deepEqual(categorySourceIds(customCategoryId, restoredEmptySnapshot), [], 'empty custom category survives preset snapshot roundtrip')
assert.ok(restoredEmptySnapshot.customCategories?.some((category) => category.id === customCategoryId))

// Batch pause changes only selected custom sources and preserves all other metadata.
const paused = setCustomSourcesPaused(third.nextPrefs, [alphaId, gammaId, alphaId, 'missing'], true)
assert.equal(paused.customSources?.find((source) => source.id === alphaId)?.paused, true)
assert.equal(paused.customSources?.find((source) => source.id === gammaId)?.paused, true)
assert.equal(paused.customSources?.find((source) => source.id === betaId)?.paused, false)
assert.equal(paused.customSources?.find((source) => source.id === alphaId)?.url, 'https://alpha.example/feed.xml')
assert.equal(paused.customSources?.find((source) => source.id === alphaId)?.name, 'Alpha')
assert.strictEqual(setCustomSourcesPaused(paused, [alphaId, gammaId], true), paused)
const resumed = setCustomSourcesPaused(paused, [alphaId], false)
assert.equal(resumed.customSources?.find((source) => source.id === alphaId)?.paused, false)
assert.equal(resumed.customSources?.find((source) => source.id === gammaId)?.paused, true)

console.log('subscription category management: ok')
