/**
 * 全 App 标题栏唯一规范（docs/design-system.md「标题栏」）。
 *
 * 契约：每个页面的标题栏只能是
 *   返回（有则最左）+ 大字标题 + 同行小字（可选）+ 右侧至多一个元素。
 * 同时禁止品牌行、标语与整句解释性副标题重新长回标题栏。
 *
 * 两个断言层次：
 * 1. 静态渲染真实页面，直接检查 DOM 结构（绝大多数二级页与「关于」「更新日志」）；
 * 2. 速闻 / 我的这种带副作用、依赖 App 状态的页面读源码结构断言，
 *    避免数据层变化把标题栏测试变成数据测试。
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
const { DEFAULT_CUSTOM_SCHEME } = await import('../src/lib/customScheme')
const prefs = normalizePreferences(undefined)
const noop = () => {}

/** 每页断言时都要成立的不变量。 */
interface TitleBarFacts {
  /** 大字标题文本（去空白后精确匹配）。 */
  title: string
  /** 是否允许出现右侧元素：true 时最多一个，false 时一个都不能有。 */
  trailingAtMost: number
  /** 同行小字必须存在（页面上确实有状态摘要小字）。 */
  requiresMeta: boolean
}

const read = (path: string) => readFileSync(resolve(path), 'utf8')
const compact = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim()

/**
 * 校验一段真实渲染出来的 HTML 符合标题栏规范，并返回解析好的 document。
 * 断言顺序刻意从「结构」到「内容」，失败信息里写清是哪种违规。
 */
function assertTitleBar(html: string, page: string, facts: TitleBarFacts) {
  const { document } = parseHTML(`<html><body>${html}</body></html>`)

  // 1. 标题栏唯一：整页只有一个 .titlebar，且只有一个 .titlebar-row。
  const bars = document.querySelectorAll('.titlebar')
  assert.equal(bars.length, 1, `${page}：整页只允许一个 .titlebar`)
  const rows = bars[0].querySelectorAll('.titlebar-row')
  assert.equal(rows.length, 1, `${page}：标题栏只允许一个 .titlebar-row`)
  const row = rows[0]

  // 2. 大字与同行小字同属 .titlebar-main —— 这一条保证它们在同一条基线上，
  //    而不是旧版「标题下方再跟一行副文案」。
  const main = row.querySelector('.titlebar-main')
  assert.ok(main, `${page}：缺少 .titlebar-main`)
  const titles = main!.querySelectorAll('h1.titlebar-title')
  assert.equal(titles.length, 1, `${page}：标题行内必须恰好一个大字 h1.titlebar-title`)
  assert.equal(compact(titles[0].textContent), facts.title, `${page}：大字标题文本不符`)
  // 大字必须在 main 的第一个子节点，避免「先小字后大字」这类结构漂移。
  assert.equal(main!.firstElementChild, titles[0], `${page}：大字必须是标题行的第一个子元素`)

  const metas = main!.querySelectorAll('.titlebar-meta')
  assert.ok(metas.length <= 1, `${page}：同行小字最多一个`)
  if (facts.requiresMeta) {
    assert.equal(metas.length, 1, `${page}：必须有同行小字（状态摘要）`)
    assert.ok(compact(metas[0].textContent).length > 0, `${page}：同行小字不能是空串`)
  }
  for (const meta of metas) {
    assert.equal(meta.parentElement, main, `${page}：同行小字必须与大字同属 .titlebar-main（同一行）`)
    assert.equal(meta.previousElementSibling, titles[0],
      `${page}：同行小字必须紧跟大字之后，保证两者落在同一行基线`)
    // 同行小字只能是一行小字，不能塞整句解释性副标题。
    assert.doesNotMatch(compact(meta.textContent), /[。！？]$/,
      `${page}：同行小字不得是整句解释性副标题`)
    assert.ok(compact(meta.textContent).length <= 40,
      `${page}：同行小字过长（${compact(meta.textContent).length} 字），疑似整句副标题回流`)
  }

  // 3. 右侧至多一个元素。
  const trailing = row.querySelectorAll('.titlebar-trailing')
  assert.ok(trailing.length <= 1, `${page}：.titlebar-trailing 最多一个`)
  const trailingCount = trailing[0]?.children.length ?? 0
  assert.ok(trailingCount <= facts.trailingAtMost,
    `${page}：标题栏右侧至多 ${facts.trailingAtMost} 个元素，实际 ${trailingCount} 个`)

  // 4. 返回按钮若存在，必须是最左的第一个区块，并自带 aria-label。
  const back = row.querySelectorAll('.titlebar-back')
  assert.ok(back.length <= 1, `${page}：返回位最多一个`)
  if (back.length) {
    assert.equal(row.firstElementChild, back[0], `${page}：返回必须位于标题栏最左`)
    const backButton = back[0].querySelector('button')
    assert.ok(backButton, `${page}：返回位必须是可点击按钮`)
    assert.ok(backButton!.getAttribute('aria-label'), `${page}：返回按钮必须带 aria-label`)
  }

  // 5. 标题栏内不得出现品牌行、标语或站点副标题。
  for (const banned of ['.paper-settings-brand', '.paper-settings-brand-dot', '.brand-logo']) {
    assert.equal(row.querySelectorAll(banned).length, 0, `${page}：标题栏内不得出现品牌行 ${banned}`)
  }
  const rowText = compact(row.textContent)
  for (const slogan of ['更大的世界，更好的判断', '有所闻X']) {
    assert.ok(!rowText.includes(slogan), `${page}：标题栏内不得出现品牌标语「${slogan}」`)
  }
  // 标题栏里的 button / a 只允许返回与那一个右侧动作，禁止再把功能按钮塞回来。
  const controls = [...row.querySelectorAll('button, a')]
  assert.ok(controls.length <= (back.length ? 1 : 0) + facts.trailingAtMost,
    `${page}：标题栏内控件数量超出「返回 + 至多 ${facts.trailingAtMost} 个右侧元素」`)

  return document
}

