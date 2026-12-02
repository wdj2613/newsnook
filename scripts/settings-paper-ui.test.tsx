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
  favoriteCount: 0,
  later: [],
  historyCount: 17,
  readCount: 21,
  customSourcesSummary: '1 个自建订阅 · OPML 导入导出',
  categoriesSummary: '6 个启用分类',
  presetsSummary: '科技数码',
  typographySummary: '黑体 · 字号标准',
  appearanceSummary: '墨问 · 昼读',
  translationSummary: 'DeepLX',
  readAloudSummary: '系统语音',
  aiSummary: '服务商与功能模型',
  proxySummary: '直连',
  storageSummary: '预存与缓存',
  accountSummary: '未登录',
  onOpenFavorites: noop,
  onOpenLater: noop,
  onOpenHistory: noop,
  onOpenLocalSearch: noop,
  onOpenCustomSources: noop,
  onOpenFeedStore: noop,
  onOpenCategories: noop,
  onOpenPresets: noop,
  onOpenSourceWatch: noop,
  onOpenTypographySettings: noop,
  onOpenAppearanceSettings: noop,
  onOpenTranslationSettings: noop,
  onOpenWikiSettings: noop,
  onOpenReadAloudSettings: noop,
  onOpenAiSettings: noop,
  onOpenProxySettings: noop,
  onOpenStorageSettings: noop,
  onOpenAccountSync: noop,
  onOpenAbout: noop,
}))
const { document } = parseHTML(html)
const root = document.querySelector('.paper-settings-root')
assert.ok(root, '实际设置页必须使用隔离样式根')
assert.equal(document.querySelectorAll('.paper-settings-group').length, 4)
assert.equal(document.querySelectorAll('button').length, 17, '保留全部十七个真实业务入口')
assert.equal(document.querySelectorAll('.paper-settings-item').length, 15)
for (const label of ['收藏', '稍后读', '阅读历史', '本地搜索', 'RSS 订阅源', '分组管理', '关注动态', '阅读字体', '外观', '翻译', '划词百科', '朗读', 'AI', '网络与代理', '离线存储与备份', 'WebDAV 同步', '关于有所闻']) {
  assert.ok([...document.querySelectorAll('button')].some((button) => button.textContent?.includes(label)),
    `入口不可丢失：${label}`)
}
assert.match(html, /阅读历史.*17 篇/)
// 标题栏收敛后「我的」只剩一个大字标题「设置」：品牌行、「已读 N 篇」统计行
// 与 RSS 行的解释性副标题都已按产品决策移除，这里改为断言它们确实不在页面上，
// 而不是删掉断言。readCount 仍在 Props 上（保留入参，避免调用方连锁改动）。
assert.equal(document.querySelectorAll('.paper-settings-reading-count').length, 0,
  '「已读 N 篇」统计行已移除，不得再渲染 .paper-settings-reading-count')
assert.equal(document.querySelectorAll('.paper-settings-brand').length, 0,
  '「我的」页品牌行已移除')
assert.equal(document.querySelectorAll('.paper-settings-brand-dot').length, 0,
  '品牌圆点随品牌行一并移除')
assert.doesNotMatch(html, /已读 21 篇/, '不再展示已读统计')
assert.doesNotMatch(html, /更大的世界，更好的判断/, '不再出现标语')
assert.doesNotMatch(html, /手动添加 · RSS \/ Atom · OPML 导入导出/,
  'RSS 行不再带解释性副标题')
// 标题栏只有一个大字：全页 h1 恰好一个，文本就是「设置」。
const headings = [...document.querySelectorAll('h1')]
assert.equal(headings.length, 1, '「我的」页只有一个 h1')
assert.equal(headings[0].textContent, '设置', '大字标题只有「设置」')
assert.match(headings[0].className, /titlebar-title/, '标题必须复用共享 .titlebar-title 字级')
// 标题栏行内不出现第二个右侧元素（「我的」是根页面，没有提交动作与三点菜单）。
const titleRow = headings[0].closest('.titlebar-row, header')
assert.ok(titleRow, '标题必须位于标题栏容器内')
assert.equal(titleRow!.querySelectorAll('button').length, 0,
  '「我的」根页面标题栏不含动作按钮（返回按钮仅在从阅读中区进入时出现）')
assert.match(html, /1 个自建订阅/)
for (const key of ['me-reading', 'me-custom-sources', 'me-translation', 'me-about']) {
  assert.ok(document.querySelector(`[data-tour="${key}"]`), `新手引导锚点丢失：${key}`)
}

const handlers = [
  'onOpenFavorites', 'onOpenLater', 'onOpenHistory', 'onOpenLocalSearch',
  'onOpenCustomSources', 'onOpenCategories',
  'onOpenTypographySettings', 'onOpenAppearanceSettings',
  'onOpenTranslationSettings', 'onOpenWikiSettings', 'onOpenReadAloudSettings', 'onOpenAiSettings',
  'onOpenProxySettings', 'onOpenStorageSettings', 'onOpenAccountSync', 'onOpenAbout',
]
for (const handler of handlers) {
  assert.match(source, new RegExp('onClick=\\{' + handler + '\\}'), `入口必须连接真实回调：${handler}`)
}
assert.match(styles, /\.paper-settings-item \+ \.paper-settings-item::before/)
assert.match(styles, /inset:\s*0 12px auto 52px/)
// 设置页不再为「墨问」方案写死一套宣纸色：底色统一来自语义层 --surface-*，
// 这样「我的」与状态栏、其它设置页、阅读历史才是同一块画布。
assert.doesNotMatch(styles, /html\[data-theme='(light|dark)'\]\[data-scheme='ink'\] \.paper-settings-root/)
assert.match(styles, /--paper-bg:\s*var\(--surface-canvas\)/)
assert.match(styles, /--paper-surface:\s*var\(--surface-raised\)/)
assert.match(styles, /--paper-text:\s*var\(--text-primary\)/)
assert.doesNotMatch(styles, /\.paper-settings-shell\s+button\s*\{[^}]*min-height\s*:/s)

assert.doesNotMatch(styles, /color-mix\(/, '避免旧版 WebView 构建错误转换含变量的 color-mix')
assert.match(styles, /\.paper-settings-shortcut-icon\s*\{[^}]*background:\s*var\(--paper-accent-soft\)/s)
console.log('settings paper UI: 15 routes, 4 groups, real counts, theme isolation and switch guards OK')
