/**
 * WebDAV 同步域：把「同步什么」从整包备份里拆出来，交给用户勾选。
 *
 * 同步文档 v2 的结构是分区（scope）而不是一整块 preferences：
 *   subscriptions 自建订阅源 / 自建分类 / 分类布局 / 启用信源
 *   settings      外观、排版、翻译、朗读、代理、RSSHub 等跨设备设置
 *   presets       场景预设
 *   laterItems    稍后读
 *   readIds       已读标记
 *   readingPositions 阅读位置
 *
 * 拆分的意义：只勾「订阅」的设备不会把另一台设备的外观改回去；
 * 合并时也只覆盖自己勾选的分区，未勾选的分区保持原样。
 */

import { normalizePreferences, type Preferences } from '../../sources/preferences'

export type SyncScope =
  | 'subscriptions'
  | 'settings'
  | 'presets'
  | 'laterItems'
  | 'readIds'
  | 'readingPositions'

export const SYNC_SCOPES: SyncScope[] = [
  'subscriptions',
  'settings',
  'presets',
  'laterItems',
  'readIds',
  'readingPositions',
]

export const SYNC_SCOPE_LABELS: Record<SyncScope, string> = {
  subscriptions: '订阅与分组',
  settings: '应用设置',
  presets: '场景预设',
  laterItems: '稍后读',
  readIds: '已读标记',
  readingPositions: '阅读位置',
}

export const SYNC_SCOPE_HINTS: Record<SyncScope, string> = {
  subscriptions: '自建订阅源、自建分类、分类顺序与显隐、启用状态',
  settings: '外观、排版、翻译、朗读、网络代理、RSSHub 实例等跨设备设置',
  presets: '场景预设及其启用的信源组合',
  laterItems: '稍后读列表（只同步条目元数据，不同步正文）',
  readIds: '已读条目 ID，用于多设备保持一致',
  readingPositions: '每篇文章的阅读进度',
}

/** 默认只同步跨设备真正需要的三类；阅读痕迹默认留在本机。 */
export const DEFAULT_SYNC_SCOPES: SyncScope[] = ['subscriptions', 'settings', 'presets']

/** 设备本地项：即使勾选「应用设置」也不上传，避免把墨水屏等本机状态带到别的设备。 */
const DEVICE_LOCAL_PREF_KEYS = ['einkMode'] as const

export const SUBSCRIPTION_PREF_KEYS = [
  'categoryTaxonomyVersion',
  'categoryOrder',
  'hiddenCategoryIds',
  'categorySources',
  'categoryNames',
  'favoriteSourceIds',
  'customCategories',
  'customSources',
  'sourceNames',
] as const

export const SETTINGS_PREF_KEYS = [
  'typography',
  'theme',
  'scheme',
  'customScheme',
  'homeFeedLayout',
  'translation',
  'readAloud',
  'proxy',
  'rsshubInstances',
  'autoRefreshOnCategorySwitch',
  'recommendEnabled',
  'wifiOnlyAutoLoadMedia',
  'prestore',
] as const

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function isSyncScope(value: unknown): value is SyncScope {
  return typeof value === 'string' && (SYNC_SCOPES as string[]).includes(value)
}

/** 归一化用户选择：去重、按固定顺序、非法值丢弃；空选择回落到默认。 */
export function normalizeSyncScopes(raw: unknown): SyncScope[] {
  if (!Array.isArray(raw)) return [...DEFAULT_SYNC_SCOPES]
  const picked = raw.filter(isSyncScope)
  const unique = SYNC_SCOPES.filter((scope) => picked.includes(scope))
  return unique.length ? unique : [...DEFAULT_SYNC_SCOPES]
}

const SUBSCRIPTION_KEY_SET = new Set<string>(SUBSCRIPTION_PREF_KEYS)
const SETTINGS_KEY_SET = new Set<string>(SETTINGS_PREF_KEYS)

export function pickPreferenceKeys(
  preferences: Preferences,
  scopes: SyncScope[],
): Record<string, unknown> {
  const picked: Record<string, unknown> = {}
  const source = preferences as unknown as Record<string, unknown>
  for (const scope of scopes) {
    const keys = scope === 'subscriptions' ? SUBSCRIPTION_PREF_KEYS : scope === 'settings' ? SETTINGS_PREF_KEYS : []
    for (const key of keys) {
      if (DEVICE_LOCAL_PREF_KEYS.includes(key as (typeof DEVICE_LOCAL_PREF_KEYS)[number])) continue
      if (source[key] !== undefined) picked[key] = source[key]
    }
  }
  return picked
}

/**
 * 把云端偏好按勾选范围合并到本机偏好。
 * 只覆盖属于已勾选 scope 的字段，其余字段（包括设备本地项）原样保留。
 */
export function mergePreferencesByScopes(
  current: Preferences,
  incoming: unknown,
  scopes: SyncScope[],
): Preferences {
  const raw = isPlainRecord(incoming) ? incoming : {}
  const merged = { ...current } as unknown as Record<string, unknown>
  for (const [key, value] of Object.entries(raw)) {
    const allowed =
      (scopes.includes('subscriptions') && SUBSCRIPTION_KEY_SET.has(key)) ||
      (scopes.includes('settings') && SETTINGS_KEY_SET.has(key))
    if (allowed) merged[key] = value
  }
  for (const key of DEVICE_LOCAL_PREF_KEYS) merged[key] = (current as unknown as Record<string, unknown>)[key]
  return normalizePreferences(merged)
}

/** 稳定哈希：同一份 JSON 一定得到同一结果，用于判断某个分区是否改动。 */
export function hashSection(value: unknown): string {
  const text = JSON.stringify(value ?? null)
  let hash = 5381
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(index)) | 0
  }
  return `djb2:${(hash >>> 0).toString(16)}`
}

/** 用户可见的同步范围摘要，例如「订阅与分组 / 应用设置 / 场景预设」。 */
export function describeSyncScopes(scopes: SyncScope[]): string {
  return normalizeSyncScopes(scopes)
    .map((scope) => SYNC_SCOPE_LABELS[scope])
    .join(' / ')
}
