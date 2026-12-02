import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createBrowserSession, probeBrowserMcp, skipNotice } from './lib/browserMcp.mjs'

// 真实 Chromium 由浏览器 MCP 提供（本地不再安装 Playwright 浏览器）。
// 断言仍跑在 Node 侧：MCP 只负责执行页面流程并把观测值带回来。
if (!(await probeBrowserMcp())) {
  console.log(skipNotice('tab-navigation'))
  process.exit(0)
}

const server = await createServer({ server: { port: 0, host: '127.0.0.1' } })
let session
try {
  await server.listen()
  session = await createBrowserSession({ label: 'tab-navigation' })

  // 整个冷启动流程必须放在一次 run() 里：MCP 单次调用不保留闭包，
  // 而这里需要在「我的」模块仍被挂起时读取 dock 几何，再放行。
  const observed = await session.run(async (page, url) => {
    await page.setViewportSize({ width: 420, height: 800 })
    await page.addInitScript(() => {
      for (const key of ['tour-seen', 'scheme-onboarding-seen', 'sync-onboarding-seen']) {
        localStorage.setItem(`newsnook:${key}`, 'true')
      }
    })
    // Keep the first visit genuinely cold and hold the page module until we have
    // checked the visible shell. A warm import would hide the regression.
    let releasePage
    const pageReleased = new Promise(resolve => { releasePage = resolve })
    await page.route('**/src/screens/MeScreen.tsx*', async route => {
      await pageReleased
      await route.continue()
    })
    let releaseStore
    const storeReleased = new Promise(resolve => { releaseStore = resolve })
    await page.route('**/src/screens/settings/TypographyScreen.tsx*', async route => {
      await storeReleased
      await route.continue()
    })
    await page.route('**/api/**', route => route.fulfill({ status: 200, contentType: 'application/rss+xml', body: '<rss version="2.0"><channel><title>Test</title></channel></rss>' }))

    const out = {}
    await page.goto(url)
    const dock = page.locator('[data-surface="tabbar"]')
    await dock.waitFor({ state: 'visible' })
    out.initialDock = await dock.boundingBox()
    // 「关注动态」底栏入口默认关闭（偏好 showWatchTab 缺省 false）：底栏必须仍是
    // 「速闻 / 我的」两个居中 Tab，不能因为新增了入口就默认多出一格。
    out.dockLabels = await dock.getByRole('button').evaluateAll(nodes =>
      nodes.map(node => node.textContent?.trim()))
    out.watchEntryCount = await dock.getByRole('button', { name: /动态/ }).count()

    const pageRequested = page.waitForRequest('**/src/screens/MeScreen.tsx*')
    await page.getByRole('button', { name: '我的', exact: true }).click()
    await pageRequested
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    out.pendingDock = await dock.boundingBox()
    // Tab 切换是紧急更新（17aaecd「perf: prioritize navigation」起去掉了 startTransition）：
    // 冷 tab 在模块到位前显示 Suspense 加载态，这是当前设计，不是缺陷。
    // 这条用例只要求加载态不推移底栏、且在模块就绪后让位给真实页面。
    out.pendingPlaceholderCount = await page.getByRole('status').filter({ hasText: '正在打开页面' }).count()

    releasePage()
    await page.getByRole('heading', { name: '设置', exact: true }).waitFor()
    out.placeholderAfterRelease = await page.getByRole('status').filter({ hasText: '正在打开页面' }).count()
    await page.getByRole('button', { name: /阅读字体/ }).click()
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    out.storePlaceholderCount = await page.getByText('正在加载…', { exact: true }).count()
    out.settingsHeadingVisible = await page.getByRole('heading', { name: '设置', exact: true }).isVisible()

    releaseStore()
    await page.getByRole('heading', { name: '阅读字体', exact: true }).waitFor()
    await page.getByRole('button', { name: '返回', exact: true }).click()
    await page.getByRole('heading', { name: '设置', exact: true }).waitFor()
    out.loadedDock = await dock.boundingBox()

    // 暖路径：设置页已加载后切回去再进一次，dock 位置不能再变。
    await page.getByRole('button', { name: '速闻', exact: true }).click()
    await page.getByRole('button', { name: '我的', exact: true }).click()
    await page.getByRole('heading', { name: '设置', exact: true }).waitFor()
    out.warmDock = await dock.boundingBox()
    return out
  }, server.resolvedUrls.local[0])

  const { initialDock, pendingDock, loadedDock, warmDock } = observed
  assert.ok(initialDock.y > 650, 'the dock initially sits at the bottom')
  assert.deepEqual(observed.dockLabels, ['速闻', '我的'],
    `default dock must stay 速闻/我的 with the watch entry off (got ${JSON.stringify(observed.dockLabels)})`)
  assert.equal(observed.watchEntryCount, 0,
    'watch entry must not appear while showWatchTab is off by default')
  assert.ok(Math.abs(pendingDock.y - initialDock.y) < 1,
    `cold tab navigation must keep the dock at the bottom (${initialDock.y} -> ${pendingDock.y})`)
  // 冷 tab 期间显示加载态是 17aaecd 定下的行为；这里验的是它不遮挡底栏、且模块到位后消失。
  assert.equal(observed.pendingPlaceholderCount, 1,
    'a cold tab shows exactly one loading placeholder while its chunk is in flight')
  assert.equal(observed.placeholderAfterRelease, 0,
    'the cold-tab loading placeholder must give way once the tab chunk is ready')
  assert.equal(observed.storePlaceholderCount, 0,
    'a cold settings page must not replace the settings menu with a loading placeholder')
  assert.equal(observed.settingsHeadingVisible, true,
    'the settings menu remains usable until a cold destination is ready')
  assert.ok(Math.abs(loadedDock.y - initialDock.y) < 1,
    'the loaded settings page keeps the same dock position')
  assert.ok(Math.abs(warmDock.y - initialDock.y) < 1,
    'warm tab navigation keeps the dock at the bottom')
  console.log('Cold and warm tab navigation preserve content and dock geometry')
} finally {
  await session?.close()
  await server.close()
}
