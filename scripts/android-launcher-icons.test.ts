/**
 * B-5 / B-6：Android 桌面图标与启动图的静态校验（无设备时以此代替真机验收）。
 *
 * 1. manifest 有 5 个 activity-alias，默认只启用 DEFAULT_ACCENT 的那个，MainActivity 不再直挂 LAUNCHER；
 * 2. 5 色自适应图标 / legacy 位图 / 颜色资源与 lib/theme.ts 的浅色 --accent 完全一致；
 * 3. MainActivity 在 onStop 按偏好切换 alias、持久化并在覆盖安装后重放，失败整体回退；
 * 4. 启动图与默认图标背景是中性灰，与强调色无关。
 *
 * 只读静态契约，不依赖设备、Gradle 或网络；90% 的问题在这一层就能拦住。
 * 改过 theme.css 的强调色 / 图标资源后，先跑 `npm run android:icons` 再跑本测试。
 *
 * 用法：npx tsx scripts/android-launcher-icons.test.ts
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

import { ACCENTS, DEFAULT_ACCENT } from '../src/lib/theme'

const read = (path: string) => readFileSync(path, 'utf8')
const readJson = <T>(path: string): T => JSON.parse(read(path)) as T

const ALIASES: Record<string, string> = {
  green: '.AliasGreen',
  blue: '.AliasBlue',
  vermilion: '.AliasVermilion',
  purple: '.AliasPurple',
  orange: '.AliasOrange',
}
const DENSITIES: [string, number][] = [
  ['mipmap-ldpi', 36],
  ['mipmap-mdpi', 48],
  ['mipmap-hdpi', 72],
  ['mipmap-xhdpi', 96],
  ['mipmap-xxhdpi', 144],
  ['mipmap-xxxhdpi', 192],
]
const NEUTRAL = '#6E6E73'

async function main(): Promise<void> {
  // —— 1. manifest ——

  const manifest = read('android/app/src/main/AndroidManifest.xml')
  const appTag = /<application[\s\S]*?>/.exec(manifest)?.[0] ?? ''
  assert.ok(appTag, 'manifest 缺少 <application>')
  assert.match(appTag, /android:icon="@mipmap\/ic_launcher"/, '默认应用图标必须是 @mipmap/ic_launcher')
  assert.match(appTag, /android:roundIcon="@mipmap\/ic_launcher_round"/, '默认圆形图标必须是 @mipmap/ic_launcher_round')

  const activityBlock = /<activity\b[\s\S]*?<\/activity>/.exec(manifest)?.[0] ?? ''
  assert.ok(activityBlock, 'manifest 缺少 MainActivity')
  assert.doesNotMatch(activityBlock, /category android:name="android\.intent\.category\.LAUNCHER"/, '启动入口必须交给 activity-alias')

  const aliasBlocks = [...manifest.matchAll(/<activity-alias\b[\s\S]*?<\/activity-alias>/g)].map((item) => item[0])
  assert.equal(aliasBlocks.length, 5, '必须恰好 5 个 activity-alias')
  assert.equal(
    (manifest.match(/category android:name="android\.intent\.category\.LAUNCHER"/g) ?? []).length,
    5,
    'LAUNCHER 入口只能由 5 个 alias 提供',
  )

  for (const accent of ACCENTS) {
    const alias = ALIASES[accent.id]
    const block = aliasBlocks.find((item) => item.includes(`android:name="${alias}"`))
    assert.ok(block, `${accent.id}: 缺少 ${alias}`)
    const enabled = accent.id === DEFAULT_ACCENT
    assert.match(block!, new RegExp(`android:enabled="${enabled}"`), `${alias} 的默认启用状态不对`)
    assert.match(block!, new RegExp(`android:icon="@mipmap/ic_launcher_${accent.id}"`), `${alias} 的图标资源不对`)
    assert.match(
      block!,
      new RegExp(`android:roundIcon="@mipmap/ic_launcher_${accent.id}_round"`),
      `${alias} 的圆形图标资源不对`,
    )
    assert.match(block!, /android:targetActivity="\.MainActivity"/, `${alias} 必须指向 MainActivity`)
    assert.match(block!, /android:label="@string\/app_name"/, `${alias} 必须沿用应用名`)
    assert.match(block!, /android:exported="true"/, `${alias} 必须 exported`)
    assert.match(block!, /<action android:name="android\.intent\.action\.MAIN" \/>/, `${alias} 缺少 MAIN`)
    assert.match(
      block!,
      /<category android:name="android\.intent\.category\.LAUNCHER" \/>/,
      `${alias} 缺少 LAUNCHER`,
    )
  }

  // —— 2. 颜色资源与图标资源 ——

  const accentColors = read('android/app/src/main/res/values/accent_icons.xml')
  for (const accent of ACCENTS) {
    assert.ok(
      accentColors.toLowerCase().includes(
        `<color name="ic_launcher_background_${accent.id}">${accent.light.accent.toLowerCase()}</color>`,
      ),
      `${accent.id}: 图标背景色必须等于浅色 --accent ${accent.light.accent}`,
    )
  }

  for (const folder of ['mipmap-anydpi-v26', 'mipmap-anydpi-v33']) {
    for (const accent of ACCENTS) {
      const xml = read(`android/app/src/main/res/${folder}/ic_launcher_${accent.id}.xml`)
      assert.match(xml, /<adaptive-icon\b/, `${folder}: 自适应图标格式错误`)
      assert.ok(
        xml.includes(`android:drawable="@color/ic_launcher_background_${accent.id}"`),
        `${folder}/${accent.id}: 背景必须引用该强调色的颜色资源`,
      )
      assert.ok(xml.includes('@drawable/ic_launcher_foreground'), `${folder}/${accent.id}: 缺少前景`)
      assert.ok(xml.includes('@drawable/ic_launcher_monochrome'), `${folder}/${accent.id}: 缺少单色层（Android 13 主题图标）`)
      for (const suffix of ['', '_round']) {
        const round = read(`android/app/src/main/res/${folder}/ic_launcher_${accent.id}${suffix}.xml`)
        assert.ok(round.includes(`ic_launcher_background_${accent.id}`), `${folder}: ${accent.id}${suffix} 背景不对`)
      }
    }
    for (const name of ['ic_launcher', 'ic_launcher_round']) {
      const xml = read(`android/app/src/main/res/${folder}/${name}.xml`)
      assert.ok(
        xml.includes('android:drawable="@color/ic_launcher_background"'),
        `${folder}/${name}: 默认图标背景必须是中性灰颜色资源`,
      )
    }
  }

  /** PNG 头里的宽高（IHDR） */
  function pngSize(path: string): [number, number] {
    const buffer = readFileSync(path)
    assert.equal(buffer.toString('ascii', 12, 16), 'IHDR', `${path}: 不是合法 PNG`)
    return [buffer.readUInt32BE(16), buffer.readUInt32BE(20)]
  }

  const iconNames = ['ic_launcher', ...ACCENTS.flatMap((accent) => [`ic_launcher_${accent.id}`, `ic_launcher_${accent.id}_round`])]
  for (const [folder, size] of DENSITIES) {
    for (const name of iconNames) {
      const path = `android/app/src/main/res/${folder}/${name}.png`
      assert.ok(existsSync(path), `缺少 ${folder}/${name}.png（API 24/25 桌面图标）`)
      const [width, height] = pngSize(path)
      assert.equal(width, size, `${path}: 宽度应为 ${size}`)
      assert.equal(height, size, `${path}: 高度应为 ${size}`)
    }
  }

  // —— 3. MainActivity：切换、持久化、重放、回退 ——

  const activity = read('android/app/src/main/java/com/yousuo/newsnook/MainActivity.java')
  for (const accent of ACCENTS) {
    assert.ok(activity.includes(`"${ALIASES[accent.id]}"`), `MainActivity 缺少 alias ${ALIASES[accent.id]}`)
  }
  assert.match(activity, /CapacitorStorage/, 'MainActivity 必须从 Capacitor Preferences 读取强调色')
  assert.match(activity, /newsnook:preferences/, '强调色来自 newsnook:preferences')
  assert.match(activity, /optString\("accent"/, '必须读取 preferences.accent')
  assert.match(activity, /setComponentEnabledSetting\(/, '必须调用 setComponentEnabledSetting')
  assert.match(activity, /PackageManager\.DONT_KILL_APP/, '切换组件不得杀掉正在运行的 Activity')
  assert.match(activity, /public void onStop\(\)[\s\S]*?syncLauncherAlias\(\)/, 'onStop 必须按当前 accent 同步图标')
  assert.match(activity, /new Thread\(this::syncLauncherAlias/, '覆盖安装后必须在启动时重放选择')
  assert.match(activity, /applied-accent/, '选中的强调色必须持久化')
  assert.match(activity, /Could not switch the launcher alias[\s\S]*?launcherAlias\(fallback\)/, '切换失败必须整体回退')
  assert.match(activity, /COMPONENT_ENABLED_STATE_ENABLED[\s\S]*?COMPONENT_ENABLED_STATE_DISABLED/, '先启用目标再停用其余 alias')

  // —— 4. 中性灰：默认图标背景与启动图 ——

  const colors = read('android/app/src/main/res/values/colors.xml')
  assert.ok(colors.includes(`<color name="ic_launcher_background">${NEUTRAL}</color>`), '默认图标背景必须是中性灰')
  assert.ok(colors.includes(`<color name="splash_logo">${NEUTRAL}</color>`), '启动图品牌标必须是中性灰')

  const splash = read('android/app/src/main/res/drawable/splash_logo.xml')
  assert.match(splash, /android:fillColor="@color\/splash_logo"/, '启动图必须引用中性灰颜色资源')
  assert.doesNotMatch(splash, /#0B9E58|#007FFF/i, '启动图不得带强调色或品牌蓝')

  for (const location of ['values', 'values-night']) {
    const styles = read(`android/app/src/main/res/${location}/styles.xml`)
    assert.match(styles, /windowSplashScreenAnimatedIcon">@drawable\/splash_logo</, `${location}: 启动图必须引用 splash_logo`)
  }

  // 默认 legacy 图标与 drawable 背景不应再是品牌蓝
  const packageJson = readJson<{ version: string }>('package.json')
  assert.ok(packageJson.version, '版本号仍以 package.json 为准（本任务不改版本）')
  assert.doesNotMatch(colors, /#007FFF/i, 'colors.xml 不得残留品牌蓝')

  const sharp = (await import('sharp')).default

  function hexRgb(hex: string): [number, number, number] {
    const value = hex.replace('#', '')
    return [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16)) as [number, number, number]
  }

  /** 取位图左上角的背景像素（品牌标居中，角落一定是背景色） */
  async function cornerColor(path: string): Promise<[number, number, number]> {
    const { data } = await sharp(path).extract({ left: 1, top: 1, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true })
    return [data[0], data[1], data[2]]
  }

  for (const accent of ACCENTS) {
    const path = `android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_${accent.id}.png`
    const [r, g, b] = hexRgb(accent.light.accent)
    const [pr, pg, pb] = await cornerColor(path)
    assert.ok(
      Math.abs(pr - r) <= 6 && Math.abs(pg - g) <= 6 && Math.abs(pb - b) <= 6,
      `${path}: 图标背景必须是 ${accent.light.accent}，实际 rgb(${pr},${pg},${pb})`,
    )
  }

  for (const path of [
    'android/app/src/main/res/drawable-nodpi/ic_launcher_background.png',
    'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png',
  ]) {
    const [r, g, b] = await cornerColor(path)
    assert.ok(
      Math.abs(r - 0x6e) <= 6 && Math.abs(g - 0x6e) <= 6 && Math.abs(b - 0x73) <= 6,
      `${path}: 默认图标背景应为中性灰 #6E6E73，实际 rgb(${r},${g},${b})`,
    )
  }

  console.log('PASS android-icons: 5 accent aliases, icons/colors, neutral splash, switch/replay/fallback OK')
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  console.error(`FAIL android-icons: ${message}`)
  console.error('提示：改过 theme.css 的强调色或图标资源后，先运行 `npm run android:icons` 再重跑本测试。')
  process.exitCode = 1
})
