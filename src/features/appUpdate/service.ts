import { Capacitor } from '@capacitor/core'

import { localBuildIdentity } from './channel'
import { shouldAutoPrompt, shouldFetchForAutoCheck } from './gate'
import { fetchLatestRelease } from './github'
import { isDifferentBuild, type BuildIdentity } from './identity'
import {
  androidVersionCode,
  compareSemver,
  releaseTrackForVersion,
  versionCommit,
} from './semver'
import { AppUpdateNative } from './native'
import {
  getUpdateTrackPrefs,
  loadAppUpdatePrefsNormalized,
  saveAvailableVersion,
  subscribedUpdateTrack,
  touchLastCheck,
} from './prefs'
import type {
  AndroidAbi,
  LatestReleaseInfo,
  PackageFlavor,
  UpdateCheckResult,
  UpdateTrack,
} from './types'

export type AppUpdateUiState = {
  downloading: boolean
  lastManualMessage?: string
}

export type AutoCheckOutcome = {
  result: UpdateCheckResult
  shouldPrompt: boolean
  subscriptionTrack: UpdateTrack
}

type BeginUpdateResult =
  | { downloadId: number }
  | { needInstallPermission: true }
  | { error: string }

let activeDownloadId: number | null = null
let uiState: AppUpdateUiState = { downloading: false }
const uiListeners = new Set<(state: AppUpdateUiState) => void>()
let nativeListenersBound = false

function setUi(patch: Partial<AppUpdateUiState>): void {
  uiState = { ...uiState, ...patch }
  for (const listener of uiListeners) listener(uiState)
}

export function subscribeAppUpdateUi(listener: (state: AppUpdateUiState) => void): () => void {
  uiListeners.add(listener)
  listener(uiState)
  return () => {
    uiListeners.delete(listener)
  }
}

export function getAppUpdateUiState(): AppUpdateUiState {
  return uiState
}

export function isAppUpdateSupported(): boolean {
  return Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('AppUpdate')
}

/** 本项目只发布单一版本，不再有变体切换。 */
export function resolvePackageFlavor(): PackageFlavor {
  return 'cloud'
}

/**
 * 更新订阅渠道可在「关于 → 更新渠道」切换，缺省跟随安装包构建渠道：
 * 正式包默认只查正式 Release，调试包默认只查调试渠道。
 * 切换渠道不会改变安装包本身，只改变后续检查/安装指向哪条发布线。
 */
export function resolveUpdateTrack(): UpdateTrack {
  return subscribedUpdateTrack()
}

export function getActiveDownloadId(): number | null {
  return activeDownloadId
}

async function ensureNativeListeners(): Promise<void> {
  if (nativeListenersBound || !isAppUpdateSupported()) return
  nativeListenersBound = true
  await AppUpdateNative.addListener('downloadComplete', ({ downloadId }) => {
    if (activeDownloadId === downloadId) activeDownloadId = null
    setUi({ downloading: false, lastManualMessage: undefined })
  })
  await AppUpdateNative.addListener('downloadRedirected', ({ fromDownloadId, toDownloadId }) => {
    if (activeDownloadId === fromDownloadId) activeDownloadId = toDownloadId
  })
  await AppUpdateNative.addListener('downloadFailed', ({ downloadId, message, kind }) => {
    if (activeDownloadId === downloadId) activeDownloadId = null
    const fallback =
      kind === 'install' ? '安装失败，可稍后在关于页重试' : '下载失败，点按重试'
    setUi({
      downloading: false,
      lastManualMessage: message || fallback,
    })
  })
}

/**
 * 更新通道严格隔离：正式版只消费正式版，调试版只消费调试版。
 * 即使调用方误传了另一通道的结果，也必须在这里丢弃，避免跨通道更新。
 */
export function selectEligibleUpdateResult(
  localVersion: string,
  subscriptionTrack: UpdateTrack,
  results: UpdateCheckResult[],
): UpdateCheckResult {
  const eligibleResults = results.filter((result) => {
    if (result.status === 'error') return false
    const sourceTrack = result.status === 'available' ? result.release.track : result.track
    return sourceTrack === subscriptionTrack
  })

  const available = eligibleResults
    .filter((result): result is Extract<UpdateCheckResult, { status: 'available' }> =>
      result.status === 'available',
    )
    .sort((a, b) => compareSemver(b.release.version, a.release.version))

  if (available.length > 0) {
    const best = available[0]!
    return {
      ...best,
      release: { ...best.release, subscriptionTrack },
    }
  }

  // 同版本换渠道/换提交也可能缺包：用 >= 而不是 >，降级仍然排除。
  const noAsset = eligibleResults
    .filter((result): result is Extract<UpdateCheckResult, { status: 'no-asset' }> => {
      if (result.status !== 'no-asset') return false
      const cmp = compareSemver(result.remoteVersion, localVersion)
      return Number.isFinite(cmp) && cmp >= 0
    })
    .sort((a, b) => compareSemver(b.remoteVersion, a.remoteVersion))
  if (noAsset.length > 0) return noAsset[0]!

  const upToDate = eligibleResults
    .filter((result): result is Extract<UpdateCheckResult, { status: 'up-to-date' }> =>
      result.status === 'up-to-date',
    )
    .sort((a, b) => compareSemver(b.remoteVersion, a.remoteVersion))
  if (upToDate.length > 0) return upToDate[0]!

  const errors = results.filter(
    (result): result is Extract<UpdateCheckResult, { status: 'error' }> => result.status === 'error',
  )
  return {
    status: 'error',
    message:
      errors.map((result) => result.message).filter(Boolean).join('；') ||
      '更新源通道与当前订阅不匹配',
  }
}

