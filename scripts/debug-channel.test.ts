import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

import {
  APP_CHANNEL,
  APP_COMMIT,
  channelName,
  formatBuildLabel,
  formatVersionString,
  localBuildIdentity,
  localVersionLabel,
} from '../src/features/appUpdate/channel'
import { isChannelSwitch, isDifferentBuild } from '../src/features/appUpdate/identity'
import { androidVersionCode, coreVersion, releaseTrackForVersion } from '../src/features/appUpdate/semver'
import {
  buildDebugApkFileName,
  debugApkFileNameCandidates,
  pickReleaseAsset,
} from '../src/features/appUpdate/github'
import { androidVersionCodeForRelease, releaseContract } from './release-contract.mjs'

console.log('--- debug channel: version identity ---')

// 调试版沿用当前正式版本号，两者 versionCode 必须相等（可双向覆盖安装）。
const stableCode = androidVersionCodeForRelease('0.1.12')!
const debugCode = androidVersionCodeForRelease('0.1.12-debug.a1b2c')!
assert.equal(stableCode, debugCode)
assert.equal(androidVersionCode('0.1.12-debug.a1b2c'), stableCode)
assert.equal(coreVersion('0.1.12-debug.a1b2c'), '0.1.12')
assert.equal(releaseTrackForVersion('0.1.12-debug.a1b2c'), 'debug')

// 发版契约：调试 tag 走 main 分支、track=debug，绝不接受 beta 形态。
const debugContract = releaseContract('0.1.12-debug.a1b2c')!
assert.equal(debugContract.track, 'debug')
assert.equal(debugContract.branch, 'main')
assert.equal(debugContract.versionCode, stableCode)
assert.equal(releaseContract('0.1.12-debug.A1B2C')?.version, '0.1.12-debug.a1b2c')
assert.equal(releaseContract('0.1.12-debug.a1b2'), null)
assert.equal(releaseContract('0.1.12-debug.a1b2cd'), null)
assert.equal(releaseContract('0.1.12-beta.1'), null)

console.log('--- debug channel: build identity / update decision ---')

// 同版本换渠道要提示，同版本同渠道不提示，降级不提示。
assert.equal(
  isDifferentBuild(
    { version: '0.1.12', track: 'stable' },
    { version: '0.1.12-debug.a1b2c', track: 'debug', commit: 'a1b2c' },
  ),
  true,
  '正式版 → 同版本调试版应提示切换',
)
assert.equal(
  isDifferentBuild(
    { version: '0.1.12', track: 'debug', commit: 'a1b2c' },
    { version: '0.1.12', track: 'stable' },
  ),
  true,
  '调试版 → 同版本正式版应提示切换',
)
assert.equal(
  isDifferentBuild(
    { version: '0.1.12', track: 'stable' },
    { version: '0.1.12', track: 'stable' },
  ),
  false,
)
assert.equal(
  isDifferentBuild(
    { version: '0.1.12', track: 'debug', commit: 'a1b2c' },
    { version: '0.1.12-debug.a1b2c', track: 'debug', commit: 'a1b2c' },
  ),
  false,
  '同渠道同提交不应重复提示',
)
assert.equal(
  isDifferentBuild(
    { version: '0.1.12', track: 'debug', commit: 'a1b2c' },
    { version: '0.1.12-debug.b2c3d', track: 'debug', commit: 'b2c3d' },
  ),
  true,
  '同版本号下的新提交应提示更新',
)
assert.equal(
  isDifferentBuild(
    { version: '0.1.12', track: 'stable' },
    { version: '0.1.11', track: 'stable' },
  ),
  false,
  '不允许降级',
)
assert.equal(
  isDifferentBuild(
    { version: '0.1.12', track: 'stable' },
    { version: '0.1.13-debug.a1b2c', track: 'debug', commit: 'a1b2c' },
  ),
  true,
  '更新的调试构建也要提示',
)

assert.equal(isChannelSwitch('0.1.12', '0.1.12-debug.a1b2c'), true)
assert.equal(isChannelSwitch('0.1.12-debug.a1b2c', '0.1.12'), true)
assert.equal(isChannelSwitch('0.1.12', '0.1.13'), false)

console.log('--- debug channel: artifact naming ---')

assert.equal(buildDebugApkFileName('0.1.12-debug.a1b2c'), 'newsnook-0.1.12-debug-a1b2c.apk')
assert.equal(
  buildDebugApkFileName('0.1.12', 'a1b2c'),
  'newsnook-0.1.12-debug-a1b2c.apk',
  '正式版本号 + 提交也能算出调试产物名',
)
assert.deepEqual(debugApkFileNameCandidates('0.1.12-debug.a1b2c'), [
  'newsnook-0.1.12-debug-a1b2c.apk',
])
assert.throws(
  () => buildDebugApkFileName('0.1.12'),
  /缺少提交 hash/,
  '没有提交 hash 的调试包名是不合法的',
)

