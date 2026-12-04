/**
 * WebDAV 同步文档 v2：按分区存放，按分区合并。
 *
 * 与旧版「整包 backup」的区别：
 *   - 文档里每个 scope 有自己的 updatedAt，冲突/改动按分区判断；
 *   - 上传时只覆盖本机勾选的分区，未勾选分区保留云端原值；
 *   - 旧版 newsnook-backup 文件仍可读，读入后自动映射为分区。
 */

import {
  loadEnabledSources,
  loadFavoriteItems,
  loadIdSet,
  loadLaterArticles,
  loadPreferences,
  loadPresetsState,
  loadReadingPositions,
  saveEnabledSources,
  savePreferences,
  writeRestoredKeys,
} from '../../lib/storage'
import { normalizeReadingPositions } from '../../lib/readingPosition'
import { normalizeFavoriteEntries } from '../favorites/store'
import { normalizePresetsState } from '../../sources/presets'
import { normalizePreferences, type Preferences } from '../../sources/preferences'
import { isAccentId } from '../../lib/theme'
import { migrateLegacyAccent } from '../../sources/preferences/legacyAppearance'
import {
  SETTINGS_PREF_KEYS,
  SUBSCRIPTION_PREF_KEYS,
  pickPreferenceKeys,
  type SyncScope,
} from './scopes'

export const SYNC_FORMAT = 'newsnook-sync'
export const SYNC_VERSION = 2
/** 旧版同步文件沿用备份格式，需要识别后升级。 */
const LEGACY_BACKUP_FORMAT = 'newsnook-backup'

export interface SyncSection {
  updatedAt: number
  data: unknown
}

export interface SyncDocument {
  format: typeof SYNC_FORMAT
  version: number
  exportedAt: number
  appVersion?: string
  /** 用户自定义的设备备注，只用于冲突提示，不参与合并 */
  deviceName?: string
  sections: Partial<Record<SyncScope, SyncSection>>
}

export interface LocalSections {
  subscriptions: { preferences: Record<string, unknown>; enabledSources: string[] }
  settings: { preferences: Record<string, unknown> }
  presets: unknown
  favorites: unknown[]
  laterItems: unknown[]
  readIds: string[]
  readingPositions: Record<string, unknown>
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/** 采集本机当前值；只采集被勾选的分区，避免把未勾选数据写进同步文件。 */
export function collectLocalSections(scopes: SyncScope[]): Partial<LocalSections> {
  const prefs = normalizePreferences(loadPreferences())
  const result: Partial<LocalSections> = {}

  if (scopes.includes('subscriptions')) {
    result.subscriptions = {
      preferences: pickPreferenceKeys(prefs, ['subscriptions']),
      enabledSources: loadEnabledSources() ?? [],
    }
  }
  if (scopes.includes('settings')) {
    result.settings = { preferences: pickPreferenceKeys(prefs, ['settings']) }
  }
  if (scopes.includes('presets')) {
    result.presets = normalizePresetsState(loadPresetsState())
  }
  if (scopes.includes('favorites')) {
    // 收藏只同步元数据；正文属于本机缓存，不同步也不进同步文件
    result.favorites = loadFavoriteItems().map(({ article, addedAt, origin }) => ({
      addedAt,
      origin,
      article: (() => {
        const { contentHtml: _contentHtml, feedBodyEvidence: _evidence, ...meta } = article
        return meta
      })(),
    }))
  }
  if (scopes.includes('laterItems')) {
    result.laterItems = loadLaterArticles().map(({ contentHtml: _contentHtml, ...meta }) => meta)
  }
  if (scopes.includes('readIds')) {
    result.readIds = [...loadIdSet('read')]
  }
  if (scopes.includes('readingPositions')) {
    result.readingPositions = normalizeReadingPositions(loadReadingPositions())
  }
  return result
}

function normalizeSectionData(value: unknown): unknown {
  if (value && typeof value === 'object' && 'data' in (value as Record<string, unknown>)) {
    return (value as { data: unknown }).data
  }
  return value
}

/** 把旧版整包备份拆成分区；偏好按两个 scope 各取所需字段。 */
function sectionsFromLegacyBackup(raw: Record<string, unknown>): SyncDocument['sections'] {
  const data = isPlainRecord(raw.data) ? raw.data : {}
  const exportedAt = typeof raw.exportedAt === 'number' ? raw.exportedAt : 0
  const prefs = data.preferences != null ? normalizePreferences(data.preferences) : null
  const sections: SyncDocument['sections'] = {}

  if (prefs) {
    const subscriptionPrefs = pickPreferenceKeys(prefs, ['subscriptions'])
    const settingsPrefs = pickPreferenceKeys(prefs, ['settings'])
    sections.subscriptions = {
      updatedAt: exportedAt,
      data: {
        preferences: subscriptionPrefs,
        enabledSources: Array.isArray(data.enabledSources) ? data.enabledSources : [],
      },
    }
    if (Object.keys(settingsPrefs).length) {
      sections.settings = { updatedAt: exportedAt, data: { preferences: settingsPrefs } }
    }
  } else if (Array.isArray(data.enabledSources)) {
    sections.subscriptions = {
      updatedAt: exportedAt,
      data: { preferences: {}, enabledSources: data.enabledSources },
    }
  }

  if (data.presets != null) sections.presets = { updatedAt: exportedAt, data: data.presets }
  if (Array.isArray(data.favorites)) sections.favorites = { updatedAt: exportedAt, data: data.favorites }
  if (Array.isArray(data.laterItems)) sections.laterItems = { updatedAt: exportedAt, data: data.laterItems }
  if (Array.isArray(data.readIds)) sections.readIds = { updatedAt: exportedAt, data: data.readIds }
  if (data.readingPositions != null) {
    sections.readingPositions = { updatedAt: exportedAt, data: data.readingPositions }
  }
  return sections
}

export function parseSyncDocument(text: string): { document: SyncDocument; legacy: boolean } {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('云端同步文件不是有效 JSON，可能已损坏')
  }
  if (!isPlainRecord(raw)) throw new Error('云端同步文件格式无法识别')