/* ------------------------------------------------------------------ */
/* 1. 静态渲染的真实页面                                                */
/* ------------------------------------------------------------------ */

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

/** 这里每一行都是一个真实二级页：{ 页面名, 组件, props, 期望 }。 */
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
    // 未显式给出标题时，用页面名作为大字标题（大多数页面正是如此）。
    facts: { title: facts.title ?? page, requiresMeta: facts.requiresMeta, trailingAtMost: facts.trailingAtMost },
  })
}

// 收藏 / 阅读历史：大字固定，篇数是同行小字，右侧只有三点菜单。
await register('收藏', () => import('../src/screens/settings/FavoritesScreen'), 'FavoritesScreen', {
  favorites: [{ article, addedAt: now, origin: 'feed' }],
  onOpen: noop, onRemove: noop, onBatchRemove: noop, onRestore: noop, onClear: noop, onBack: noop,
}, { requiresMeta: true, trailingAtMost: 1 })

await register('阅读历史', () => import('../src/screens/settings/HistoryScreen'), 'HistoryScreen', {
  history: [{
    key: 'a', kind: 'article', origin: 'feed', article, title: article.title,
    sourceLabel: article.sourceLabel, excerpt: article.summary, readAt: now, firstReadAt: now, visits: 1,
  }],
  onOpen: noop, onBack: noop, onRemove: noop, onClear: noop, onBatchRemove: noop, onRestore: noop,
}, { requiresMeta: true, trailingAtMost: 1 })

await register('稍后读', () => import('../src/screens/settings/LaterScreen'), 'LaterScreen', {
  later: [article], onOpen: noop, onRemoveLater: noop, onBack: noop,
}, { requiresMeta: true, trailingAtMost: 0 })

await register('本地搜索', () => import('../src/screens/settings/LocalSearchScreen'), 'LocalSearchScreen', {
  feedArticles: [], later: [], history: [], readIds: new Set(), laterIds: new Set(),
  onOpen: noop, onBack: noop,
}, { requiresMeta: true, trailingAtMost: 0 })

