import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

import { javaExecutable, loadAndroidEnv } from './android-env.mjs'
import { verifyApkPageAlignment } from './android-apk-pages.mjs'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const androidRoot = join(projectRoot, 'android')
const format = process.argv[2]
// 本项目只发布单一版本（无 product flavor 维度）。
// buildType: release（正式版）/ debug（本地开发）/ debug-channel（调试发布渠道，与正式版同包名同签名）
const buildType = process.argv[3] ?? 'release'
const BUILD_TYPES = ['release', 'debug', 'debug-channel']

if (format !== 'apk' && format !== 'aab') {
  throw new Error('Usage: node scripts/android-build.mjs <apk|aab> [release|debug|debug-channel]')
}
if (!BUILD_TYPES.includes(buildType)) {
  throw new Error('Build type must be release, debug or debug-channel.')
}
if (format === 'aab' && buildType !== 'release') {
  throw new Error('Only release builds support AAB output.')
}
if (buildType === 'debug-channel' && process.env.NEWSNOOK_CHANNEL !== 'debug') {
  throw new Error(
    'Debug-channel builds must be produced with NEWSNOOK_CHANNEL=debug so the app reports itself as a debug build.',
  )
}

const env = loadAndroidEnv(projectRoot)
const requiredSigningVariables = [
  'YOUWEN_KEYSTORE_FILE',
  'YOUWEN_KEYSTORE_PASSWORD',
  'YOUWEN_KEY_ALIAS',
  'YOUWEN_KEY_PASSWORD',
]
const missingSigningVariables = requiredSigningVariables.filter((key) => !env[key])
if (buildType !== 'debug' && missingSigningVariables.length) {
  throw new Error(
    `Release signing is missing (${missingSigningVariables.join(', ')}). Run npm run android:keystore:init first.`,
  )
}
if (buildType !== 'debug' && !existsSync(env.YOUWEN_KEYSTORE_FILE)) {
  throw new Error(`Release keystore not found: ${env.YOUWEN_KEYSTORE_FILE}`)
}

const gradleWrapperJar = join(androidRoot, 'gradle', 'wrapper', 'gradle-wrapper.jar')
const gradleTask =
  format === 'aab'
    ? 'bundleRelease'
    : buildType === 'debug'
      ? 'assembleDebug'
      : buildType === 'debug-channel'
        ? 'assembleDebugChannel'
        : 'assembleRelease'
runGradle([gradleTask])

const packageJson = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8'))
const outputDirectory = join(projectRoot, 'artifacts', 'android')
mkdirSync(outputDirectory, { recursive: true })
const apksignerJar = format === 'apk' ? findApksignerJar(env.ANDROID_HOME) : null

if (format === 'aab') {
  const source = join(
    androidRoot,
    'app',
    'build',
    'outputs',
    'bundle',
    'release',
    'app-release.aab',
  )
  const destination = join(outputDirectory, `newsnook-${packageJson.version}-release.aab`)
  copyAndVerifyAab(source, destination)
} else {
  const outputVariant = buildType === 'debug-channel' ? 'debugChannel' : buildType
  const apkDir = join(androidRoot, 'app', 'build', 'outputs', 'apk', outputVariant)
  const metadataPath = join(apkDir, 'output-metadata.json')
  if (!existsSync(metadataPath)) {
    throw new Error(`Gradle completed but output metadata is missing: ${metadataPath}`)
  }
  const metadata = JSON.parse(readFileSync(metadataPath, 'utf8'))
  const expectedApplicationId = `com.yousuo.newsnook${buildType === 'debug' ? '.debug' : ''}`
  if (metadata.applicationId !== expectedApplicationId) {
    throw new Error(
      `Unexpected APK application ID: ${metadata.applicationId}; expected ${expectedApplicationId}`,
    )
  }
  const elements = Array.isArray(metadata.elements) ? metadata.elements : []
  const element = elements.find((item) => !Array.isArray(item.filters) || item.filters.length === 0)
  if (!element?.outputFile) {
    throw new Error(`${buildType} APK output metadata does not contain an universal APK.`)
  }
  const fileName =
    buildType === 'debug'
      ? `newsnook-${packageJson.version}-debug.apk`
      : buildType === 'debug-channel'
        ? `newsnook-${packageJson.version}-debug-${resolveCommit()}.apk`
        : `newsnook-${packageJson.version}-release.apk`
  const destination = join(outputDirectory, fileName)
  copyAndVerifyApk(join(apkDir, element.outputFile), destination, `apk/${buildType}`, {
    expectedApplicationId,
    expectReleaseIdentity: buildType !== 'debug',
  })
}

