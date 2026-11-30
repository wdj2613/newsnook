/**
 * WebDAV 同步 hook（整包 JSON + 手动冲突裁决）。
 *
 * 设计：把本地备份整包（collectBackup）PUT 到 WebDAV 上的单个 JSON 文件；
 * 同步时 GET 回来，用「上次同步基线」判断本地/远端各自是否变化：
 *   - 都没变       → 无需操作
 *   - 只有本地变   → 上传本地
 *   - 只有远端变   → 恢复远端并重载应用
 *   - 两边都变     → 冲突，交给用户手动二选一（用本地 / 用远端）
 *   - 本设备首次连到已有云端 → 同样按冲突处理，让用户选
 *
 * 基线存在本地（非敏感）：远端 exportedAt + 本地数据快照哈希。
 * 恢复远端会整段覆盖同步域并写盘，必须重载应用才能让 React state 跟上。
 */

import { useCallback, useEffect, useState } from 'react'

import {
  BACKUP_SECTIONS,
  type BackupPayload,
  type BackupSummary,
  collectBackup,
  parseBackup,
  restoreBackup,
  serializeBackup,
  summarizeBackup,
} from '../../lib/backup'
import { readRaw, writeRawOrThrow } from '../../lib/storage'
import { fetchSyncFile, putSyncFile } from './client'
import { hasCredentials, isWebDavSupported, readCredentials } from './config'

const BASELINE_KEY = 'webdavSyncBaseline'

interface SyncBaseline {
  remoteExportedAt: number
  localHash: string
}

export type WebDavSyncPhase = 'idle' | 'syncing' | 'done' | 'error' | 'conflict'

export interface WebDavConflict {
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
    if (typeof parsed.remoteExportedAt !== 'number' || typeof parsed.localHash !== 'string') return null
    return parsed
  } catch {
    return null
  }
}

function writeBaseline(baseline: SyncBaseline): void {
  writeRawOrThrow(BASELINE_KEY, JSON.stringify(baseline))
}

/** 对同步数据做稳定哈希，用于判断本地自上次同步后是否改动 */
export function hashBackupData(payload: BackupPayload): string {
  const text = JSON.stringify(payload.data)
  let hash = 5381
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0
  }
  return `djb2:${hash.toString(16)}`
}

function makeBaseline(remoteExportedAt: number, local: BackupPayload): SyncBaseline {
  return { remoteExportedAt, localHash: hashBackupData(local) }
}

function reloadApp(): void {
  // 恢复整包后偏好/预设都在 React state 里，写盘不会自动刷新，需重载。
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
    try {
      if (!supported) {
        throw new Error('同步功能仅在 Android 客户端可用')
      }
      const creds = await readCredentials()
      if (!hasCredentials(creds)) {
        throw new Error('请先在下方填写 WebDAV 服务器、用户名与应用密码')
      }

      const local = collectBackup(appVersion)
      const remoteText = await fetchSyncFile(creds)
      const baseline = readBaseline()

      if (remoteText == null) {
        // 云端还没有文件：首次上传本地整包
        await putSyncFile(creds, serializeBackup(local))
        writeBaseline(makeBaseline(local.exportedAt, local))
        setState({ phase: 'done', message: '已上传本地数据到云端', lastSyncedAt: local.exportedAt, conflict: null })
        return
      }

      const remote = parseBackup(remoteText)
      if (!baseline) {
        // 本设备首次连到已有云端：数据可能影响本地，交用户裁决
        setState({
          phase: 'conflict',
          message: '云端已有同步数据，请选择使用哪一份（本设备尚无同步记录）',
          lastSyncedAt: remote.exportedAt,
          conflict: {
            remote,
            remoteSummary: summarizeBackup(remote),
            local,
            localSummary: summarizeBackup(local),
          },
        })
        return
      }

      const localChanged = hashBackupData(local) !== baseline.localHash
      const remoteChanged = remote.exportedAt !== baseline.remoteExportedAt

      if (!localChanged && !remoteChanged) {
        setState({ phase: 'done', message: '本地与云端已是最新', lastSyncedAt: remote.exportedAt, conflict: null })
        return
      }
      if (localChanged && !remoteChanged) {
        // 只有本地变：上传
        await putSyncFile(creds, serializeBackup(local))
        writeBaseline(makeBaseline(local.exportedAt, local))
        setState({ phase: 'done', message: '已上传本地改动到云端', lastSyncedAt: local.exportedAt, conflict: null })
        return
      }
      if (!localChanged && remoteChanged) {
        // 只有远端变：恢复远端并重载
        await restoreBackup(remote, BACKUP_SECTIONS)
        writeBaseline(makeBaseline(remote.exportedAt, remote))
        reloadApp()
        return
      }

      // 两边都变：冲突，手动裁决
      setState({
        phase: 'conflict',
        message: '本地与云端都有改动，请选择保留哪一份',
        lastSyncedAt: baseline.remoteExportedAt,
        conflict: {
          remote,
          remoteSummary: summarizeBackup(remote),
          local,
          localSummary: summarizeBackup(local),
        },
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
      try {
        if (choice === 'remote') {
          await restoreBackup(conflict.remote, BACKUP_SECTIONS)
          writeBaseline(makeBaseline(conflict.remote.exportedAt, conflict.remote))
          reloadApp()
          return
        }
        // 用本地：把当前本地整包重新上传，并刷新时间戳
        const creds = await readCredentials()
        if (!hasCredentials(creds)) {
          throw new Error('WebDAV 凭据已失效，请重新填写')
        }
        const local = collectBackup(appVersion)
        await putSyncFile(creds, serializeBackup(local))
        writeBaseline(makeBaseline(local.exportedAt, local))
        setState({ phase: 'done', message: '已用本地数据覆盖云端', lastSyncedAt: local.exportedAt, conflict: null })
      } catch (error) {
        const message = error instanceof Error ? error.message : '处理冲突失败'
        setState((s) => ({ ...s, phase: 'error', message }))
      }
    },
    [appVersion, state.conflict],
  )

  return { supported, configured, state, refreshConfigured, sync, resolveConflict }
}
