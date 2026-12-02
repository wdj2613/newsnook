/**
 * 设计令牌防回潮校验：色彩与字体只有一套体系（见 docs/design-system.md）。
 *
 * 拦住这次治理之前的四类回退：
 * 1. 页面自己写任意字号 text-[13px] / font-size: 13px —— 字号只允许六档；
 * 2. 组件里出现字面色值（hex、rose/emerald/amber/red 调色板、text-white）—— 只允许 token；
 * 3. font-mono 里包中文 —— 等宽族只留给拉丁与数字；
 * 4. 页面重新引入第二块「画布」—— 底色只能来自 --surface-*。
 *
 * 用法：npx tsx scripts/design-token-audit.test.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { globSync } from 'node:fs'

const read = (path: string) => readFileSync(path, 'utf8')
const files = (pattern: string) => globSync(pattern).map((file) => String(file))

const TITLE_SCALE = ['text-title', 'text-heading', 'text-body', 'text-ui', 'text-meta', 'text-label']
const SIZE_SCALE = ['10.5px', '12.0px', '14.0px', '15.0px', '16.0px', '22.0px']

// —— 1. 字号只有六档 ——

const tsxFiles = [...files('src/**/*.tsx'), ...files('src/**/*.ts')]
const arbitrarySizes: string[] = []
for (const file of tsxFiles) {
  const source = read(file)
  for (const match of source.matchAll(/\btext-\[([0-9.]+)(?:px|rem)\]/g)) {
    arbitrarySizes.push(`${file}: ${match[0]}`)
  }
}
assert.deepEqual(
  arbitrarySizes,
  [],
  `不得再写任意字号，请用 ${TITLE_SCALE.join(' / ')}：\n${arbitrarySizes.slice(0, 10).join('\n')}`,
)

const cssFiles = files('src/**/*.css')
const offScale: string[] = []
for (const file of cssFiles) {
  const source = read(file)
  for (const match of source.matchAll(/font-size:\s*([0-9.]+)px/g)) {
    if (!SIZE_SCALE.includes(`${match[1]}px`)) offScale.push(`${file}: ${match[0]}`)
  }
}
assert.deepEqual(offScale, [], `CSS 字号越档：\n${offScale.slice(0, 10).join('\n')}`)

// 阅读正文是独立体系，必须继续跟随 --reader-font-size 缩放
const readerTypography = read('src/styles/reader/typography.css')
assert.match(readerTypography, /font-size:\s*var\(--reader-font-size\)/)

const themeCss = read('src/styles/theme.css')
for (const token of ['--text-title', '--text-heading', '--text-body', '--text-ui', '--text-meta', '--text-label']) {
  assert.ok(themeCss.includes(token), `theme.css 缺少字号令牌 ${token}`)
}

// —— 2. 颜色只走令牌 ——

const palettePattern = /\b(?:bg|text|border|ring|from|via|to)-(?:rose|emerald|amber|red|green|blue|slate|gray|zinc|neutral|stone|orange|yellow|lime|teal|cyan|sky|indigo|violet|purple|fuchsia|pink)-\d{2,3}\b/g
const paletteHits: string[] = []
const hexHits: string[] = []
for (const file of tsxFiles) {
  const source = read(file)
  for (const match of source.matchAll(palettePattern)) paletteHits.push(`${file}: ${match[0]}`)
  // 品牌图标、封面调色板、主题注册表与自定义配色候选项要写真实色值，属于数据而非样式
  if (/browserBrandIcons|BrandLogo|EditorialCoverPlaceholder|lib\/theme\.ts|lib\/editorialCover\.ts|customScheme|CustomSchemeScreen|speedReadShare|shareCard/.test(file)) continue
  for (const match of source.matchAll(/#[0-9a-fA-F]{6}\b/g)) hexHits.push(`${file}: ${match[0]}`)
}
assert.deepEqual(paletteHits, [], `语义色不得使用调色板类：\n${paletteHits.slice(0, 10).join('\n')}`)
assert.deepEqual(hexHits, [], `组件样式不得写死 hex，请用语义令牌：\n${hexHits.slice(0, 10).join('\n')}`)

// 遮罩统一走画布色，而不是纯黑
const scrimHits: string[] = []
for (const file of tsxFiles) {
  for (const match of read(file).matchAll(/\bbg-black\//g)) scrimHits.push(`${file}: ${match[0]}`)
}
assert.deepEqual(scrimHits, [], `遮罩请用 bg-canvas/<alpha>：\n${scrimHits.slice(0, 10).join('\n')}`)

// 语义层必须存在且指向 --tone-*
for (const token of ['--surface-canvas', '--surface-raised', '--surface-sunken', '--rule', '--text-primary', '--text-secondary', '--text-tertiary', '--accent']) {
  assert.ok(themeCss.includes(token), `theme.css 缺少语义令牌 ${token}`)
}
assert.match(themeCss, /--surface-canvas:\s*var\(--tone-ink\)/)
// 构建期会把 bg-canvas/60 降级成 rgb(var(--tone-canvas-rgb) / α)，缺三元组会静默失效
for (const triplet of ['--tone-canvas-rgb', '--tone-raised-rgb', '--tone-sunken-rgb']) {
  assert.ok(themeCss.includes(triplet), `theme.css 缺少 ${triplet}，带透明度的语义色会失效`)
}

// —— 3. font-mono 不得包中文 ——

const monoCjk: string[] = []
for (const file of tsxFiles) {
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

// —— 4. 只有一块画布 ——

const appShell = read('src/components/AppShell.tsx')
assert.match(appShell, /bg-canvas/, 'AppShell 必须使用画布语义色')
assert.ok(!appShell.includes('statusBarSurface'), '状态栏底色不得随页面切换')
const settingsPaper = read('src/styles/settings-paper.css')
assert.match(settingsPaper, /--paper-bg:\s*var\(--surface-canvas\)/, '设置页必须与全 App 共用画布')

console.log('design-token-audit: 六档字号、语义色彩、字体分工与单一画布均为绿色')
