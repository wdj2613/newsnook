import assert from 'node:assert/strict'
import { access } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { createBrowserSession, probeBrowserMcp, skipNotice } from './lib/browserMcp.mjs'

/**
 * 确认框卡片的几何契约（真实 Chromium 计算布局）。
 *
 * 背景：确认框卡片只有 `max-w-sm`，没有 max-height。标题是整句文章名、
 * 正文是长提示时，卡片被 `items-center` 居中原样撑高；320px 高的横屏 / 分屏
 * 视口下上下同时溢出——取消与确定按钮落在屏幕外，危险操作既点不到也退不掉。
 *
 * 本用例固定四条：
 * 1. 卡片永远完整落在视口内（上边界 ≥ 0，下边界 ≤ 视口高）；
 * 2. 两个按钮都完整落在视口内；
 * 3. 按钮高度不低于「不溢出视口」时的基准值 —— 压缩的是正文滚动区，不是按钮；
 * 4. 被压住的只有中间正文区：卡片自身不滚，正文区产生内部滚动。
 *
 * 与其它浏览器用例一致：MCP 不可达时明确跳过，不把环境缺失报成缺陷。
 */
if (!(await probeBrowserMcp())) {
  console.log(skipNotice('dialog-card-height'))
  process.exit(0)
}

const fixturePath = resolve('scripts/dialog-card-height.fixture.html')
/** 先量基准（足够高、不触发钳制），再量必须被钳制的窄高档位。 */
const BASELINE = { width: 390, height: 844 }
const VIEWPORTS = [
  { width: 568, height: 320 }, // 横屏 / 分屏：finding 里复现问题的那一档
  { width: 390, height: 320 },
  { width: 320, height: 568 }, // 最窄宽度：标题必须单行省略而不是挤压按钮
]

let server
let session
try {
  await access(fixturePath)
  // 夹具由 Vite 自己的 dev server 直接提供（html 里 `import '/src/index.css'`
  // 与 TSX 都需要 Vite 转换，自己写中间件塞 html 会把裸模块名漏给浏览器）。
  server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
  await server.listen()
  const url = `http://127.0.0.1:${server.httpServer.address().port}/scripts/dialog-card-height.fixture.html`
  session = await createBrowserSession({ label: 'dialog-card-height' })

  const measured = await session.run(
    async (page, input) => {
      /** 在某个视口下加载夹具并采集几何量。 */
      const sample = async (viewport) => {
        await page.setViewportSize(viewport)
        await page.goto(input.url)
        await page.waitForFunction(() => window.__dialogFixtureReady === true)
        return page.evaluate(() => {
          const card = document.querySelector('[role="dialog"]')
          const title = document.getElementById('ink-confirm-title')
          const body = title.nextElementSibling
          const box = (element) => {
            const rect = element.getBoundingClientRect()
            return {
              top: Math.round(rect.top * 100) / 100,
              bottom: Math.round(rect.bottom * 100) / 100,
              height: Math.round(rect.height * 100) / 100,
              left: Math.round(rect.left * 100) / 100,
              right: Math.round(rect.right * 100) / 100,
            }
          }
          const cardStyle = getComputedStyle(card)
          return {
            viewport: { width: innerWidth, height: innerHeight },
            card: box(card),
            title: box(title),
            buttons: [...card.querySelectorAll('button')].map(box),
            cardOverflowY: cardStyle.overflowY,
            bodyOverflowY: getComputedStyle(body).overflowY,
            bodyScrolls: body.scrollHeight > body.clientHeight,
            dangerClass: card.querySelector('.history-archive-sheet-danger') !== null,
            confirmBackground: getComputedStyle([...card.querySelectorAll('button')].at(-1)).backgroundColor,
          }
        })
      }

      const baseline = await sample(input.baseline)
      const clamped = []
      for (const viewport of input.viewports) clamped.push(await sample(viewport))
      return { baseline, clamped }
    },
    { url, baseline: BASELINE, viewports: VIEWPORTS },
  )

  const { baseline, clamped } = measured
  assert.equal(baseline.buttons.length, 2, '基准视口下必须渲染取消与确定两个按钮')
  const baseButtonHeight = Math.max(...baseline.buttons.map(button => button.height))

  for (const [index, sample] of clamped.entries()) {
    const label = `${VIEWPORTS[index].width}x${VIEWPORTS[index].height}`

    assert.ok(sample.card.top >= 0, `${label}: 卡片上边界不得溢出视口（实测 top=${sample.card.top}）`)
    assert.ok(
      sample.card.bottom <= sample.viewport.height,
      `${label}: 卡片下边界不得溢出视口（实测 bottom=${sample.card.bottom} > ${sample.viewport.height}）`,
    )
    assert.ok(sample.card.height > 0, `${label}: 卡片必须有可见高度`)

    assert.equal(sample.buttons.length, 2, `${label}: 取消与确定两个按钮都必须渲染`)
    for (const [buttonIndex, button] of sample.buttons.entries()) {
      assert.ok(
        button.top >= 0 && button.bottom <= sample.viewport.height,
        `${label}: 第 ${buttonIndex + 1} 个按钮必须完整落在视口内（${button.top}–${button.bottom}）`,
      )
      assert.ok(
        button.height >= baseButtonHeight - 0.5,
        `${label}: 第 ${buttonIndex + 1} 个按钮不得被压扁（${button.height} < 基准 ${baseButtonHeight}）`,
      )
    }

    assert.ok(sample.title.bottom <= sample.card.bottom, `${label}: 标题必须在卡片内`)
    assert.equal(sample.cardOverflowY, 'hidden', `${label}: 卡片自身不滚，滚动必须发生在正文区`)
    assert.equal(sample.bodyOverflowY, 'auto', `${label}: 正文区必须是可滚动的内层容器`)
    assert.ok(sample.bodyScrolls, `${label}: 长文案必须在正文区产生内部滚动，而不是把卡片撑高`)

    // danger 由属性驱动：确认钮确实挂上强调色类，且取到的是主题强调色而非透明。
    assert.equal(sample.dangerClass, true, `${label}: danger 必须驱动确认钮的强调色类名`)
    assert.notEqual(sample.confirmBackground, 'rgba(0, 0, 0, 0)', `${label}: 危险确认钮的背景不得是透明`)
  }

  console.log(
    `dialog card height: ${VIEWPORTS.length} viewports clamp the card inside the viewport and keep buttons reachable`,
  )
} finally {
  await session?.close()
  await server?.close()
}
