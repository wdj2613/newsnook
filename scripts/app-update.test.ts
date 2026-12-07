import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  androidVersionCode,
  compareSemver,
  coreVersion,
  isNewerVersion,
  normalizeTagVersion,
  parseVersion,
  releaseTrackForVersion,
  versionCommit,
} from '../src/features/appUpdate/semver'
import {
  apkFileNameCandidates,
  buildApkFileName,
  buildDebugApkFileName,
  debugApkFileNameCandidates,
  pickReleaseAsset,
  releaseApkFromTagPayload,
  releaseTagUrl,
  truncateReleaseNotes,
} from '../src/features/appUpdate/github'
import { normalizeSupportedAbis, selectPreferredAbi } from '../src/features/appUpdate/abi'
import { resolveUpdateTrack, selectEligibleUpdateResult } from '../src/features/appUpdate/service'
import { APP_CHANNEL } from '../src/features/appUpdate/channel'
import { getUpdateTrackPrefs, normalizeAppUpdatePrefs } from '../src/features/appUpdate/prefs'
import {
  shouldAutoPrompt,
  shouldFetchForAutoCheck,
  shouldShowUpdateBadge,
  SNOOZE_MS,
  RESUME_CHECK_INTERVAL_MS,
} from '../src/features/appUpdate/gate'
import {
  androidVersionCodeForRelease,
  parseReleaseVersion,
  compareReleaseVersions,
  releaseContract,
} from './release-contract.mjs'

console.log('--- app-update semver / release contract ---')

assert.deepEqual(parseVersion('1.8.7'), { major: 1, minor: 8, patch: 7 })
assert.deepEqual(parseVersion('v1.8.7-debug.a1b2c'), {
  major: 1,
  minor: 8,
  patch: 7,
  debug: 'a1b2c',
})
assert.equal(parseVersion('1.8'), null)
assert.equal(parseVersion('1.8.7-debug.abc'), null)
assert.equal(parseVersion('1.8.7-debug.ggggg'), null)
assert.equal(normalizeTagVersion('V2.0.0-debug.0f1e2'), '2.0.0-debug.0f1e2')
assert.equal(releaseTrackForVersion('1.8.7'), 'stable')
assert.equal(releaseTrackForVersion('1.8.7-debug.a1b2c'), 'debug')
assert.equal(releaseTrackForVersion('1.8.7-rc.1'), null)
assert.equal(coreVersion('1.8.7-debug.a1b2c'), '1.8.7')
assert.equal(versionCommit('1.8.7-debug.a1b2c'), 'a1b2c')
assert.equal(versionCommit('1.8.7'), undefined)

// 同 core 的正式版与调试版在安装顺序上等价，跨 core 仍然严格单调。
assert.equal(compareSemver('1.8.7', '1.8.7-debug.a1b2c'), 0)
assert.equal(compareSemver('1.8.7-debug.a1b2c', '1.8.7'), 0)
assert.ok(compareSemver('1.8.8-debug.aaaaa', '1.8.7') > 0)
assert.ok(compareSemver('1.8.7', '1.8.8-debug.aaaaa') < 0)
assert.equal(isNewerVersion('1.8.7-debug.a1b2c', '1.8.7'), false)
assert.equal(isNewerVersion('1.8.8-debug.aaaaa', '1.8.7'), true)

// 同版本号的两个渠道必须得到相同的 versionCode，否则无法相互覆盖安装。
const stable = androidVersionCode('1.8.7')!
const stableNext = androidVersionCode('1.8.8')!
const debug = androidVersionCode('1.8.7-debug.a1b2c')!
assert.equal(stable, debug)
assert.ok(stable < stableNext)
assert.equal(stable, androidVersionCodeForRelease('1.8.7'))
assert.equal(debug, androidVersionCodeForRelease('1.8.7-debug.a1b2c'))

