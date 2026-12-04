import type { BuildIdentity } from './identity'
import { coreVersion, versionCommit } from './semver'
import type { LatestReleaseInfo, UpdateTrack } from './types'

/**
 * 当前安装包的构建身份，由 vite.config.ts 在打包时注入：
 * - `__APP_CHANNEL__`：`NEWSNOOK_CHANNEL=debug` 或默认 `stable`
 * - `__APP_COMMIT__`：`NEWSNOOK_COMMIT` 或 git 短 hash（5 位），取不到为空串
 *
 * 版本号本身仍来自 package.json（调试版不递增）。
 */
// 打包时由 vite define 替换；在 Node 测试等非打包环境里退回默认值。
const injectedChannel = typeof __APP_CHANNEL__ === 'string' ? __APP_CHANNEL__ : 'stable'
const injectedVersion = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : ''
const injectedCommit = typeof __APP_COMMIT__ === 'string' ? __APP_COMMIT__ : ''

export const APP_CHANNEL: UpdateTrack = injectedChannel === 'debug' ? 'debug' : 'stable'

/** 调试版才带提交 hash；正式版恒为空串。 */
export const APP_COMMIT: string = APP_CHANNEL === 'debug' ? injectedCommit : ''

export function localBuildIdentity(): BuildIdentity {
  return {
    version: injectedVersion,
    track: APP_CHANNEL,
    ...(APP_COMMIT ? { commit: APP_COMMIT } : {}),
  }
}

export function isDebugBuild(): boolean {
  return APP_CHANNEL === 'debug'
}

/** 渠道的中文名，用于设置页与更新弹窗文案。 */
export function channelName(track: UpdateTrack): string {
  return track === 'debug' ? '调试版' : '正式版'
}

/** 关于页/弹窗上的版本展示：正式版 `0.1.12`，调试版 `0.1.12+a1b2c`。 */
export function formatBuildLabel(version: string, commit?: string): string {
  const short = commit?.trim() || versionCommit(version)
  return short ? `${coreVersion(version)}+${short}` : version
}

/** Release 条目的展示标签（带渠道信息）。 */
export function releaseLabel(release: LatestReleaseInfo): string {
  return formatBuildLabel(release.version, release.commit)
}

/** 任意版本字符串的展示形态：`0.1.12-debug.a1b2c` → `0.1.12+a1b2c`。 */
export function formatVersionString(version: string): string {
  return formatBuildLabel(version, versionCommit(version))
}

/** 本机安装版本，关于页与「我的」页共用同一份口径。 */
export function localVersionLabel(): string {
  return formatBuildLabel(injectedVersion, APP_COMMIT)
}

