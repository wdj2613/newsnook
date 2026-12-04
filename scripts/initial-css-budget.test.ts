/**
 * 首屏样式预算：阅读器/播放器样式必须随 ReaderScreen 懒加载，不进 index.css。
 * 只检查源码契约；构建体积在 npm run build 输出里核对。
 * 用法：npx tsx scripts/initial-css-budget.test.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (path: string) => readFileSync(resolve(path), 'utf8')
const index = read('src/index.css')
const app = read('src/App.tsx')

// 首屏不解析阅读/播放器样式
for (const forbidden of ['styles/reader/', 'styles/player/']) {
  assert.ok(!index.includes(forbidden), `index.css 不得再引入 ${forbidden}`)
}

// 阅读器样式由 App 的懒加载入口带上；测试直接渲染 ReaderScreen 时不依赖 CSS
for (const required of [
  "import('./styles/reader/typography.css')",
  "import('./styles/reader/surface.css')",
  "import('./styles/reader/content-elements.css')",
  "import('./styles/player/chrome.css')",
  "import('./styles/player/media.css')",
]) {
  assert.ok(app.includes(required), `ReaderScreen 懒加载入口必须带上 ${required}`)
}

// 多套风格方案已下线：首屏不得再加载方案专属样式
for (const forbidden of ['buer.css', 'themes-extended.css']) {
  assert.ok(!index.includes(forbidden), `已下线的 ${forbidden} 不得留在首屏`)
}

// 令牌、公共组件与设置样式留在首屏：tsx 测试直接渲染这些组件，不能依赖 CSS import
for (const required of ['theme.css', 'settings-paper.css', 'components.css']) {
  assert.ok(index.includes(required), `首屏必须保留 ${required}`)
}

// 单一强调色主题在首屏生效，不依赖任何懒加载样式
for (const token of ['--surface-canvas', '--accent-strong', '--danger']) {
  assert.ok(read('src/styles/theme.css').includes(token), `首屏主题缺少 ${token}`)
}

// 已有按需样式（历史、信源监控）保持懒加载
assert.ok(!index.includes('history-editorial.css'), '阅读历史样式必须懒加载')
assert.ok(!index.includes('source-watch.css'), '信源监控样式必须懒加载')

console.log('initial-css-budget: reader styles lazy, theme and settings styles critical OK')
