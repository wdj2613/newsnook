import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 构建「调试渠道」APK：与当前最新正式版同版本号、同包名、同签名，
 * 可双向覆盖安装；产物名 `newsnook-<version>-debug-<5位提交>.apk`。
 *
 * 版本号唯一源仍是 package.json，本脚本不修改它。
 */
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const { version } = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8'))

const commit = resolveCommit()
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const env = { ...process.env, NEWSNOOK_CHANNEL: 'debug', NEWSNOOK_COMMIT: commit }

console.log(`Debug channel APK: version=${version} commit=${commit}`)

run(npm, ['run', 'android:sync'])
run(process.execPath, [join(projectRoot, 'scripts', 'android-build.mjs'), 'apk', 'debug-channel'])

console.log(`\n调试渠道 APK 已生成：artifacts/android/newsnook-${version}-debug-${commit}.apk`)
console.log('与正式版同包名、同签名、同 versionCode，可双向覆盖安装。')

function resolveCommit() {
  const fromEnv = process.env.NEWSNOOK_COMMIT?.trim()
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

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: projectRoot,
    env,
    stdio: 'inherit',
  })
  if (result.status !== 0) process.exit(result.status ?? 1)
}