  if (raw.format === LEGACY_BACKUP_FORMAT) {
    const sections = sectionsFromLegacyBackup(raw)
    if (!Object.keys(sections).length) throw new Error('云端同步文件里没有任何可同步内容')
    return {
      legacy: true,
      document: {
        format: SYNC_FORMAT,
        version: 1,
        exportedAt: typeof raw.exportedAt === 'number' ? raw.exportedAt : 0,
        ...(typeof raw.appVersion === 'string' ? { appVersion: raw.appVersion } : {}),
        sections,
      },
    }
  }

  if (raw.format !== SYNC_FORMAT) throw new Error('这不是「有所闻X」的同步文件')
  if (!isPlainRecord(raw.sections)) throw new Error('云端同步文件缺少 sections 段')

  const sections: SyncDocument['sections'] = {}
  for (const [scope, value] of Object.entries(raw.sections)) {
    if (!isPlainRecord(value)) continue
    const updatedAt = typeof value.updatedAt === 'number' ? value.updatedAt : 0
    sections[scope as SyncScope] = { updatedAt, data: normalizeSectionData(value.data) }
  }

  return {
    legacy: false,
    document: {
      format: SYNC_FORMAT,
      version: typeof raw.version === 'number' ? raw.version : SYNC_VERSION,
      exportedAt: typeof raw.exportedAt === 'number' ? raw.exportedAt : 0,
      ...(typeof raw.appVersion === 'string' ? { appVersion: raw.appVersion } : {}),
      ...(typeof raw.deviceName === 'string' ? { deviceName: raw.deviceName } : {}),
      sections,
    },
  }
}

export function serializeSyncDocument(document: SyncDocument): string {
  return `${JSON.stringify(document, null, 2)}\n`
}

/** 组装要上传的文档：以云端为底保留未勾选分区，再覆盖本机要推送的分区。 */
export function buildSyncDocument({
  remote,
  push,
  appVersion,
  deviceName,
}: {
  remote: SyncDocument | null
  push: Partial<Record<SyncScope, unknown>>
  appVersion?: string
  deviceName?: string
}): SyncDocument {
  const now = Date.now()
  const sections: SyncDocument['sections'] = { ...(remote?.sections ?? {}) }
  for (const [scope, data] of Object.entries(push)) {
    sections[scope as SyncScope] = { updatedAt: now, data }
  }
  return {
    format: SYNC_FORMAT,
    version: SYNC_VERSION,
    exportedAt: now,
    ...(appVersion ? { appVersion } : {}),
    ...(deviceName ? { deviceName } : {}),
    sections,
  }
}

