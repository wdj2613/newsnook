/**
 * WebDAV 同步 hook（分区文档 + 手动冲突裁决）。
 *
 * 同步文档 v2 把数据分成 subscriptions / settings / presets / favorites /
 * laterItems / readIds / readingPositions 七个分区；用户勾选哪些就只同步哪些：
 *   - 每个分区单独比对「本机 vs 上次基线 vs 云端」；
 *   - 只有一方改动 → 自动采用改动方；
 *   - 同一分区两边都改 → 冲突，交给用户整份选择；
 *   - 上传时以云端文档为底，未勾选的分区绝不被覆盖。
 *
 * 基线存在本地（非敏感）：每个分区的远端时间戳与本地内容哈希。
 * 应用云端数据后必须重载应用，让 React state 跟上。
 */

import { useCallback, useEffect, useState } from 'react'

import { collectBackup, type BackupPayload, type BackupSummary, summarizeBackup } from '../../lib/backup'
import { readRaw, writeRawOrThrow } from '../../lib/storage'
import { fetchSyncFile, putSyncFile } from './client'
import {
  hasCredentials,
  isWebDavSupported,
  readCredentials,
  readDeviceName,
  readSyncScopes,
} from './config'
import {
  applySyncSections,
  buildSyncDocument,
  collectLocalSections,
  parseSyncDocument,
  serializeSyncDocument,
  type SyncDocument,
  type SyncSection,
} from './syncDocument'
import {
  hashSection,
  describeSyncScopes,
  normalizeSyncScopes,
  type SyncScope,
} from './scopes'

const BASELINE_KEY = 'webdavSyncBaseline'
const BASELINE_VERSION = 2

interface SyncBaseline {
  version: number
  remoteExportedAt: number
  hashes: Partial<Record<SyncScope, string>>
  stamps: Partial<Record<SyncScope, number>>
}

export type WebDavSyncPhase = 'idle' | 'syncing' | 'done' | 'error' | 'conflict'

export interface WebDavConflict {
  /** 两边都改过的分区；空数组表示「本设备首次接入云端」 */
  scopes: SyncScope[]
  remote: BackupPayload
  remoteSummary: BackupSummary
  local: BackupPayload
  localSummary: BackupSummary
}

export interface WebDavSyncState {
  phase: WebDavSyncPhase
  message: string
  lastSyncedAt: number | null
  conflict: WebDavConflict | null
}

function readBaseline(): SyncBaseline | null {
  const raw = readRaw(BASELINE_KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as SyncBaseline
    if (parsed.version !== BASELINE_VERSION) return null
    if (typeof parsed.remoteExportedAt !== 'number') return null
    if (!parsed.hashes || typeof parsed.hashes !== 'object') return null
    if (!parsed.stamps || typeof parsed.stamps !== 'object') return null
    return parsed
  } catch {
    return null
  }
}

function writeBaseline(baseline: SyncBaseline): void {
  writeRawOrThrow(BASELINE_KEY, JSON.stringify(baseline))
}

function sectionValue(section: SyncSection | undefined): unknown {
  return section?.data ?? null
}

/** 云端文档 → 一份仅用于展示的备份摘要（不写盘）。 */
function summarizeRemote(document: SyncDocument): BackupSummary {
  const sections = document.sections
  const backupData: Record<string, unknown> = {}
  const subscription = sections.subscriptions?.data
  if (subscription && typeof subscription === 'object') {
    const record = subscription as Record<string, unknown>
    if (record.preferences) backupData.preferences = record.preferences
    if (Array.isArray(record.enabledSources)) backupData.enabledSources = record.enabledSources
  }
  const settings = sections.settings?.data
  if (settings && typeof settings === 'object' && (settings as Record<string, unknown>).preferences) {
    backupData.preferences = {
      ...((backupData.preferences as Record<string, unknown> | undefined) ?? {}),
      ...((settings as Record<string, unknown>).preferences as Record<string, unknown>),
    }
  }
  if (sections.presets) backupData.presets = sectionValue(sections.presets)
  if (sections.favorites) backupData.favorites = sectionValue(sections.favorites)
  if (sections.laterItems) backupData.laterItems = sectionValue(sections.laterItems)
  if (sections.readIds) backupData.readIds = sectionValue(sections.readIds)
  if (sections.readingPositions) backupData.readingPositions = sectionValue(sections.readingPositions)

  const payload: BackupPayload = {
    format: 'newsnook-backup',
    version: 1,
    exportedAt: document.exportedAt,
    ...(document.appVersion ? { appVersion: document.appVersion } : {}),
    data: backupData,
  }
  return summarizeBackup(payload)
}

