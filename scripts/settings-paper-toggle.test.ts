import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { parseHTML } from 'linkedom'

const paper = readFileSync(resolve('src/styles/settings-paper.css'), 'utf8')
const components = readFileSync(resolve('src/styles/components.css'), 'utf8')
const toggle = readFileSync(resolve('src/components/ToggleSwitch.tsx'), 'utf8')

// 设置页面外壳不可直接给所有按钮设定最小高度；开关命中区由 .ui-switch 自己保证。
assert.doesNotMatch(paper, /\.paper-settings-shell\s+button\s*\{[^}]*\bmin-height\s*:/s)
assert.doesNotMatch(paper, /\.paper-settings-shell\s+button\s*\{[^}]*\bheight\s*:/s)
assert.match(toggle, /className="ui-switch"/)
assert.match(toggle, /role="switch"/)
assert.match(toggle, /aria-checked=\{checked\}/)
assert.match(toggle, /onChange\(\)/)

// 视觉 40×24，命中区 44×44；滑块位置由 CSS 状态驱动，不再靠内联 style。
assert.match(components, /\.ui-switch\s*\{[\s\S]*?width:\s*44px;[\s\S]*?height:\s*44px/)
assert.match(components, /\.ui-switch-track\s*\{[\s\S]*?width:\s*40px;[\s\S]*?height:\s*24px/)
assert.match(components, /\.ui-switch\[aria-checked='true'\] \.ui-switch-track\s*\{[^}]*background:\s*var\(--accent\)/)
assert.match(components, /\.ui-switch\[aria-checked='true'\] \.ui-switch-thumb\s*\{[^}]*translate3d\(16px, 0, 0\)/)

;(globalThis as typeof globalThis & { React: typeof React }).React = React
const { ToggleSwitch } = await import('../src/components/ToggleSwitch')

function renderSwitch(checked: boolean, disabled = false) {
  const markup = renderToStaticMarkup(React.createElement(ToggleSwitch, {
    checked,
    disabled,
    label: '分类开关',
    onChange: () => {},
  }))
  const { document } = parseHTML(markup)
  const button = document.querySelector('button[role="switch"]')
  const thumb = button?.querySelector('.ui-switch-thumb')
  assert.ok(button, '开关须保留语义化 switch 控件')
  assert.ok(thumb, '开关必须有独立可移动滑块')
  return { button, thumb }
}

const off = renderSwitch(false)
const on = renderSwitch(true)
assert.equal(off.button.getAttribute('aria-checked'), 'false')
assert.equal(on.button.getAttribute('aria-checked'), 'true')
assert.equal(on.button.getAttribute('aria-label'), '分类开关')
assert.ok(on.button.className.includes('ui-switch'))
assert.ok(renderSwitch(true, true).button.hasAttribute('disabled'))

let changes = 0
ToggleSwitch({ checked: false, label: '开关', onChange: () => { changes += 1 } }).props.onClick()
assert.equal(changes, 1, '点击仍触发真实业务 onChange')
ToggleSwitch({ checked: true, label: '禁用开关', disabled: true, onChange: () => { changes += 1 } }).props.onClick()
assert.equal(changes, 1, '禁用状态不可触发 onChange')

console.log('settings paper toggle regression: 40×24 visual, 44×44 hit area, states and guards OK')