export interface ApplyResult {
  applied: SyncScope[]
}

/**
 * 把云端分区写回本机。调用方必须重载应用，让 React state 跟上。
 * preferences 的两个 scope 先合并再一次写入，避免两次 normalize 互相覆盖。
 */
export async function applySyncSections(
  sections: Partial<Record<SyncScope, SyncSection>>,
  scopes: SyncScope[],
): Promise<ApplyResult> {
  const applied: SyncScope[] = []
  const wanted = new Set(scopes)
  const rawLocal = loadPreferences()
  const localHadAccent = isPlainRecord(rawLocal) && isAccentId(rawLocal.accent)
  let prefs = normalizePreferences(rawLocal)
  let prefsTouched = false

  if (wanted.has('subscriptions') && sections.subscriptions) {
    const data = isPlainRecord(sections.subscriptions.data) ? sections.subscriptions.data : {}
    const partialPrefs = isPlainRecord(data.preferences) ? data.preferences : {}
    prefs = mergePreferencesInto(prefs, partialPrefs, ['subscriptions'], localHadAccent)
    if (Array.isArray(data.enabledSources)) {
      saveEnabledSources(data.enabledSources.filter((id): id is string => typeof id === 'string'))
    }
    prefsTouched = true
    applied.push('subscriptions')
  }

  if (wanted.has('settings') && sections.settings) {
    const data = isPlainRecord(sections.settings.data) ? sections.settings.data : {}
    const partialPrefs = isPlainRecord(data.preferences) ? data.preferences : {}
    prefs = mergePreferencesInto(prefs, partialPrefs, ['settings'], localHadAccent)
    prefsTouched = true
    applied.push('settings')
  }

  if (prefsTouched) savePreferences(prefs)

  const entries: [string, unknown][] = []
  if (wanted.has('presets') && sections.presets) {
    const data = normalizeSectionData(sections.presets.data)
    if (data != null) {
      entries.push(['presets', normalizePresetsState(data)])
      applied.push('presets')
    }
  }
  if (wanted.has('favorites') && sections.favorites) {
    const data = normalizeSectionData(sections.favorites.data)
    if (Array.isArray(data)) {
      entries.push(['favorites:v1', { version: 1, items: normalizeFavoriteEntries(data) }])
      applied.push('favorites')
    }
  }
  if (wanted.has('laterItems') && sections.laterItems) {
    const data = normalizeSectionData(sections.laterItems.data)
    if (Array.isArray(data)) {
      entries.push(['later-items', data])
      applied.push('laterItems')
    }
  }
  if (wanted.has('readIds') && sections.readIds) {
    const data = normalizeSectionData(sections.readIds.data)
    if (Array.isArray(data)) {
      entries.push(['read', data])
      applied.push('readIds')
    }
  }
  if (wanted.has('readingPositions') && sections.readingPositions) {
    const data = normalizeSectionData(sections.readingPositions.data)
    entries.push(['reading-pos', normalizeReadingPositions(data)])
    applied.push('readingPositions')
  }

  if (entries.length) await writeRestoredKeys(entries)

  return { applied }
}

const SUBSCRIPTION_KEY_SET = new Set<string>(SUBSCRIPTION_PREF_KEYS)
const SETTINGS_KEY_SET = new Set<string>(SETTINGS_PREF_KEYS)

function mergePreferencesInto(
  current: Preferences,
  incoming: Record<string, unknown>,
  scopes: SyncScope[],
  localHadAccent = true,
): Preferences {
  const merged = { ...current } as unknown as Record<string, unknown>
  for (const [key, value] of Object.entries(incoming)) {
    const allowed =
      (scopes.includes('subscriptions') && SUBSCRIPTION_KEY_SET.has(key)) ||
      (scopes.includes('settings') && SETTINGS_KEY_SET.has(key))
    if (allowed) merged[key] = value
  }
  // 远端显式 accent 才覆盖本机；只有旧 scheme 时，本机已选 accent 保持不变。
  if (scopes.includes('settings') && !isAccentId(incoming.accent) && !localHadAccent) {
    const legacyAccent = migrateLegacyAccent(incoming)
    if (legacyAccent) merged.accent = legacyAccent
  }
  return normalizePreferences(merged)
}
