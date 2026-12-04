/**
 * 设计令牌防回潮校验：颜色、字号、字体与组件只有一套体系（见 docs/design-system.md）。
 *
 * 拦住六类回退：
 * 1. 页面自己写任意字号、四档之外的字号；
 * 2. 组件里出现字面色值（hex、rose/emerald/amber/red 调色板、text-white）；
 * 3. font-mono 里包中文；
 * 4. 页面重新引入第二块「画布」或第二套状态栏；
 * 5. 已下线的风格方案 / 自定义配色 / 朱砂红残留；
 * 6. 旧 WebView 不支持的 CSS（color-mix / :where）。
 *
 * 用法：npx tsx scripts/design-token-audit.test.ts
 */
import assert from 'node:assert/strict'
import { readFileSync, globSync } from 'node:fs'

const read = (path: string) => readFileSync(path, 'utf8')
const files = (pattern: string) => globSync(pattern).map((file) => String(file))

const SIZE_SCALE = new Set([11, 13, 16, 20])
const SIZE_CLASSES = ['text-title', 'text-heading', 'text-body', 'text-ui', 'text-meta', 'text-label']

// —— 1. 字号只有四档 ——

const codeFiles = [...files('src/**/*.tsx'), ...files('src/**/*.ts')]
const arbitrarySizes: string[] = []
for (const file of codeFiles) {
  const source = read(file)
  for (const match of source.matchAll(/\btext-\[([0-9.]+)(?:px|rem)\]/g)) {
    arbitrarySizes.push(`${file}: ${match[0]}`)
  }
}
assert.deepEqual(
  arbitrarySizes,
  [],
  `不得再写任意字号，请用 ${SIZE_CLASSES.join(' / ')}：\n${arbitrarySizes.slice(0, 10).join('\n')}`,
)

const cssFiles = files('src/**/*.css')
const offScale: string[] = []
for (const file of cssFiles) {
  const source = read(file)
  for (const match of source.matchAll(/font-size:\s*([0-9.]+)px/g)) {
    if (!SIZE_SCALE.has(Number(match[1]))) offScale.push(`${file}: ${match[0]}`)
  }
}
assert.deepEqual(offScale, [], `CSS 字号越档：\n${offScale.slice(0, 10).join('\n')}`)

// 阅读正文是独立体系，必须继续跟随 --reader-font-size 缩放
assert.match(read('src/styles/reader/typography.css'), /font-size:\s*var\(--reader-font-size\)/)

const themeCss = read('src/styles/theme.css')
for (const [token, size] of [
  ['--text-title', '20px'],
  ['--text-heading', '16px'],
  ['--text-ui', '13px'],
  ['--text-label', '11px'],
] as const) {
  assert.match(themeCss, new RegExp(`${token}:\\s*${size}`), `theme.css 缺少字号令牌 ${token}: ${size}`)
}
// 唯一字号集合必须恰好是四档（text-body / text-meta 是别名，不新增字号）
const declaredSizes = [...themeCss.matchAll(/--text-[a-z]+:\s*([0-9.]+)px/g)].map((match) => Number(match[1]))
assert.deepEqual([...new Set(declaredSizes)].sort((a, b) => a - b), [11, 13, 16, 20], 'theme.css 必须只声明四档字号')

// 字重只有 400 / 600
const offWeights: string[] = []
for (const file of cssFiles) {
  for (const match of read(file).matchAll(/font-weight:\s*([0-9]+|normal|bold)/g)) {
    if (!['400', '600', 'normal'].includes(match[1])) offWeights.push(`${file}: ${match[0]}`)
  }
}
for (const file of codeFiles) {
  const source = read(file)
  for (const match of source.matchAll(/\bfont-(thin|extralight|light|medium|semibold|bold|extrabold|black)\b/g)) {
    if (match[1] !== 'semibold') offWeights.push(`${file}: ${match[0]}`)
  }
}
assert.deepEqual(offWeights, [], `字重只允许 400 / 600：\n${offWeights.slice(0, 10).join('\n')}`)

// —— 2. 颜色只走令牌 ——