/**
 * 判断持久化的「可更新版本」是否仍然值得提示。
 * 调试版与正式版同 core 时版本号不递增，必须比较渠道与提交。
 */
export function isOfferedVersionRelevant(offeredVersion: string | undefined): boolean {
  if (!offeredVersion) return false
  const track = releaseTrackForVersion(offeredVersion)
  if (!track) return false
  return isDifferentBuild(localBuildIdentity(), {
    version: offeredVersion,
    track,
    ...(versionCommit(offeredVersion) ? { commit: versionCommit(offeredVersion) } : {}),
  })
}

/** 单一版本无需按 ABI 选包。 */
export async function resolveSupportedAbis(
  _flavor: PackageFlavor,
): Promise<AndroidAbi[]> {
  return []
}

async function fetchEligibleUpdate(
  local: BuildIdentity,
  flavor: PackageFlavor,
  subscriptionTrack: UpdateTrack,
): Promise<UpdateCheckResult> {
  const supportedAbis = await resolveSupportedAbis(flavor)
  const result = await fetchLatestRelease(local, flavor, subscriptionTrack, supportedAbis)
  return selectEligibleUpdateResult(local.version, subscriptionTrack, [result])
}

export async function checkForUpdate(
  track: UpdateTrack = resolveUpdateTrack(),
): Promise<UpdateCheckResult> {
  if (!isAppUpdateSupported()) {
    return { status: 'error', message: '当前平台不支持应用内更新' }
  }
  await ensureNativeListeners()
  const result = await fetchEligibleUpdate(localBuildIdentity(), resolvePackageFlavor(), track)
  if (result.status !== 'error') {
    touchLastCheck(Date.now(), track)
    if (result.status === 'available') {
      saveAvailableVersion(result.release.version, track)
    } else if (result.status === 'up-to-date') {
      saveAvailableVersion(undefined, track)
    }
  }
  return result
}

export async function checkForAutoUpdate(options?: {
  isColdStart?: boolean
}): Promise<AutoCheckOutcome | null> {
  if (!isAppUpdateSupported()) return null
  if (activeDownloadId != null) return null

  const track = resolveUpdateTrack()
  const prefs = loadAppUpdatePrefsNormalized()
  const trackPrefs = getUpdateTrackPrefs(prefs, track)
  if (
    !shouldFetchForAutoCheck({
      prefs: trackPrefs,
      now: Date.now(),
      downloading: false,
      isColdStart: options?.isColdStart,
    })
  ) {
    return null
  }

  const result = await checkForUpdate(track)
  if (result.status !== 'available') {
    return { result, shouldPrompt: false, subscriptionTrack: track }
  }

  const refreshed = loadAppUpdatePrefsNormalized()
  const shouldPrompt = shouldAutoPrompt({
    remoteVersion: result.release.version,
    prefs: getUpdateTrackPrefs(refreshed, track),
    now: Date.now(),
    downloading: false,
  })
  return { result, shouldPrompt, subscriptionTrack: track }
}

export async function beginUpdate(release: LatestReleaseInfo): Promise<BeginUpdateResult> {
  if (!isAppUpdateSupported()) return { error: '当前平台不支持应用内更新' }
  await ensureNativeListeners()
  if (activeDownloadId != null) {
    setUi({ downloading: true })
    return { downloadId: activeDownloadId }
  }
  try {
    const { value } = await AppUpdateNative.canInstallPackages()
    if (!value) return { needInstallPermission: true }
    const { downloadId } = await AppUpdateNative.startDownload({
      url: release.apkUrl,
      fileName: release.apkFileName,
      sha256: release.sha256,
      size: release.size,
      versionCode: androidVersionCode(release.version) ?? undefined,
      ...(release.sha256 && release.deltas?.length ? { deltas: release.deltas } : {}),
    })
    activeDownloadId = downloadId
    setUi({ downloading: true, lastManualMessage: undefined })
    return { downloadId }
  } catch (error) {
    return { error: error instanceof Error ? error.message : '开始下载失败' }
  }
}

export async function continueUpdateAfterPermission(
  release: LatestReleaseInfo,
): Promise<BeginUpdateResult> {
  if (!isAppUpdateSupported()) return { error: '当前平台不支持应用内更新' }
  try {
    const { value } = await AppUpdateNative.canInstallPackages()
    if (!value) {
      return { error: '仍未允许安装未知应用，无法继续更新' }
    }
    return beginUpdate(release)
  } catch (error) {
    return { error: error instanceof Error ? error.message : '权限检查失败' }
  }
}

export async function openInstallSettings(): Promise<void> {
  if (!isAppUpdateSupported()) return
  await AppUpdateNative.openInstallSettings()
}

export function setManualMessage(message: string | undefined): void {
  setUi({ lastManualMessage: message })
}