const releaseAssets = [
  { name: 'newsnook-0.1.12-release.apk', browser_download_url: 'https://github.com/x/stable.apk' },
  {
    name: 'newsnook-0.1.12-debug-a1b2c.apk',
    browser_download_url: 'https://github.com/x/debug.apk',
  },
  { name: 'newsnook-0.1.12-release.aab', browser_download_url: 'https://github.com/x/stable.aab' },
]
assert.equal(
  pickReleaseAsset(releaseAssets, '0.1.12', 'cloud')?.fileName,
  'newsnook-0.1.12-release.apk',
)
assert.equal(
  pickReleaseAsset(releaseAssets, '0.1.12-debug.a1b2c', 'cloud')?.fileName,
  'newsnook-0.1.12-debug-a1b2c.apk',
)

console.log('--- debug channel: display labels ---')

assert.equal(formatBuildLabel('0.1.12'), '0.1.12')
assert.equal(formatBuildLabel('0.1.12', 'a1b2c'), '0.1.12+a1b2c')
assert.equal(formatVersionString('0.1.12-debug.a1b2c'), '0.1.12+a1b2c')
assert.equal(formatVersionString('0.1.12'), '0.1.12')
assert.equal(channelName('stable'), '正式版')
assert.equal(channelName('debug'), '调试版')

// 非打包环境（Node 测试）里常量退回默认值，不应崩溃或误报渠道。
assert.equal(APP_CHANNEL, 'stable')
assert.equal(APP_COMMIT, '')
assert.equal(localVersionLabel(), '')
assert.deepEqual(localBuildIdentity(), { version: '', track: 'stable' })

console.log('--- debug channel: build & release pipeline contract ---')

const gradleSource = readFileSync(new URL('../android/app/build.gradle', import.meta.url), 'utf8')
assert.match(gradleSource, /debugChannel \{/)
assert.match(gradleSource, /initWith debug/)
assert.match(gradleSource, /applicationIdSuffix ""/, '调试渠道必须与正式版同包名')
assert.match(gradleSource, /signingConfig signingConfigs\.release/, '调试渠道必须用正式签名')
assert.match(gradleSource, /isDebugChannelBuild && !hasReleaseSigning/)
// buildTypes 里的 debugChannel 块必须显式清空包名后缀（sourceSets 里同名块不参与）。
const buildTypesBlock = gradleSource.slice(gradleSource.indexOf('buildTypes {'))
const debugChannelBlock = buildTypesBlock.slice(
  buildTypesBlock.indexOf('debugChannel {'),
  buildTypesBlock.indexOf('release {'),
)
assert.match(debugChannelBlock, /applicationIdSuffix ""/)
assert.doesNotMatch(
  debugChannelBlock,
  /applicationIdSuffix "\.debug"/,
  '调试渠道不能带 .debug 包名后缀',
)
assert.doesNotMatch(gradleSource, /-beta\./, '构建脚本不再接受 beta 版本形态')

const buildScript = readFileSync(
  new URL('../scripts/android-build.mjs', import.meta.url),
  'utf8',
)
assert.match(buildScript, /debug-channel/)
assert.match(buildScript, /assembleDebugChannel/)
assert.match(buildScript, /NEWSNOOK_CHANNEL !== 'debug'/)

const debugChannelScript = readFileSync(
  new URL('../scripts/android-debug-channel.mjs', import.meta.url),
  'utf8',
)
assert.match(debugChannelScript, /NEWSNOOK_CHANNEL: 'debug'/)
assert.match(debugChannelScript, /NEWSNOOK_COMMIT/)

const releaseWorkflow = readFileSync(
  new URL('../.github/workflows/android-release.yml', import.meta.url),
  'utf8',
)
assert.match(releaseWorkflow, /'!v\*-debug\.\*'/, '正式发布必须排除调试 tag')
assert.match(releaseWorkflow, /is a debug-channel tag/)

const debugWorkflow = readFileSync(
  new URL('../.github/workflows/android-debug-release.yml', import.meta.url),
  'utf8',
)
assert.match(debugWorkflow, /'v\*-debug\.\*'/)
assert.match(debugWorkflow, /prerelease: true/)
assert.match(debugWorkflow, /LATEST_STABLE/)
assert.match(debugWorkflow, /NEWSNOOK_CHANNEL: debug/)
assert.match(debugWorkflow, /require\(['"]\.\/package\.json['"]\)\.version/)
assert.match(debugWorkflow, /com\.yousuo\.newsnook/, '调试包必须校验与正式版同包名')
assert.match(debugWorkflow, /certificate SHA-256 digest/, '调试包必须校验正式签名')

// 版本号唯一源仍是 package.json，且必须与 lock 三处一致。
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'))
assert.equal(lock.version, pkg.version)
assert.equal(lock.packages[''].version, pkg.version)
assert.match(pkg.version, /^\d+\.\d+\.\d+$/, 'package.json 只承载正式版本号，调试版不递增')

// 构建脚本清单里必须有调试渠道入口，避免只有文档没有命令。
assert.ok(pkg.scripts['android:apk:debug-channel'])
assert.match(pkg.scripts['test:app-update'], /debug-channel\.test\.ts/)

// 工作流目录里不应再有把调试渠道写死的旧脚本引用。
const workflows = readdirSync(new URL('../.github/workflows/', import.meta.url))
assert.ok(workflows.includes('android-debug-release.yml'))
assert.ok(workflows.includes('android-release.yml'))

console.log('✓ debug channel contract ok')
