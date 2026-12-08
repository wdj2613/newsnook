import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { settingsBackRoute, type SettingsRoute } from '../src/lib/settingsNavigation'

for (const returnTo of ['me', undefined] as const) {
  for (const name of ['category-sources', 'category-edit', 'channels'] as const) {
    const child: SettingsRoute = { name, categoryId: 'tech-media', returnTo }
    const category = settingsBackRoute(child)
    assert.deepEqual(category, { name: 'categories', returnTo }, `${name} must preserve the category page's origin`)
    assert.deepEqual(settingsBackRoute(category!), null,
      'returning from a child must not add, skip or change the next parent')
  }
}
for (const [route, parent] of [
  [{ name: 'categories', returnTo: 'me' }, null],
  [{ name: 'categories' }, null],
  [{ name: 'favorites' }, null],
  [{ name: 'later' }, null],
  [{ name: 'history' }, null],
  [{ name: 'changelog' }, { name: 'about' }],
  [{ name: 'licenses' }, { name: 'about' }],
  [{ name: 'feed-store', returnTo: 'custom-sources' }, { name: 'custom-sources' }],
  [{ name: 'feed-store' }, null],
  [{ name: 'translation-provider' }, { name: 'translation-wiki' }],
  [{ name: 'ai-editor', providerId: 'p1' }, { name: 'ai' }],
  [{ name: 'ai-editor', feature: 'translation' }, { name: 'ai' }],
  [{ name: 'ai-editor', providerId: 'p1', returnTo: 'read-aloud' }, { name: 'ai', returnTo: 'read-aloud' }],
  [{ name: 'ai-editor', feature: 'speedRead', returnTo: 'translation' }, { name: 'ai', returnTo: 'translation' }],
  [{ name: 'ai', returnTo: 'read-aloud' }, { name: 'read-aloud' }],
  [{ name: 'ai', returnTo: 'translation' }, { name: 'translation-wiki' }],
  [{ name: 'ai', returnTo: 'me' }, null],
  [{ name: 'proxy-domains' }, { name: 'proxy' }],
  [{ name: 'webdav-sync' }, { name: 'data-sync' }],
  [{ name: 'webdav-server' }, { name: 'data-sync' }],
  [{ name: 'webdav-scope' }, { name: 'webdav-sync' }],
  [{ name: 'offline-cache' }, { name: 'data-sync' }],
  [{ name: 'data-sync' }, null],
  [{ name: 'reading-settings' }, null],
  [{ name: 'reading-appearance' }, null],
  [{ name: 'translation-wiki' }, null],
  [{ name: 'read-aloud' }, null],
  [{ name: 'ai' }, null],
  [{ name: 'proxy' }, null],
  [{ name: 'about' }, null],
] as const) {
  assert.deepEqual(settingsBackRoute(route), parent)
}

// Verify the real App uses the tested rules for buttons and Android back, and
// carries the origin through every category child entry and source inspection.
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
const hardwareBack = app.slice(app.indexOf("CapacitorApp.addListener('backButton'"), app.indexOf('void CapacitorApp.minimizeApp()'))
assert.match(hardwareBack, /setSettingsRoute\(settingsBackRoute\(settingsRoute\)\)/)
const categorySection = app.slice(app.indexOf('<CategorySettingsScreen'), app.indexOf('const renderTab'))
assert.match(categorySection, /onBack=\{\(\) => setSettingsRoute\(settingsBackRoute\(settingsRoute\)\)\}/)
for (const entry of ['onEditSources', 'onEditCategory', 'onNewCategory', 'onOpenChannels']) {
  assert.match(categorySection, new RegExp(`${entry}=\\{[^\\n]*returnTo: 'me'`))
}
assert.match(app, /onInspect=\{\(id\) => openSourceFeed\(id, settingsRoute\)\}/)

// AI 服务返回栈：三处入口携带 returnTo，返回走 settingsBackRoute 回到父页。
assert.match(app, /onOpenAi=\{\(\) => setSettingsRoute\(\{ name: 'ai', returnTo: 'translation' \}\)\}/,
  '翻译与百科的 AI 入口必须带 returnTo: translation')
