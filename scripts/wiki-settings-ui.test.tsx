import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import React, { act } from 'react'
import { parseHTML } from 'linkedom'

const { window } = parseHTML('<html><body><div id="root"></div></body></html>')
let reduceMotion = false
window.matchMedia = (() => ({
  matches: reduceMotion,
  addEventListener() {},
  removeEventListener() {},
})) as typeof window.matchMedia
const memory = new Map<string, string>()
Object.assign(globalThis, {
  window,
  document: window.document,
  Node: window.Node,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  MutationObserver: window.MutationObserver,
  React,
  IS_REACT_ACT_ENVIRONMENT: true,
  localStorage: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => memory.set(key, value),
  },
  requestAnimationFrame: (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0) as unknown as number,
  cancelAnimationFrame: (id: number) => clearTimeout(id),
})

const settingsSource = readFileSync('src/lib/settingsNavigation.ts', 'utf8')
assert.match(settingsSource, /\{\s*name:\s*'wiki'\s*\}/, '划词百科必须是标准设置路由')
const appSource = readFileSync('src/App.tsx', 'utf8')
assert.match(appSource, /settingsRoute\.name === 'wiki'/, 'App 必须渲染划词百科二级页')
assert.doesNotMatch(appSource, /onOpenWikiSettings=\{\(\) => window\.dispatchEvent/, '设置入口不得再走弹层事件')

const layerSource = readFileSync('src/features/wiki/WikiSelectionLayer.tsx', 'utf8')
assert.doesNotMatch(layerSource, /view === 'settings'/, '阅读浮层不得再内嵌设置视图')
assert.doesNotMatch(layerSource, /wiki-settings-row/, '阅读浮层不得再渲染旧设置行')
assert.match(layerSource, /newsnook:open-wiki-settings/, '阅读器齿轮改为跳转设置页')

const buttonCss = readFileSync('src/styles/settings-paper.css', 'utf8')
assert.match(buttonCss, /--settings-btn-height-md:\s*44px;/, '统一按钮基准高度 44px（走 token）')
assert.match(buttonCss, /\.settings-btn\s*\{[^}]*min-height:\s*var\(--settings-btn-height-md\);/, '按钮高度必须引用基准 token')
assert.match(buttonCss, /\.settings-btn-row\s*\{[^}]*flex-wrap:\s*wrap;/s, '并排按钮必须可换行')
assert.match(buttonCss, /\.settings-btn--primary\s*\{[^}]*border-color:\s*rgb\(var\(--tone-cinnabar-rgb\)/s, '主按钮走主题朱砂 token')

const { createRoot } = await import('react-dom/client')
const { haptics } = await import('../src/lib/haptics')
haptics.tick = async () => {}
haptics.toggle = async () => {}
const { registerEncyclopediaProvider } = await import('../src/features/wiki/encyclopedia')
registerEncyclopediaProvider({
  id: 'test-provider',
  name: '测试百科源',
  language: 'zh',
  async lookup(term) {
    return { query: term, title: term, description: '', summary: '', url: '', providerId: 'test-provider', language: 'zh', related: [] }
  },
})
const { WikiSettingsScreen } = await import('../src/screens/settings/WikiSettingsScreen')

const KEY = 'newsnook.wiki.settings.v1'
memory.set(KEY, JSON.stringify({ enabled: true, providerId: 'wikipedia-zh', directLookup: false, fallbackEnglish: true }))
const root = createRoot(document.getElementById('root')!)
let backCalls = 0
const wait = () => new Promise((resolve) => setTimeout(resolve, 30))
async function click(selector: string) {
  const el = document.querySelector<HTMLButtonElement>(selector)
  assert.ok(el, `缺少按钮 ${selector}`)
  await act(async () => { el.click(); await wait() })
}
function saved() {
  return JSON.parse(memory.get(KEY)!) as Record<string, unknown>
}

try {
  await act(async () => root.render(<WikiSettingsScreen onBack={() => { backCalls++ }} />))
  assert.equal(document.querySelector('h1')?.textContent, '划词百科', '二级页标题')
  assert.ok(document.querySelector('.paper-settings-shell'), '设置页使用统一外壳')
  assert.equal(document.querySelectorAll('.paper-settings-section').length, 1, '设置分组统一')

  await click('[aria-label="启用划词百科"]')
  assert.equal(saved().enabled, false, '开关立即持久化')
  await click('[aria-label="启用划词百科"]')
  assert.equal(saved().enabled, true)

  await click('[aria-label="选中文字后直接打开词条"]')
  assert.equal(saved().directLookup, true, '直接查询开关持久化')
  await click('[aria-label="中文维基未收录时尝试英文维基"]')
  assert.equal(saved().fallbackEnglish, false, '英文回退开关持久化')

  await click('[aria-label^="默认百科源："]')
  assert.ok(document.querySelector('[role="listbox"]'), '使用应用内选项弹窗，不用原生 select')
  let options = [...document.querySelectorAll<HTMLButtonElement>('[role="option"]')]
  assert.ok(!options.some((option) => option.textContent?.includes('百度百科')), 'Web 端不显示不可用的百度百科')
  const target = options.find((option) => option.textContent?.includes('测试百科源'))
  assert.ok(target, '注册provider后出现新词条源')
  await act(async () => { target!.click(); await wait() })
  assert.equal(saved().providerId, 'test-provider', '默认源写入本机设置')
  assert.equal(document.querySelector('[role="listbox"]'), null, '选择后关闭弹窗')

  const { Capacitor } = await import('@capacitor/core')
  const getPlatform = Capacitor.getPlatform
  Capacitor.getPlatform = () => 'android'
  await act(async () => root.render(null))
  await act(async () => root.render(<WikiSettingsScreen onBack={() => { backCalls++ }} />))
  await click('[aria-label^="默认百科源："]')
  options = [...document.querySelectorAll<HTMLButtonElement>('[role="option"]')]
  assert.ok(options.some((option) => option.textContent?.includes('百度百科')), 'Android 端可选用百度百科')
  Capacitor.getPlatform = getPlatform

  await click('[aria-label="返回"]')
  assert.equal(backCalls, 1, '返回按钮交回设置路由')
  await act(async () => root.unmount())
} finally {
  await act(async () => root.unmount())
}
console.log('wiki-settings-ui: ok')
