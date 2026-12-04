import { compareSemver, parseVersion, versionCommit } from './semver'
import type { UpdateTrack } from './types'

/**
 * 本机安装包的构建身份。
 *
 * 调试版与正式版共用 `X.Y.Z` 版本号（调试版另带 5 位提交），
 * 因此「有没有更新」不能只看版本号，还要看渠道与提交是否变了。
 */
export type BuildIdentity = {
  version: string
  track: UpdateTrack
  commit?: string
}

export type RemoteBuildIdentity = {
  version: string
  track: UpdateTrack
  commit?: string
}

/**
 * 远端构建与本机是否不同（可以提示更新 / 切换）。
 *
 * 判定顺序：
 * 1. 远端 core 更新 → 是；
 * 2. 远端 core 更旧 → 否（不降级）；
 * 3. core 相同但渠道不同 → 是（正式版 ↔ 调试版互切）；
 * 4. 同为调试版但提交不同 → 是（同版本号下的新构建）；
 * 5. 其余 → 否。
 */
export function isDifferentBuild(local: BuildIdentity, remote: RemoteBuildIdentity): boolean {
  if (!parseVersion(local.version) || !parseVersion(remote.version)) return false

  const cmp = compareSemver(remote.version, local.version)
  if (!Number.isFinite(cmp)) return false
  if (cmp > 0) return true
  if (cmp < 0) return false

  if (remote.track !== local.track) return true
  if (remote.track === 'debug') {
    return (remote.commit ?? versionCommit(remote.version) ?? '') !==
      (local.commit ?? versionCommit(local.version) ?? '')
  }
  return false
}

/** 同 core 的跨渠道切换：弹窗文案要说「切换渠道」而不是「发现新版本」。 */
export function isChannelSwitch(localVersion: string, remoteVersion: string): boolean {
  const cmp = compareSemver(remoteVersion, localVersion)
  return Number.isFinite(cmp) && cmp === 0
}
