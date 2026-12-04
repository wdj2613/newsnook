import assert from 'node:assert/strict'
import { readFileSync, globSync } from 'node:fs'

const settingsPaperCss = readFileSync(new URL('../src/styles/settings-paper.css', import.meta.url), 'utf8')

// 1. plain 分组必须清掉卡片外观，并让标题与内容同一条左基线
assert.match(
  settingsPaperCss,
  /\.paper-settings-section--plain\s+\.paper-settings-section-heading\s*\{[^}]*padding-left:\s*0;[^}]*padding-right:\s*0;/s,
  'plain heading must remove left/right padding to align with plain content',
)
assert.match(
  settingsPaperCss,
  /\.paper-settings-section--plain\s+\.paper-settings-section-content\s*\{[^}]*border:\s*0\s*!important;[^}]*box-shadow:\s*none\s*!important;/s,
  'plain content must strictly reset border and box-shadow with !important',
)

// 2. 普通分组统一 12px 圆角、无描边、无阴影（卡片规范）
assert.match(
  settingsPaperCss,
  /\.paper-settings-section-content\s*\{[^}]*border:\s*0;[^}]*border-radius:\s*var\(--radius-card\);[^}]*box-shadow:\s*none;/s,
  '普通分组必须与 Card 一致：12px 圆角、无描边、无阴影',
)

// 3. 已下线的风格方案不再有任何样式块
const cssFiles = globSync('src/**/*.css').map((file) => String(file))
for (const file of cssFiles) {
  const source = readFileSync(file, 'utf8')
  assert.ok(!source.includes('data-scheme'), `${file} 仍残留 data-scheme 方案样式`)
}

console.log('settings-section-plain: plain reset, unified card surface and no scheme styles OK')
