/**
 * 页面切换稳定性：一级设置页（我的）在目标尺寸下不得因新增一行产生切页位移。
 *
 * 验收标准（产品口径：切页零位移）：
 * 1. 「我的」在 390×844 下最多轻微滚动；无论是否可滚，切到速闻再切回来时
 *    scrollTop 必须原位恢复，不能跳回顶部；
 * 2. 进出「阅读设置 / 外观」后，底层「我的」的滚动位置与标题栏、底栏几何不变；
 * 3. 页面没有横向溢出（滚动条不会挤动内容）。
 *
 * 真实 Chromium 由浏览器 MCP 提供；断言仍跑在 Node 侧。
 * 用法：node scripts/settings-switch-stability.test.mjs
 */
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createBrowserSession, probeBrowserMcp, skipNotice } from './lib/browserMcp.mjs'

if (!(await probeBrowserMcp())) {
  console.log(skipNotice('settings-switch-stability'))
  process.exit(0)
}

// oneScreen：目标尺寸必须严格一屏（11 行不得把「我的」撑出滚动）。
const SIZES = [
  { width: 390, height: 844, oneScreen: true },
  { width: 412, height: 915, oneScreen: true },
  { width: 360, height: 640, oneScreen: false },
]

const server = await createServer({ server: { port: 0, host: '127.0.0.1' } })
let session
try {
  await server.listen()
  session = await createBrowserSession({ label: 'settings-switch-stability' })

  const observed = await session.run(async (page, { url, sizes }) => {
    await page.addInitScript(() => {
      for (const key of ['tour-seen', 'sync-onboarding-seen']) {
        localStorage.setItem(`newsnook:${key}`, 'true')
      }
    })
    await page.route('**/api/**', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/rss+xml',
        body: '<rss version="2.0"><channel><title>Test</title></channel></rss>',
      }))

    const out = {}
    for (const size of sizes) {
      const label = `${size.width}x${size.height}`
      await page.setViewportSize({ width: size.width, height: size.height })
      await page.goto(url)
      await page.getByRole('button', { name: '我的', exact: true }).click()
      await page.getByRole('heading', { name: '我的', exact: true }).waitFor()
      await page.evaluate(() => document.fonts.ready)

      const measure = () => page.evaluate(() => {
        const scroller = document.querySelector('.paper-settings-scroller')
        const dock = document.querySelector('[data-surface="tabbar"]')
        const header = document.querySelector('.paper-settings-root header')
        const rows = [...document.querySelectorAll('.paper-settings-root .ui-row')]
        const last = rows[rows.length - 1]
        return {
          scrollTop: scroller?.scrollTop ?? 0,
          clientHeight: scroller?.clientHeight ?? 0,
          scrollHeight: scroller?.scrollHeight ?? 0,
          overflowY: scroller ? getComputedStyle(scroller).overflowY : null,
          dockTop: dock ? Math.round(dock.getBoundingClientRect().top) : null,
          headerHeight: header ? Math.round(header.getBoundingClientRect().height) : null,
          lastRowBottom: last ? Math.round(last.getBoundingClientRect().bottom) : null,
          rowCount: rows.length,
          docScrollWidth: document.documentElement.scrollWidth,
          viewportWidth: window.innerWidth,
        }
      })

      const before = await measure()
      // 可滚动时先滚一小段（模拟用户把最后一行翻出来），切页后必须原位回来。
      const savedTop = await page.evaluate(() => {
        const el = document.querySelector('.paper-settings-scroller')
        if (!el) return 0
        el.scrollTop = Math.min(24, Math.max(0, el.scrollHeight - el.clientHeight))
        return el.scrollTop
      })

      await page.getByRole('button', { name: '速闻', exact: true }).click()
      await page.locator('[data-surface="tabbar"] button[aria-current="page"]').filter({ hasText: '速闻' }).waitFor()
      await page.getByRole('button', { name: '我的', exact: true }).click()
      await page.getByRole('heading', { name: '我的', exact: true }).waitFor()
      const afterTabSwitch = await measure()

      // 进入并返回二级设置页：底层「我的」不应被重建或滚动。
      await page.getByRole('button', { name: /阅读设置/ }).click()
      await page.getByRole('heading', { name: '阅读设置', exact: true }).waitFor()
      await page.getByRole('button', { name: '返回', exact: true }).click()
      await page.getByRole('heading', { name: '我的', exact: true }).waitFor()
      const afterSettings = await measure()

      out[label] = { before, savedTop, afterTabSwitch, afterSettings }
    }
    return out
  }, { url: server.resolvedUrls.local[0], sizes: SIZES })

  for (const size of SIZES) {
    const label = `${size.width}x${size.height}`
    const result = observed[label]
    assert.ok(result, `${label}: 必须返回测量结果`)
    const { before, savedTop, afterTabSwitch, afterSettings } = result
    const overflow = before.scrollHeight - before.clientHeight
    console.log(
      `${label}: rows=${before.rowCount} overflow=${overflow}px scrollTop=${savedTop} ` +
      `(tab:${afterTabSwitch.scrollTop}, settings:${afterSettings.scrollTop}) dock=${before.dockTop}`,
    )

    assert.equal(before.rowCount, 11, `${label}: 「我的」应为 11 行`)
    assert.equal(before.overflowY, 'auto', `${label}: 「我的」滚动区必须保留 overflow-y:auto`)
    assert.ok(
      before.docScrollWidth <= before.viewportWidth + 1,
      `${label}: 页面不得横向溢出（${before.docScrollWidth} > ${before.viewportWidth}）`,
    )
    // 目标尺寸必须一屏；小屏（360×640）允许滚动，但切页必须原位恢复。
    if (size.oneScreen) {
      assert.equal(overflow, 0, `${label}: 目标尺寸必须一屏放得下（溢出 ${overflow}px）`)
    } else {
      assert.ok(overflow > 0, `${label}: 小屏允许滚动，用例需要真实滚动量才能验证切页位置`)
      assert.ok(savedTop > 0, `${label}: 小屏应能滚动，用例才能验证切页不跳回顶部`)
    }
    assert.equal(
      afterTabSwitch.scrollTop,
      savedTop,
      `${label}: 切到速闻再切回来，scrollTop 必须原位恢复（${savedTop} -> ${afterTabSwitch.scrollTop}）`,
    )
    assert.equal(
      afterSettings.scrollTop,
      savedTop,
      `${label}: 进出阅读设置后，scrollTop 必须不变（${savedTop} -> ${afterSettings.scrollTop}）`,
    )
    assert.equal(afterTabSwitch.dockTop, before.dockTop, `${label}: 切页不得移动底栏`)
    assert.equal(afterSettings.dockTop, before.dockTop, `${label}: 进出设置页不得移动底栏`)
    assert.equal(afterTabSwitch.headerHeight, before.headerHeight, `${label}: 切页不得改变标题栏高度`)
  }
  console.log('settings-switch-stability: scroll position and shell geometry survive tab/settings switches')
} finally {
  await session?.close()
  await server.close()
}
