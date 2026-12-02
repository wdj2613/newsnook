import assert from 'node:assert/strict'
import { writeFile, unlink } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { createBrowserSession, probeBrowserMcp, skipNotice } from './lib/browserMcp.mjs'

/**
 * 这条用例验的是真实浏览器里的计算样式（焦点方案、双框回归），必须跑 Chromium。
 * 本地不再安装 Playwright 浏览器，真实 Chromium 由浏览器 MCP 提供；MCP 不可达时
 * 无法给出任何结论，于是明确跳过并提示，而不是把环境缺失报成缺陷。
 * 断言一条都没有被放宽，接上 MCP 后照原样全量执行。
 */
if (!(await probeBrowserMcp())) {
  console.log(skipNotice('settings-focus'))
  process.exit(0)
}

const name = `__settings-focus-${process.pid}.html`
const fixture = resolve(name)
let server
let session
try {
  await writeFile(fixture, `<!doctype html><html lang="zh-CN" data-theme="light" data-scheme="ink"><body>
    <div class="paper-settings-shell"><div class="paper-settings-shell-scroll space-y-5 p-5">
      <div id="frame" class="flex rounded-xl border border-haze focus-within:border-cinnabar"><input id="compound" class="outline-none" aria-label="组合输入框"></div>
      <input id="bordered" aria-label="独立输入框" class="border border-haze focus:border-cinnabar focus:outline-none">
      <input id="plain" aria-label="默认焦点输入框">
      <button id="button">键盘操作</button>
    </div></div><script type="module">import '/src/index.css'; window.focusStylesReady=true;</script></body></html>`)
  server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
  await server.listen()
  session = await createBrowserSession({ label: 'settings-focus' })

  // 焦点态必须在同一次 run() 里连续采样：MCP 单次调用不保留闭包，
  // 而 focus 是瞬时状态，跨调用重取会把 before/after 混在一起。
  const observed = await session.run(async (page, url) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(url)
    await page.waitForFunction(() => window.focusStylesReady)
    const style = (selector, property) =>
      page.locator(selector).evaluate((element, prop) => getComputedStyle(element)[prop], property)
    const out = {}
    out.frameBefore = await style('#frame', 'borderColor')
    await page.locator('#compound').focus()
    out.compound = await page.locator('#compound').evaluate(element => ({
      outline: getComputedStyle(element).outlineStyle,
      focusVisible: element.matches(':focus-visible'),
    }))
    out.frameAfter = await style('#frame', 'borderColor')
    await page.locator('#bordered').focus()
    out.borderedOutline = await style('#bordered', 'outlineStyle')
    await page.locator('#plain').focus()
    out.plainOutline = await style('#plain', 'outlineStyle')
    await page.locator('#button').focus()
    out.buttonOutline = await style('#button', 'outlineStyle')
    return out
  }, `http://127.0.0.1:${server.httpServer.address().port}/${name}`)

  assert.equal(observed.compound.focusVisible, true)
  assert.equal(observed.compound.outline, 'none', 'a framed input must not gain a second rectangular focus outline')
  assert.notEqual(observed.frameAfter, observed.frameBefore, 'the surrounding frame must still indicate focus')
  assert.equal(observed.borderedOutline, 'none', 'focus:outline-none must also remain effective')
  assert.equal(observed.plainOutline, 'solid', 'ordinary inputs retain a visible focus outline')
  assert.equal(observed.buttonOutline, 'solid', 'keyboard button focus remains visible')
  console.log('settings focus: single composite frame, standalone border and keyboard focus passed')
} finally {
  await session?.close()
  await server?.close()
  await unlink(fixture).catch(() => {})
}
