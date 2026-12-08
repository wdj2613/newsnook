/**
 * 全 App 标题栏唯一规范（docs/design-system.md「标题栏」）。
 *
 * 契约：第一行 48px，标题 20px / 600 / 无衬线 / 左对齐，右侧至多一个元素；
 * 有返回时标题距左 52px，无返回时距左 16px。禁止品牌行、标语、解释性副标题。
 *
 * 两个断言层次：
 * 1. 静态渲染真实二级页，检查 DOM 结构与返回按钮；
 * 2. 速闻 / 我的这种依赖 App 状态的页面读源码结构断言。
 *
 * 用法：npm run test:title-bar
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import * as React from 'react'
import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { parseHTML } from 'linkedom'

// 编译期变量由 Vite 注入；服务端渲染测试补上测试值。
;(globalThis as typeof globalThis & { __APP_VERSION__: string }).__APP_VERSION__ = 'test'
;(globalThis as typeof globalThis & { __APP_BUILD__: string }).__APP_BUILD__ = 'test'
;(globalThis as typeof globalThis & { React: typeof React }).React = React

// 部分设置页在模块顶层读偏好 / 百科设置，需先备好最小可用的本地存储。
const storage = new Map<string, string>()
Object.assign(globalThis, {
  localStorage: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, String(value)) },
    removeItem: (key: string) => { storage.delete(key) },
    key: (index: number) => [...storage.keys()][index] ?? null,
    get length() { return storage.size },
  },
})

const { normalizePreferences } = await import('../src/sources/preferences')
const prefs = normalizePreferences(undefined)
const noop = () => {}

const read = (path: string) => readFileSync(resolve(path), 'utf8')
const compact = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim()

interface TitleBarFacts {
  /** 大字标题文本（去空白后精确匹配）。 */
  title: string
  /** 右侧最多允许几个元素；0 表示不能有。 */
  trailingAtMost: number
}

/** 校验真实渲染出的 HTML 符合标题栏规范，并返回 document。 */
function assertTitleBar(html: string, page: string, facts: TitleBarFacts) {
  const { document } = parseHTML(`<html><body>${html}</body></html>`)

  const bars = document.querySelectorAll('.titlebar')
  assert.equal(bars.length, 1, `${page}：整页只允许一个 .titlebar`)
  const rows = bars[0].querySelectorAll('.titlebar-row')
  assert.equal(rows.length, 1, `${page}：标题栏只允许一个 .titlebar-row`)
  const row = rows[0]

  const main = row.querySelector('.titlebar-main')
  assert.ok(main, `${page}：缺少 .titlebar-main`)
  const titles = main!.querySelectorAll('h1.titlebar-title')
  assert.equal(titles.length, 1, `${page}：标题行内必须恰好一个大字 h1.titlebar-title`)
  assert.equal(compact(titles[0].textContent), facts.title, `${page}：大字标题文本不符`)
  assert.equal(main!.firstElementChild, titles[0], `${page}：大字必须是标题行的第一个子元素`)

  // 同行小字最多一个，且必须与标题同属 main（不再允许标题下方另起一行）。
  // TitleBar 仍保留可选 meta API（个别页面可显示状态），但新规范不再要求任何页面必须提供；
  // 这里断言结构与上限，另在共享组件区用真实渲染确认 meta 仍可用，避免 API 被误删后测试失守。
  const metas = main!.querySelectorAll('.titlebar-meta')
  assert.ok(metas.length <= 1, `${page}：同行小字最多一个`)
  for (const meta of metas) {
    assert.equal(meta.previousElementSibling, titles[0], `${page}：同行小字必须紧跟大字`)
    assert.ok(compact(meta.textContent).length <= 40, `${page}：同行小字过长，疑似整句副标题回流`)
  }

  const trailing = row.querySelectorAll('.titlebar-trailing')
  assert.ok(trailing.length <= 1, `${page}：.titlebar-trailing 最多一个`)
  const trailingCount = trailing[0]?.children.length ?? 0
  assert.ok(trailingCount <= facts.trailingAtMost,
    `${page}：标题栏右侧至多 ${facts.trailingAtMost} 个元素，实际 ${trailingCount} 个`)

  const back = row.querySelectorAll('.titlebar-back')
  assert.ok(back.length <= 1, `${page}：返回位最多一个`)
  if (back.length) {
    assert.equal(row.firstElementChild, back[0], `${page}：返回必须位于标题栏最左`)
    const backButton = back[0].querySelector('button')
    assert.ok(backButton, `${page}：返回位必须是可点击按钮`)
    assert.ok(backButton!.getAttribute('aria-label'), `${page}：返回按钮必须带 aria-label`)
  }

  for (const banned of ['.paper-settings-brand', '.paper-settings-brand-dot', '.brand-logo']) {
    assert.equal(row.querySelectorAll(banned).length, 0, `${page}：标题栏内不得出现品牌行 ${banned}`)
  }
  const rowText = compact(row.textContent)
  for (const slogan of ['更大的世界，更好的判断', '有所闻X']) {
    assert.ok(!rowText.includes(slogan), `${page}：标题栏内不得出现品牌标语「${slogan}」`)
  }
  const controls = [...row.querySelectorAll('button, a')]
  assert.ok(controls.length <= (back.length ? 1 : 0) + facts.trailingAtMost,
    `${page}：标题栏内控件数量超出「返回 + 至多 ${facts.trailingAtMost} 个右侧元素」`)

  return document
}

