/**
 * 二级设置页统一性：外壳、入场动画、按钮语义、配色。
 * 只做源码契约检查。用法：npx tsx scripts/settings-pages-standard.test.ts
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (path: string) => readFileSync(resolve(path), 'utf8')
const shell = read('src/components/SettingsShell.tsx')
const css = read('src/styles/settings-paper.css')
const dir = 'src/screens/settings'
const screens = readdirSync(dir).filter((file) => file.endsWith('.tsx'))
/** 合并后的子面板也挂在二级页外壳内；当前没有独立嵌入组件。 */
const EMBEDDED = new Set<string>()

// 1. 每个二级页都必须走同一个外壳（标题 / 返回 / 滚动 / 安全区）
for (const file of screens) {
  if (EMBEDDED.has(file)) continue
  const source = read(`${dir}/${file}`)
  assert.match(source, /<SettingsShell/, `${file} 必须使用 SettingsShell`)
  assert.match(source, /onBack=/, `${file} 必须提供返回行为`)
}

// 2. 入场动画只有一条，定义在 CSS 里；组件不再注入 <style> 或内联 animation
assert.doesNotMatch(shell, /<style>/, 'SettingsShell 不得再注入内联 <style>')
assert.doesNotMatch(shell, /style=\{\{\s*animation/, 'SettingsShell 不得内联动画')
assert.match(shell, /paper-settings-shell-body/, '外壳必须挂统一动画类')
assert.match(css, /@keyframes settings-page-in/, '统一动画必须定义在 settings-paper.css')
assert.match(
  css,
  /\.paper-settings-shell-body\s*\{[\s\S]*?animation:\s*settings-page-in var\(--settings-motion-page\)/,
  '动画时长必须走 token',
)
assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.paper-settings-shell-body \{ animation: none; \}/, '必须尊重减少动效')

for (const file of screens) {
  const source = read(`${dir}/${file}`)
  assert.doesNotMatch(source, /@keyframes/, `${file} 不得自带关键帧`)
  const animations = source.match(/animate-[a-z-]+/g) ?? []
  for (const token of animations) {
    assert.ok(
      token === 'animate-spin' || token === 'animate-pulse',
      `${file} 只允许加载态动画（spin/pulse），发现 ${token}`,
    )
  }
}

// 3. 已迁移页面统一用 Button，不得再出现实心强调色 + 白字的主按钮
for (const file of [
  'CategorySettingsScreen.tsx',
  'CategorySourcesScreen.tsx',
  'ReadingSettingsScreen.tsx',
  'CustomSourcesScreen.tsx',
  'DataSyncScreen.tsx',
  'WebDavServerScreen.tsx',
  'OfflineCacheScreen.tsx',
]) {
  const source = read(`${dir}/${file}`)
  assert.match(source, /Button|ListRow/, `${file} 必须接入公共按钮或列表行`)
  assert.doesNotMatch(source, /bg-accent text-white/, `${file} 不得使用实心强调色白字按钮`)
}

// 4. 信息架构重组后的入口页必须使用公共行/卡片/分段控件，而不是自绘列表。
for (const [file, token] of [
  ['MeScreen.tsx', 'ListRow'],
  ['ReadingSettingsScreen.tsx', 'SegmentedControl'],
  ['ReadingAppearanceScreen.tsx', 'SegmentedControl'],
  ['TranslationWikiScreen.tsx', 'SegmentedControl'],
  ['AiSettingsScreen.tsx', 'ListRow'],
  ['AiEditorScreen.tsx', 'ListRow'],
  ['ProxyScreen.tsx', 'ListRow'],
  ['DataSyncScreen.tsx', 'ListRow'],
  ['WebDavSyncScreen.tsx', 'ListRow'],
  ['WebDavScopeScreen.tsx', 'ToggleSwitch'],
  ['OfflineCacheScreen.tsx', 'ListRow'],
] as const) {
  const source = read(file === 'MeScreen.tsx' ? 'src/screens/MeScreen.tsx' : `${dir}/${file}`)
  assert.match(source, new RegExp(token), `${file} 必须使用公共 ${token}`)
}

// 5. 场景预设页面与切换器已删除，不得回流。
for (const gone of [
  'PresetListScreen.tsx',
]) {
  assert.ok(!screens.includes(gone), `已下线的 ${gone} 不得回流`)
}
assert.ok(!readdirSync('src/components').includes('PresetSwitcher.tsx'), 'PresetSwitcher 必须删除')

// 4. 设置页不允许再手写「胶囊动作按钮」的散装组合（圆角 + 描边 + 字号）
for (const file of screens) {
  const source = read(`${dir}/${file}`)
  const adHoc = /<button[^>]*[\s\S]{0,300}?className="[^"]*rounded-full[^"]*border[^"]*px-[0-9.]+[^"]*py-[0-9.]+[^"]*font-mono[^"]*"/
  if (file === 'HistoryScreen.tsx' || file === 'SourceWatchScreen.tsx') continue
  assert.doesNotMatch(source, adHoc, `${file} 仍存在散装胶囊按钮，请改用 Button`)
}

// 5. 更严格：任何带描边的胶囊按钮都必须走统一组件（History / SourceWatch 使用自有 CSS 除外）
for (const file of screens) {
  if (file === 'HistoryScreen.tsx' || file === 'SourceWatchScreen.tsx') continue
  const source = read(`${dir}/${file}`)
  const loose = /<button[^>]{0,300}?className="[^"]*rounded-full[^"]*border-[a-z]/
  assert.doesNotMatch(source, loose, `${file} 仍有手写描边胶囊按钮`)
}

console.log(`settings-pages-standard: ${screens.length} pages use one shell, one entry animation and shared buttons OK`)
