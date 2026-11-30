/**
 * 首屏样式预算：功能页样式必须跟随懒加载模块，不再进入 index.css。
 * 只检查源码契约；构建体积在 npm run build 输出里核对。
 * 用法：npx tsx scripts/initial-css-budget.test.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (path: string) => readFileSync(resolve(path), 'utf8')
const index = read('src/index.css')

// 首屏样式只保留随时可见的主题/基础/排版；功能页样式跟随模块加载
for (const forbidden of [
  'settings-paper.css',
  'zhihu.css',
  'linuxdo/',
  'source-watch.css',
  'history-editorial.css',
  'browser.css',
]) {
  assert.ok(!index.includes(forbidden), `index.css 不得再引入 ${forbidden}`)
}

// 主题方案「不二」随时可切，必须留在首屏
assert.ok(index.includes('buer.css'), '主题方案样式必须留在首屏')

// 各功能页自己引入样式，打开页面时才加载
assert.match(read('src/components/SettingsShell.tsx'), /import '\.\.\/styles\/settings-paper\.css'/, '设置外壳必须自带样式')
assert.match(read('src/screens/MeScreen.tsx'), /import '\.\.\/styles\/settings-paper\.css'/, '「我的」必须自带样式')
assert.match(read('src/features/zhihu/ui/ZhihuWorkspace.tsx'), /import '\.\.\/\.\.\/\.\.\/styles\/zhihu\.css'/, '知乎工作区必须自带样式')
assert.match(read('src/features/linuxdo/ui/LinuxDoWorkspace.tsx'), /import '\.\.\/\.\.\/\.\.\/styles\/linuxdo\/shell\.css'/, 'Linux.do 工作区必须自带样式')

console.log('initial-css-budget: feature styles are lazy, theme styles stay critical OK')
