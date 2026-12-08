import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import * as React from 'react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { parseHTML } from 'linkedom'

const source = readFileSync(resolve('src/screens/MeScreen.tsx'), 'utf8')
const styles = readFileSync(resolve('src/styles/settings-paper.css'), 'utf8')

// Node 中编译期变量由 Vite 注入，这里只为服务端渲染提供测试值。
;(globalThis as typeof globalThis & { __APP_VERSION__: string; React: typeof React }).__APP_VERSION__ = 'test'
;(globalThis as typeof globalThis & { React: typeof React }).React = React
const { MeScreen } = await import('../src/screens/MeScreen')

const noop = () => {}
const html = renderToStaticMarkup(createElement(MeScreen, {
  favoriteCount: 3,
  later: [],
  historyCount: 17,
  customSourcesSummary: '1 个自建订阅源',
  categoriesSummary: '6 个启用分类',
  watchSummary: '2 个信源 · 5 篇未读',
  readingSettingsSummary: '自动归档已开',
  appearanceSummary: '绿色 · 跟随系统·浅色 · 经典列表',
  translationSummary: 'DeepLX · 双语对照',
  readAloudSummary: '系统语音 · 1.00× · 单段',
  aiSummary: '2 个提供商 · 翻译 gpt-4o-mini · 速读 未选模型',
  proxySummary: '直连关闭',
  storageSummary: '0 篇预存 · 0 篇阅读缓存 · 占用 0 KB',
  hasUpdate: false,
  availableVersion: undefined,
  onOpenFavorites: noop,
  onOpenLater: noop,
  onOpenHistory: noop,
  onOpenSourceWatch: noop,
  onOpenCustomSources: noop,
  onOpenCategories: noop,
  onOpenReadingSettings: noop,
  onOpenReadingAppearance: noop,
  onOpenTranslationWiki: noop,
  onOpenReadAloud: noop,
  onOpenAi: noop,
  onOpenProxy: noop,
  onOpenDataSync: noop,
  onOpenAbout: noop,
}))
const { document } = parseHTML(html)
const root = document.querySelector('.paper-settings-root')
assert.ok(root, '实际设置页必须使用隔离样式根')

// 标题栏：一个大字标题「我的」，无右侧动作；标题起点与二级设置页一致。
const headings = [...document.querySelectorAll('h1')]
assert.equal(headings.length, 1, '「我的」页只有一个 h1')
assert.equal(headings[0].textContent, '我的', '标题与底栏一致，叫「我的」')
assert.match(headings[0].className, /titlebar-title/, '标题必须复用共享 .titlebar-title 字级')
const header = headings[0].closest('header')
assert.ok(header, '标题必须位于标题栏容器内')
assert.ok(header!.querySelector('.titlebar-row.me-titlebar-row'), '「我的」标题行必须复用共享 .titlebar-row')
assert.ok(header!.querySelector('.me-titlebar-spacer'), '无返回时用 44px 占位对齐设置页标题起点')
const headerButtons = [...header!.querySelectorAll('button')]
assert.equal(headerButtons.length, 0, '「我的」标题栏不再放搜索按钮')

// 3 个快捷入口
const shortcuts = [...document.querySelectorAll('.me-shortcut')]
assert.equal(shortcuts.length, 3, '快捷区固定为收藏 / 稍后读 / 历史三格')
assert.deepEqual(shortcuts.map((node) => node.textContent?.replace(/\s+/g, '')), [
  '收藏3篇', '稍后读暂无内容', '历史17篇',
])

// 11 行设置入口，顺序固定
const rows = [...document.querySelectorAll('.ui-row')]
assert.equal(rows.length, 11, '「我的」必须恰好 11 个设置行')
assert.deepEqual(rows.map((row) => row.querySelector('.ui-row-title')?.textContent), [
  '阅读设置', '订阅源', '分组管理', '关注动态', '外观',
  '翻译与百科', '朗读', 'AI 服务', '网络与代理', '数据与同步', '关于',
])

// 状态小字全部在行右侧，不再有标题栏 meta 或分组标题/页脚。
assert.equal(document.querySelectorAll('.titlebar-meta').length, 0, '「我的」标题栏不再挂小字')
assert.equal(document.querySelectorAll('.paper-settings-group-title').length, 0, '分组标题已删除')
assert.equal(document.querySelectorAll('.paper-settings-footer').length, 0, '页脚已删除')
assert.equal(document.querySelectorAll('.paper-settings-group').length, 0, '不再使用旧分组容器')
const values = rows.map((row) => row.querySelector('.ui-row-value')?.textContent)
for (const [index, expected] of [
  [0, '自动归档已开'],
  [1, '1 个自建订阅源'],
  [2, '6 个启用分类'],
  [3, '2 个信源 · 5 篇未读'],
  [4, '绿色 · 跟随系统·浅色 · 经典列表'],
  [6, '系统语音 · 1.00× · 单段'],
  [8, '直连关闭'],
] as const) {
  assert.equal(values[index], expected, `第 ${index + 1} 行右侧状态小字不符`)
}

// 新手引导锚点保留。
for (const key of ['me-reading', 'me-custom-sources', 'me-translation', 'me-about']) {
  assert.ok(document.querySelector(`[data-tour="${key}"]`), `新手引导锚点丢失：${key}`)
}

// 入口必须连接真实回调。
for (const handler of [
  'onOpenFavorites', 'onOpenLater', 'onOpenHistory',
  'onOpenCustomSources', 'onOpenCategories', 'onOpenSourceWatch',
  'onOpenReadingSettings', 'onOpenReadingAppearance',
  'onOpenTranslationWiki', 'onOpenReadAloud', 'onOpenAi', 'onOpenProxy', 'onOpenDataSync',
  'onOpenAbout',
]) {
  assert.match(source, new RegExp('(?:onClick=\\{|onClick=\\{)' + handler), `入口必须连接真实回调：${handler}`)
}

// 样式：复用语义层，快捷格有独立样式，不再为方案写死纸色。
assert.doesNotMatch(styles, /html\[data-theme='(light|dark)'\]\[data-scheme='ink'\] \.paper-settings-root/)
assert.match(styles, /--paper-bg:\s*var\(--surface-canvas\)/)
assert.match(styles, /\.paper-settings-scroller\s*\{[^}]*min-height:\s*0;[^}]*overflow-y:\s*auto;[^}]*overscroll-behavior:\s*contain/s, '「我的」页主区必须可滚动到末行')
assert.match(styles, /\.paper-settings-scroller\s*\{[^}]*flex:\s*1/s, '滚动区必须占满剩余高度')
assert.match(styles, /--paper-surface:\s*var\(--surface-raised\)/)
assert.match(styles, /--paper-text:\s*var\(--text-primary\)/)
assert.doesNotMatch(styles, /\.paper-settings-shell\s+button\s*\{[^}]*min-height\s*:/s)
assert.doesNotMatch(styles, /color-mix\(/, '避免旧版 WebView 构建错误转换含变量的 color-mix')
assert.match(styles, /\.me-shortcut\s*\{[^}]*background:\s*var\(--surface-sunken\)/s)
assert.match(styles, /\.me-shortcut-icon\s*\{[^}]*color:\s*var\(--accent\)/s)
console.log('settings paper UI: 3 shortcuts, 11 rows, row-level status and one-screen IA OK')
