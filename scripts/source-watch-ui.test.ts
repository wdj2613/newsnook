import assert from 'node:assert/strict'
import { test } from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { NewsSource } from '../src/sources/registry'

const sources: NewsSource[] = [
  { id: 'openai-news', name: 'OpenAI News', label: 'OpenAI', group: 'ai', kind: 'feed', url: 'https://openai.com/news/rss.xml', enabled: true },
]

// Local tsx test runner keeps classic JSX transform; Vite production uses JSX automatic.
Object.assign(globalThis, { React })

test('source watch uses the existing opaque fullscreen SettingsShell, not the MeScreen flow', async () => {
  const { SourceWatchScreen } = await import('../src/screens/settings/SourceWatchScreen')
  const markup = renderToStaticMarkup(React.createElement(SourceWatchScreen, {
    sources, onBack: () => {}, onOpenArticle: () => {},
  }))
  assert.match(markup, /paper-settings-shell absolute inset-0 z-30/)
  assert.match(markup, /role="tablist"/)
  // 标题栏收敛：唯一大字是「关注动态」；旧版整句说明性 caption
  // 「跨预设收集你关心的更新」按标题栏规范删除，改为断言它与 caption 类名都不再出现，
  // 页面状态由下方的分区 tablist 与页内 headline 承载（不再塞回标题栏）。
  assert.match(markup, /<h1 class="titlebar-title[^"]*">关注动态<\/h1>/)
  assert.match(markup, /class="titlebar-row[^"]*"[^>]*>[\s\S]*?class="titlebar-main"/)
  assert.doesNotMatch(markup, /跨预设收集你关心的更新/)
  assert.doesNotMatch(markup, /paper-settings-shell-caption/)
  // 标题栏这一行只有「返回 + 大字」，没有右侧动作位。
  const row = /<div class="titlebar-row[^"]*">([\s\S]*?)<\/div><\/header>/.exec(markup)
  assert.ok(row, '标题栏必须使用共享 .titlebar-row 结构')
  assert.doesNotMatch(row![1], /titlebar-trailing/, '关注动态页标题栏不渲染右侧动作位')
  assert.doesNotMatch(markup, /aria-label="更多操作"/, '没有三点菜单时不得出现更多触发器')
  assert.match(markup, /选择关注信源/)
  assert.doesNotMatch(markup, /paper-settings-root flex min-h-0/)
})

test('only supported directly fetched XML sources are presented as background ready', async () => {
  const { supportsNativeSourceWatch } = await import('../src/features/sourceWatch/eligibility')
  const base = sources[0]
  assert.equal(supportsNativeSourceWatch(base), true)
  assert.equal(supportsNativeSourceWatch({ ...base, kind: 'anthropic' }), false)
  assert.equal(supportsNativeSourceWatch({ ...base, paused: true }), false)
  assert.equal(supportsNativeSourceWatch({ ...base, url: 'http://example.org/rss.xml' }), false)
  assert.equal(supportsNativeSourceWatch({ ...base, discovery: { providerId: 'rsshub', entryId: 'x', generator: 'rsshub' } }), false)
})
