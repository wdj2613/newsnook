#!/usr/bin/env node
/** Generate the native Android 12+ launch mark from the canonical brand SVG.
 * Android SplashScreen cannot consume SVG directly; VectorDrawable preserves its
 * exact path without raster blur.
 *
 * B-6：启动图是中性灰的，不跟随强调色，也不再使用品牌色。路径仍取自
 * public/logo-dark.svg（保证轮廓唯一来源），填充固定引用 @color/splash_logo。
 * Run via `npm run android:splash` or automatically through `npm run android:sync`.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'

const source = new URL('../public/logo-dark.svg', import.meta.url)
const output = new URL('../android/app/src/main/res/drawable/splash_logo.xml', import.meta.url)
const svg = readFileSync(source, 'utf8')
const attr = (tag, name) => tag.match(new RegExp(`(?:^|\\s)${name}="([^"]+)"`))?.[1]
const escape = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
const path = svg.match(/<path\b[^>]*>/)?.[0]
const viewBox = attr(svg.match(/<svg\b[^>]*>/)?.[0] || '', 'viewBox')?.split(/\s+/).map(Number)
if (!path || !viewBox || viewBox.length !== 4 ||
    viewBox.some(n => !Number.isFinite(n)) || attr(path, 'fill-rule') !== 'evenodd') {
  throw new Error('Unsupported logo-dark.svg structure: expected one evenodd path and a viewBox')
}
const pathData = attr(path, 'd')
if (!pathData) throw new Error('Missing logo path data')

// 品牌标 fill 允许纯色或渐变；启动图只复用轮廓，颜色固定取中性灰资源。
const fill = attr(path, 'fill') ?? ''
const gradientRef = fill.match(/^url\(#([^)]+)\)$/)?.[1] ?? null
if (!gradientRef) {
  if (!/^#[0-9a-fA-F]{6}$/.test(fill)) {
    throw new Error(`Unsupported logo fill: expected #RRGGBB or url(#gradient), got "${fill}"`)
  }
}

let fillXml
if (!gradientRef) {
  fillXml = `        <path android:fillType="evenOdd" android:fillColor="@color/splash_logo" android:pathData="${escape(pathData)}" />`
} else {
  const gradient = svg.match(new RegExp(`<linearGradient\\b[^>]*\\bid="${gradientRef}"[^>]*>`))?.[0]
  const stops = [...svg.matchAll(/<stop\b[^>]*>/g)].map(item => item[0])
  if (!gradient || stops.length < 2) {
    throw new Error(`logo-dark.svg references gradient #${gradientRef} but no usable <linearGradient> was found`)
  }
  const startX = attr(gradient, 'x1')
  const startY = attr(gradient, 'y1')
  const endX = attr(gradient, 'x2')
  const endY = attr(gradient, 'y2')
  if (!startX || !startY || !endX || !endY || stops.some(stop => !attr(stop, 'stop-color'))) {
    throw new Error('Missing SVG gradient coordinates or stop colors')
  }
  fillXml = `        <path android:fillType="evenOdd" android:pathData="${escape(pathData)}">
            <aapt:attr name="android:fillColor">
                <gradient android:type="linear" android:startX="${startX}" android:startY="${startY}"
                    android:endX="${endX}" android:endY="${endY}">
${stops.map(stop => `                    <item android:offset="${attr(stop, 'offset') || '0'}" android:color="${attr(stop, 'stop-color')}" />`).join('\n')}
                </gradient>
            </aapt:attr>
        </path>`
}

const [left, top, width, height] = viewBox
// The system masks the 288dp drawable to a 192dp safe circle. The SVG artwork
// has an off-center tip, so scale about the viewBox center to keep it intact.
// 0.78 yields a ~135dp neutral mark and protects its farthest corner from clipping.
const aaptNs = ''
const xml = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generated from public/logo-dark.svg by scripts/generate-android-splash.mjs. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"${aaptNs}
    android:width="288dp"
    android:height="288dp"
    android:viewportWidth="${width}"
    android:viewportHeight="${height}">
    <group android:pivotX="${left + width / 2}" android:pivotY="${top + height / 2}"
        android:scaleX="0.78" android:scaleY="0.78">
${fillXml}
    </group>
</vector>
`
mkdirSync(dirname(fileURLToPath(output)), { recursive: true })
writeFileSync(output, xml)
console.log('Android splash generated from public/logo-dark.svg (neutral #6E6E73 mark)')
