import { CapacitorHttp } from '@capacitor/core'

import { ANDROID_ABIS, selectPreferredAbi } from './abi'
import type { BuildIdentity } from './identity'
import { isDifferentBuild } from './identity'
import {
  compareSemver,
  coreVersion,
  normalizeTagVersion,
  parseVersion,
  releaseTrackForVersion,
  versionCommit,
} from './semver'
import type {
  AndroidAbi,
  FetchReleaseApkResult,
  PackageFlavor,
  ReleaseNotesResult,
  UpdateCheckResult,
  UpdateTrack,
} from './types'

/**
 * 正式版产物契约：`newsnook-<version>-release.apk`（不区分变体与 ABI）。
 * 构建脚本与 Release 工作流以此名为准，见 scripts/android-build.mjs。
 */
export function buildApkFileName(
  version: string,
  _flavor: PackageFlavor,
  abi?: AndroidAbi,
): string {
  return `newsnook-${version}${abi ? `-${abi}` : ''}-release.apk`
}

/** 调试版产物：`newsnook-<core>-debug-<5位提交>.apk`，与最新正式版同 core 版本。 */
export function buildDebugApkFileName(version: string, commit?: string): string {
  const parsed = parseVersion(version)
  const core = parsed ? `${parsed.major}.${parsed.minor}.${parsed.patch}` : coreVersion(version)
  const short = commit?.trim().toLowerCase() || parsed?.debug
  if (!short) throw new Error(`debug 版本号缺少提交 hash: ${version}`)
  return `newsnook-${core}-debug-${short}.apk`
}

/**
 * 候选名按优先级排列：指定 ABI 时先取本 ABI 的分包，再退到通用包；
 * 通用包之后才轮到 ≤0.1.1 的旧变体名（发布产物已不再带变体段）。
 * 只改发布产物命名而不改这里，会让「检查更新」静默落到 no-asset。
 */
export function apkFileNameCandidates(
  version: string,
  flavor: PackageFlavor,
  abi?: AndroidAbi,
): string[] {
  const generic = buildApkFileName(version, flavor)
  const legacy = `newsnook-${version}-${flavor}-release.apk`
  if (!abi) return [generic, legacy]
  return [
    buildApkFileName(version, flavor, abi),
    `newsnook-${version}-${flavor}-${abi}-release.apk`,
    generic,
    legacy,
  ]
}

/** 调试版候选名：只有一种合法形态，命名漂移由宽松匹配兜底。 */
export function debugApkFileNameCandidates(version: string, commit?: string): string[] {
  return [buildDebugApkFileName(version, commit)]
}

/**
 * 兜底匹配：命名无法预测时，只要 asset 是本版本本渠道的 APK 就接受。
 * 排除 `.aab`（不能直接安装）、未把版本号作为完整段出现的 asset、
 * 渠道标记不匹配的包，以及标注了其他 ABI 的包。
 */
function matchesLooseApkName(
  name: string,
  version: string,
  flavor: PackageFlavor,
  track: UpdateTrack,
  abi?: AndroidAbi,
): boolean {
  if (!name.endsWith('.apk')) return false
  const stem = name.slice(0, -'.apk'.length)
  const segments = stem.split(/[^0-9A-Za-z.]+/)
  // 版本号必须是独立段，避免 1.8.7 命中 1.8.70 之类；也覆盖名为 1.8.7.apk 的写法。
  const target = track === 'debug' ? coreVersion(version) : version
  const hitVersion = segments.some(
    (segment) => segment === target || segment.startsWith(`${target}.`),
  )
  if (!hitVersion) return false
  if (track === 'debug') {
    // 调试版必须显式带 debug 段与 5 位提交，避免把正式包当成调试包。
    const commit = versionCommit(version)
    if (!segments.includes('debug')) return false
    if (commit && !segments.includes(commit)) return false
  } else {
    // 正式版绝不能拿调试包或预发布包顶上。
    if (segments.includes('debug')) return false
    if (!version.includes('-debug.') && /-(beta|rc|alpha)\./.test(stem)) return false
  }
  // 包名里明确写了别的变体时不能拿来安装。
  const other = flavor === 'cloud' ? 'local' : 'cloud'
  if (segments.includes(other)) return false
  if (!abi) return true
  const otherAbi = ANDROID_ABIS.find(
    (candidate) => candidate !== abi && segments.includes(candidate),
  )
  return !otherAbi
}

