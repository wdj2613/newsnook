import { App as CapacitorApp } from '@capacitor/app'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { APP_COMMIT, localVersionLabel } from './channel'
import { shouldShowUpdateBadge } from './gate'
import {
  getUpdateTrackPrefs,
  loadAppUpdatePrefsNormalized,
  saveSkippedVersion,
  saveSnooze,
  saveUpdateTrack,
} from './prefs'
import {
  beginUpdate,
  checkForAutoUpdate,
  checkForUpdate,
  continueUpdateAfterPermission,
  getActiveDownloadId,
  getAppUpdateUiState,
  isAppUpdateSupported,
  isOfferedVersionRelevant,
  openInstallSettings,
  setManualMessage,
  subscribeAppUpdateUi,
} from './service'
import type { LatestReleaseInfo, UpdateTrack } from './types'

export type ManualUpdateStatus = 'idle' | 'checking' | 'downloading' | 'latest' | 'error'

type Options = {
  settingsOpen: boolean
}

const AUTO_CHECK_DELAY_MS = 800
const RETRY_DELAYS_MS = [4000, 12000]
const SUPPRESS_AUTO_CHECK_MS = 2500

export function useAppUpdate({ settingsOpen }: Options) {
  const supported = isAppUpdateSupported()
  const [dialogRelease, setDialogRelease] = useState<LatestReleaseInfo | null>(null)
  const [dialogOrigin, setDialogOrigin] = useState<'auto' | 'manual'>('auto')
  const [installPermissionOpen, setInstallPermissionOpen] = useState(false)
  const [pendingAfterPermission, setPendingAfterPermission] = useState<LatestReleaseInfo | null>(
    null,
  )
  const [manualStatus, setManualStatus] = useState<ManualUpdateStatus>('idle')
  const [manualHint, setManualHint] = useState<string | undefined>()
  const [downloading, setDownloading] = useState(() => getAppUpdateUiState().downloading)
  const [track, setTrack] = useState<UpdateTrack>(() => loadAppUpdatePrefsNormalized().track)

  const [availableVersion, setAvailableVersion] = useState<string | undefined>(() => {
    const prefs = loadAppUpdatePrefsNormalized()
    const trackPrefs = getUpdateTrackPrefs(prefs, prefs.track)
    if (
      isOfferedVersionRelevant(trackPrefs.availableVersion) &&
      shouldShowUpdateBadge({
        remoteVersion: trackPrefs.availableVersion!,
        prefs: trackPrefs,
      })
    ) {
      return trackPrefs.availableVersion
    }
    return undefined
  })

  const pendingWhileSettings = useRef<LatestReleaseInfo | null>(null)
  const latestPromptRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const awaitingSettingsReturn = useRef(false)
  const suppressAutoCheckUntil = useRef(0)
  const settingsOpenRef = useRef(settingsOpen)
  const downloadingRef = useRef(downloading)
  const checkGenerationRef = useRef(0)
  const showReleaseRef = useRef<(
    release: LatestReleaseInfo,
    options?: { force?: boolean; origin?: 'auto' | 'manual' },
  ) => void>(() => {})

  settingsOpenRef.current = settingsOpen
  downloadingRef.current = downloading

  const hasUpdate = useMemo(() => {
    if (!supported || !availableVersion) return false
    if (!isOfferedVersionRelevant(availableVersion)) return false
    const prefs = loadAppUpdatePrefsNormalized()
    const trackPrefs = getUpdateTrackPrefs(prefs, prefs.track)
    return shouldShowUpdateBadge({ remoteVersion: availableVersion, prefs: trackPrefs })
  }, [supported, availableVersion])

  useEffect(() => {
    if (!supported) return
    return subscribeAppUpdateUi((state) => {
      setDownloading(state.downloading)
      if (state.downloading) setManualStatus('downloading')
      if (state.lastManualMessage) {
        setManualStatus('error')
        setManualHint(state.lastManualMessage)
      }
    })
  }, [supported])

  const showRelease = useCallback(
    (release: LatestReleaseInfo, options?: { force?: boolean; origin?: 'auto' | 'manual' }) => {
      if (settingsOpen && !options?.force) {
        pendingWhileSettings.current = release
        return
      }
      setDialogOrigin(options?.origin ?? 'auto')
      setDialogRelease(release)
    },
    [settingsOpen],
  )
  showReleaseRef.current = showRelease

  useEffect(() => {
    if (!supported || settingsOpen) return
    const pending = pendingWhileSettings.current
    if (pending) {
      pendingWhileSettings.current = null
      setDialogOrigin('auto')
      setDialogRelease(pending)
    }
  }, [settingsOpen, supported])

  const runAutoCheck = useCallback(
    async (isColdStart = false): Promise<boolean> => {
      if (!supported) return false
      if (Date.now() < suppressAutoCheckUntil.current) return false
      if (downloadingRef.current || getActiveDownloadId() != null) return false
      if (awaitingSettingsReturn.current) return false
      try {
        const generation = ++checkGenerationRef.current
        const outcome = await checkForAutoUpdate({ isColdStart })
        if (!outcome || generation !== checkGenerationRef.current) return false
        const { result, shouldPrompt } = outcome
        if (result.status === 'error') return false

        if (result.status === 'available') {
          const prefs = loadAppUpdatePrefsNormalized()
          const trackPrefs = getUpdateTrackPrefs(prefs, prefs.track)
          if (shouldShowUpdateBadge({ remoteVersion: result.release.version, prefs: trackPrefs })) {
            setAvailableVersion(result.release.version)
          } else {
            setAvailableVersion(undefined)
          }
          if (shouldPrompt) showReleaseRef.current(result.release, { origin: 'auto' })
        } else if (result.status === 'up-to-date') {
          setAvailableVersion(undefined)
        }
        return true
      } catch {
        return false
      }
    },
    [supported],
  )

  useEffect(() => {
    if (!supported) return
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    let retryIndex = 0
    let isSuccess = false

    const triggerColdStartCheck = async () => {
      if (isSuccess) return
      const ok = await runAutoCheck(true)
      if (ok) {
        isSuccess = true
        return
      }
      if (retryIndex < RETRY_DELAYS_MS.length) {
        const delay = RETRY_DELAYS_MS[retryIndex]!
        retryIndex += 1
        retryTimer = window.setTimeout(() => {
          void triggerColdStartCheck()
        }, delay)
      }
    }

    const initialTimer = window.setTimeout(() => {
      void triggerColdStartCheck()
    }, AUTO_CHECK_DELAY_MS)

    const handleOnline = () => {
      if (!isSuccess) void triggerColdStartCheck()
    }
    window.addEventListener('online', handleOnline)

    return () => {
      window.clearTimeout(initialTimer)
      if (retryTimer) window.clearTimeout(retryTimer)
      window.removeEventListener('online', handleOnline)
    }
  }, [supported, runAutoCheck])

  useEffect(() => {
    if (!supported) return
    let handle: { remove: () => Promise<void> } | undefined
    void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) return

      if (awaitingSettingsReturn.current && pendingAfterPermission) {
        awaitingSettingsReturn.current = false
        suppressAutoCheckUntil.current = Date.now() + SUPPRESS_AUTO_CHECK_MS
        const release = pendingAfterPermission
        void continueUpdateAfterPermission(release).then((result) => {
          setPendingAfterPermission(null)
          if ('error' in result) {
            setManualStatus('error')
            setManualHint(result.error)
            setManualMessage(result.error)
            return
          }
          if ('needInstallPermission' in result && result.needInstallPermission) {
            setManualStatus('error')
            setManualHint('仍未允许安装未知应用，无法继续更新')
            return
          }
          setManualStatus('downloading')
          setDialogRelease(null)
        })
        return
      }

      if (!settingsOpenRef.current) void runAutoCheck(false)
    }).then((listener) => {
      handle = listener
    })
    return () => {
      void handle?.remove()
    }
  }, [supported, pendingAfterPermission, runAutoCheck])

  const closeDialog = useCallback(() => setDialogRelease(null), [])

  const onLater = useCallback(() => {
    if (dialogRelease) saveSnooze(Date.now(), dialogRelease.subscriptionTrack)
    closeDialog()
  }, [closeDialog, dialogRelease])

  const onSkip = useCallback(() => {
    // 永久忽略只允许在用户主动点击「检查更新」后写入，防止自动弹窗被误判为偏好。
    if (dialogOrigin !== 'manual') {
      if (dialogRelease) saveSnooze(Date.now(), dialogRelease.subscriptionTrack)
      closeDialog()
      return
    }
    if (dialogRelease) {
      saveSkippedVersion(dialogRelease.version, dialogRelease.subscriptionTrack)
      setAvailableVersion(undefined)
    }
    closeDialog()
  }, [closeDialog, dialogOrigin, dialogRelease])

  const startDownload = useCallback(
    async (release: LatestReleaseInfo) => {
      const result = await beginUpdate(release)
      if ('needInstallPermission' in result && result.needInstallPermission) {
        setPendingAfterPermission(release)
        setInstallPermissionOpen(true)
        return
      }
      if ('error' in result) {
        setManualStatus('error')
        setManualHint(result.error)
        setManualMessage(result.error)
        return
      }
      setManualStatus('downloading')
      closeDialog()
    },
    [closeDialog],
  )

  const onUpdate = useCallback(() => {
    if (dialogRelease) void startDownload(dialogRelease)
  }, [dialogRelease, startDownload])

  const onConfirmInstallPermission = useCallback(() => {
    setInstallPermissionOpen(false)
    awaitingSettingsReturn.current = true
    suppressAutoCheckUntil.current = Date.now() + SUPPRESS_AUTO_CHECK_MS
    void openInstallSettings()
  }, [])

  const onCancelInstallPermission = useCallback(() => {
    setInstallPermissionOpen(false)
    setPendingAfterPermission(null)
    awaitingSettingsReturn.current = false
  }, [])

  const runManualCheck = useCallback(async () => {
    const generation = ++checkGenerationRef.current
    if (latestPromptRef.current) {
      window.clearTimeout(latestPromptRef.current)
      latestPromptRef.current = null
    }
    setManualStatus('checking')
    setManualHint(undefined)
    setManualMessage(undefined)
    const result = await checkForUpdate(track)
    if (generation !== checkGenerationRef.current) return

    if (result.status === 'available') {
      setManualStatus('idle')
      setAvailableVersion(result.release.version)
      showRelease(result.release, { force: true, origin: 'manual' })
      return
    }
    if (result.status === 'up-to-date') {
      setAvailableVersion(undefined)
      setManualStatus('latest')
      if (latestPromptRef.current) window.clearTimeout(latestPromptRef.current)
      latestPromptRef.current = window.setTimeout(() => setManualStatus('idle'), 2500)
      return
    }
    if (result.status === 'no-asset') {
      setManualStatus('error')
      setManualHint('未找到适合当前设备的更新文件')
      return
    }
    setManualStatus('error')
    setManualHint(result.message || '检查失败，点按重试')
  }, [showRelease])

  const promptManualCheck = useCallback(async () => {
    if (!supported) return
    if (downloading || getAppUpdateUiState().downloading || getActiveDownloadId() != null) {
      setManualStatus('downloading')
      setManualHint('下载进行中')
      return
    }
    await runManualCheck()
  }, [supported, downloading, runManualCheck])

  const manualCaption = useMemo(() => {
    if (manualStatus === 'checking') return '检查中…'
    if (manualStatus === 'downloading' || downloading) return '正在下载…'
    if (manualStatus === 'latest') return '已是最新版本'
    if (manualStatus === 'error') return manualHint || '检查失败，点按重试'
    if (hasUpdate && availableVersion) return `发现新版本 v${availableVersion} · 点按更新`
    return `当前 v${localVersionLabel()}`
  }, [manualStatus, manualHint, downloading, hasUpdate, availableVersion, track])

  /**
   * 切换更新渠道：立即按新渠道检查一次。
   * 不弹窗打扰，只更新徽标与「当前版本」文案；用户仍可点「检查更新」主动升级。
   */
  const selectTrack = useCallback(
    (next: UpdateTrack) => {
      const prefs = loadAppUpdatePrefsNormalized()
      if (prefs.track === next) return
      saveUpdateTrack(next)
      setTrack(next)
      setAvailableVersion(undefined)
      setManualStatus('checking')
      setManualHint(undefined)
      const generation = ++checkGenerationRef.current
      void checkForUpdate(next)
        .then((result) => {
          if (generation !== checkGenerationRef.current) return
          if (result.status === 'available') {
            setManualStatus('idle')
            setAvailableVersion(result.release.version)
            return
          }
          if (result.status === 'up-to-date') {
            setManualStatus('latest')
            if (latestPromptRef.current) window.clearTimeout(latestPromptRef.current)
            latestPromptRef.current = window.setTimeout(() => setManualStatus('idle'), 2500)
            return
          }
          if (result.status === 'no-asset') {
            setManualStatus('error')
            setManualHint('该渠道暂无可安装的更新文件')
            return
          }
          setManualStatus('error')
          setManualHint(result.message || '检查失败，点按重试')
        })
        .catch(() => {
          if (generation !== checkGenerationRef.current) return
          setManualStatus('error')
          setManualHint('检查失败，点按重试')
        })
    },
    [],
  )

  return {
    supported,
    dialogRelease,
    dialogOpen: dialogRelease != null,
    dialogOrigin,
    localVersion: __APP_VERSION__,
    localVersionLabel: localVersionLabel(),
    localCommit: APP_COMMIT,
    track,
    onSelectTrack: selectTrack,
    hasUpdate,
    availableVersion,
    onUpdate,
    onLater,
    onSkip,
    installPermissionOpen,
    onConfirmInstallPermission,
    onCancelInstallPermission,
    promptManualCheck,
    manualCaption,
    manualStatus,
  }
}
