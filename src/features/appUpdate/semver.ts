import type { UpdateTrack } from './types'

/**
 * 版本来源只有一个：package.json。
 * - 正式版：`X.Y.Z`
 * - 调试版：`X.Y.Z-debug.<5位提交>`
 *
 * 调试版不递增版本号，与最新正式版共用 core 版本与 Android versionCode，
 * 这样两者可以相互覆盖安装（见 androidVersionCode）。
 */
const VERSION_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-debug\.([0-9a-f]{5}))?$/i
const MAX_ANDROID_VERSION_CODE = 2_100_000_000

export type ParsedVersion = {
  major: number
  minor: number
  patch: number
  /** 调试版的 5 位提交 hash（小写） */
  debug?: string
}

export function parseVersion(raw: string): ParsedVersion | null {
  const match = VERSION_RE.exec(raw.trim())
  if (!match) return null

  const major = Number(match[1])
  const minor = Number(match[2])
  const patch = Number(match[3])
  const debug = match[4]?.toLowerCase()

  if (![major, minor, patch].every(Number.isSafeInteger)) return null
  if (major < 0 || minor < 0 || patch < 0 || minor > 99 || patch > 99) return null

  return debug == null ? { major, minor, patch } : { major, minor, patch, debug }
}

/** `0.1.12-debug.a1b2c` → `0.1.12`；无版本后缀时原样返回。 */
export function coreVersion(raw: string): string {
  const parsed = parseVersion(raw)
  if (!parsed) return normalizeTagVersion(raw)
  return `${parsed.major}.${parsed.minor}.${parsed.patch}`
}

/** 调试版的提交 hash；正式版返回 undefined。 */
export function versionCommit(raw: string): string | undefined {
  return parseVersion(raw)?.debug
}

export function normalizeTagVersion(tag: string): string {
  return tag.trim().replace(/^[vV]/, '')
}

export function isValidVersion(raw: string): boolean {
  return parseVersion(raw) != null
}

export function releaseTrackForVersion(raw: string): UpdateTrack | null {
  const parsed = parseVersion(raw)
  if (!parsed) return null
  return parsed.debug == null ? 'stable' : 'debug'
}

/** 只比较版本核心，渠道差异由 isDifferentBuild 判断。 */
export function compareSemver(a: string, b: string): number {
  const left = parseVersion(a)
  const right = parseVersion(b)
  if (!left || !right) return Number.NaN

  for (const key of ['major', 'minor', 'patch'] as const) {
    const delta = left[key] - right[key]
    if (delta !== 0) return delta
  }
  // 同一 core：正式版与调试版在安装顺序上等价，谁都不比谁「新」。
  return 0
}

export function isNewerVersion(remote: string, local: string): boolean {
  const cmp = compareSemver(remote, local)
  return Number.isFinite(cmp) && cmp > 0
}

/**
 * Android versionCode 必须保证「同版本正式版与调试版」相等，
 * 否则两个渠道无法相互覆盖安装。
 *
 * 规则与 android/app/build.gradle、scripts/release-contract.mjs 保持一致：
 *   core = major*10000 + minor*100 + patch
 *   stable 与 debug 都是 core*1000 + 999
 */
export function androidVersionCode(raw: string): number | null {
  const parsed = parseVersion(raw)
  if (!parsed) return null
  const core = parsed.major * 10_000 + parsed.minor * 100 + parsed.patch
  const code = core * 1_000 + 999
  if (!Number.isSafeInteger(code) || code <= 0 || code > MAX_ANDROID_VERSION_CODE) return null
  return code
}