type GitHubAsset = {
  name: string
  browser_download_url: string
  digest?: string | null
  size?: number
}

type GitHubRelease = {
  tag_name?: unknown
  body?: unknown
  prerelease?: unknown
  draft?: unknown
  published_at?: unknown
  assets?: GitHubAsset[]
}

type PickedReleaseAsset = {
  url: string
  fileName: string
  sha256?: string
  size?: number
}

/**
 * 选出设备可用的 ABI 并据此挑包；ABI 分包缺失时回退到不区分的通用包。
 * `abi` 只在选中文件名确实带该 ABI 标记时回填，避免把通用包误报成 ABI 包。
 */
function resolveAbiPick(
  assets: GitHubAsset[],
  version: string,
  flavor: PackageFlavor,
  supportedAbis: readonly AndroidAbi[],
): { picked: PickedReleaseAsset | null; abi?: AndroidAbi } {
  const preferred = pickReleaseAsset(assets, version, flavor)
  if (flavor !== 'local') return { picked: preferred }

  const available = supportedAbis.filter((candidate) => {
    const hit = pickReleaseAsset(assets, version, flavor, candidate)
    return hit != null && hit.fileName.includes(candidate)
  })
  const abi = selectPreferredAbi(supportedAbis, available)
  if (!abi) return { picked: preferred }

  const picked = pickReleaseAsset(assets, version, flavor, abi) ?? preferred
  return picked?.fileName.includes(abi) ? { picked, abi } : { picked }
}

function githubSha256(digest: string | null | undefined): string | undefined {
  if (!digest) return undefined
  const match = /^sha256:([0-9a-f]{64})$/i.exec(digest.trim())
  return match?.[1]?.toLowerCase()
}

export function pickReleaseAsset(
  assets: GitHubAsset[],
  version: string,
  flavor: PackageFlavor,
  abi?: AndroidAbi,
): PickedReleaseAsset | null {
  const usable = assets.filter((asset) => asset.name && asset.browser_download_url)
  const track = releaseTrackForVersion(version) ?? 'stable'

  let hit: GitHubAsset | undefined
  const candidates =
    track === 'debug'
      ? debugApkFileNameCandidates(version)
      : apkFileNameCandidates(version, flavor, abi)
  for (const candidate of candidates) {
    hit = usable.find((asset) => asset.name === candidate)
    if (hit) break
  }
  // 精确名全部落空时按「本版本本渠道 APK」宽松匹配，避免发布侧改名直接退化成 no-asset。
  hit ??= usable.find((asset) => matchesLooseApkName(asset.name, version, flavor, track, abi))
  if (!hit) return null

  const picked: PickedReleaseAsset = { url: hit.browser_download_url, fileName: hit.name }
  const sha256 = githubSha256(hit.digest)
  if (sha256) picked.sha256 = sha256
  if (typeof hit.size === 'number' && Number.isSafeInteger(hit.size) && hit.size > 0) {
    picked.size = hit.size
  }
  return picked
}

export function truncateReleaseNotes(body: string | null | undefined, maxLines = 8): string {
  const text = (body ?? '').trim()
  if (!text) return ''
  const lines = text.split(/\r?\n/)
  if (lines.length <= maxLines) return text
  return `${lines.slice(0, maxLines).join('\n')}\n…`
}

const RELEASES_LATEST = 'https://api.github.com/repos/wdj2613/newsnook/releases/latest'
const RELEASES_LIST = 'https://api.github.com/repos/wdj2613/newsnook/releases?per_page=100'
const RELEASES_TAG_PREFIX = 'https://api.github.com/repos/wdj2613/newsnook/releases/tags/'

const GITHUB_HEADERS = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'NewsNook-AppUpdate',
}

export function releaseTagUrl(version: string): string {
  const normalized = normalizeTagVersion(version)
  return `https://github.com/wdj2613/newsnook/releases/tag/v${normalized}`
}

async function fetchReleaseNotesFromGitHub(version: string): Promise<ReleaseNotesResult> {
  try {
    const response = await CapacitorHttp.get({
      url: `${RELEASES_TAG_PREFIX}v${encodeURIComponent(version)}`,
      headers: GITHUB_HEADERS,
    })
    if (response.status === 404) {
      return { status: 'error', message: '未找到该版本的发布说明' }
    }
    if (response.status < 200 || response.status >= 300) {
      return { status: 'error', message: `GitHub HTTP ${response.status}` }
    }
    const data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data
    const tagName = String(data.tag_name ?? `v${version}`)
    const body = typeof data.body === 'string' ? data.body.trim() : ''
    if (!body) return { status: 'empty', version, tagName }
    return { status: 'ok', version, tagName, body }
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : '加载更新日志失败',
    }
  }
}

