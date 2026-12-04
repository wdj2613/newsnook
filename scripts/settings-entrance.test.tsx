/**
 * 设置入口的冷启动回归：进 App 后第一次点「提醒」或「划词百科」不能把
 * 首页挤成一条、把加载文案掉到屏幕最下方。
 *
 * 两个必须同时成立的条件：
 * 1. 首屏常驻入口指向的二级页都在 navigationScreens 预热列表里；
 * 2. 设置 Suspense 的 fallback 是覆盖内容区的独立表面，不是文档流里的文字。
 *
 * 用法：node --import tsx scripts/settings-entrance.test.tsx
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

Object.assign(globalThis, { React })
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
const shell = readFileSync(new URL('../src/components/SettingsEntranceShell.tsx', import.meta.url), 'utf8')

// 1. 预热列表必须覆盖所有懒加载页面，否则冷点击一定会先命中 fallback。
const declared = [...app.matchAll(/^const (\w+) = lazyScreen\(/gm)].map((match) => match[1])
const listStart = app.indexOf('const navigationScreens = [')
const listEnd = app.indexOf(']\n', listStart)
assert.ok(listStart > 0 && listEnd > listStart, 'App 需要保留 idle 预热列表')
const warmed = new Set([...app.slice(listStart, listEnd).matchAll(/\b([A-Z]\w+Screen)\b/g)].map((match) => match[1]))
assert.deepEqual(
  declared.filter((name) => !warmed.has(name)),
  [],
  '每个 lazyScreen 都要进 navigationScreens：右上角提醒与「我的 → 划词百科」曾漏在列表外',
)
for (const entry of ['SourceWatchScreen', 'TranslationWikiScreen']) {
  assert.ok(warmed.has(entry), `${entry} 是首页/设置常驻入口，必须预热`)
}

// 2. 设置口的 fallback 必须是覆盖层；用 page-x / py-* 这类文档流盒子会让
//    FeedScreen 与提示语一起挤在 main 的纵向 flex 里，提示掉到屏幕最下方。
const settingsBoundary = app.slice(app.indexOf('{renderSettings()}') - 800, app.indexOf('{renderSettings()}'))
assert.match(settingsBoundary, /<SettingsEntranceShell\s*\/>/, '设置 Suspense 必须使用 SettingsEntranceShell')
assert.doesNotMatch(settingsBoundary, /正在打开设置…\s*<\/div>/, '设置 fallback 不得再内联文档流文字')

const markup = renderToStaticMarkup(React.createElement(
  (await import('../src/components/SettingsEntranceShell')).SettingsEntranceShell,
))
assert.match(markup, /role="status"/, '加载面需要可被读屏播报')
assert.match(markup, /absolute inset-0/, '加载面必须覆盖内容区，而不是占据文档流')
assert.match(markup, /z-30/, '加载面层级要和 SettingsShell 的 z-30 一致，避免露出下层首页')
assert.match(markup, /bg-canvas/, '不透明底色：切换瞬间不应看到首页透出来')
assert.doesNotMatch(markup, /page-x|py-4/, '加载面不得使用文档流内边距，那会把它推到屏幕下方')
assert.match(shell, /正在打开设置…/, '保留中文提示文案')
console.log('Settings entrance: warmed entry screens and overlay fallback passed')
