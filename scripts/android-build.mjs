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
// 本项目只发布单一 cloud 变体（无 local / 无 flavor 维度）。
const buildType = process.argv[3] ?? 'release'

if (format !== 'apk' && format !== 'aab') {
  throw new Error('Usage: node scripts/android-build.mjs <apk|aab> [release|debug]')
}
if (buildType !== 'release' && buildType !== 'debug') {
  throw new Error('Build type must be release or debug.')
}
if (buildType === 'debug' && format !== 'apk') {
  throw new Error('Debug builds only support APK output.')
}

const env = loadAndroidEnv(projectRoot)
const requiredSigningVariables = [
  'YOUWEN_KEYSTORE_FILE',
  'YOUWEN_KEYSTORE_PASSWORD',
  'YOUWEN_KEY_ALIAS',
  'YOUWEN_KEY_PASSWORD',
]
const missingSigningVariables = requiredSigningVariables.filter((key) => !env[key])
if (buildType === 'release' && missingSigningVariables.length) {
  throw new Error(
    `Release signing is missing (${missingSigningVariables.join(', ')}). Run npm run android:keystore:init first.`,
  )
}
if (buildType === 'release' && !existsSync(env.YOUWEN_KEYSTORE_FILE)) {
  throw new Error(`Release keystore not found: ${env.YOUWEN_KEYSTORE_FILE}`)
}

const gradleWrapperJar = join(androidRoot, 'gradle', 'wrapper', 'gradle-wrapper.jar')
const gradleTask =
  format === 'aab' ? 'bundleRelease' : buildType === 'debug' ? 'assembleDebug' : 'assembleRelease'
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
  const destination = join(outputDirectory, `newsnook-${packageJson.version}-cloud-release.aab`)
  copyAndVerifyAab(source, destination)
} else {
  const apkDir = join(androidRoot, 'app', 'build', 'outputs', 'apk', buildType)
  const metadataPath = join(apkDir, 'output-metadata.json')
  if (!existsSync(metadataPath)) {
    throw new Error(`Gradle completed but output metadata is missing: ${metadataPath}`)
  }
  const metadata = JSON.parse(readFileSync(metadataPath, 'utf8'))
  const expectedApplicationId = `com.yousuo.newsnook${buildType === 'debug' ? '.debug' : ''}`
  if (metadata.applicationId !== expectedApplicationId) {
    throw new Error(`Unexpected APK application ID: ${metadata.applicationId}; expected ${expectedApplicationId}`)
  }
  const elements = Array.isArray(metadata.elements) ? metadata.elements : []
  const element = elements.find((item) => !Array.isArray(item.filters) || item.filters.length === 0)
  if (!element?.outputFile) {
    throw new Error(`${buildType} APK output metadata does not contain an universal APK.`)
  }
  copyAndVerifyApk(
    join(apkDir, element.outputFile),
    join(outputDirectory, `newsnook-${packageJson.version}-cloud-${buildType}.apk`),
    `cloud/${buildType}`,
  )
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

function copyAndVerifyApk(source, destination, label) {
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
  )
  const sizeMiB = (statSync(destination).size / 1024 / 1024).toFixed(2)
  console.log(`Android ${label} APK ready: ${destination} (${sizeMiB} MiB)`)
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

function verify(command, args, commandEnv, errorMessage, quiet = false) {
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
  if (quiet) console.log('AAB signature verified.')
}