/**
 * 更新日志读本安装版本对应的 GitHub Release。
 * 调试版与正式版共用 core 版本，说明也落在正式版 tag 上。
 */
export async function fetchReleaseNotes(version: string): Promise<ReleaseNotesResult> {
  const normalized = normalizeTagVersion(coreVersion(version))
  if (!releaseTrackForVersion(normalized)) return { status: 'error', message: '版本号无效' }
  return fetchReleaseNotesFromGitHub(normalized)
}

function normalizeRelease(data: GitHubRelease): {
  version: string
  track: UpdateTrack
  prerelease: boolean
  assets: GitHubAsset[]
  body: string
  tagName: string
  commit?: string
  publishedAt?: string
} | null {
  if (data.draft === true) return null
  const version = normalizeTagVersion(String(data.tag_name ?? ''))
  const track = releaseTrackForVersion(version)
  if (!track) return null

  const prerelease = data.prerelease === true
  // 渠道与 GitHub 预发布标记必须一一对应，避免正式 tag 被当成调试 Release。
  if ((track === 'debug') !== prerelease) return null

  const commit = versionCommit(version)
  const publishedAt = typeof data.published_at === 'string' ? data.published_at : undefined

  return {
    version,
    track,
    prerelease,
    assets: Array.isArray(data.assets) ? data.assets : [],
    body: typeof data.body === 'string' ? data.body : '',
    tagName: String(data.tag_name ?? `v${version}`),
    ...(commit ? { commit } : {}),
    ...(publishedAt ? { publishedAt } : {}),
  }
}

type NormalizedRelease = NonNullable<ReturnType<typeof normalizeRelease>>

/** 调试版按发布时间取最新；时间缺失时用 core 版本 + commit 兜底排序。 */
function isNewerRelease(candidate: NormalizedRelease, current: NormalizedRelease): boolean {
  if (candidate.publishedAt && current.publishedAt) {
    const delta = Date.parse(candidate.publishedAt) - Date.parse(current.publishedAt)
    if (Number.isFinite(delta) && delta !== 0) return delta > 0
  }
  const cmp = compareSemver(candidate.version, current.version)
  if (Number.isFinite(cmp) && cmp !== 0) return cmp > 0
  return (candidate.commit ?? '') > (current.commit ?? '')
}

async function fetchLatestReleaseFromGitHub(
  local: BuildIdentity,
  flavor: PackageFlavor,
  track: UpdateTrack,
  supportedAbis: readonly AndroidAbi[] = [],
): Promise<UpdateCheckResult> {
  try {
    const url = track === 'stable' ? RELEASES_LATEST : RELEASES_LIST
    const response = await CapacitorHttp.get({ url, headers: GITHUB_HEADERS })
    if (response.status < 200 || response.status >= 300) {
      return { status: 'error', message: `GitHub HTTP ${response.status}` }
    }

    const payload = typeof response.data === 'string' ? JSON.parse(response.data) : response.data
    const candidates = (track === 'stable' ? [payload] : Array.isArray(payload) ? payload : [])
      .map((item) => normalizeRelease(item ?? {}))
      .filter((item): item is NormalizedRelease => item != null)
      .filter((item) => item.track === track)
      .sort((a, b) => (isNewerRelease(a, b) ? -1 : isNewerRelease(b, a) ? 1 : 0))

    const release = candidates[0]
    if (!release) return { status: 'error', message: 'GitHub 未找到有效发布版本' }

    if (
      !isDifferentBuild(local, {
        version: release.version,
        track,
        ...(release.commit ? { commit: release.commit } : {}),
      })
    ) {
      return {
        status: 'up-to-date',
        localVersion: local.version,
        remoteVersion: release.version,
        track,
        ...(release.commit ? { remoteCommit: release.commit } : {}),
      }
    }

    const { picked, abi: pickedAbi } = resolveAbiPick(
      release.assets,
      release.version,
      flavor,
      supportedAbis,
    )
    if (!picked) {
      return {
        status: 'no-asset',
        localVersion: local.version,
        remoteVersion: release.version,
        flavor,
        track,
      }
    }

    return {
      status: 'available',
      localVersion: local.version,
      release: {
        version: release.version,
        tagName: release.tagName,
        notes: truncateReleaseNotes(release.body),
        apkUrl: picked.url,
        apkFileName: picked.fileName,
        ...(picked.sha256 ? { sha256: picked.sha256 } : {}),
        ...(picked.size ? { size: picked.size } : {}),
        flavor,
        ...(pickedAbi ? { abi: pickedAbi } : {}),
        track,
        subscriptionTrack: track,
        ...(release.commit ? { commit: release.commit } : {}),
        ...(release.publishedAt ? { publishedAt: release.publishedAt } : {}),
      },
    }
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : '检查更新失败',
    }
  }
}