assert.deepEqual(parseReleaseVersion('v1.8.7-debug.a1b2c'), {
  version: '1.8.7-debug.a1b2c',
  major: 1,
  minor: 8,
  patch: 7,
  debug: 'a1b2c',
  track: 'debug',
  branch: 'main',
})
assert.equal(releaseContract('1.8.7')?.branch, 'main')
assert.equal(releaseContract('1.8.7')?.track, 'stable')
assert.equal(releaseContract('1.8.7-debug.a1b2c')?.track, 'debug')
assert.equal(releaseContract('1.8.7-debug.a1b2c')?.versionCode, stable)
assert.equal(releaseContract('1.8.7-debug.zzzzz'), null, '提交 hash 必须是 5 位十六进制')
// 已废弃的 -beta.N 不再被接受。
assert.equal(releaseContract('1.8.7-beta.1'), null)
assert.ok(compareReleaseVersions('1.8.8', '1.8.7') > 0)
assert.equal(compareReleaseVersions('1.8.7', '1.8.7-debug.a1b2c'), 0)

console.log('✓ semver / release contract ok')

console.log('--- app-update asset / gate ---')

// 发布产物命名契约：不带变体段（见 scripts/android-build.mjs）。
assert.equal(buildApkFileName('1.8.7', 'cloud'), 'newsnook-1.8.7-release.apk')
assert.equal(buildApkFileName('1.8.7', 'local'), 'newsnook-1.8.7-release.apk')
assert.equal(buildDebugApkFileName('1.8.7-debug.a1b2c'), 'newsnook-1.8.7-debug-a1b2c.apk')
assert.deepEqual(debugApkFileNameCandidates('1.8.7-debug.a1b2c'), [
  'newsnook-1.8.7-debug-a1b2c.apk',
])
assert.equal(
  buildApkFileName('1.8.7', 'local', 'arm64-v8a'),
  'newsnook-1.8.7-arm64-v8a-release.apk',
)

// 候选名：当前契约优先，旧变体名兜底；指定 ABI 时先取分包。
assert.deepEqual(apkFileNameCandidates('0.1.6', 'cloud'), [
  'newsnook-0.1.6-release.apk',
  'newsnook-0.1.6-cloud-release.apk',
])
assert.deepEqual(apkFileNameCandidates('0.1.6', 'local', 'arm64-v8a'), [
  'newsnook-0.1.6-arm64-v8a-release.apk',
  'newsnook-0.1.6-local-arm64-v8a-release.apk',
  'newsnook-0.1.6-release.apk',
  'newsnook-0.1.6-local-release.apk',
])

// 真实 Release 形态：只改了产物名就曾导致「没有适用当前设备的文件」。
const realReleaseAssets = [
  { name: 'newsnook-0.1.6-release.aab', browser_download_url: 'https://github.com/x/a.aab' },
  {
    name: 'newsnook-0.1.6-release.apk',
    browser_download_url: 'https://github.com/x/a.apk',
    size: 3462737,
  },
]
assert.equal(
  pickReleaseAsset(realReleaseAssets, '0.1.6', 'cloud')?.fileName,
  'newsnook-0.1.6-release.apk',
)
// 只有 AAB 时不能假装有可用 APK。
assert.equal(
  pickReleaseAsset([realReleaseAssets[0]!], '0.1.6', 'cloud'),
  null,
  'AAB 不能作为应用内更新包',
)
// 版本号必须整段匹配，0.1.6 不能命中 0.1.60。
assert.equal(
  pickReleaseAsset(
    [{ name: 'newsnook-0.1.60-release.apk', browser_download_url: 'https://github.com/x/b.apk' }],
    '0.1.6',
    'cloud',
  ),
  null,
)
// 正式版不能拿预发布包顶上。
assert.equal(
  pickReleaseAsset(
    [
      {
        name: 'newsnook-0.1.6-beta.1-release.apk',
        browser_download_url: 'https://github.com/x/c.apk',
      },
    ],
    '0.1.6',
    'cloud',
  ),
  null,
)
// 命名再次变动时靠兜底匹配，不再退化成 no-asset。
assert.equal(
  pickReleaseAsset(
    [{ name: 'youwen-0.1.6-universal.apk', browser_download_url: 'https://github.com/x/d.apk' }],
    '0.1.6',
    'cloud',
  )?.fileName,
  'youwen-0.1.6-universal.apk',
)

