/**
 * WebDAV 同步范围：分区拆分、按范围合并、文档 v2 与旧整包兼容。
 * 只测纯逻辑，不连网、不写盘。用法：npx tsx scripts/webdav-sync-scopes.test.ts
 */
import assert from 'node:assert/strict'

import {
  DEFAULT_PREFERENCES,
  normalizePreferences,
} from '../src/sources/preferences'
import {
  DEFAULT_SYNC_SCOPES,
  SYNC_SCOPES,
  describeSyncScopes,
  hashSection,
  mergePreferencesByScopes,
  normalizeSyncScopes,
  pickPreferenceKeys,
} from '../src/features/webdav/scopes'
import {
  SYNC_FORMAT,
  buildSyncDocument,
  parseSyncDocument,
  serializeSyncDocument,
} from '../src/features/webdav/syncDocument'

// 默认同步订阅 / 设置 / 预设与收藏；稍后读、已读与阅读位置属于阅读痕迹，留在本机
assert.deepEqual(DEFAULT_SYNC_SCOPES, ['subscriptions', 'settings', 'presets', 'favorites'])

// 用户选择：去重、按固定顺序、非法值丢弃、空选择回落默认
assert.deepEqual(normalizeSyncScopes(['presets', 'subscriptions', 'presets']), ['subscriptions', 'presets'])
assert.deepEqual(normalizeSyncScopes(['bogus']), DEFAULT_SYNC_SCOPES)
assert.deepEqual(normalizeSyncScopes([]), DEFAULT_SYNC_SCOPES)
assert.deepEqual(normalizeSyncScopes('subscriptions'), DEFAULT_SYNC_SCOPES)
assert.equal(SYNC_SCOPES.length, 7)
assert.equal(describeSyncScopes(['settings', 'subscriptions']), '订阅与分组 / 应用设置')

// 偏好按范围拆分：订阅字段不混进设置，设置字段不混进订阅
const prefs = normalizePreferences({
  ...DEFAULT_PREFERENCES,
  theme: 'dark',
  customSources: [{ id: 'demo', name: '演示源', url: 'https://example.com/feed' }],
})
const subscriptionPart = pickPreferenceKeys(prefs, ['subscriptions'])
const settingsPart = pickPreferenceKeys(prefs, ['settings'])
assert.ok('customSources' in subscriptionPart, '订阅分区必须包含自建源')
assert.ok(!('theme' in subscriptionPart), '订阅分区不得包含外观设置')
assert.ok('theme' in settingsPart, '设置分区必须包含主题')
assert.ok(!('customSources' in settingsPart), '设置分区不得包含订阅源')

// 只勾订阅时，云端设置不会覆盖本机外观；本机订阅也不会被设置分区清空
const cloudSubscriptionOnly = normalizePreferences({
  ...DEFAULT_PREFERENCES,
  customSources: [],
  customCategories: [],
})
const mergedSubscriptions = mergePreferencesByScopes(prefs, cloudSubscriptionOnly, ['subscriptions'])
assert.equal(mergedSubscriptions.theme, 'dark', '未勾选设置时必须保留本机主题')
assert.equal(mergedSubscriptions.customSources?.length, 0, '勾选订阅时允许清空自建源')

const cloudSettingsOnly = normalizePreferences({ ...DEFAULT_PREFERENCES, theme: 'light' })
const mergedSettings = mergePreferencesByScopes(prefs, cloudSettingsOnly, ['settings'])
assert.equal(mergedSettings.theme, 'light', '勾选设置时允许改主题')
assert.equal(mergedSettings.customSources?.length, 1, '未勾选订阅时必须保留本机自建源')

// 分区哈希稳定，内容变化时变化
assert.equal(hashSection({ a: 1, b: [1, 2] }), hashSection({ a: 1, b: [1, 2] }))
assert.notEqual(hashSection({ a: 1 }), hashSection({ a: 2 }))

// 上传文档保留云端未勾选分区，只覆盖本机推送的分区
const remote = buildSyncDocument({
  remote: null,
  push: {
    subscriptions: { preferences: { customSources: [] }, enabledSources: ['a'] },
    laterItems: [{ id: 'x', title: '旧稍后读' }],
  },
  appVersion: '0.1.2',
})
const next = buildSyncDocument({
  remote,
  push: { subscriptions: { preferences: { customSources: [] }, enabledSources: ['b'] } },
  appVersion: '0.1.2',
  deviceName: '主力手机',
})
assert.equal(next.sections.laterItems?.data instanceof Array, true, '未推送的分区必须保留云端值')
assert.deepEqual(
  (next.sections.subscriptions?.data as { enabledSources: string[] }).enabledSources,
  ['b'],
)
assert.equal(next.sections.subscriptions?.updatedAt, next.exportedAt)
assert.equal(next.deviceName, '主力手机')

// 序列化 → 解析往返
const roundTrip = parseSyncDocument(serializeSyncDocument(next))
assert.equal(roundTrip.legacy, false)
assert.equal(roundTrip.document.format, SYNC_FORMAT)
assert.equal(roundTrip.document.sections.subscriptions?.updatedAt, next.sections.subscriptions?.updatedAt)

// 旧版整包备份（newsnook-backup）仍可读，并映射为分区
const legacyText = JSON.stringify({
  format: 'newsnook-backup',
  version: 1,
  exportedAt: 1700000000000,
  appVersion: '0.1.1',
  data: {
    preferences: {
      ...DEFAULT_PREFERENCES,
      theme: 'dark',
      customSources: [{ id: 'demo', name: '演示源', url: 'https://example.com/feed' }],
    },
    enabledSources: ['demo'],
    presets: { activePresetId: 'p1', userPresets: [] },
    laterItems: [{ id: 'x', title: '稍后读' }],
  },
})
const legacy = parseSyncDocument(legacyText)
assert.equal(legacy.legacy, true)
assert.equal(legacy.document.sections.subscriptions?.updatedAt, 1700000000000)
const legacySubscription = legacy.document.sections.subscriptions?.data as {
  preferences: Record<string, unknown>
  enabledSources: string[]
}
assert.deepEqual(legacySubscription.enabledSources, ['demo'])
assert.equal((legacySubscription.preferences as { theme?: string }).theme, undefined, '主题属于设置分区')
assert.equal(
  (legacy.document.sections.settings?.data as { preferences: { theme?: string } }).preferences.theme,
  'dark',
)
assert.deepEqual(legacy.document.sections.laterItems?.data, [{ id: 'x', title: '稍后读' }])

// 收藏分区：文档里是条目数组，写回本机时包成 { version: 1, items } 并走校验
const favoritesDoc = buildSyncDocument({
  remote: null,
  push: {
    favorites: [
      {
        addedAt: 5_000,
        origin: 'cms',
        article: { id: 'fav-1', title: '收藏文章', originUrl: 'https://example.com/f', sourceId: 'demo' },
      },
      { addedAt: 4_000, article: { id: '', title: '脏数据' } },
    ],
  },
})
assert.equal(favoritesDoc.sections.favorites?.data instanceof Array, true)
assert.equal(
  describeSyncScopes(['favorites', 'subscriptions']),
  '订阅与分组 / 收藏',
  '收藏出现在同步范围摘要里',
)

// 错误格式给出可读原因
assert.throws(() => parseSyncDocument('not json'), /有效 JSON/)
assert.throws(() => parseSyncDocument(JSON.stringify({ format: 'other' })), /同步文件/)

console.log('webdav-sync-scopes: scopes, merge isolation, v2 document and legacy import OK')