const now = Date.now()
const article = {
  id: 'article-1',
  title: '示例文章标题',
  summary: '示例摘要',
  publishedAt: now,
  hasRealDate: true,
  sourceId: 'feed-1',
  sourceName: '示例信源',
  sourceLabel: '示例信源',
  sourceGroup: 'custom' as const,
  originUrl: 'https://example.org/post',
}

const renderedPages: {
  page: string
  Component: ComponentType<Record<string, unknown>>
  props: Record<string, unknown>
  facts: TitleBarFacts
}[] = []

const register = async (
  page: string,
  loader: () => Promise<Record<string, unknown>>,
  exportName: string,
  props: Record<string, unknown>,
  facts: Omit<TitleBarFacts, 'title'> & { title?: string },
) => {
  const module = await loader()
  const Component = module[exportName] as ComponentType<Record<string, unknown>>
  assert.ok(Component, `${page}：找不到组件导出 ${exportName}`)
  renderedPages.push({
    page,
    Component,
    props,
    facts: { title: facts.title ?? page, trailingAtMost: facts.trailingAtMost },
  })
}

await register('收藏', () => import('../src/screens/settings/FavoritesScreen'), 'FavoritesScreen', {
  favorites: [{ article, addedAt: now, origin: 'feed' }],
  onOpen: noop, onRemove: noop, onBatchRemove: noop, onRestore: noop, onClear: noop, onBack: noop,
}, { trailingAtMost: 1 })

await register('阅读历史', () => import('../src/screens/settings/HistoryScreen'), 'HistoryScreen', {
  history: [{
    key: 'a', kind: 'article', origin: 'feed', article, title: article.title,
    sourceLabel: article.sourceLabel, excerpt: article.summary, readAt: now, firstReadAt: now, visits: 1,
  }],
  onOpen: noop, onBack: noop, onRemove: noop, onClear: noop, onBatchRemove: noop, onRestore: noop,
}, { trailingAtMost: 1 })

await register('稍后读', () => import('../src/screens/settings/LaterScreen'), 'LaterScreen', {
  later: [article], onOpen: noop, onRemoveLater: noop, onBack: noop,
}, { trailingAtMost: 0 })

await register('本地搜索', () => import('../src/screens/settings/LocalSearchScreen'), 'LocalSearchScreen', {
  feedArticles: [], later: [], history: [], readIds: new Set(), laterIds: new Set(),
  onOpen: noop, onBack: noop,
}, { trailingAtMost: 0 })

await register('订阅源', () => import('../src/screens/settings/CustomSourcesScreen'), 'CustomSourcesScreen', {
  prefs, onAddCustomSource: noop, onUpdateCustomSource: noop, onDeleteCustomSource: noop,
  onDeleteCustomSources: noop, onMoveCustomSourcesToCategory: noop, onAddCustomSourcesToCategory: noop,
  onSetCustomSourcesPaused: noop, onBatchImport: noop, onBack: noop,
}, { title: '订阅源', trailingAtMost: 0 })

await register('分组管理', () => import('../src/screens/settings/CategorySettingsScreen'), 'CategorySettingsScreen', {
  prefs, enabledCount: 0, onReorder: noop, onToggleVisible: noop, onEditSources: noop,
  onEditCategory: noop, onNewCategory: noop, onOpenChannels: noop, onResetLayout: noop, onBack: noop,
}, { title: '分组管理', trailingAtMost: 0 })

