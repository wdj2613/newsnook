import { loadAppUpdatePrefs, saveAppUpdatePrefs } from '../../lib/storage'

import { APP_CHANNEL } from './channel'
import { SNOOZE_MS } from './gate'
import { releaseTrackForVersion } from './semver'
import type { AppUpdatePrefs, UpdateTrack, UpdateTrackPrefs } from './types'

function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

/** 历史数据里的 `beta` 已废弃：调试版走 `debug`，其余一律回落正式版。 */
function asTrack(value: unknown): UpdateTrack {
  return value === 'debug' ? 'debug' : 'stable'
}

function versionForTrack(value: unknown, track: UpdateTrack): string | undefined {
  const version = asNonEmptyString(value)
  return version && releaseTrackForVersion(version) === track ? version : undefined
}

function parseTrackPrefs(value: unknown, track: UpdateTrack): UpdateTrackPrefs {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const record = value as Record<string, unknown>
  const prefs: UpdateTrackPrefs = {}

  const skippedVersion = versionForTrack(record.skippedVersion, track)
  if (skippedVersion) prefs.skippedVersion = skippedVersion

  const snoozeUntil = asFiniteNumber(record.snoozeUntil)
  if (snoozeUntil != null) prefs.snoozeUntil = snoozeUntil

  const lastCheckAt = asFiniteNumber(record.lastCheckAt)
  if (lastCheckAt != null) prefs.lastCheckAt = lastCheckAt

  const availableVersion = versionForTrack(record.availableVersion, track)
  if (availableVersion) prefs.availableVersion = availableVersion

  return prefs
}

function parseLegacyStablePrefs(record: Record<string, unknown>): UpdateTrackPrefs {
  return parseTrackPrefs(record, 'stable')
}

export function normalizeAppUpdatePrefs(raw: unknown): AppUpdatePrefs {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { track: APP_CHANNEL, tracks: { stable: {}, debug: {} } }
  }

  const record = raw as Record<string, unknown>
  // 缺省订阅渠道跟随安装包构建渠道：刚装好的调试包不会默认去追正式版。
  const track = record.track == null ? APP_CHANNEL : asTrack(record.track)
  const tracksRecord =
    record.tracks && typeof record.tracks === 'object' && !Array.isArray(record.tracks)
      ? (record.tracks as Record<string, unknown>)
      : null

  // 兼容更早版本的扁平 appUpdate 数据：旧数据天然属于 stable。
  const stable = tracksRecord
    ? parseTrackPrefs(tracksRecord.stable, 'stable')
    : parseLegacyStablePrefs(record)
  const debug = tracksRecord ? parseTrackPrefs(tracksRecord.debug, 'debug') : {}

  return { track, tracks: { stable, debug } }
}

export function loadAppUpdatePrefsNormalized(): AppUpdatePrefs {
  return normalizeAppUpdatePrefs(loadAppUpdatePrefs())
}

/**
 * 运行时订阅渠道：用户在「关于 → 更新渠道」里选择的渠道。
 * 未选择过时跟随安装包构建渠道，避免调试包默认订阅正式版。
 */
export function subscribedUpdateTrack(): UpdateTrack {
  return loadAppUpdatePrefsNormalized().track
}

export function getUpdateTrackPrefs(
  prefs: AppUpdatePrefs,
  track: UpdateTrack = prefs.track,
): UpdateTrackPrefs {
  return prefs.tracks[track]
}

function persist(next: AppUpdatePrefs): AppUpdatePrefs {
  saveAppUpdatePrefs(next)
  return next
}

function patchTrack(patch: Partial<UpdateTrackPrefs>, track?: UpdateTrack): AppUpdatePrefs {
  const current = loadAppUpdatePrefsNormalized()
  const targetTrack = track ?? current.track
  return persist({
    ...current,
    tracks: {
      ...current.tracks,
      [targetTrack]: { ...current.tracks[targetTrack], ...patch },
    },
  })
}

/** 切换订阅渠道。安装包渠道不变，只改变检查/安装哪条发布线的更新。 */
export function saveUpdateTrack(track: UpdateTrack): AppUpdatePrefs {
  const current = loadAppUpdatePrefsNormalized()
  if (current.track === track) return current
  return persist({ ...current, track })
}

export function saveSkippedVersion(version: string, track?: UpdateTrack): AppUpdatePrefs {
  const targetTrack = track ?? loadAppUpdatePrefsNormalized().track
  const safeVersion = releaseTrackForVersion(version) === targetTrack ? version : undefined
  return patchTrack({ skippedVersion: safeVersion }, targetTrack)
}

export function saveSnooze(now: number, track?: UpdateTrack): AppUpdatePrefs {
  return patchTrack({ snoozeUntil: now + SNOOZE_MS }, track)
}

export function touchLastCheck(now: number, track?: UpdateTrack): AppUpdatePrefs {
  return patchTrack({ lastCheckAt: now }, track)
}

export function saveAvailableVersion(
  version: string | undefined,
  track?: UpdateTrack,
): AppUpdatePrefs {
  const targetTrack = track ?? loadAppUpdatePrefsNormalized().track
  const safeVersion =
    version && releaseTrackForVersion(version) === targetTrack ? version : undefined
  return patchTrack({ availableVersion: safeVersion }, targetTrack)
}
