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

// 主题方案「不二」随时可切，必须留在首屏
assert.ok(index.includes('buer.css'), '主题方案样式必须留在首屏')

// 设置/知乎/Linux.do 样式留在首屏：tsx 测试直接渲染这些组件，不能依赖 CSS import
for (const required of ['settings-paper.css', 'zhihu.css', 'linuxdo/']) {
  assert.ok(index.includes(required), `首屏必须保留 ${required}`)
}

// 已有按需样式（历史、信源监控）保持懒加载
assert.ok(!index.includes('history-editorial.css'), '阅读历史样式必须懒加载')
assert.ok(!index.includes('source-watch.css'), '信源监控样式必须懒加载')

console.log('initial-css-budget: reader styles lazy, theme and settings styles critical OK')