await register('分类详情', () => import('../src/screens/settings/CategorySourcesScreen'), 'CategorySourcesScreen', {
  categoryId: 'tech', prefs, onToggleSource: noop, onReset: noop, onBack: noop,
}, { title: '全部', trailingAtMost: 0 })

await register('阅读设置', () => import('../src/screens/settings/ReadingSettingsScreen'), 'ReadingSettingsScreen', {
  typography: prefs.typography, autoArchiveOnScroll: true,
  onTypographyChange: noop, onResetTypography: noop, onAutoArchiveChange: noop, onBack: noop,
}, { title: '阅读设置', trailingAtMost: 0 })

await register('外观', () => import('../src/screens/settings/ReadingAppearanceScreen'), 'ReadingAppearanceScreen', {
  theme: 'system', resolved: 'light', accent: 'green', homeFeedLayout: 'cards',
  onThemeChange: noop, onAccentChange: noop, onHomeFeedLayoutChange: noop, onBack: noop,
}, { title: '外观', trailingAtMost: 0 })

await register('翻译与百科', () => import('../src/screens/settings/TranslationWikiScreen'), 'TranslationWikiScreen', {
  prefs: prefs.translation, onChange: noop, onOpenProvider: noop, onOpenAi: noop, onBack: noop,
}, { title: '翻译与百科', trailingAtMost: 0 })

await register('翻译服务', () => import('../src/screens/settings/TranslationProviderScreen'), 'TranslationProviderScreen', {
  prefs: prefs.translation, onChange: noop, onBack: noop,
}, { title: '翻译服务', trailingAtMost: 0 })

await register('朗读', () => import('../src/screens/settings/ReadAloudScreen'), 'ReadAloudScreen', {
  prefs: prefs.readAloud, ai: prefs.translation.ai, onChange: noop, onBack: noop, onOpenAiSettings: noop,
}, { title: '朗读', trailingAtMost: 0 })

await register('AI 服务', () => import('../src/screens/settings/AiSettingsScreen'), 'AiSettingsScreen', {
  prefs: prefs.translation, onChange: noop, onOpenEditor: noop, onBack: noop,
}, { title: 'AI 服务', trailingAtMost: 0 })

await register('AI 提供商', () => import('../src/screens/settings/AiEditorScreen'), 'AiEditorScreen', {
  prefs: prefs.translation, onChange: noop,
  providerId: prefs.translation.ai.providers[0].id, onBack: noop,
}, { title: 'AI 提供商', trailingAtMost: 0 })

await register('AI 翻译', () => import('../src/screens/settings/AiEditorScreen'), 'AiEditorScreen', {
  prefs: prefs.translation, onChange: noop, feature: 'translation', onBack: noop,
}, { title: 'AI 翻译', trailingAtMost: 0 })

await register('网络与代理', () => import('../src/screens/settings/ProxyScreen'), 'ProxyScreen', {
  prefs: prefs.proxy, wifiOnlyAutoLoadMedia: false,
  onChange: noop, onWifiOnlyAutoLoadMediaChange: noop, onOpenDomains: noop, onBack: noop,
}, { title: '网络与代理', trailingAtMost: 0 })

await register('域名规则', () => import('../src/screens/settings/ProxyDomainsScreen'), 'ProxyDomainsScreen', {
  prefs: prefs.proxy, onChange: noop, onBack: noop,
}, { title: '域名规则', trailingAtMost: 0 })

await register('数据与同步', () => import('../src/screens/settings/DataSyncScreen'), 'DataSyncScreen', {
  cacheSummary: '占用 0 KB', onOpenWebDavSync: noop, onOpenWebDavServer: noop,
  onOpenOfflineCache: noop, onBack: noop,
}, { title: '数据与同步', trailingAtMost: 0 })

await register('WebDAV 同步', () => import('../src/screens/settings/WebDavSyncScreen'), 'WebDavSyncScreen', {
  onBack: noop, onOpenScopes: noop,
}, { title: 'WebDAV 同步', trailingAtMost: 0 })

await register('WebDAV 服务器', () => import('../src/screens/settings/WebDavServerScreen'), 'WebDavServerScreen', {
  onBack: noop,
}, { title: 'WebDAV 服务器', trailingAtMost: 0 })

await register('同步范围', () => import('../src/screens/settings/WebDavScopeScreen'), 'WebDavScopeScreen', {
  onBack: noop,
}, { title: '同步范围', trailingAtMost: 0 })

