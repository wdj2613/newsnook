export type PackageFlavor = 'cloud' | 'local'
export type AndroidAbi = 'arm64-v8a' | 'armeabi-v7a' | 'x86' | 'x86_64'

/**
 * 更新渠道只属于发布基础设施。
 *
 * - `stable`：正式版（GitHub Release，非预发布）
 * - `debug`：调试版（GitHub 预发布，版本号与最新正式版相同，另带 5 位提交）
 *
 * 业务功能不得根据该值做功能开关；两个渠道安装包相同包名、相同签名，
 * 可以相互覆盖安装。
 */
export type UpdateTrack = 'stable' | 'debug'

export type UpdateTrackPrefs = {
  skippedVersion?: string
  snoozeUntil?: number
  lastCheckAt?: number
  availableVersion?: string
}

export type AppUpdatePrefs = {
  track: UpdateTrack
  tracks: Record<UpdateTrack, UpdateTrackPrefs>
}

/** GDIFF 以源 APK 的精确 SHA-256 寻址，与业务变体和包体大小无关。 */
export type UpdateDelta = {
  algorithm: 'gdiff-gzip-v1'
  fromSha256: string
  fileName: string
  url: string
  sha256: string
  size: number
}

export type LatestReleaseInfo = {
  version: string
  tagName: string
  notes: string
  apkUrl: string
  apkFileName: string
  sha256?: string
  size?: number
  deltas?: UpdateDelta[]
  flavor: PackageFlavor
  /** local APK 命中的设备 ABI；undefined 表示 cloud 或 universal fallback。 */
  abi?: AndroidAbi
  /** APK 实际来自哪个发布通道。 */
  track: UpdateTrack
  /** 用户订阅的更新通道；必须与 APK 实际发布通道一致。 */
  subscriptionTrack: UpdateTrack
  /** 调试版的 5 位提交 hash，正式版为空。 */
  commit?: string
  /** Release 发布时间（ISO），调试版据此取最新一次构建。 */
  publishedAt?: string
}

export type UpdateCheckResult =
  | {
      status: 'up-to-date'
      localVersion: string
      remoteVersion: string
      track: UpdateTrack
      remoteCommit?: string
    }
  | { status: 'available'; localVersion: string; release: LatestReleaseInfo }
  | {
      status: 'no-asset'
      localVersion: string
      remoteVersion: string
      flavor: PackageFlavor
      track: UpdateTrack
    }
  | { status: 'error'; message: string }

export type FetchReleaseApkResult =
  | { status: 'ok'; release: LatestReleaseInfo }
  | { status: 'no-asset'; version: string; flavor: PackageFlavor; track: UpdateTrack }
  | { status: 'error'; message: string }

export type ReleaseNotesResult =
  | { status: 'ok'; version: string; tagName: string; body: string }
  | { status: 'empty'; version: string; tagName: string }
  | { status: 'error'; message: string }
