import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { addCustomCategory, addCustomSource, defaultFeedCategoryId, DEFAULT_PREFERENCES, visibleCategories } from '../src/sources/preferences'
import {
  BUILTIN_DEFAULT_ID,
  BUILTIN_DEPTH_ID,
  applySnapshotToPrefs,
  findBuiltinPreset,
} from '../src/sources/presets'

function firstCategory(presetId: string): string {
  const preset = findBuiltinPreset(presetId)
  assert.ok(preset, `缺少预设 ${presetId}`)
  return defaultFeedCategoryId(
    visibleCategories(applySnapshotToPrefs(DEFAULT_PREFERENCES, preset.snapshot)),
  )
}

/**
 * 精简后所有内置预设都只保留「全部」聚合栏，因此切换预设后的落点是同一个聚合分类。
 * 这里锁的是「切换预设必须回到新预设的首个普通分类」这条规则本身，
 * 而不是某个具体分类 id——注册表只剩 mix 时，规则必须如实返回 mix。
 */
assert.equal(firstCategory(BUILTIN_DEFAULT_ID), 'mix')
assert.equal(firstCategory(BUILTIN_DEPTH_ID), 'mix')

// 自建分类会与「全部」并存；「全部」排在最前，因此落点就是它。
// 精简后的首页语义正是「全部订阅」，自建分类是并列的第二栏。
const { nextPrefs: prefsWithSource, newSourceId } = addCustomSource(DEFAULT_PREFERENCES, {
  name: 'example.com',
  label: '示例',
  url: 'https://example.com/index.php',
})
const { nextPrefs: prefsWithCategory, newCategoryId } = addCustomCategory(prefsWithSource, {
  label: '我的订阅',
  short: '我的',
  sourceIds: [newSourceId],
})
assert.deepEqual(
  visibleCategories(prefsWithCategory).map((category) => category.id),
  ['mix', newCategoryId],
  '自建分类与「全部」并存，聚合栏在最前',
)
assert.equal(defaultFeedCategoryId(visibleCategories(prefsWithCategory)), 'mix')

const appSource = readFileSync(resolve('src/App.tsx'), 'utf8')
const useFeedsSource = readFileSync(resolve('src/hooks/useFeeds.ts'), 'utf8')

const presetResetEffect = appSource.match(
  /useLayoutEffect\(\(\) => \{[\s\S]*?prevPresetIdRef\.current === activePresetId[\s\S]*?\}, \[activePresetFirstCategoryId, activePresetId\]\)/,
)?.[0]

assert.ok(presetResetEffect, 'App 必须监听活动预设变化')
assert.match(
  presetResetEffect,
  /setCategoryId\(activePresetFirstCategoryId\)/,
  '切换预设必须无条件回到新预设首个普通分类',
)
assert.doesNotMatch(
  presetResetEffect,
  /categoryId === FAVORITES_CATEGORY_ID/,
  '切换预设时必须无条件重置，不能仅在特定动态分类下才重置',
)
assert.match(
  appSource,
  /<FeedScreen\s+key=\{`preset:\$\{activePresetId\}`\}/,
  '切换预设必须重建信息流，清除旧布局的分类滚动位置',
)
assert.match(
  appSource,
  /useFeeds\(fetchIds,\s*notifyCacheChange,\s*prefs\.customSources,\s*activePresetId,\s*automaticFetchIds\)/,
  '活动预设 id 必须传入 useFeeds，让 feed 生命周期能识别预设切换',
)

const presetRefreshCancelEffect = useFeedsSource.match(
  /useLayoutEffect\(\(\) => \{[\s\S]*?refreshContextRef\.current === refreshContextKey[\s\S]*?cancelActiveRefresh\(\)[\s\S]*?\}, \[cancelActiveRefresh, refreshContextKey\]\)/,
)?.[0]
assert.ok(presetRefreshCancelEffect, 'useFeeds 必须在刷新上下文变化时中止旧预设刷新')

const cancelActiveRefresh = useFeedsSource.match(
  /const cancelActiveRefresh = useCallback\(\(\) => \{[\s\S]*?\n  \}, \[\]\)/,
)?.[0]
assert.ok(cancelActiveRefresh, 'useFeeds 必须集中实现活动刷新取消逻辑')
assert.match(cancelActiveRefresh, /controller\?\.abort\(\)/, '切换预设必须 abort 旧网络刷新')
assert.match(
  cancelActiveRefresh,
  /refreshInFlightRef\.current\s*=\s*false/,
  '取消旧刷新后必须释放 in-flight 锁，否则新预设下拉刷新会被直接忽略',
)
assert.match(cancelActiveRefresh, /setRefreshing\(false\)/, '取消旧刷新后必须结束刷新状态')
assert.match(cancelActiveRefresh, /setRefreshProgress\(null\)/, '旧预设刷新进度不能带到新预设')
assert.match(
  cancelActiveRefresh,
  /status\?\.state !== 'loading'/,
  '取消旧刷新时必须清理仍处于 loading 的旧源状态',
)

console.log('preset-navigation.test.ts: ok')
