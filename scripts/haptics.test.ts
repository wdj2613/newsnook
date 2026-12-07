import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// 应用内已按产品要求移除全部震动：这里做回归守卫，防止重新引入任何触觉/震动能力。
const VIBRATION_PATTERN = /@capacitor\/haptics|navigator\.vibrate|performHapticFeedback|enableVibration\(\s*true\s*\)/

function walk(dir: string, files: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) walk(path, files)
    else if (/\.(ts|tsx|java)$/.test(entry.name)) files.push(path)
  }
  return files
}

function offenders(files: string[]): string[] {
  return files.filter(file => VIBRATION_PATTERN.test(readFileSync(file, 'utf8')))
}

function run() {
  const sourceOffenders = offenders(walk('src'))
  assert.deepEqual(sourceOffenders, [], `src 不应再触发震动: ${sourceOffenders.join(', ')}`)

  const nativeOffenders = offenders(walk('android/app/src/main/java'))
  assert.deepEqual(nativeOffenders, [], `原生代码不应再触发震动: ${nativeOffenders.join(', ')}`)

  const manifest = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8')
  assert.doesNotMatch(manifest, /android\.permission\.VIBRATE/, '应用不得声明 VIBRATE 权限')

  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
  }
  assert.equal(pkg.dependencies?.['@capacitor/haptics'], undefined, '不得再依赖 @capacitor/haptics')
  assert.equal(pkg.devDependencies?.['@capacitor/haptics'], undefined, '不得再依赖 @capacitor/haptics')

  console.log('haptics: no vibration APIs remain')
}

run()