assert.match(app, /onOpenAiSettings=\{\(\) => setSettingsRoute\(\{ name: 'ai', returnTo: 'read-aloud' \}\)\}/,
  '朗读的 AI 入口必须带 returnTo: read-aloud')
assert.match(app, /onOpenAi=\{\(\) => setSettingsRoute\(\{ name: 'ai', returnTo: 'me' \}\)\}/,
  '「我的」的 AI 入口必须带 returnTo: me')
const aiBlock = app.slice(app.indexOf("settingsRoute.name === 'ai'"), app.indexOf("settingsRoute.name === 'ai-editor'"))
assert.match(aiBlock, /onOpenEditor=\{\(route\) => setSettingsRoute\(\{ name: 'ai-editor', \.\.\.route, returnTo: settingsRoute\.returnTo \}\)\}/,
  'AI 提供商子页必须继承 AI 的 returnTo')
assert.match(aiBlock, /onBack=\{\(\) => setSettingsRoute\(settingsBackRoute\(settingsRoute\)\)\}/,
  'AI 返回必须走 settingsBackRoute，不得无条件退出设置栈')

// 阅读器 → 翻译与百科 → AI：AI 返回翻译与百科，翻译与百科再返回阅读页。
assert.deepEqual(settingsBackRoute({ name: 'ai', returnTo: 'translation' }), { name: 'translation-wiki' })
const translationBlock = app.slice(app.indexOf("settingsRoute.name === 'translation-wiki'"), app.indexOf("settingsRoute.name === 'translation-provider'"))
assert.match(translationBlock, /if \(readerReturnArticle\) \{\s*restoreReaderFromSettings\(\)/,
  '从阅读页进入翻译与百科时，返回必须恢复阅读页而不是落到「我的」')
const backButtonBlock = app.slice(app.indexOf("CapacitorApp.addListener('backButton'"), app.indexOf('void CapacitorApp.minimizeApp()'))
assert.match(backButtonBlock, /readerReturnArticle && settingsRoute\.name === 'translation-wiki'[\s\S]{0,120}restoreReaderFromSettings/,
  '系统返回键在阅读→翻译与百科→AI 链路中必须最终恢复阅读页')

// The merged information architecture must be the only route names left in App.
for (const name of [
  'reading-settings',
  'reading-appearance',
  'translation-wiki',
  'translation-provider',
  'data-sync',
  'webdav-server',
  'webdav-scope',
  'offline-cache',
  'proxy-domains',
  'ai-editor',
]) {
  assert.ok(app.includes(`"${name}"`) || app.includes(`'${name}'`), `App 必须渲染 ${name} 路由`)
}
for (const retired of ['presets', 'typography', 'appearance', 'storage', 'translation', 'wiki']) {
  const pattern = new RegExp(`name:\\s*['"]${retired}['"]`)
  assert.doesNotMatch(app, pattern, `已合并的旧路由 ${retired} 不得再出现`)
}
assert.doesNotMatch(app, /PresetListScreen|PresetSwitcher/, '场景预设页面与切换器已删除')

// 「我的」10 行入口必须接到对应设置路由。
for (const [handler, route] of [
  ['onOpenCustomSources', 'custom-sources'],
  ['onOpenCategories', 'categories'],
  ['onOpenSourceWatch', 'source-watch'],
  ['onOpenReadingSettings', 'reading-settings'],
  ['onOpenReadingAppearance', 'reading-appearance'],
  ['onOpenTranslationWiki', 'translation-wiki'],
  ['onOpenReadAloud', 'read-aloud'],
  ['onOpenAi', 'ai'],
  ['onOpenProxy', 'proxy'],
  ['onOpenDataSync', 'data-sync'],
  ['onOpenAbout', 'about'],
] as const) {
  assert.match(app, new RegExp(`${handler}=\\{\\(\\) => setSettingsRoute\\(\\{ name: '${route}'`),
    `「我的」入口 ${handler} 必须进入 ${route}`)
}
console.log('Settings navigation: category origins, nested round trips, merged IA and Android/header wiring passed')
