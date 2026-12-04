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
  applySyncSections,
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

// 旧 synced 文档（改版前只有 scheme/customScheme）：本机没有 accent 的首次迁移才允许映射
const legacySettings = { theme: 'dark', scheme: 'pearl', customScheme: { light: { accent: '#1856F3' } } }
const mergedLegacy = mergePreferencesByScopes(DEFAULT_PREFERENCES, legacySettings, ['settings'], false)
assert.equal(mergedLegacy.theme, 'dark')
assert.equal(mergedLegacy.accent, 'blue', '本机从未有 accent 时，旧 cloud scheme=pearl 可迁移为蓝色')
assert.ok(!('scheme' in mergedLegacy), '合并结果不得再保留旧 scheme')
assert.ok(!('customScheme' in mergedLegacy), '合并结果不得再保留旧 customScheme')

// M4：旧设备只写 scheme 时不得覆盖新设备已选 accent
const localGreenWithLegacyCloud = mergePreferencesByScopes(
  { ...DEFAULT_PREFERENCES, accent: 'green' },
  { theme: 'dark', scheme: 'ink' },
  ['settings'],
)
assert.equal(localGreenWithLegacyCloud.theme, 'dark', '主题仍按设置分区同步')
assert.equal(localGreenWithLegacyCloud.accent, 'green', '远端只有旧 scheme 时不得改写本机已选 accent')

const remoteAccentWins = mergePreferencesByScopes(
  { ...DEFAULT_PREFERENCES, accent: 'green' },
  { accent: 'blue', scheme: 'ink' },
  ['settings'],
)
assert.equal(remoteAccentWins.accent, 'blue', '远端显式 accent=blue 应覆盖本机 green')

const mergedLegacyCustom = mergePreferencesByScopes(
  { ...DEFAULT_PREFERENCES, accent: 'green' },
  { scheme: 'custom', customScheme: { light: { accent: '#9D5815' } } },
  ['settings'],
  false,
)
assert.equal(mergedLegacyCustom.accent, 'orange', '本机无 accent 时旧 customScheme 强调色应取最近色')

const untouchedAccent = mergePreferencesByScopes(
  { ...DEFAULT_PREFERENCES, accent: 'purple' },
  { scheme: 'ink' },
  ['subscriptions'],
)
assert.equal(untouchedAccent.accent, 'purple', '未勾选设置时旧 cloud scheme 不得改本机强调色')

const explicitAccentWins = mergePreferencesByScopes(
  DEFAULT_PREFERENCES,
  { accent: 'orange', scheme: 'ink' },
  ['settings'],
)
assert.equal(explicitAccentWins.accent, 'orange', '新字段 accent 优先于旧 scheme')

// 端到端：旧 settings 分区经 applySyncSections 写回本机偏好
class MemoryStorage {
  private readonly values = new Map<string, string>()
  get length() { return this.values.size }
  clear() { this.values.clear() }
  getItem(key: string) { return this.values.get(key) ?? null }
  key(index: number) { return [...this.values.keys()][index] ?? null }
  removeItem(key: string) { this.values.delete(key) }
  setItem(key: string, value: string) { this.values.set(key, String(value)) }
}
const memory = new MemoryStorage()
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: memory })
memory.setItem('newsnook:preferences', JSON.stringify({ theme: 'light', scheme: 'ink' }))
await applySyncSections(
  { settings: { updatedAt: 1, data: { preferences: { theme: 'dark', scheme: 'pearl' } } } },
  ['settings'],
)
const savedPrefs = JSON.parse(memory.getItem('newsnook:preferences')!)
assert.equal(savedPrefs.theme, 'dark')
assert.equal(savedPrefs.accent, 'blue', '本机无 accent 时旧 WebDAV settings 文档导入后应写入 accent=blue')
assert.ok(!('scheme' in savedPrefs))
assert.ok(!('customScheme' in savedPrefs))

// 端到端：本机已选 green，旧设备只上传 scheme='ink' → 保持 green；显式 accent=blue → 变 blue
memory.setItem('newsnook:preferences', JSON.stringify({ theme: 'light', accent: 'green' }))
await applySyncSections(
  { settings: { updatedAt: 2, data: { preferences: { scheme: 'ink' } } } },
  ['settings'],
)
const keptGreen = JSON.parse(memory.getItem('newsnook:preferences')!)
assert.equal(keptGreen.accent, 'green', '远端仅 scheme、本机已选 green 时必须保持 green')

memory.setItem('newsnook:preferences', JSON.stringify({ theme: 'light', accent: 'green' }))
await applySyncSections(
  { settings: { updatedAt: 3, data: { preferences: { accent: 'blue' } } } },
  ['settings'],
)
const changedBlue = JSON.parse(memory.getItem('newsnook:preferences')!)
assert.equal(changedBlue.accent, 'blue', '远端 accent=blue 时应覆盖为 blue')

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