await register('自定义订阅', () => import('../src/screens/settings/CustomSourcesScreen'), 'CustomSourcesScreen', {
  prefs, onAddCustomSource: noop, onUpdateCustomSource: noop, onDeleteCustomSource: noop,
  onDeleteCustomSources: noop, onMoveCustomSourcesToCategory: noop, onAddCustomSourcesToCategory: noop,
  onSetCustomSourcesPaused: noop, onBatchImport: noop, onBack: noop,
}, { requiresMeta: true, trailingAtMost: 0 })

await register('分组管理', () => import('../src/screens/settings/CategorySettingsScreen'), 'CategorySettingsScreen', {
  prefs, enabledCount: 0, onReorder: noop, onToggleVisible: noop, onEditSources: noop,
  onEditCategory: noop, onNewCategory: noop, onOpenChannels: noop, onResetLayout: noop, onBack: noop,
}, { title: '分类与信源', requiresMeta: true, trailingAtMost: 0 })

await register('分类详情', () => import('../src/screens/settings/CategorySourcesScreen'), 'CategorySourcesScreen', {
  categoryId: 'tech', prefs, onToggleSource: noop, onReset: noop, onBack: noop,
  // 大字是分类自身名字（tech 分类在 registry 里的 label），不是「分类详情」这种页面名。
}, { title: '全部', requiresMeta: true, trailingAtMost: 0 })

await register('阅读字体', () => import('../src/screens/settings/TypographyScreen'), 'TypographyScreen', {
  prefs, onChange: noop, onReset: noop, onBack: noop,
}, { requiresMeta: true, trailingAtMost: 0 })

await register('外观', () => import('../src/screens/settings/AppearanceScreen'), 'AppearanceScreen', {
  theme: 'auto', resolved: 'dark', scheme: 'ink', homeFeedLayout: 'cards',
  onChange: noop, onSchemeChange: noop, onEditCustomScheme: noop,
  onHomeFeedLayoutChange: noop, onBack: noop,
}, { requiresMeta: true, trailingAtMost: 0 })

await register('翻译', () => import('../src/screens/settings/TranslationScreen'), 'TranslationScreen', {
  prefs: prefs.translation, onChange: noop, onBack: noop, onOpenAiSettings: noop,
}, { requiresMeta: true, trailingAtMost: 0 })

await register('朗读', () => import('../src/screens/settings/ReadAloudScreen'), 'ReadAloudScreen', {
  prefs: prefs.readAloud, ai: prefs.translation.ai, onChange: noop, onBack: noop, onOpenAiSettings: noop,
}, { requiresMeta: true, trailingAtMost: 0 })

await register('网络与代理', () => import('../src/screens/settings/ProxyScreen'), 'ProxyScreen', {
  prefs: prefs.proxy, wifiOnlyAutoLoadMedia: false,
  onChange: noop, onWifiOnlyAutoLoadMediaChange: noop, onBack: noop,
}, { requiresMeta: true, trailingAtMost: 0 })

await register('WebDAV 同步', () => import('../src/screens/settings/WebDavSyncScreen'), 'WebDavSyncScreen', {
  onBack: noop,
}, { requiresMeta: false, trailingAtMost: 0 })

await register('划词百科', () => import('../src/screens/settings/WikiSettingsScreen'), 'WikiSettingsScreen', {
  onBack: noop,
}, { requiresMeta: false, trailingAtMost: 0 })

await register('自定义配色', () => import('../src/screens/settings/CustomSchemeScreen'), 'CustomSchemeScreen', {
  customScheme: DEFAULT_CUSTOM_SCHEME, resolved: 'dark', onChange: noop, onBack: noop,
}, { requiresMeta: false, trailingAtMost: 0 })

await register('开源许可', () => import('../src/screens/settings/OpenSourceScreen'), 'OpenSourceScreen', {
  onBack: noop,
}, { requiresMeta: false, trailingAtMost: 0 })

await register('更新日志', () => import('../src/screens/settings/ChangelogScreen'), 'ChangelogScreen', {
  onBack: noop,
}, { requiresMeta: true, trailingAtMost: 0 })

await register('关于', () => import('../src/screens/settings/AboutScreen'), 'AboutScreen', {
  onBack: noop, resolvedTheme: 'dark',
}, { requiresMeta: true, trailingAtMost: 0 })