await register('离线与缓存', () => import('../src/screens/settings/OfflineCacheScreen'), 'OfflineCacheScreen', {
  usage: {
    bodies: { count: 0, bytes: 0, pinned: 0, pinnedBytes: 0 },
    lists: { count: 0, bytes: 0 },
  },
  prestore: {
    enabled: false, perSourceLimit: 20, sourceCount: 0, presetName: '当前配置',
    stats: { articleCount: 0, sourceCount: 0, bytes: 0, updatedAt: 0 },
    syncing: false, progress: null, error: null,
    onEnabledChange: noop, onPerSourceLimitChange: noop, onSync: noop, onClear: async () => {},
  },
  onCacheChange: noop, onBack: noop,
}, { title: '离线与缓存', trailingAtMost: 0 })

await register('划词百科', () => import('../src/screens/settings/WikiSettingsScreen'), 'WikiSettingsScreen', {
  onBack: noop,
}, { trailingAtMost: 0 })

await register('开源许可', () => import('../src/screens/settings/OpenSourceScreen'), 'OpenSourceScreen', {
  onBack: noop,
}, { trailingAtMost: 0 })

await register('更新日志', () => import('../src/screens/settings/ChangelogScreen'), 'ChangelogScreen', {
  onBack: noop,
}, { trailingAtMost: 0 })

await register('关于', () => import('../src/screens/settings/AboutScreen'), 'AboutScreen', {
  onBack: noop, resolvedTheme: 'dark',
}, { trailingAtMost: 0 })

await register('关注动态', () => import('../src/screens/settings/SourceWatchScreen'), 'SourceWatchScreen', {
  sources: [], onBack: noop, onOpenArticle: noop,
}, { trailingAtMost: 0 })

for (const { page, Component, props, facts } of renderedPages) {
  const document = assertTitleBar(renderToStaticMarkup(createElement(Component, props)), page, facts)
  const backButton = document.querySelector('.titlebar-back button')
  assert.ok(backButton, `${page}：二级页标题栏必须提供返回按钮`)
}

/* 速闻与「我的」：读源码结构断言 */

const feedSource = read('src/screens/FeedScreen.tsx')
const meSource = read('src/screens/MeScreen.tsx')
const railSource = read('src/components/ChannelRail.tsx')

const railAt = feedSource.indexOf('data-tour="category-rail"')
const refreshAt = feedSource.indexOf('refreshProgress && phase')
assert.ok(railAt > 0, '速闻顶栏第一行必须是频道轨')
assert.ok(railAt < refreshAt, '速闻顶栏顺序必须是「频道轨 → 刷新进度」')
assert.match(feedSource, /<SourceFilterChips/, '桌面必须保留独立信源筛选条')
assert.match(feedSource, /className="mt-1 hidden lg:block lg:mt-1\.5"/, '桌面信源筛选条必须显式只在 lg+ 出现')