function runGradle(tasks) {
  const result = spawnSync(
    javaExecutable(env.JAVA_HOME),
    [
      '-Dorg.gradle.appname=gradlew',
      '-classpath',
      '',
      '-jar',
      gradleWrapperJar,
      ...tasks,
      '--no-daemon',
      '--console=plain',
      '--stacktrace',
    ],
    {
      cwd: androidRoot,
      env,
      stdio: 'inherit',
    },
  )
  if (result.status !== 0) process.exit(result.status ?? 1)
}

/** 调试渠道产物名里的 5 位提交，与 vite 注入的 __APP_COMMIT__ 同源。 */
function resolveCommit() {
  const fromEnv = env.NEWSNOOK_COMMIT?.trim()
  if (fromEnv) return fromEnv.slice(0, 5).toLowerCase()
  const result = spawnSync('git', ['rev-parse', '--short=5', 'HEAD'], {
    cwd: projectRoot,
    encoding: 'utf8',
  })
  const commit = (result.stdout ?? '').trim().slice(0, 5).toLowerCase()
  if (!/^[0-9a-f]{5}$/.test(commit)) {
    throw new Error('无法确定 5 位提交 hash，请设置 NEWSNOOK_COMMIT。')
  }
  return commit
}

function copyAndVerifyApk(source, destination, label, options = {}) {
  if (!existsSync(source)) {
    throw new Error(`Gradle completed but the expected artifact is missing: ${source}`)
  }
  copyFileSync(source, destination)
  verifyApkPageAlignment(destination, env, apksignerJar)
  verify(
    javaExecutable(env.JAVA_HOME),
    ['-jar', apksignerJar, 'verify', '--verbose', '--print-certs', destination],
    env,
    `${label} APK signature verification failed`,
    true,
    true,
  )
  verifyApkMetadata(destination, options)
  const sizeMiB = (statSync(destination).size / 1024 / 1024).toFixed(2)
  console.log(`Android ${label} APK ready: ${destination} (${sizeMiB} MiB)`)
}

/**
 * 校验包里写死的版本与包名，并（对发布渠道）确认签名证书就是正式签名证书。
 * 调试渠道与正式版必须同包名、同签名、同 versionCode，否则无法互覆盖安装。
 */
function verifyApkMetadata(apk, options) {
  const aapt2 = findBuildToolsTool(env.ANDROID_HOME, 'aapt2')
  const badging = spawnSync(aapt2, ['dump', 'badging', apk], { env, encoding: 'utf8' })
  if (badging.status !== 0) {
    throw new Error(`aapt2 dump badging failed: ${badging.stderr ?? ''}`)
  }
  const head = (badging.stdout ?? '').split('\n')[0] ?? ''
  const packageName = /name='([^']+)'/.exec(head)?.[1]
  const versionName = /versionName='([^']*)'/.exec(head)?.[1]
  const versionCode = /versionCode='([^']*)'/.exec(head)?.[1]

  if (options.expectedApplicationId && packageName !== options.expectedApplicationId) {
    throw new Error(
      `APK package ${packageName} does not match expected ${options.expectedApplicationId}.`,
    )
  }
  if (options.expectReleaseIdentity) {
    const expectedName = String(packageJson.version)
    const expectedCode = String(derivedVersionCode(packageJson.version))
    if (versionName !== expectedName) {
      throw new Error(`APK versionName ${versionName} does not match ${expectedName}.`)
    }
    if (versionCode !== expectedCode) {
      throw new Error(`APK versionCode ${versionCode} does not match ${expectedCode}.`)
    }
    const expectedSigner = releaseCertificateSha256()
    const actualSigner = apkCertificateSha256(apk)
    if (expectedSigner && actualSigner && expectedSigner !== actualSigner) {
      throw new Error(
        `APK signer ${actualSigner} does not match release keystore ${expectedSigner}; debug-channel builds cannot replace the stable app.`,
      )
    }
  }
  console.log(
    `Verified APK identity: ${packageName} ${versionName} (${versionCode})` +
      (options.expectReleaseIdentity ? ' · release signing' : ''),
  )
}

