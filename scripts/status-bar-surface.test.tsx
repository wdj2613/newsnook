import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { parseHTML } from 'linkedom'

// Node's TSX loader uses the classic JSX runtime for components imported in tests.
;(globalThis as typeof React & { React: typeof React }).React = React
const { AppShell } = await import('../src/components/AppShell')

function statusBarStyle(): string {
  const { document } = parseHTML(renderToStaticMarkup(
    <AppShell><main>content</main></AppShell>,
  ))
  const strip = document.querySelector('[aria-hidden="true"]')
  assert.ok(strip, 'AppShell must render its Android status-bar safe-area strip')
  assert.ok(strip.className.includes('is-video-fullscreen'), 'video fullscreen must still hide the strip')
  return strip.getAttribute('style') ?? ''
}

// One canvas for the whole app: the strip never follows the active page or tab.
assert.match(statusBarStyle(), /background-color:var\(--surface-canvas\)/)

// No page may re-introduce a second status-bar surface.
const app = readFileSync('src/App.tsx', 'utf8')
assert.ok(!app.includes('statusBarSurface'), 'App must not switch the status-bar surface per page')

const shell = readFileSync('src/components/AppShell.tsx', 'utf8')
assert.ok(!shell.includes('--ui-surface'), 'the strip must not fall back to a toolbar surface')
assert.ok(shell.includes('bg-canvas'), 'the app shell paints the canvas surface')

// Toolbars sit on the canvas and are separated by a rule, not by a second colour.
const editorialCss = readFileSync('src/styles/editorial-system.css', 'utf8')
assert.match(editorialCss, /html \.editorial-feed-header\s*\{[^}]*background:\s*var\(--surface-canvas\)\s*!important;/)
assert.match(editorialCss, /\.editorial-reader-toolbar\s*\{[^}]*background:\s*var\(--surface-canvas\)\s*!important;/)

// The settings workspace shares the same canvas as every other surface.
const paperCss = readFileSync('src/styles/settings-paper.css', 'utf8')
assert.match(paperCss, /--paper-bg:\s*var\(--surface-canvas\)/)
assert.ok(!/#131619|#f2f1ed/.test(paperCss), 'settings must not hardcode its own paper background')

console.log('status-bar surface follows the single canvas: ok')