await register('关注动态', () => import('../src/screens/settings/SourceWatchScreen'), 'SourceWatchScreen', {
  sources: [], onBack: noop, onOpenArticle: noop,
}, { requiresMeta: false, trailingAtMost: 0 })

for (const { page, Component, props, facts } of renderedPages) {
  const document = assertTitleBar(
    renderToStaticMarkup(createElement(Component, props)),
    page,
    facts,
  )
  // 6. 二级页必须有返回：标题栏最左是可点的「返回」。
  const backButton = document.querySelector('.titlebar-back button')
  assert.ok(backButton, `${page}：二级页标题栏必须提供返回按钮`)
}

/* ------------------------------------------------------------------ */
/* 2. 速闻与「我的」：读源码结构断言                                    */
/* ------------------------------------------------------------------ */

// 这两页依赖 App 的运行态数据，渲染成本高且会把标题栏测试变成数据测试，
// 因此改为直接检查「标题栏是怎么搭起来的」这一段源码。
const feedSource = read('src/screens/FeedScreen.tsx')
const meSource = read('src/screens/MeScreen.tsx')

// 速闻：顶栏收敛成两栏 —— ① 分类轨（右侧「⋯」）② 信源筛选条。
// 这一条是本轮「去掉第二栏」的契约：移动端不再有独立的大字标题行，
// 原 TitleBar 那一栏（分组名 + 「N 篇」+ 三点）整段删除，分组身份由选中 tab 表达。
const railAt = feedSource.indexOf('data-tour="category-rail"')
const chipsAt = feedSource.indexOf('<SourceFilterChips')
const refreshAt = feedSource.indexOf('refreshProgress && phase')
assert.ok(railAt > 0, '速闻顶栏第一行必须是分类轨')
assert.ok(railAt < chipsAt && chipsAt < refreshAt,
  '速闻顶栏顺序必须是「分类轨 → 信源筛选条 → 刷新进度」，中间不得再夹一栏标题')

// 移动端第一行（到桌面分支为止）内只有分类轨，没有大字标题。
const desktopAt = feedSource.indexOf('className="hidden lg:block"')
assert.ok(desktopAt > railAt && desktopAt < chipsAt, '桌面标题栏必须夹在分类轨与筛选条之间')
const railBranch = feedSource.slice(railAt, desktopAt)
assert.match(railBranch, /<CategoryRail\b/, '分类轨行必须是共享 CategoryRail')
assert.match(railBranch, /onOpenLocalSearch=\{onOpenLocalSearch\}/,
  '分类轨右侧「⋯」的搜索入口必须由 FeedScreen 传入')
assert.doesNotMatch(railBranch, /<TitleBar\b/,
  '分类轨这一行不得再夹一个 TitleBar（那就是三栏回潮）')