const desktopAt = feedSource.indexOf('className="hidden lg:block"')
assert.ok(desktopAt > railAt, '桌面标题栏必须排在频道轨之后')
const railBranch = feedSource.slice(railAt, desktopAt)
assert.match(railBranch, /<ChannelRail\b/, '移动端第一行必须是共享 ChannelRail')
assert.match(railBranch, /onOpenLocalSearch=\{onOpenLocalSearch\}/, '频道轨右侧「≡」面板的搜索入口必须由 FeedScreen 传入')
assert.match(railBranch, /channels=\{channels/, '频道轨必须拿到完整频道表')
assert.doesNotMatch(railBranch, /<TitleBar\b/, '频道轨这一行不得再夹一个 TitleBar')
assert.doesNotMatch(railBranch, /displayTitle|篇`/, '移动端第一行不得再现大字标题与「N 篇」小字')
assert.doesNotMatch(railBranch, /<SourceFilterChips/, '手机端不得再渲染第二行信源筛选条')

for (const banned of ['BrandLogo', 'FeedLayoutSwitcher', '更大的世界，更好的判断']) {
  assert.ok(!feedSource.includes(banned), `速闻页不得再渲染 ${banned}`)
}

// 「我的」仍复用共享标题字符级；右上搜索是唯一常驻动作。
assert.match(meSource, /<h1 className="titlebar-title">我的<\/h1>/, '「我的」必须复用共享 .titlebar-title 并显示「我的」')
assert.doesNotMatch(meSource, /paper-settings-brand/, '「我的」页不得再有品牌行')
assert.doesNotMatch(meSource, /更大的世界，更好的判断/, '「我的」页不得再有标语')
const meHeader = meSource.slice(meSource.indexOf('<header className="flex-none'), meSource.indexOf('</header>', meSource.indexOf('<header className="flex-none')))
assert.ok(meHeader.length > 0, '「我的」页必须保留标题栏 header')
assert.match(meHeader, /titlebar-back-button/, '返回阅读按钮必须复用共享 .titlebar-back-button')
assert.match(meHeader, /className="titlebar-row me-titlebar-row"/, '「我的」标题行必须复用共享 .titlebar-row')
assert.match(meHeader, /me-titlebar-spacer/, '无返回时用 44px 占位保持「我的」与设置页标题同一起点')
assert.doesNotMatch(meHeader, /本地搜索/, '「我的」标题栏不再放搜索按钮')
assert.doesNotMatch(meHeader, /paper-settings-group-title/, '标题栏不得再夹分组标题')

/* 共享组件唯一性 */

const titleBar = read('src/components/TitleBar.tsx')
for (const token of ['className={`titlebar', 'titlebar-row', 'titlebar-main', 'titlebar-title', 'titlebar-meta', 'titlebar-trailing', 'titlebar-more-trigger']) {
  assert.ok(titleBar.includes(token), `TitleBar 必须定义 ${token}`)
}
assert.equal((titleBar.match(/<h1/g) ?? []).length, 1, 'TitleBar 只渲染一个大字标题')
assert.equal((titleBar.match(/titlebar-meta/g) ?? []).length, 1, 'TitleBar 只渲染一个同行小字')
assert.match(titleBar, /const trailing = action \?\? \(more \? \(/, 'TitleBar 右侧必须是「action 或 more」的互斥选择')
const { TitleBar } = await import('../src/components/TitleBar')
const withMeta = renderToStaticMarkup(createElement(TitleBar, { title: '标题', meta: '共 3 篇' }))
assert.match(withMeta, /<p class="titlebar-meta">共 3 篇<\/p>/, 'TitleBar 的 meta API 仍须可用（非页面必填）')

/* 高度与字号：全 App 只有一处定义 */

const editorialCss = read('src/styles/editorial-system.css')
const readerSurfaceCss = read('src/styles/reader/surface.css')

assert.match(editorialCss, /\.titlebar \{[^}]*padding:\s*0;/, '.titlebar 不得再写上下 padding，高度由行高 48px 决定')
const titlebarRow = /\.titlebar-row \{[^}]*min-height:\s*(\d+)px/.exec(editorialCss)
assert.ok(titlebarRow, '.titlebar-row 必须给出唯一的行高')
assert.equal(Number(titlebarRow![1]), 48, `标题栏总高必须是 48px（当前 ${titlebarRow![1]}）`)
assert.match(editorialCss, /\.titlebar-row \{[^}]*padding-inline:\s*var\(--sp-1\)/, '标题栏两侧距边必须 4px')
assert.match(editorialCss, /\.titlebar-main \{[^}]*padding-inline-start:\s*var\(--sp-3\)/, '无返回时标题必须距左 16px')
assert.match(editorialCss, /\.titlebar-back \+ \.titlebar-main \{[^}]*padding-inline-start:\s*0/, '有返回时标题必须从 52px 起')
assert.match(editorialCss, /\.titlebar-title \{[^}]*font-family:\s*var\(--font-body\)/, '标题必须使用界面无衬线字体')
assert.match(editorialCss, /\.titlebar-title \{[^}]*font-size:\s*20\.0px/, '标题字号必须 20px')
assert.match(editorialCss, /\.titlebar-title \{[^}]*font-weight:\s*600/, '标题字重必须 600')
assert.match(editorialCss, /\.titlebar-title \{[^}]*letter-spacing:\s*0/, '标题不得再有字距特例')
assert.doesNotMatch(readerSurfaceCss, /\.titlebar-title[^{]*\{[^}]*font-size:/, '阅读页不得重写标题栏字号')

for (const selector of ['.titlebar-back-button', '.titlebar-more-trigger']) {
  const block = new RegExp(`${selector.replace('.', '\\.')} \\{[^}]*\\}`).exec(editorialCss)
  assert.ok(block, `${selector} 必须在 editorial-system.css 定义`)
  assert.match(block![0], /width:\s*44px/, `${selector} 命中区宽度必须是 44px`)
  assert.match(block![0], /height:\s*44px/, `${selector} 命中区高度必须是 44px`)
}
assert.doesNotMatch(editorialCss, /\.titlebar-more-trigger \{[^}]*margin-block:\s*-2px/, '48px 行不再需要负外边距压缩')

/* 三点菜单：宽度上限 = 六个字，不得回退成 200px 宽的大卡。 */

const moreMenuRule = /\.titlebar-more-menu \{[^}]*\}/.exec(editorialCss)
assert.ok(moreMenuRule, '.titlebar-more-menu 必须在 editorial-system.css 定义')
assert.match(moreMenuRule![0], /width:\s*max-content/, '三点菜单必须按内容收窄')
assert.match(
  moreMenuRule![0],
  /max-width:\s*calc\(6em \+ var\(--sp-3\) \* 2 \+ var\(--sp-1\) \* 2\)/,
  '三点菜单最宽只能容纳六个字（6em 文本 + 按钮与菜单左右内边距）',
)
assert.doesNotMatch(moreMenuRule![0], /min-width:\s*200px/, '三点菜单不得再固定 200px 起')
assert.match(
  editorialCss,
  /\.titlebar-more-menu button\[role='menuitemradio'\]/,
  '译文三连必须单独去掉左右内边距，否则六字宽里排不下',
)

/* 反向锁：不得保留旧标题版式（22px / 650 / -0.024em） */

function declaredRules(source: string): { selector: string; body: string }[] {
  const rules: { selector: string; body: string }[] = []
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '')
  for (const match of code.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    rules.push({ selector: compact(match[1]), body: match[2] })
  }
  return rules
}

const TITLE_HOST_CSS = [
  'src/styles/editorial-system.css',
  'src/styles/editorial-magazine.css',
  'src/styles/settings-paper.css',
  'src/styles/reader/surface.css',
  'src/styles/history-editorial.css',
  'src/styles/source-watch.css',
] as const

/**
 * 是不是「第二份标题栏大字」：22px 单独出现即为旧档位；
 * -0.024em 只有与 ≥20px 的字号同现（或不改字号、继承到标题上）才算。
 * 列表条目标题在 16px 上用 -.024em 是正文级微调，与标题栏无关。
 */
function isLegacyTitleTypeRule(body: string): boolean {
  const size = /font-size:\s*([0-9.]+)px/.exec(body)
  const pixels = size ? Number.parseFloat(size[1]) : Number.NaN
  if (pixels === 22) return true
  const tracking = /-0?\.?0*24em/.test(body)
  if (!tracking) return false
  return Number.isNaN(pixels) || pixels >= 20
}

for (const path of TITLE_HOST_CSS) {
  for (const rule of declaredRules(read(path))) {
    if (rule.selector.includes('.titlebar-title')) continue
    assert.ok(
      !isLegacyTitleTypeRule(rule.body),
      `${path} 的 \`${rule.selector}\` 仍在复制旧标题版式（22px / 650 / -0.024em）：全 App 标题版式只由 .titlebar-title 的 20px 负责`,
    )
  }
}

for (const path of TITLE_HOST_CSS) {
  for (const rule of declaredRules(read(path))) {
    if (!rule.selector.includes('.paper-settings-shell-title')) continue
    assert.doesNotMatch(
      rule.body,
      /(font-size|font-weight|letter-spacing|line-height|font-family)\s*:/,
      `${path} 的 \`${rule.selector}\` 只能当选择器钩子，不得再声明标题排版`,
    )
  }
}

const settingsShell = read('src/components/SettingsShell.tsx')
assert.match(settingsShell, /<TitleBar\b/, 'SettingsShell 必须复用共享 TitleBar')
assert.doesNotMatch(settingsShell, /<h1/, 'SettingsShell 不得再自带第二套大字标题')
assert.match(settingsShell, /const inlineMeta = meta \?\? count \?\? caption/, 'caption / count 必须归一到同一处同行小字')
assert.doesNotMatch(settingsShell, /paper-settings-shell-caption/, 'SettingsShell 不得再渲染标题下方的副文案容器')

// 速闻频道轨与标题栏同档：20px，不回到 15/16px 私有覆盖
assert.doesNotMatch(railSource, /text-body/, '频道轨标签不得取 text-body，须与标题栏同档')
assert.match(railSource, /text-title/, '频道轨标签字号必须是共享档位 text-title')

console.log(
  `title bar standard: ${renderedPages.length} rendered pages + 速闻/我的 源码契约 + 48px/20px 唯一来源 OK`,
)
