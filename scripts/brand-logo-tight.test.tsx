import assert from 'node:assert/strict'
import { parseHTML } from 'linkedom'
import React, { act } from 'react'

const { window } = parseHTML('<html><body><div id="root"></div></body></html>')
Object.assign(globalThis, {
  window,
  document: window.document,
  Node: window.Node,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  React,
  IS_REACT_ACT_ENVIRONMENT: true,
})

const { createRoot } = await import('react-dom/client')
const { BrandLogo } = await import('../src/components/BrandLogo')
const root = createRoot(document.getElementById('root')!)

// 1. 默认 BrandLogo：内联 SVG（不再用 <img> 拉静态 SVG），保留 1080 adaptive icon 视框
await act(async () => {
  root.render(<BrandLogo size={32} />)
})
const container = document.getElementById('root')!
const solid = container.querySelector('svg[data-brand-logo="solid"]')
assert.ok(solid, '默认模式应渲染内联 SVG，切换强调色才能立即生效')
assert.equal(solid.getAttribute('viewBox'), '0 0 1080 1080', '默认视框保留 adaptive icon 安全留白')
assert.equal(solid.getAttribute('width'), '32')
assert.equal(solid.getAttribute('height'), '32')
assert.equal(container.querySelector('img'), null, '不得再渲染 <img>')

// 2. 品牌标只填 var(--accent)：与 themes 解耦，明暗切换不改图形颜色
const solidPath = solid.querySelector('path')
assert.equal(solidPath?.getAttribute('fill'), 'var(--accent)', '品牌标必须引用 --accent')
assert.ok(solidPath?.getAttribute('d'), '必须输出品牌 path')
assert.equal(solid.querySelector('linearGradient'), null, '纯色填充不应输出渐变定义')

// 3. tight 模式：内联 SVG，视框紧贴图形真实像素边界
await act(async () => {
  root.render(<BrandLogo tight size={18} resolvedTheme="light" />)
})
const svg = container.querySelector('svg[data-brand-logo="tight"]')
assert.ok(svg, 'tight 模式下应渲染 data-brand-logo="tight" 的内联 SVG')
assert.equal(svg.getAttribute('viewBox'), '217.5 234.1 659.5 604', 'viewBox 应紧贴图形真实像素边界')
assert.equal(svg.getAttribute('width'), '18')
assert.equal(svg.querySelector('path')?.getAttribute('fill'), 'var(--accent)', 'tight 模式同样只取 --accent')

// 4. 明暗不再是品牌标变量：resolvedTheme 不再改写填充色
await act(async () => {
  root.render(<BrandLogo tight size={18} resolvedTheme="dark" />)
})
const darkSvg = container.querySelector('svg[data-brand-logo="tight"]')
assert.ok(darkSvg, '深色模式下应成功渲染')
assert.equal(
  darkSvg.querySelector('path')?.getAttribute('fill'),
  'var(--accent)',
  '深色下品牌标仍是同一个 --accent，不再固定白色 / 品牌蓝',
)

console.log('brand-logo-tight: ok')