assert.doesNotMatch(railBranch, /displayTitle|篇`/,
  '移动端第一行不得再现大字标题与「N 篇」小字：分组身份由选中 tab 表达')

// 共享 TitleBar 在速闻只剩两种合法形态，都不是「速闻页的第二栏」：
// 桌面（lg+）分类交给侧栏后由标题栏承担「分组名 + 篇数 + 搜索」，以及无分类轨的单源聚焦页。
assert.equal((feedSource.match(/<TitleBar\b/g) ?? []).length, 2,
  '速闻只允许两处共享 TitleBar：桌面分支与单源聚焦分支')
assert.match(feedSource, /className="hidden lg:block"/, '桌面标题栏必须显式只在 lg+ 出现')
assert.match(feedSource, /className="lg:hidden"\s+data-tour="category-rail"/,
  '移动端分类轨必须与原桌面标题栏互斥（lg:hidden / hidden lg:block）')

// 取 <TitleBar 到自闭合 " />" 之间的整段；内部的 back={...} 里也有 ">"，
// 所以按行首缩进 + "/>" 收尾定位，避免切到返回按钮中途。
const feedTitleBarStart = feedSource.indexOf('<TitleBar')
const feedTitleBarEnd = feedSource.indexOf('\n        />', feedTitleBarStart)
assert.ok(feedTitleBarEnd > feedTitleBarStart, '速闻 TitleBar 必须是自闭合标签')
const feedTitleBar = feedSource.slice(feedTitleBarStart, feedTitleBarEnd)
assert.match(feedTitleBar, /title=\{displayTitle\}/, '桌面标题栏大字必须是当前分组名')
assert.match(feedTitleBar, /meta=\{`\$\{articles\.length\} 篇`\}/, '桌面标题栏同行小字必须是「N 篇」')
assert.match(feedTitleBar, /more=\{/, '桌面标题栏右侧只放三点菜单')
assert.doesNotMatch(feedTitleBar, /^\s*action=/m, '桌面标题栏不得再放第二个右侧元素')
assert.doesNotMatch(feedTitleBar, /\bcaption=/, '桌面标题栏不得再有下行副标题')

// 三点菜单只有一项，文案恰为「搜索」：与设置页标题栏同一个 .titlebar-more-menu，
// 所以是右上角锚定的二级菜单，不是居中对话框、也不是底部 sheet。
const railSource = read('src/components/CategoryRail.tsx')
assert.match(railSource, /className="titlebar-more flex-none"/,
  '分类轨三点按钮必须复用共享 .titlebar-more 结构')
assert.match(railSource, /aria-label="更多操作"/, '三点按钮必须有 aria-label「更多操作」')
assert.match(railSource, /aria-haspopup="menu"/, '三点按钮必须声明 aria-haspopup="menu"')
assert.match(railSource, /aria-expanded=\{moreOpen\}/, '三点按钮必须暴露 aria-expanded')
assert.match(railSource, /className="titlebar-more-menu"/,
  '菜单必须复用共享 .titlebar-more-menu 卡片（与设置页同一套形态）')
assert.doesNotMatch(railSource, /justify-end|rounded-t-\[|inset-0/,
  '速闻三点菜单不得退回底部 sheet 或全屏浮层')
const railMenuStart = railSource.indexOf('className="titlebar-more-menu"')
const railMenu = railSource.slice(railMenuStart, railSource.indexOf('</div>', railMenuStart))
assert.equal((railMenu.match(/role="menuitem"/g) ?? []).length, 1, '速闻三点菜单只能有一项')
assert.match(railMenu, />\s*搜索\s*</, '三点菜单文案必须是「搜索」两字')
assert.match(railMenu, /onClick=\{onOpenLocalSearch\}/, '点「搜索」必须走 onOpenLocalSearch（本地离线搜索）')

// 未读数：信源芯片小字的语义是「还有多少没看」，0 时整块不渲染。
const chipsSource = read('src/components/SourceFilterChips.tsx')
assert.match(chipsSource, /const hasUnread = typeof count === 'number' && count > 0/,
  '信源芯片小字必须按「未读 > 0」才渲染')
assert.match(chipsSource, /unreadTotal/, '「全部」胶囊必须有未读合计')
assert.doesNotMatch(chipsSource, /sources\.length \?\?/,
  '「全部」胶囊不得再显示信源个数冒充未读')

// 速闻顶栏不得再出现品牌行、标语或布局切换器（入口已移到 设置 → 外观）。
for (const banned of ['BrandLogo', 'FeedLayoutSwitcher', '更大的世界，更好的判断']) {
  assert.ok(!feedSource.includes(banned),
    `速闻页不得再渲染 ${banned}（品牌行与标语已移除，布局入口在设置里）`)
}

// 「我的」：只有一个大字「设置」，复用共享 .titlebar-title 字级，不写第二套取值。
assert.match(meSource, /<h1 className="titlebar-title">设置<\/h1>/,
  '「我的」的大字标题只能是「设置」，且复用共享 .titlebar-title')
assert.doesNotMatch(meSource, /paper-settings-brand/, '「我的」页不得再有品牌行')
assert.doesNotMatch(meSource, /更大的世界，更好的判断/, '「我的」页不得再有标语')
assert.doesNotMatch(meSource, /已读 \$\{readCount\} 篇|已读 \{readCount\} 篇/,
  '「我的」页不得再有「已读 N 篇」统计行')
// 标题行内不得再挂第二个元素（返回按钮之外）。
const meHeader = meSource.slice(meSource.indexOf('<header className="flex-none'), meSource.indexOf('</header>', meSource.indexOf('<header className="flex-none')))
assert.ok(meHeader.length > 0, '「我的」页必须保留标题栏 header')
assert.match(meHeader, /titlebar-back-button/, '返回阅读按钮必须复用共享 .titlebar-back-button')
assert.equal((meHeader.match(/<button/g) ?? []).length, 1, '「我的」标题行只允许返回一个按钮')

/* ------------------------------------------------------------------ */
/* 3. 共享组件的唯一性：不得再出现第二套标题栏实现                      */
/* ------------------------------------------------------------------ */

const titleBar = read('src/components/TitleBar.tsx')
// 结构在共享组件里只写一遍：header.titlebar > .titlebar-row > 返回 + main + trailing。
for (const token of ['className={`titlebar', 'titlebar-row', 'titlebar-main', 'titlebar-title', 'titlebar-meta', 'titlebar-trailing', 'titlebar-more-trigger']) {
  assert.ok(titleBar.includes(token), `TitleBar 必须定义 ${token}`)
}
assert.equal((titleBar.match(/<h1/g) ?? []).length, 1, 'TitleBar 只渲染一个大字标题')
assert.equal((titleBar.match(/titlebar-meta/g) ?? []).length, 1, 'TitleBar 只渲染一个同行小字')
// action 与 more 互斥：两者同时给出时以 action 为准。
assert.match(titleBar, /const trailing = action \?\? \(more \? \(/, 'TitleBar 右侧必须是「action 或 more」的互斥选择')

/* ------------------------------------------------------------------ */
/* 4. 高度与字号：全 App 只有一处定义                                   */
/* ------------------------------------------------------------------ */

const editorialCss = read('src/styles/editorial-system.css')
const readerSurfaceCss = read('src/styles/reader/surface.css')

// 高度口径：8 + 40 + 9 = 57px，且只在 editorial-system.css 定义一次。
// 具体数字不在这里写死——下面统一从这份样式里解析出来再求和，
// 免得「组件改了、测试里的字面量没改」或反过来。
const titlebarPadding = /\.titlebar \{[^}]*padding:\s*(\d+)px 0 (\d+)px/.exec(editorialCss)
assert.ok(titlebarPadding, '.titlebar 必须用 `padding: 上 0 下` 的写法给出唯一高度来源')
const titlebarRow = /\.titlebar-row \{[^}]*min-height:\s*(\d+)px/.exec(editorialCss)
assert.ok(titlebarRow, '.titlebar-row 必须给出唯一的行高')
const [, padTop, padBottom] = titlebarPadding!
const rowHeight = titlebarRow![1]
assert.equal(
  Number(padTop) + Number(padBottom) + Number(rowHeight),
  57,
  `标题栏总高必须仍是 57px（当前 ${padTop}+${rowHeight}+${padBottom}）`,
)
for (const [name, source] of [['阅读页', readerSurfaceCss]] as const) {
  assert.doesNotMatch(source, /padding-top:\s*\d+px !important/,
    `${name}不得再写私有的标题栏 padding-top`)
  assert.doesNotMatch(source, /padding-bottom:\s*\d+px !important/,
    `${name}不得再写私有的标题栏 padding-bottom`)
}
assert.doesNotMatch(editorialCss, /\.editorial-reader-toolbar \{[^}]*padding/,
  '阅读工具条不得私有 padding，高度只跟 .titlebar 一处')

// 触控区仍是 44×44：压缩视觉高度只用负外边距，不缩命中区。
for (const selector of ['.titlebar-back-button', '.titlebar-more-trigger']) {
  const block = new RegExp(`${selector.replace('.', '\\.')} \\{[^}]*\\}`).exec(editorialCss)
  assert.ok(block, `${selector} 必须在 editorial-system.css 定义`)
  assert.match(block![0], /width: 44px/, `${selector} 命中区宽度必须是 44px`)
  assert.match(block![0], /height: 44px/, `${selector} 命中区高度必须是 44px`)
}
assert.match(editorialCss, /\.titlebar-more-trigger \{[^}]*margin-block: -2px/,
  '44×44 与 40px 行的 4px 差必须用负外边距吸收，不得缩触控区')

// 分类轨字号只来自共享档位：不得再有 15.0px 私有覆盖，标签取 text-title。
assert.doesNotMatch(
  editorialCss,
  /html \.editorial-category-rail[^{]*\{[^}]*font-size:/,
  '分类轨不得再有私有字号，字号只来自共享档位',
)
assert.doesNotMatch(railSource, /text-body/, '分类轨标签不得再取 text-body，须与标题栏同为 text-title')
assert.match(railSource, /font-display text-title/, '分类轨标签字号必须是共享档位 text-title')

/* ---- 4b. 反向锁：除 .titlebar-title 外不许再有第二份「大字标题」取值 ---- */

/*
 * 上面几条只保证 .titlebar-title 本身还是 22px。历史教训是相反方向：
 * 一条页面私有的 `.xxx-title { font-size: 22px }` 留在样式里，谁把
 * .titlebar-title 从 22px 改小，test:title-bar 依然全绿——因为测试只读了
 * 「唯一来源」，没读「别处不许再写一份」。这里把第二份声明钉死。
 *
 * 判定单位是「一条 CSS 规则（选择器块）」，不是逐行 grep：
 *   - 卡片标题、弹窗标题这类**正文级/卡片级**标题不在管辖范围（它们不是标题栏）；
 *   - 只拦「标题栏大字」那组取值：22.0px 或 -0.024em。
 */
function declaredRules(source: string): { selector: string; body: string }[] {
  const rules: { selector: string; body: string }[] = []
  // 去掉注释再扫，避免注释里写的「22px/650/-0.024em」被当成声明。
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
  'src/styles/buer.css',
  'src/styles/themes-extended.css',
] as const

/**
 * 允许保留 22px / -0.024em 的例外：都不是「标题栏大字」。
 */
const TITLE_SIZE_EXEMPT = [
  // 分类轨与卡片标题走共享 text-title 档位，那是字号令牌本身，不是标题栏复制品。
  '.editorial-card-title',
  '.editorial-desktop-card-grid',
  // 关注动态页自己的页内大标题与数字，不是标题栏。
  '.sw-',
]
const isExemptRule = (selector: string) =>
  TITLE_SIZE_EXEMPT.some((exempt) => selector.includes(exempt))

/**
 * 是不是「第二份标题栏大字」。
 *
 * 判定按整条规则，不按关键字：`22px` 单独出现即为标题栏档位；`-0.024em` 只有
 * 与该档位的字号同现时才算（列表条目标题在 16px 上用了 -.024em，那是正文级
 * 排版微调，与标题栏无关）。
 */
function isTitleTypeRule(body: string): boolean {
  const size = /font-size:\s*([0-9.]+)px/.exec(body)
  const pixels = size ? Number.parseFloat(size[1]) : Number.NaN
  if (pixels === 22) return true
  const tracking = /letter-spacing:\s*-?0?\.?0*24em|letter-spacing:\s*-\.024em/.test(body)
  // 字距与标题档字号同现，或只改字距不改字号（继承到标题上）且不是更小的正文档位。
  if (!tracking) return false
  return Number.isNaN(pixels) || pixels >= 20
}

for (const path of TITLE_HOST_CSS) {
  const source = read(path)
  for (const rule of declaredRules(source)) {
    if (rule.selector.includes('.titlebar-title')) continue
    if (isExemptRule(rule.selector)) continue
    assert.ok(
      !isTitleTypeRule(rule.body),
      `${path} 的 \`${rule.selector}\` 不得再写一份标题栏大字（22px / -0.024em）：全 App 标题版式只由 .titlebar-title 一处负责`,
    )
  }
}

// `.paper-settings-shell-title` 只是 favorites-ui.test.tsx 的选择器钩子，
// 标题版式全部继承 .titlebar-title——它自己一条声明都不能有。
for (const path of TITLE_HOST_CSS) {
  const source = read(path)
  for (const rule of declaredRules(source)) {
    if (!rule.selector.includes('.paper-settings-shell-title')) continue
    assert.doesNotMatch(
      rule.body,
      /(font-size|font-weight|letter-spacing|line-height|font-family)\s*:/,
      `${path} 的 \`${rule.selector}\` 只能当选择器钩子，不得再声明标题排版`,
    )
  }
}

// 设置域第二套外壳标题（.paper-settings-header h1）已经没有任何页面挂载。
// settings-paper.css 里那份 font-size 已删除；主题方案若还留着 .paper-settings-header
// 的规则，只许调字重/字距，绝不许再把字号写回来——否则又会变成「现成的第二份标题」。
for (const path of TITLE_HOST_CSS) {
  for (const rule of declaredRules(read(path))) {
    if (!/\.paper-settings-header h1\s*(?:,|$)/.test(rule.selector)) continue
    assert.doesNotMatch(
      rule.body,
      /font-size\s*:/,
      `${path} 的 \`${rule.selector}\` 不得再给已无页面挂载的容器写标题字号`,
    )
  }
}

// 阅读页与「我的」的关键数字仍必须来自共享来源，不得自创第二套。
assert.doesNotMatch(readerSurfaceCss, /\.titlebar-title[^{]*\{[^}]*font-size:/,
  '阅读页不得重写标题栏字号')

// 「我的」不走 TitleBar 组件（列表自带网格列宽），高度必须与 .titlebar 同值。
// 断言不再写死 8 / 9 / 40：先从 editorial-system.css 读出唯一那份高度来源，
// 再要求 MeScreen 的字面量与它逐项对齐。这样改 .titlebar 的内边距而忘改「我的」
// 会被测试直接抓住，而不是两边各留一份数字、谁也不知道该跟谁。
// Tailwind 刻度：pt-2 = 8px、min-h-10 = 40px（基准 16px）；9px 没有刻度，只能写字面量。
const TWENTY_FOURTHS = { 4: '1', 8: '2', 12: '3', 16: '4', 20: '5', 24: '6', 28: '7', 32: '8', 40: '10', 44: '11' } as const
const expectedPt = TWENTY_FOURTHS[Number(padTop) as keyof typeof TWENTY_FOURTHS]
assert.ok(expectedPt, `${padTop}px 没有对应的 pt-* 刻度，标题栏上留白只能用刻度值`)
assert.match(
  meSource,
  new RegExp(`<header className="flex-none pt-${expectedPt} pb-\\[${padBottom}px\\]">`),
  `「我的」标题栏上下留白必须是 pt-${expectedPt} / pb-[${padBottom}px]，与 .titlebar 的 ${padTop}/${padBottom} 对齐`,
)
assert.match(
  meSource,
  new RegExp(`paper-settings-container flex min-h-${TWENTY_FOURTHS[Number(rowHeight) as keyof typeof TWENTY_FOURTHS]} items-center`),
  `「我的」标题行必须自己撑到 ${rowHeight}px，与 .titlebar-row 的 min-height 对齐`,
)
// 反向：三个字面量任意一个消失（例如有人把高度搬去 padding），断言必须失败。
assert.doesNotMatch(meSource, /\bpy-[0-9]/, '「我的」标题栏不得改用对称 py：上下留白不同值')

const settingsShell = read('src/components/SettingsShell.tsx')
assert.match(settingsShell, /<TitleBar\b/, 'SettingsShell 必须复用共享 TitleBar')
assert.doesNotMatch(settingsShell, /<h1/, 'SettingsShell 不得再自带第二套大字标题')
// caption 只是 meta 的旧写法别名，最终仍落在同一行小字里。
assert.match(settingsShell, /const inlineMeta = meta \?\? count \?\? caption/,
  'caption / count 必须归一到同一处同行小字')

// 设置域不得再自建「标题下副文案」容器。
assert.doesNotMatch(settingsShell, /paper-settings-shell-caption/,
  'SettingsShell 不得再渲染标题下方的 .paper-settings-shell-caption')

console.log(
  `title bar standard: ${renderedPages.length} rendered pages + 速闻/我的 源码契约 + 共享组件唯一性 OK`,
)