assert.deepEqual(normalizeSupportedAbis(['arm64-v8a', 'unknown', 'x86_64', 'arm64-v8a']), [
  'arm64-v8a',
  'x86_64',
])
assert.equal(selectPreferredAbi(['x86_64', 'arm64-v8a'], ['arm64-v8a', 'x86_64']), 'x86_64')
assert.equal(selectPreferredAbi(['armeabi-v7a'], ['arm64-v8a']), undefined)

const assets = [
  {
    name: 'newsnook-1.8.7-debug-a1b2c.apk',
    browser_download_url: 'https://github.com/x/cloud.apk',
  },
  {
    name: 'newsnook-1.8.7-debug-b2c3d.apk',
    browser_download_url: 'https://github.com/x/local.apk',
  },
]
assert.equal(pickReleaseAsset(assets, '1.8.7-debug.a1b2c', 'cloud')?.fileName, assets[0]!.name)
assert.equal(pickReleaseAsset(assets, '1.8.7-debug.b2c3d', 'cloud')?.fileName, assets[1]!.name)
assert.equal(pickReleaseAsset([], '1.8.7-debug.a1b2c', 'cloud'), null)
// 渠道不能串：正式版不能拿调试包，调试版也不能拿正式包。
assert.equal(
  pickReleaseAsset(
    [{ name: 'newsnook-1.8.7-debug-a1b2c.apk', browser_download_url: 'https://github.com/x/a.apk' }],
    '1.8.7',
    'cloud',
  ),
  null,
  '正式版不能拿调试包',
)
assert.equal(
  pickReleaseAsset(
    [{ name: 'newsnook-1.8.7-release.apk', browser_download_url: 'https://github.com/x/b.apk' }],
    '1.8.7-debug.a1b2c',
    'cloud',
  ),
  null,
  '调试版不能拿正式包',
)
// 提交不一致的同版本调试包也不能拿。
assert.equal(
  pickReleaseAsset(
    [{ name: 'newsnook-1.8.7-debug-fffff.apk', browser_download_url: 'https://github.com/x/c.apk' }],
    '1.8.7-debug.a1b2c',
    'cloud',
  ),
  null,
)

const githubHash = 'a'.repeat(64)
assert.deepEqual(
  pickReleaseAsset(
    [
      {
        name: 'newsnook-1.8.7-cloud-release.apk',
        browser_download_url: 'https://github.com/x/cloud.apk',
        digest: `sha256:${githubHash}`,
        size: 1234,
      },
    ],
    '1.8.7',
    'cloud',
  ),
  {
    url: 'https://github.com/x/cloud.apk',
    fileName: 'newsnook-1.8.7-cloud-release.apk',
    sha256: githubHash,
    size: 1234,
  },
)

assert.equal(
  releaseTagUrl('1.8.7-debug.a1b2c'),
  'https://github.com/wdj2613/newsnook/releases/tag/v1.8.7-debug.a1b2c',
)
const notes = truncateReleaseNotes('a\nb\nc\nd\ne\nf\ng\nh\ni\nj')
assert.equal(notes.split('\n').length, 9)
assert.ok(notes.endsWith('…'))

assert.equal(SNOOZE_MS, 2 * 60 * 60 * 1000)
assert.equal(RESUME_CHECK_INTERVAL_MS, 15 * 60 * 1000)

const now = 1_000_000
assert.equal(shouldFetchForAutoCheck({ prefs: {}, now, downloading: false }), true)
assert.equal(
  shouldFetchForAutoCheck({
    prefs: { lastCheckAt: now - 1000 },
    now,
    downloading: false,
    isColdStart: true,
  }),
  true,
)
assert.equal(
  shouldFetchForAutoCheck({
    prefs: { lastCheckAt: now - 1000 },
    now,
    downloading: false,
    isColdStart: false,
  }),
  false,
)
assert.equal(
  shouldFetchForAutoCheck({
    prefs: { lastCheckAt: now - RESUME_CHECK_INTERVAL_MS - 1 },
    now,
    downloading: false,
    isColdStart: false,
  }),
  true,
)
assert.equal(shouldFetchForAutoCheck({ prefs: {}, now, downloading: true }), false)

