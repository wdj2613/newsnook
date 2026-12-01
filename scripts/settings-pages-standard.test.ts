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
/** 这两个是嵌在翻译页里的子组件，不是独立二级页，不要求自带外壳。 */
const EMBEDDED = new Set(['AiProviderSettings.tsx', 'AiSettingsScreen.tsx'])

// 1. 每个二级页都必须走同一个外壳（标题 / 返回 / 滚动 / 安全区）
for (const file of screens) {
  if (EMBEDDED.has(file)) continue
  const source = read(`${dir}/${file}`)
  assert.match(source, /<SettingsShell/, `${file} 必须使用 SettingsShell`)
  assert.match(source, /onBack=/, `${file} 必须提供返回行为`)
}

// 2. 进入动效来自全应用共用的页面切换内核；设置页不再自持关键帧或内联 animation。
assert.doesNotMatch(shell, /<style>/, 'SettingsShell 不得注入内联 <style>')
assert.doesNotMatch(shell, /style=\{\{\s*animation/, 'SettingsShell 不得内联动画')
assert.match(shell, /usePageTransition\(\)/, '外壳必须从页面切换内核取方向')
assert.match(shell, /data-page-enter=\{direction === 'none' \? undefined : direction\}/, '外壳必须把方向写到 data-page-enter')
assert.doesNotMatch(css, /@keyframes settings-page-in/, '设置页不得再自持页面级关键帧')
assert.doesNotMatch(css, /\.paper-settings-shell-body\s*\{[^}]*animation:/, '页面级 animation 必须移出设置样式')

const transitionCss = read('src/styles/page-transition.css')
assert.match(transitionCss, /@keyframes page-enter-forward/, '全应用共用的进入关键帧必须存在')
assert.match(transitionCss, /\[data-page-enter='forward'\][\s\S]*?var\(--pt-enter\)/, '进入时长必须走 token')
assert.match(transitionCss, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\[data-page-enter\][\s\S]*?animation: none/, '必须尊重减少动效')
assert.match(transitionCss, /html\[data-eink='1'\] \[data-page-enter\][\s\S]*?animation: none/, '墨水屏必须关闭动画')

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

// 3. 已迁移页面统一用 SettingsButton，不得再出现实心朱砂 + 白字的主按钮
for (const file of [
  'CategorySettingsScreen.tsx',
  'CategorySourcesScreen.tsx',
  'TypographyScreen.tsx',
  'CustomSourcesScreen.tsx',
  'FeedStoreScreen.tsx',
]) {
  const source = read(`${dir}/${file}`)
  assert.match(source, /SettingsButton/, `${file} 必须接入统一按钮`)
  assert.doesNotMatch(source, /bg-cinnabar text-white/, `${file} 不得使用实心朱砂白字按钮`)
}

// 4. 设置页不允许再手写「胶囊动作按钮」的散装组合（圆角 + 描边 + 字号）
for (const file of screens) {
  const source = read(`${dir}/${file}`)
  const adHoc = /<button[^>]*[\s\S]{0,300}?className="[^"]*rounded-full[^"]*border[^"]*px-[0-9.]+[^"]*py-[0-9.]+[^"]*font-mono[^"]*"/
  if (file === 'HistoryScreen.tsx' || file === 'SourceWatchScreen.tsx' || file === 'PresetListScreen.tsx') continue
  assert.doesNotMatch(source, adHoc, `${file} 仍存在散装胶囊按钮，请改用 SettingsButton`)
}

// 5. 更严格：任何带描边的胶囊按钮都必须走统一组件（History / SourceWatch 使用自有 CSS 除外）
for (const file of screens) {
  if (file === 'HistoryScreen.tsx' || file === 'SourceWatchScreen.tsx') continue
  const source = read(`${dir}/${file}`)
  const loose = /<button[^>]{0,300}?className="[^"]*rounded-full[^"]*border-[a-z]/
  assert.doesNotMatch(source, loose, `${file} 仍有手写描边胶囊按钮`)
}

console.log(`settings-pages-standard: ${screens.length} pages use one shell, one entry animation and shared buttons OK`)