/** 与 src/features/appUpdate/semver.ts 保持同一规则。 */
function derivedVersionCode(version) {
  const [major, minor, patch] = version.split('.').map(Number)
  return (major * 10_000 + minor * 100 + patch) * 1_000 + 999
}

function releaseCertificateSha256() {
  const keytool = javaExecutable(env.JAVA_HOME, 'keytool')
  const result = spawnSync(
    keytool,
    [
      '-list',
      '-v',
      '-keystore',
      env.YOUWEN_KEYSTORE_FILE,
      '-alias',
      env.YOUWEN_KEY_ALIAS,
      '-storepass',
      env.YOUWEN_KEYSTORE_PASSWORD,
    ],
    { env, encoding: 'utf8' },
  )
  if (result.status !== 0) {
    throw new Error(`keytool failed while reading the release certificate: ${result.stderr ?? ''}`)
  }
  return normalizeSha256(/SHA256:\s*([0-9A-Fa-f:]+)/.exec(result.stdout ?? '')?.[1])
}

function apkCertificateSha256(apk) {
  const result = spawnSync(
    javaExecutable(env.JAVA_HOME),
    ['-jar', apksignerJar, 'verify', '--print-certs', apk],
    { env, encoding: 'utf8' },
  )
  if (result.status !== 0) {
    throw new Error(`apksigner verify failed: ${result.stderr ?? ''}`)
  }
  const match = /certificate SHA-256 digest:\s*([0-9A-Fa-f]+)/i.exec(result.stdout ?? '')
  return normalizeSha256(match?.[1])
}

function normalizeSha256(value) {
  if (!value) return null
  return value.replace(/[^0-9a-fA-F]/g, '').toLowerCase()
}

function findBuildToolsTool(androidHome, tool) {
  const buildToolsRoot = join(androidHome, 'build-tools')
  const directory = readdirSync(buildToolsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .reverse()
    .find((name) =>
      existsSync(join(buildToolsRoot, name, process.platform === 'win32' ? `${tool}.exe` : tool)),
    )
  if (!directory) throw new Error(`${tool} not found under ${buildToolsRoot}`)
  return join(buildToolsRoot, directory, process.platform === 'win32' ? `${tool}.exe` : tool)
}

function copyAndVerifyAab(source, destination) {
  if (!existsSync(source)) {
    throw new Error(`Gradle completed but the expected artifact is missing: ${source}`)
  }
  copyFileSync(source, destination)
  verify(
    javaExecutable(env.JAVA_HOME, 'jarsigner'),
    ['-verify', '-certs', destination],
    env,
    'AAB signature verification failed',
    true,
  )
  const sizeMiB = (statSync(destination).size / 1024 / 1024).toFixed(2)
  console.log(`Android AAB ready: ${destination} (${sizeMiB} MiB)`)
}

function findApksignerJar(androidHome) {
  const buildToolsRoot = join(androidHome, 'build-tools')
  const directory = readdirSync(buildToolsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .reverse()
    .find((name) =>
      existsSync(
        join(
          buildToolsRoot,
          name,
          process.platform === 'win32' ? 'apksigner.bat' : 'apksigner',
        ),
      ),
    )
  if (!directory) throw new Error(`apksigner not found under ${buildToolsRoot}`)
  return join(buildToolsRoot, directory, 'lib', 'apksigner.jar')
}

function verify(command, args, commandEnv, errorMessage, quiet = false, printOnSuccess = false) {
  const verification = spawnSync(command, args, {
    encoding: quiet ? 'utf8' : undefined,
    env: commandEnv,
    stdio: quiet ? 'pipe' : 'inherit',
  })
  if (verification.status !== 0) {
    if (quiet) {
      process.stderr.write(verification.stdout ?? '')
      process.stderr.write(verification.stderr ?? '')
    }
    throw new Error(errorMessage)
  }
  if (printOnSuccess) {
    const certLine = /certificate SHA-256 digest:.*/i.exec(verification.stdout ?? '')
    if (certLine) console.log(`APK signer ${certLine[0]}`)
  }
  if (quiet && !printOnSuccess) console.log('AAB signature verified.')
}