assert.equal(
  shouldAutoPrompt({ remoteVersion: '1.8.7-debug.a1b2c', prefs: {}, now, downloading: false }),
  true,
)
assert.equal(
  shouldAutoPrompt({
    remoteVersion: '1.8.7-debug.a1b2c',
    prefs: { skippedVersion: '1.8.7-debug.a1b2c' },
    now,
    downloading: false,
  }),
  false,
)
assert.equal(
  shouldShowUpdateBadge({
    remoteVersion: '1.8.7',
    prefs: { skippedVersion: '1.8.7' },
  }),
  false,
)

const updateDialogSource = readFileSync(new URL('../src/features/appUpdate/UpdateDialog.tsx', import.meta.url), 'utf8')
const updateHookSource = readFileSync(new URL('../src/features/appUpdate/useAppUpdate.ts', import.meta.url), 'utf8')
assert.match(updateDialogSource, /allowPermanentSkip/)
assert.match(updateDialogSource, /不再提醒此版本/)
assert.match(updateHookSource, /dialogOrigin !== 'manual'/)
assert.match(updateHookSource, /origin: 'auto'/)
assert.match(updateHookSource, /origin: 'manual'/)
// 更新渠道可切换：hook 暴露切换回调并持久化所选项；缺省订阅渠道跟随安装包构建渠道。
assert.match(updateHookSource, /onSelectTrack/)
assert.match(updateHookSource, /saveUpdateTrack\(next\)/)
assert.match(updateHookSource, /subscribedUpdateTrack\(\)/)
assert.doesNotMatch(updateHookSource, /const track = APP_CHANNEL/)
const updateServiceSource = readFileSync(new URL('../src/features/appUpdate/service.ts', import.meta.url), 'utf8')
assert.match(updateServiceSource, /return subscribedUpdateTrack\(\)/)
const updatePrefsSource = readFileSync(new URL('../src/features/appUpdate/prefs.ts', import.meta.url), 'utf8')
assert.match(updatePrefsSource, /export function saveUpdateTrack/)
assert.match(updatePrefsSource, /record\.track == null \? APP_CHANNEL/)
assert.equal(resolveUpdateTrack(), APP_CHANNEL, '未选择渠道时运行时订阅渠道必须回落构建渠道')
assert.equal(normalizeAppUpdatePrefs({}).track, APP_CHANNEL, '缺省订阅渠道必须跟随构建渠道')
assert.equal(normalizeAppUpdatePrefs({ track: 'debug' }).track, 'debug', '用户选择的渠道必须保留')
assert.equal(normalizeAppUpdatePrefs({ track: 'beta' }).track, 'stable', '废弃 beta 回落正式版')
const storedDebug = normalizeAppUpdatePrefs({ track: 'debug', tracks: { debug: { lastCheckAt: 123 } } })
assert.equal(storedDebug.track, 'debug', '旧字段仍需容错读取，不破坏旧备份')
assert.equal(getUpdateTrackPrefs(storedDebug), storedDebug.tracks.debug, '按订阅渠道取偏好')
assert.doesNotMatch(updateHookSource, /resolveSupportedAbis\(target\)/)
assert.doesNotMatch(updateHookSource, /fetchReleaseApkForFlavor\(/)
const aboutScreenSource = readFileSync(
  new URL('../src/screens/settings/AboutScreen.tsx', import.meta.url),
  'utf8',
)
assert.match(aboutScreenSource, /更新渠道/, '关于页必须提供更新渠道入口')
assert.match(aboutScreenSource, /onSelectChannel/, '关于页接收渠道切换回调')
assert.match(aboutScreenSource, /本机安装包/, '关于页要标明本机安装包渠道，避免与订阅渠道混淆')
assert.match(aboutScreenSource, /formatBuildLabel/)

// 调试包的构建契约：与正式版同包名、同签名、同 versionCode。
const gradleSource = readFileSync(new URL('../android/app/build.gradle', import.meta.url), 'utf8')
assert.match(gradleSource, /debugChannel \{/)
assert.match(gradleSource, /applicationIdSuffix ""/)
assert.match(gradleSource, /isDebugChannelBuild && !hasReleaseSigning/)
console.log('✓ asset / gate ok')

console.log('--- app-update flavor switch / GitHub release semantics ---')


const stablePayload = {
  tag_name: 'v1.8.7',
  body: 'x',
  prerelease: false,
  draft: false,
  assets: [
    {
      name: 'newsnook-1.8.7-cloud-release.apk',
      browser_download_url: 'https://example.com/cloud.apk',
    },
  ],
}
const noLocal = releaseApkFromTagPayload(stablePayload, '1.8.7', 'local')
assert.equal(noLocal.status, 'no-asset')
if (noLocal.status === 'no-asset') {
  assert.equal(noLocal.flavor, 'local')
  assert.equal(noLocal.track, 'stable')
}

const localPayload = {
  ...stablePayload,
  assets: [
    ...stablePayload.assets,
    {
      name: 'newsnook-1.8.7-local-release.apk',
      browser_download_url: 'https://example.com/local-universal.apk',
    },
    {
      name: 'newsnook-1.8.7-local-arm64-v8a-release.apk',
      browser_download_url: 'https://example.com/local-arm64.apk',
    },
  ],
}
const localArm64 = releaseApkFromTagPayload(localPayload, '1.8.7', 'local', ['arm64-v8a'])
assert.equal(localArm64.status, 'ok')
if (localArm64.status === 'ok') {
  assert.equal(localArm64.release.apkFileName, 'newsnook-1.8.7-local-arm64-v8a-release.apk')
  assert.equal(localArm64.release.abi, 'arm64-v8a')
}
const localFallback = releaseApkFromTagPayload(localPayload, '1.8.7', 'local', ['x86_64'])
assert.equal(localFallback.status, 'ok')
if (localFallback.status === 'ok') {
  assert.equal(localFallback.release.apkFileName, 'newsnook-1.8.7-local-release.apk')
  assert.equal(localFallback.release.abi, undefined)
}
const localBrokenAbiAsset = releaseApkFromTagPayload(
  {
    ...localPayload,
    assets: localPayload.assets.map((asset) =>
      asset.name === 'newsnook-1.8.7-local-arm64-v8a-release.apk'
        ? { ...asset, browser_download_url: '' }
        : asset,
    ),
  },
  '1.8.7',
  'local',
  ['arm64-v8a'],
)
assert.equal(localBrokenAbiAsset.status, 'ok')
if (localBrokenAbiAsset.status === 'ok') {
  assert.equal(localBrokenAbiAsset.release.apkFileName, 'newsnook-1.8.7-local-release.apk')
  assert.equal(localBrokenAbiAsset.release.abi, undefined)
}

const cloud = releaseApkFromTagPayload(stablePayload, '1.8.7', 'cloud')
assert.equal(cloud.status, 'ok')
if (cloud.status === 'ok') {
  assert.equal(cloud.release.flavor, 'cloud')
  assert.equal(cloud.release.track, 'stable')
  assert.equal(cloud.release.subscriptionTrack, 'stable')
}

const debugPayload = {
  tag_name: 'v1.8.7-debug.a1b2c',
  body: 'debug',
  prerelease: true,
  published_at: '2026-12-04T00:00:00Z',
  draft: false,
  assets: [
    {
      name: 'newsnook-1.8.7-debug-a1b2c.apk',
      browser_download_url: 'https://example.com/debug.apk',
    },
  ],
}
const debugRelease = releaseApkFromTagPayload(debugPayload, '1.8.7-debug.a1b2c', 'cloud')
assert.equal(debugRelease.status, 'ok')
if (debugRelease.status === 'ok') {
  assert.equal(debugRelease.release.track, 'debug')
  assert.equal(debugRelease.release.subscriptionTrack, 'debug')
  assert.equal(debugRelease.release.commit, 'a1b2c')
  assert.equal(debugRelease.release.apkFileName, 'newsnook-1.8.7-debug-a1b2c.apk')
}

// 调试 tag 必须是 GitHub 预发布；正式 tag 反过来不能标成 prerelease。
assert.equal(
  releaseApkFromTagPayload({ ...debugPayload, prerelease: false }, '1.8.7-debug.a1b2c', 'cloud')
    .status,
  'error',
)
assert.equal(
  releaseApkFromTagPayload({ ...stablePayload, prerelease: true }, '1.8.7', 'cloud').status,
  'error',
)
// 调试 tag 的 core 版本与正式版一致，但 tag 名不同，不能互相顶替。
assert.equal(releaseApkFromTagPayload(debugPayload, '1.8.7', 'cloud').status, 'error')

console.log('✓ flavor / GitHub release semantics ok')

console.log('--- update subscription eligibility / prefs migration ---')

const stableAvailable = {
  status: 'available' as const,
  localVersion: '1.8.7-debug.a1b2c',
  release: {
    version: '1.8.7',
    tagName: 'v1.8.7',
    notes: '',
    apkUrl: 'https://example.com/stable.apk',
    apkFileName: 'newsnook-1.8.7-release.apk',
    flavor: 'cloud' as const,
    track: 'stable' as const,
    subscriptionTrack: 'stable' as const,
  },
}
const newerDebugAvailable = {
  status: 'available' as const,
  localVersion: '1.8.6',
  release: {
    version: '1.8.7-debug.a1b2c',
    tagName: 'v1.8.7-debug.a1b2c',
    notes: '',
    apkUrl: 'https://example.com/debug.apk',
    apkFileName: 'newsnook-1.8.7-debug-a1b2c.apk',
    flavor: 'cloud' as const,
    track: 'debug' as const,
    subscriptionTrack: 'debug' as const,
    commit: 'a1b2c',
  },
}

// 调试渠道只消费调试 Release，同版本正式版不算更新。
const debugIgnoresStable = selectEligibleUpdateResult('1.8.7-debug.a1b2c', 'debug', [
  stableAvailable,
  {
    status: 'up-to-date',
    localVersion: '1.8.7-debug.a1b2c',
    remoteVersion: '1.8.7-debug.a1b2c',
    track: 'debug',
  },
])
assert.equal(debugIgnoresStable.status, 'up-to-date')
if (debugIgnoresStable.status === 'up-to-date') {
  assert.equal(debugIgnoresStable.remoteVersion, '1.8.7-debug.a1b2c')
  assert.equal(debugIgnoresStable.track, 'debug')
}

// 正式渠道也不会拿到调试 Release。
const stableNeverGetsDebug = selectEligibleUpdateResult('1.8.7', 'stable', [
  {
    status: 'up-to-date',
    localVersion: '1.8.7',
    remoteVersion: '1.8.7',
    track: 'stable',
  },
  newerDebugAvailable,
])
assert.equal(stableNeverGetsDebug.status, 'up-to-date')
if (stableNeverGetsDebug.status === 'up-to-date') {
  assert.equal(stableNeverGetsDebug.remoteVersion, '1.8.7')
  assert.equal(stableNeverGetsDebug.track, 'stable')
}

// 调试渠道可以拿到更新的调试 Release。
const debugGetsNewerDebug = selectEligibleUpdateResult('1.8.6', 'debug', [
  {
    status: 'up-to-date',
    localVersion: '1.8.6',
    remoteVersion: '1.8.6',
    track: 'stable',
  },
  newerDebugAvailable,
])
assert.equal(debugGetsNewerDebug.status, 'available')
if (debugGetsNewerDebug.status === 'available') {
  assert.equal(debugGetsNewerDebug.release.version, '1.8.7-debug.a1b2c')
  assert.equal(debugGetsNewerDebug.release.track, 'debug')
  assert.equal(debugGetsNewerDebug.release.subscriptionTrack, 'debug')
}

// 调试渠道检查失败时不能回退到正式渠道。
assert.equal(
  selectEligibleUpdateResult('1.8.6', 'debug', [
    { ...stableAvailable, localVersion: '1.8.6' },
    { status: 'error', message: 'debug check temporary failure' },
  ]).status,
  'error',
)

// 同版本换渠道时缺包也要如实提示（版本号没变，但确实是另一个构建）。
const switchNoAsset = selectEligibleUpdateResult('1.8.7', 'debug', [
  {
    status: 'no-asset',
    localVersion: '1.8.7',
    remoteVersion: '1.8.7-debug.a1b2c',
    flavor: 'cloud',
    track: 'debug',
  },
])
assert.equal(switchNoAsset.status, 'no-asset')
if (switchNoAsset.status === 'no-asset') {
  assert.equal(switchNoAsset.remoteVersion, '1.8.7-debug.a1b2c')
  assert.equal(switchNoAsset.track, 'debug')
}

// 调试渠道缺包时如实报告 no-asset，不拿正式包顶替。
const debugMissingAsset = selectEligibleUpdateResult('1.8.6', 'debug', [
  {
    status: 'no-asset',
    localVersion: '1.8.6',
    remoteVersion: '1.8.7-debug.a1b2c',
    flavor: 'cloud',
    track: 'debug',
  },
])
assert.equal(debugMissingAsset.status, 'no-asset')
if (debugMissingAsset.status === 'no-asset') {
  assert.equal(debugMissingAsset.remoteVersion, '1.8.7-debug.a1b2c')
  assert.equal(debugMissingAsset.track, 'debug')
}

assert.deepEqual(normalizeAppUpdatePrefs(null), {
  track: APP_CHANNEL,
  tracks: { stable: {}, debug: {} },
})
assert.deepEqual(
  normalizeAppUpdatePrefs({
    skippedVersion: '1.8.5',
    snoozeUntil: 123,
    lastCheckAt: 456,
    availableVersion: '1.8.6',
  }),
  {
    track: APP_CHANNEL,
    tracks: {
      stable: {
        skippedVersion: '1.8.5',
        snoozeUntil: 123,
        lastCheckAt: 456,
        availableVersion: '1.8.6',
      },
      debug: {},
    },
  },
  '旧版扁平偏好没有渠道字段，按安装包构建渠道兜底（正式包即 stable），不会自动加入调试渠道',
)
// 废弃的 beta 渠道回落正式版，不丢已有数据。
assert.deepEqual(
  normalizeAppUpdatePrefs({
    track: 'beta',
    tracks: {
      stable: { availableVersion: '1.8.7' },
      debug: { availableVersion: '1.8.7-debug.a1b2c' },
    },
  }),
  {
    track: 'stable',
    tracks: {
      stable: { availableVersion: '1.8.7' },
      debug: { availableVersion: '1.8.7-debug.a1b2c' },
    },
  },
)
// 缓存的版本号必须属于对应渠道，避免跨渠道提示。
assert.deepEqual(
  normalizeAppUpdatePrefs({
    track: 'debug',
    tracks: {
      stable: {
        skippedVersion: '1.8.9-debug.aaaaa',
        availableVersion: '1.8.9-debug.aaaaa',
      },
      debug: {
        skippedVersion: '1.8.8',
        availableVersion: '1.8.8',
      },
    },
  }),
  {
    track: 'debug',
    tracks: {
      stable: {},
      debug: {},
    },
  },
  '缓存的版本号必须属于对应更新通道，避免升级后继续显示旧的跨通道提示',
)

console.log('✓ strict channel isolation / prefs migration ok')

console.log('--- app-update download notification ---')

const appUpdatePluginSource = readFileSync(
  new URL('../android/app/src/main/java/com/yousuo/newsnook/AppUpdatePlugin.java', import.meta.url),
  'utf8',
)
const appUpdateNotifierSource = readFileSync(
  new URL(
    '../android/app/src/main/java/com/yousuo/newsnook/AppUpdateDownloadNotifier.java',
    import.meta.url,
  ),
  'utf8',
)
const androidManifestSource = readFileSync(
  new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url),
  'utf8',
)

assert.match(appUpdatePluginSource, /VISIBILITY_HIDDEN/)
assert.match(appUpdatePluginSource, /AppUpdateDownloadNotifier/)
assert.match(appUpdatePluginSource, /startProgressPolling/)
assert.match(appUpdatePluginSource, /ensureNotifier\(\)\.complete\(/)
assert.match(appUpdatePluginSource, /VISIBILITY_VISIBLE_NOTIFY_COMPLETED/)

assert.match(appUpdateNotifierSource, /TITLE_DOWNLOADING = "有所闻 · 正在下载更新"/)
assert.match(appUpdateNotifierSource, /TITLE_READY = "有所闻 · 更新已就绪"/)
assert.match(appUpdateNotifierSource, /setProgress/)
assert.match(appUpdateNotifierSource, /formatBytes/)

assert.match(androidManifestSource, /android\.permission\.DOWNLOAD_WITHOUT_NOTIFICATION/)

console.log('✓ download notification contract ok')
