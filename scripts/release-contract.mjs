import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

/**
 * 发布契约：版本号唯一源是 package.json。
 *
 * - 正式版 tag：`vX.Y.Z`（GitHub Release，prerelease=false）
 * - 调试版 tag：`vX.Y.Z-debug.<5位提交>`（GitHub prerelease=true）
 *
 * 调试版不递增版本号：与当前最新正式版共用 core 版本和 Android versionCode，
 * 两个渠道因此可以相互覆盖安装。
 */
const VERSION_RE = /^(\d+)\.(\d+)\.(\d+)(?:-debug\.([0-9a-f]{5}))?$/i
const MAX_ANDROID_VERSION_CODE = 2_100_000_000

export function parseReleaseVersion(raw) {
  const value = String(raw ?? '').trim().replace(/^v/i, '')
  const match = VERSION_RE.exec(value)
  if (!match) return null

  const major = Number(match[1])
  const minor = Number(match[2])
  const patch = Number(match[3])
  const debug = match[4]?.toLowerCase()
  if (![major, minor, patch].every(Number.isSafeInteger)) return null
  if (minor > 99 || patch > 99) return null

  return {
    // 提交 hash 统一小写，避免同名 tag 大小写漂移。
    version: debug ? `${major}.${minor}.${patch}-debug.${debug}` : value,
    major,
    minor,
    patch,
    ...(debug == null ? {} : { debug }),
    track: debug == null ? 'stable' : 'debug',
    // 两个渠道都从 main 切出，tag 提交必须属于 main。
    branch: 'main',
  }
}

export function compareReleaseVersions(a, b) {
  const left = parseReleaseVersion(a)
  const right = parseReleaseVersion(b)
  if (!left || !right) return Number.NaN

  for (const key of ['major', 'minor', 'patch']) {
    const delta = left[key] - right[key]
    if (delta !== 0) return delta
  }
  return 0
}

export function androidVersionCodeForRelease(raw) {
  const parsed = parseReleaseVersion(raw)
  if (!parsed) return null
  const core = parsed.major * 10_000 + parsed.minor * 100 + parsed.patch
  const code = core * 1_000 + 999
  if (!Number.isSafeInteger(code) || code <= 0 || code > MAX_ANDROID_VERSION_CODE) return null
  return code
}

export function releaseContract(raw) {
  const parsed = parseReleaseVersion(raw)
  if (!parsed) return null
  const versionCode = androidVersionCodeForRelease(parsed.version)
  if (versionCode == null) return null
  return { ...parsed, versionCode }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const contract = releaseContract(process.argv[2])
  if (!contract) {
    process.stderr.write(
      'Version must be X.Y.Z or X.Y.Z-debug.<5 hex> with minor/patch <= 99.\n',
    )
    process.exit(2)
  }
  process.stdout.write(`${JSON.stringify(contract)}\n`)
}