function reloadApp(): void {
  // 写入云端分区后偏好/预设都在 React state 里，写盘不会自动刷新，需重载。
  window.location.reload()
}

export function useWebDavSync(appVersion?: string) {
  const supported = isWebDavSupported()
  const [configured, setConfigured] = useState(false)
  const [state, setState] = useState<WebDavSyncState>({
    phase: 'idle',
    message: '',
    lastSyncedAt: readBaseline()?.remoteExportedAt ?? null,
    conflict: null,
  })

  const refreshConfigured = useCallback(async () => {
    const creds = await readCredentials()
    setConfigured(hasCredentials(creds))
  }, [])

  useEffect(() => {
    void refreshConfigured()
  }, [refreshConfigured])

  const sync = useCallback(async (): Promise<void> => {
    setState((s) => ({ ...s, phase: 'syncing', message: '', conflict: null }))
    const scopes = readSyncScopes()
    try {
      if (!supported) throw new Error('同步功能仅在 Android 客户端可用')
      const creds = await readCredentials()
      if (!hasCredentials(creds)) throw new Error('请先在下方填写 WebDAV 服务器、用户名与应用密码')

      const localSections = collectLocalSections(scopes)
      const remoteText = await fetchSyncFile(creds)
      const parsed = remoteText != null ? parseSyncDocument(remoteText) : null
      const remoteDoc = parsed?.document ?? null
      const baseline = readBaseline()

      if (!remoteDoc) {
        // 云端还没有文件：按勾选范围首次上传
        const document = buildSyncDocument({
          remote: null,
          push: localSections,
          appVersion,
          deviceName: readDeviceName(),
        })
        await putSyncFile(creds, serializeSyncDocument(document))
        writeBaseline(makeBaseline(document, localSections, scopes))
        setState({
          phase: 'done',
          message: `已上传${describeSyncScopes(scopes)}到云端`,
          lastSyncedAt: document.exportedAt,
          conflict: null,
        })
        return
      }

      if (!baseline) {
        // 本设备首次连到已有云端：交用户裁决，只影响已勾选分区
        const local = collectBackup(appVersion)
        setState({
          phase: 'conflict',
          message: '云端已有同步数据，这是本机第一次接入：请选择以哪一份为基准（只影响已勾选的分区）',
          lastSyncedAt: remoteDoc.exportedAt,
          conflict: {
            scopes,
            remote: { format: 'newsnook-backup', version: 1, exportedAt: remoteDoc.exportedAt, data: {} },
            remoteSummary: summarizeRemote(remoteDoc),
            local,
            localSummary: summarizeBackup(local),
          },
        })
        return
      }

      const push: Partial<Record<SyncScope, unknown>> = {}
      const apply: Partial<Record<SyncScope, SyncSection>> = {}
      const conflicts: SyncScope[] = []

      for (const scope of scopes) {
        const localHash = hashSection(localSections[scope])
        const localChanged = localHash !== baseline.hashes[scope]
        const remoteStamp = remoteDoc.sections[scope]?.updatedAt ?? 0
        const remoteChanged = remoteStamp !== (baseline.stamps[scope] ?? 0)
        if (localChanged && remoteChanged) conflicts.push(scope)
        else if (localChanged) push[scope] = localSections[scope]
        else if (remoteChanged) apply[scope] = remoteDoc.sections[scope]
      }

      if (conflicts.length) {
        const local = collectBackup(appVersion)
        setState({
          phase: 'conflict',
          message: `以下内容两边都改过：${describeSyncScopes(conflicts)}。请选择保留哪一份`,
          lastSyncedAt: baseline.remoteExportedAt,
          conflict: {
            scopes: conflicts,
            remote: { format: 'newsnook-backup', version: 1, exportedAt: remoteDoc.exportedAt, data: {} },
            remoteSummary: summarizeRemote(remoteDoc),
            local,
            localSummary: summarizeBackup(local),
          },
        })
        return
      }

      if (Object.keys(apply).length) {
        const appliedScopes = Object.keys(apply) as SyncScope[]
        await applySyncSections(apply, appliedScopes)
        const nextDoc = buildSyncDocument({
          remote: remoteDoc,
          push,
          appVersion,
          deviceName: readDeviceName(),
        })
        if (Object.keys(push).length) {
          await putSyncFile(creds, serializeSyncDocument(nextDoc))
          writeBaseline(makeBaseline(nextDoc, localSections, scopes))
        } else {
          writeBaseline(makeBaselineFromRemote(remoteDoc, appliedScopes, baseline))
        }
        reloadApp()
        return
      }

      if (Object.keys(push).length) {
        const document = buildSyncDocument({
          remote: remoteDoc,
          push,
          appVersion,
          deviceName: readDeviceName(),
        })
        await putSyncFile(creds, serializeSyncDocument(document))
        writeBaseline(makeBaseline(document, localSections, scopes))
        setState({
          phase: 'done',
          message: `已上传${describeSyncScopes(Object.keys(push) as SyncScope[])}的改动`,
          lastSyncedAt: document.exportedAt,
          conflict: null,
        })
        return
      }

      setState({
        phase: 'done',
        message: `本地与云端已是最新（${describeSyncScopes(scopes)}）`,
        lastSyncedAt: remoteDoc.exportedAt,
        conflict: null,
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : '同步失败，请稍后重试'
      setState((s) => ({ ...s, phase: 'error', message, conflict: null }))
    }
  }, [appVersion, supported])

  const resolveConflict = useCallback(
    async (choice: 'remote' | 'local'): Promise<void> => {
      const conflict = state.conflict
      if (!conflict) return
      setState((s) => ({ ...s, phase: 'syncing', message: '', conflict: null }))
      const scopes = normalizeSyncScopes(readSyncScopes())
      try {
        const creds = await readCredentials()
        if (!hasCredentials(creds)) throw new Error('WebDAV 凭据已失效，请重新填写')
        const remoteText = await fetchSyncFile(creds)
        const remoteDoc = remoteText != null ? parseSyncDocument(remoteText).document : null

        if (choice === 'remote') {
          if (!remoteDoc) throw new Error('云端同步文件已不存在，请改用本机覆盖')
          await applySyncSections(remoteDoc.sections, scopes)
          writeBaseline(makeBaselineFromRemote(remoteDoc, scopes, readBaseline()))
          reloadApp()
          return
        }

        const localSections = collectLocalSections(scopes)
        const document = buildSyncDocument({
          remote: remoteDoc,
          push: localSections,
          appVersion,
          deviceName: readDeviceName(),
        })
        await putSyncFile(creds, serializeSyncDocument(document))
        writeBaseline(makeBaseline(document, localSections, scopes))
        setState({
          phase: 'done',
          message: '已用本机数据覆盖云端的已勾选分区',
          lastSyncedAt: document.exportedAt,
          conflict: null,
        })
      } catch (error) {
        const message = error instanceof Error ? error.message : '处理冲突失败'
        setState((s) => ({ ...s, phase: 'error', message }))
      }
    },
    [appVersion, state.conflict],
  )

  return { supported, configured, state, refreshConfigured, sync, resolveConflict }
}

export function makeBaseline(
  document: SyncDocument,
  localSections: Partial<Record<SyncScope, unknown>>,
  scopes: SyncScope[],
): SyncBaseline {
  const hashes: Partial<Record<SyncScope, string>> = {}
  const stamps: Partial<Record<SyncScope, number>> = {}
  for (const scope of scopes) {
    hashes[scope] = hashSection(localSections[scope])
    stamps[scope] = document.sections[scope]?.updatedAt ?? document.exportedAt
  }
  return { version: BASELINE_VERSION, remoteExportedAt: document.exportedAt, hashes, stamps }
}

function makeBaselineFromRemote(
  document: SyncDocument,
  appliedScopes: SyncScope[],
  previous: SyncBaseline | null,
): SyncBaseline {
  const hashes = { ...(previous?.hashes ?? {}) }
  const stamps = { ...(previous?.stamps ?? {}) }
  for (const scope of appliedScopes) {
    hashes[scope] = hashSection(document.sections[scope]?.data)
    stamps[scope] = document.sections[scope]?.updatedAt ?? document.exportedAt
  }
  return {
    version: BASELINE_VERSION,
    remoteExportedAt: document.exportedAt,
    hashes,
    stamps,
  }
}
