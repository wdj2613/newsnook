import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { parseHTML } from 'linkedom'
import type { ReadingHistoryEntry } from '../src/features/readingHistory/store'
import type { Article } from '../src/lib/types'

;(globalThis as typeof globalThis & { React: typeof React }).React = React
const { HistoryScreen } = await import('../src/screens/settings/HistoryScreen')

const at = Date.now()
const article: Article = {
  id: 'article-01', title: '从工程实践到长标题截断测试：储能系统与能源网络架构的思考',
  summary: '测试摘要，验证在窄屏中可以自然换行并不会被右侧图片和按钮过度挤压。',
  publishedAt: at, hasRealDate: true, sourceId: 'feed-1', sourceName: '新能源观察',
  sourceLabel: '新能源观察', sourceGroup: 'custom', originUrl: 'https://example.com/post',
}
const history: ReadingHistoryEntry[] = [
  { key: 'a', kind: 'article', origin: 'feed', article, title: article.title, sourceLabel: '新能源观察',
    excerpt: article.summary, readAt: at, firstReadAt: at, visits: 3, image: 'https://example.com/cover.png' },
  { key: 'd', kind: 'article', origin: 'cms', article, title: 'CMS 长文章',
    sourceLabel: '某站专栏', readAt: at - 3000, firstReadAt: at - 3000, visits: 1 },
]
const noop = () => {}
const html = renderToStaticMarkup(<HistoryScreen history={history} onOpen={noop} onBack={noop}
  onRemove={noop} onClear={noop} onBatchRemove={noop} onRestore={noop} />)
const { document } = parseHTML(html)
const shell = document.querySelector('.history-archive-shell')
assert.ok(shell, '必须在设置外壳上隔离最近阅读整页样式')
const toolbar = document.querySelector('.history-archive-toolbar')
const scroller = document.querySelector('.paper-settings-shell-scroll')
assert.ok(toolbar && scroller, '必须存在固定检索工具栏和单独滚动的阅读列表')
assert.equal(toolbar.closest('.paper-settings-shell-toolbar')?.nextElementSibling, scroller, '工具栏应当位于滚动列表之前')
assert.ok(!scroller.contains(toolbar), '搜索筛选区不能随文章滚动消失')
// 标题栏收敛：大字「阅读历史」+ 同行小字「共 2 篇」，两者同属 .titlebar-main，
// 保证同一条基线；旧版「标题下再跟一行副文案」的 .paper-settings-shell-caption 位置不再使用。
const titleNode = document.querySelector('.titlebar-title')
assert.equal(titleNode?.textContent, '阅读历史', '大字标题只有「阅读历史」，不拼计数')
const metaNode = document.querySelector('.titlebar-meta')
assert.ok(metaNode, '同行小字必须是共享 .titlebar-meta')
assert.equal(metaNode!.parentElement?.classList.contains('titlebar-main'), true,
  '同行小字与大字同在 .titlebar-main 内')
assert.ok(metaNode!.querySelector('.history-archive-head-count')?.textContent?.includes('2'),
  '篇数应与标题位于同一行')
assert.equal(metaNode!.closest('.titlebar-row'), titleNode!.closest('.titlebar-row'),
  '大字与篇数必须在同一个 .titlebar-row 里')
assert.equal(document.querySelector('.paper-settings-shell-caption'), null, '去掉旧版标题下解释性副文案')
assert.ok(document.querySelector('button[aria-label="更多操作"]'), '清空入口收起到顶部更多菜单')
assert.ok(document.querySelector('.titlebar-more-trigger'), '三点菜单由共享 TitleBar 渲染')
assert.equal(document.querySelector('.history-archive-header-more'), null,
  '页面不再自建私有更多按钮')
// 标题栏右侧恰一个元素（三点菜单）；「选择」等入口移到内容区工具条。
const titleRow = titleNode!.closest('.titlebar-row')!
assert.equal(titleRow.querySelector('.titlebar-trailing')?.children.length, 1,
  '标题栏右侧只允许一个元素')
assert.equal(titleRow.querySelector('.history-archive-manage'), null, '「选择」不再位于标题栏')
assert.ok(document.querySelector('.history-archive-toolbar .history-archive-manage'),
  '「选择」入口移到了内容区工具条')
assert.ok(document.querySelector('.history-archive-search'), '搜索使用示意稿的全宽布局')
assert.equal(document.querySelectorAll('.history-archive-filter').length, 3)
assert.equal(document.querySelectorAll('.history-archive-entry').length, 2)
assert.equal(document.querySelectorAll('.history-entry-more').length, 2, '每条记录应有独立更多操作')
assert.equal(document.querySelectorAll('.history-entry-source-sign').length, 2, '来源显示紧凑单字图标')
assert.equal(document.querySelectorAll('.history-archive-entry > button[aria-label^="打开"]').length, 2)
assert.equal(document.querySelectorAll('.history-editorial-summary').length, 0, '不得保留旧版统计栏')
for (const button of document.querySelectorAll('button')) {
  assert.equal(button.querySelector('button'), null, '不能在按钮内部嵌套按钮')
}
for (const label of ['阅读历史', '选择', '资讯 / RSS', '专栏 / CMS', '最近浏览', '重温 3 次']) {
  assert.ok(shell.textContent?.includes(label), `业务 UI 丢失：${label}`)
}
const styles = readFileSync('src/styles/history-editorial.css', 'utf8')
assert.doesNotMatch(styles, /#[a-f0-9]{3,8}\b/i, '最近阅读不能写死十六进制调色板')
assert.doesNotMatch(styles, /\b(?:rgb|rgba|hsl|hsla)\(\s*\d/i, '最近阅读颜色不能脱离主题 token')
// 最近阅读不再自己挑底色，而是引用语义层；语义层再指向 --tone-*。
// 这样「和别的页面同色」由体系保证，不靠这里逐条覆盖 --paper-* / --color-*。
assert.match(styles, /--history-bg:\s*var\(--surface-canvas\)/, '背景必须取全局画布色')
assert.match(styles, /--history-accent:\s*var\(--accent\)/, '强调色应随主题方案变化')
assert.match(styles, /--history-rule:\s*var\(--rule\)/, '分隔线应随主题方案变化')
assert.match(styles, /--history-strong-rule:\s*var\(--rule-strong\)/, '强分隔线应随主题方案变化')
assert.match(styles, /--history-accent-on:\s*var\(--accent-on\)/, '主按钮对比文字应使用当前主题底色')
assert.match(styles, /--history-glass:\s*var\(--surface-canvas\)/, '悬浮底栏必须与画布同色')
// 旧实现靠更高优先级把 --paper-* / --color-* 抢回旧值，现在不允许再出现二次覆盖
assert.doesNotMatch(styles, /--paper-bg:\s*var\(--tone-ink\)/, '不得再覆盖设置外壳的纸色变量')
assert.doesNotMatch(styles, /--color-ink:\s*var\(--tone-ink\)/, '不得再覆盖 Tailwind 颜色别名')
assert.match(styles, /:root\[data-theme\]\[data-scheme\] \.paper-settings-shell\.history-archive-shell/, '覆盖应高于设置页对 ink 方案的特别样式')
assert.doesNotMatch(styles, /data-scheme=['"](?:ink|celadon|pearl)['"]/, '最近阅读不允许定义与特定主题绑定的特例配色')
console.log('reading-history UI: editorial layout and semantic theme tokens OK')