/**
 * 检查更新只查询自有仓库 GitHub Releases。
 * `local` 提供版本、渠道与提交，用于判断「同版本不同渠道/不同提交」也算可更新。
 */
export async function fetchLatestRelease(
  local: BuildIdentity,
  flavor: PackageFlavor,
  track: UpdateTrack,
  supportedAbis: readonly AndroidAbi[] = [],
): Promise<UpdateCheckResult> {
  return fetchLatestReleaseFromGitHub(local, flavor, track, supportedAbis)
}

/** 从 tag Release JSON 解析指定安装包（不发起网络请求）。 */
export function releaseApkFromTagPayload(
  data: GitHubRelease,
  version: string,
  flavor: PackageFlavor,
  supportedAbis: readonly AndroidAbi[] = [],
): FetchReleaseApkResult {
  const normalized = normalizeTagVersion(version)
  const track = releaseTrackForVersion(normalized)
  if (!track || !parseVersion(normalized)) {
    return { status: 'error', message: '版本号无效' }
  }

  const release = normalizeRelease(data)
  if (!release || release.version !== normalized || release.track !== track) {
    return { status: 'error', message: 'Release 与请求版本不匹配' }
  }

  const assets = release.assets
    .map((a) => ({
      name: String(a.name ?? ''),
      browser_download_url: String(a.browser_download_url ?? ''),
      digest: typeof a.digest === 'string' ? a.digest : undefined,
      size: typeof a.size === 'number' ? a.size : undefined,
    }))
    .filter((a) => a.name && a.browser_download_url)

  const { picked, abi: pickedAbi } = resolveAbiPick(assets, normalized, flavor, supportedAbis)
  if (!picked) return { status: 'no-asset', version: normalized, flavor, track }

  return {
    status: 'ok',
    release: {
      version: normalized,
      tagName: release.tagName,
      notes: truncateReleaseNotes(release.body),
      apkUrl: picked.url,
      apkFileName: picked.fileName,
      ...(picked.sha256 ? { sha256: picked.sha256 } : {}),
      ...(picked.size ? { size: picked.size } : {}),
      flavor,
      ...(pickedAbi ? { abi: pickedAbi } : {}),
      track,
      subscriptionTrack: track,
      ...(release.commit ? { commit: release.commit } : {}),
      ...(release.publishedAt ? { publishedAt: release.publishedAt } : {}),
    },
  }
}

async function fetchReleaseApkForFlavorFromGitHub(
  version: string,
  flavor: PackageFlavor,
  supportedAbis: readonly AndroidAbi[] = [],
): Promise<FetchReleaseApkResult> {
  try {
    const response = await CapacitorHttp.get({
      url: `${RELEASES_TAG_PREFIX}v${encodeURIComponent(version)}`,
      headers: GITHUB_HEADERS,
    })
    if (response.status === 404) {
      return { status: 'error', message: '未找到该版本的发布' }
    }
    if (response.status < 200 || response.status >= 300) {
      return { status: 'error', message: `GitHub HTTP ${response.status}` }
    }
    const data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data
    return releaseApkFromTagPayload(data ?? {}, version, flavor, supportedAbis)
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : '查找安装包失败',
    }
  }
}

/** 安装包只从自有仓库 GitHub Release 获取。 */
export async function fetchReleaseApkForFlavor(
  version: string,
  flavor: PackageFlavor,
  supportedAbis: readonly AndroidAbi[] = [],
): Promise<FetchReleaseApkResult> {
  const normalized = normalizeTagVersion(version)
  if (!releaseTrackForVersion(normalized)) return { status: 'error', message: '版本号无效' }
  return fetchReleaseApkForFlavorFromGitHub(normalized, flavor, supportedAbis)
}