const palettePattern = /\b(?:bg|text|border|ring|from|via|to)-(?:rose|emerald|amber|red|green|blue|slate|gray|zinc|neutral|stone|orange|yellow|lime|teal|cyan|sky|indigo|violet|purple|fuchsia|pink)-\d{2,3}\b/g
const paletteHits: string[] = []
const hexHits: string[] = []
for (const file of codeFiles) {
  const source = read(file)
  for (const match of source.matchAll(palettePattern)) paletteHits.push(`${file}: ${match[0]}`)
  // 品牌图标、封面调色板、主题注册表与分享图要写真实色值，属于数据而非样式
  if (/browserBrandIcons|brandFavicon|BrandLogo|EditorialCoverPlaceholder|lib\/theme\.ts|lib\/editorialCover\.ts|speedReadShare|shareCard/.test(file)) continue
  for (const match of source.matchAll(/#[0-9a-fA-F]{6}\b/g)) hexHits.push(`${file}: ${match[0]}`)
}
assert.deepEqual(paletteHits, [], `语义色不得使用调色板类：\n${paletteHits.slice(0, 10).join('\n')}`)
assert.deepEqual(hexHits, [], `组件样式不得写死 hex，请用语义令牌：\n${hexHits.slice(0, 10).join('\n')}`)

// 遮罩统一走画布色，而不是纯黑
const scrimHits: string[] = []
for (const file of codeFiles) {
  for (const match of read(file).matchAll(/\bbg-black\//g)) scrimHits.push(`${file}: ${match[0]}`)
}
assert.deepEqual(scrimHits, [], `遮罩请用 bg-canvas/<alpha>：\n${scrimHits.slice(0, 10).join('\n')}`)

// 语义层必须存在
for (const token of [
  '--surface-canvas', '--surface-raised', '--surface-sunken', '--rule',
  '--text-primary', '--text-secondary', '--accent', '--accent-strong',
  '--accent-on', '--accent-wash', '--accent-border', '--danger',
  '--pressed-surface', '--scrim',
]) {
  assert.ok(themeCss.includes(token), `theme.css 缺少语义令牌 ${token}`)
}
assert.match(themeCss, /--surface-canvas:\s*#f2f1f6/i, '浅色画布必须是 #F2F1F6')
assert.match(themeCss, /--surface-raised:\s*#ffffff/i, '浅色卡片必须是 #FFFFFF')
for (const dark of ['#000000', '#1c1c1e', '#2c2c2e']) {
  assert.ok(themeCss.toLowerCase().includes(dark), `深色令牌缺少 ${dark}`)
}
assert.match(themeCss, /--accent-on:\s*#000000/i, '深色强调色上的文字必须是黑色')

// 构建期会把 bg-canvas/60 降级成 rgb(var(--surface-canvas-rgb) / α)，缺三元组会静默失效
for (const triplet of [
  '--surface-canvas-rgb', '--surface-raised-rgb', '--surface-sunken-rgb',
  '--text-primary-rgb', '--text-secondary-rgb', '--rule-rgb', '--accent-rgb', '--danger-rgb',
]) {
  assert.ok(themeCss.includes(triplet), `theme.css 缺少 ${triplet}，带透明度的语义色会失效`)
}

// 五种强调色都必须有完整块与 RGB 三元组
for (const accent of ['green', 'blue', 'vermilion', 'purple', 'orange']) {
  const blocks = [...themeCss.matchAll(new RegExp(`\\[data-accent='${accent}'\\]`, 'g'))].length
  assert.ok(blocks >= 2, `theme.css 缺少强调色 ${accent} 的明暗块`)
  const accentBlock = new RegExp(`\\[data-accent='${accent}'\\]\\[data-theme='light'\\][\\s\\S]*?\\n\\}`).exec(themeCss)
  assert.ok(accentBlock, `theme.css 缺少 ${accent} 浅色块`)
  assert.ok(accentBlock[0].includes('--accent-rgb:'), `${accent} 浅色块缺少 --accent-rgb`)
  assert.ok(accentBlock[0].includes('--accent-strong:'), `${accent} 浅色块缺少 --accent-strong`)
}

// 旧令牌与旧方案彻底下线。唯一例外是只读迁移模块：它必须认识旧字段名，
// 但永远不写回旧字段（见 src/sources/preferences/legacyAppearance.ts）。
// 首屏内联脚本同样是只读迁移入口（必须认识旧 localStorage 字段）。
const LEGACY_APPEARANCE_FILES = new Set([
  'src/sources/preferences/legacyAppearance.ts',
  'index.html',
])
for (const banned of [
  '--tone-', 'data-scheme', 'customScheme', 'cinnabar', 'text-paper-faint',
  '--accent-2', '--gr-', '--color-ink', '--color-paper', '--color-haze',
  '--text-tertiary', '--text-quote', 'SettingsButton', 'settings-btn',
]) {
  const hits = [...files('src/**/*'), 'index.html']
    .filter((file) => /\.(ts|tsx|css|html)$/.test(file))
    .filter((file) => !(banned === 'customScheme' && LEGACY_APPEARANCE_FILES.has(file)))
    .filter((file) => read(file).includes(banned))
  assert.deepEqual(hits, [], `已下线的 ${banned} 仍残留在：${hits.join(', ')}`)
}

// 危险色只走 --danger，不再借用强调色
assert.match(read('src/styles/components.css'), /\.ui-btn--danger\s*\{[^}]*color:\s*var\(--danger\)/, 'danger 按钮必须使用 --danger')
assert.ok(read('src/styles/components.css').includes('background: var(--surface-sunken)'), 'danger 按钮必须是灰底红字')

// —— 3. font-mono 不得包中文 ——

const monoCjk: string[] = []
for (const file of codeFiles) {
  const lines = read(file).split('\n')
  for (let index = 0; index < lines.length; index += 1) {
    if (!lines[index].includes('font-mono')) continue
    const window = lines.slice(index, index + 6).join('\n')
    for (const text of window.matchAll(/>([^<>{}]{1,120})</g)) {
      if (/[\u4e00-\u9fff]/.test(text[1])) {
        monoCjk.push(`${file}:${index + 1} ${text[1].trim().slice(0, 24)}`)
        break
      }
    }
  }
}
assert.deepEqual(monoCjk, [], `font-mono 只留给拉丁与数字，中文请用 font-body：\n${monoCjk.slice(0, 10).join('\n')}`)

// —— 4. 只有一块画布，状态栏与标题栏同色 ——

const appShell = read('src/components/AppShell.tsx')
assert.match(appShell, /bg-canvas/, 'AppShell 必须使用画布语义色')
assert.match(appShell, /var\(--surface-raised\)/, '状态栏安全区条必须与标题栏同色（raised）')
assert.ok(!appShell.includes('statusBarSurface'), '状态栏底色不得随页面切换')
const settingsPaper = read('src/styles/settings-paper.css')
assert.match(settingsPaper, /--paper-bg:\s*var\(--surface-canvas\)/, '设置页必须与全 App 共用画布')
assert.match(settingsPaper, /background:\s*var\(--surface-raised\)/, '设置页标题栏必须使用 raised')

// —— 5. 公共组件契约 ——

const componentCss = read('src/styles/components.css')
for (const token of ['.ui-btn', '.ui-card', '.ui-row', '.ui-page', '.ui-segmented', '.ui-switch', '.ui-chip']) {
  assert.ok(componentCss.includes(token), `components.css 缺少 ${token}`)
}
assert.match(componentCss, /\.ui-btn\s*\{[\s\S]*?min-height:\s*44px/, '按钮唯一高度必须是 44px')
assert.match(componentCss, /\.ui-card\s*\{[\s\S]*?border-radius:\s*var\(--radius-card\)/, '卡片必须用 12px 圆角令牌')
assert.match(componentCss, /\.ui-card\s*\{[\s\S]*?box-shadow:\s*none/, '卡片不得有阴影')
assert.match(componentCss, /\.ui-card\s*\{[\s\S]*?border:\s*0/, '卡片不得描边')
assert.match(componentCss, /\.ui-row\s*\{[\s\S]*?min-height:\s*52px/, '单行列表项必须 52px')
assert.match(componentCss, /\.ui-switch-track\s*\{[\s\S]*?width:\s*40px;[\s\S]*?height:\s*24px/, '开关视觉尺寸必须 40×24')
assert.match(componentCss, /\.ui-switch\s*\{[\s\S]*?width:\s*44px;[\s\S]*?height:\s*44px/, '开关命中区至少 44×44')
assert.match(componentCss, /\.ui-segment::before\s*\{[^}]*inset-block:\s*-4px/, '分段条命中区必须纵向扩到 44px')
assert.match(componentCss, /\.ui-segment\s*\{[\s\S]*?min-height:\s*36px/, '分段条视觉高度保持 36px')

for (const file of ['Button', 'Page', 'Card', 'ListRow', 'TitleBar', 'SegmentedControl', 'ToggleSwitch', 'FilterChip', 'ConfirmDialog']) {
  assert.ok(files(`src/components/${file}.tsx`).length === 1, `缺少公共组件 ${file}.tsx`)
}

// 圆角只走三档令牌：卡片 12 / 弹窗 16 / 控件 12（6 用于小控件），不再出现任意值。
const arbitraryRadii: string[] = []
for (const file of codeFiles.concat(cssFiles)) {
  for (const match of read(file).matchAll(/rounded-\[[^\]]+\]/g)) arbitraryRadii.push(`${file}: ${match[0]}`)
}
assert.deepEqual(arbitraryRadii, [], `圆角必须使用 rounded-card / rounded-dialog / rounded-control：\n${arbitraryRadii.slice(0, 10).join('\n')}`)
assert.match(read('src/components/TitleBar.tsx'), /titlebar-title/, 'TitleBar 必须使用唯一标题类名')
assert.equal(files('src/components/SettingsButton.tsx').length, 0, '迁移期别名 SettingsButton 必须已删除')

// 旧 WebView 约束：新写的令牌与组件样式不得依赖 color-mix / :where。
// 存量样式由 scripts/webview-css-compat.ts 在构建期降级，单独由 test:webview-css-compat 覆盖。
for (const file of ['src/styles/theme.css', 'src/styles/components.css', 'src/styles/golden-spacing.css']) {
  const source = read(file)
  assert.ok(!source.includes('color-mix('), `${file} 使用了 color-mix（Chrome 69 不支持）`)
  assert.ok(!/:where\(/.test(source), `${file} 使用了 :where（Chrome 69 不支持）`)
}

console.log('design-token-audit: 四档字号、两档字重、语义色彩、单一画布与公共组件均为绿色')
