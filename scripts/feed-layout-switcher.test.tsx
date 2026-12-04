import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseHTML } from 'linkedom'
import React, { act } from 'react'

const { window } = parseHTML('<html><body><div id="root"></div></body></html>')
window.requestAnimationFrame = (cb: FrameRequestCallback) => setTimeout(cb, 0) as unknown as number
window.cancelAnimationFrame = (id: number) => clearTimeout(id)
Object.assign(globalThis, {
  window,
  document: window.document,
  Node: window.Node,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  requestAnimationFrame: window.requestAnimationFrame,
  cancelAnimationFrame: window.cancelAnimationFrame,
  React,
  IS_REACT_ACT_ENVIRONMENT: true,
})

const { createRoot } = await import('react-dom/client')
const { FeedLayoutSwitcher } = await import('../src/components/FeedLayoutSwitcher')
const root = createRoot(document.getElementById('root')!)

let currentLayout = 'cards' as const
let lastChangedLayout: string | null = null

await act(async () => {
  root.render(
    <FeedLayoutSwitcher
      layout={currentLayout}
      onChange={(next) => {
        lastChangedLayout = next
      }}
    />,
  )
})

const container = document.getElementById('root')!
const radioGroup = container.querySelector('[role="radiogroup"]')
assert.ok(radioGroup, '布局切换器必须具有 radiogroup 语义')
assert.equal(radioGroup.getAttribute('aria-label'), '视图布局')

const buttons = container.querySelectorAll('button[role="radio"]')
assert.equal(buttons.length, 2, '必须提供卡片与列表两个选项按钮')

const cardsButton = buttons[0] as HTMLButtonElement
const listButton = buttons[1] as HTMLButtonElement

assert.equal(cardsButton.getAttribute('aria-label'), '卡片视图')
assert.equal(cardsButton.getAttribute('aria-checked'), 'true', '卡片模式下卡片选项应为选中状态')
assert.equal(listButton.getAttribute('aria-label'), '列表视图')
assert.equal(listButton.getAttribute('aria-checked'), 'false', '卡片模式下列表选项应为未选中状态')

// 点击已激活的卡片按钮，应幂等不触发变更
lastChangedLayout = null
await act(async () => {
  cardsButton.click()
})
assert.equal(lastChangedLayout, null, '点击当前已选中的卡片选项不应重复触发变更')

// 点击列表按钮，应触发切换为 classic
await act(async () => {
  listButton.click()
})
assert.equal(lastChangedLayout, 'classic', '点击列表按钮应触发 classic 布局切换')

// 更新为 classic 布局并重新渲染
currentLayout = 'classic'
await act(async () => {
  root.render(
    <FeedLayoutSwitcher
      layout={currentLayout}
      onChange={(next) => {
        lastChangedLayout = next
      }}
    />,
  )
})

assert.equal(cardsButton.getAttribute('aria-checked'), 'false', '经典模式下卡片选项应为未选中状态')
assert.equal(listButton.getAttribute('aria-checked'), 'true', '经典模式下列表选项应为选中状态')

// 点击卡片按钮，应触发切换为 cards
lastChangedLayout = null
await act(async () => {
  cardsButton.click()
})
assert.equal(lastChangedLayout, 'cards', '点击卡片按钮应触发 cards 布局切换')

// 验证 FeedScreen 顶部集成：当传入 onHomeFeedLayoutChange 时，顶部应渲染布局切换器
window.matchMedia = ((_query: string) => ({
  matches: false,
  addEventListener() {},
  removeEventListener() {},
})) as any
Object.assign(globalThis, { MutationObserver: window.MutationObserver })

const { FeedScreen } = await import('../src/screens/FeedScreen')

// 速闻顶栏重建（t3）：布局切换器与品牌标语已从 FeedScreen 顶栏移除。
// 组件本体的行为（上面第 1–4 段）继续保留断言；这里改为断言「顶栏不再渲染它们」，
// 布局切换入口仍在 设置 → 外观「首页布局」。
const renderFeed = async (layout: 'cards' | 'classic') => {
  await act(async () => {
    root.render(
      <FeedScreen
        title="有所闻X"
        caption="科技资讯"
        articles={[]}
        statuses={[]}
        refreshing={false}
        readIds={new Set()}
        laterIds={new Set()}
        homeFeedLayout={layout}
        onOpen={() => {}}
        onRefresh={async () => {}}
      />,
    )
  })
}

for (const layout of ['cards', 'classic'] as const) {
  await renderFeed(layout)
  assert.equal(
    container.querySelector('[role="radiogroup"][aria-label="视图布局"]'),
    null,
    `${layout} 模式下速闻顶栏都不得再渲染视图布局切换器`,
  )
  assert.equal(
    container.querySelectorAll('button[role="radio"]').length,
    0,
    `${layout} 模式下顶栏不得残留布局选项按钮`,
  )
  assert.equal(
    container.textContent?.includes('更大的世界，更好的判断'),
    false,
    `${layout} 模式下顶栏标语「更大的世界，更好的判断」必须已移除`,
  )
  assert.equal(
    container.querySelector('.items-end.gap-1\\.5'),
    null,
    `${layout} 模式下不得再渲染品牌标语容器`,
  )
  assert.equal(
    container.querySelector('svg[data-brand-logo="tight"]'),
    null,
    `${layout} 模式下速闻顶栏不得再渲染 tight BrandLogo（组件本体测试见 test:home-feed-layout）`,
  )
  // 顶栏现在是共享 TitleBar：大字 + 同行小字，右侧至多一个元素。
  const row = container.querySelector('.titlebar-row')
  assert.ok(row, `${layout} 模式下速闻顶栏必须使用共享 .titlebar-row 结构`)
  assert.ok(row!.querySelector('h1.titlebar-title'), `${layout} 模式下顶栏必须有大字标题`)
  assert.ok(row!.querySelector('p.titlebar-meta'), `${layout} 模式下顶栏必须有同行小字（篇数）`)
  assert.ok(
    (row!.querySelector('.titlebar-trailing')?.children.length ?? 0) <= 1,
    `${layout} 模式下顶栏右侧至多一个元素`,
  )
}

// 布局切换入口没有消失，只是搬到 设置 → 外观「首页布局」：
// 保留对源码的接线断言，避免「顶栏删掉后功能也跟着丢了」。
const appearanceSource = readFileSync('src/screens/settings/ReadingAppearanceScreen.tsx', 'utf8')
assert.match(appearanceSource, /title="首页布局"/, '设置 → 外观必须仍有「首页布局」分组')
assert.match(appearanceSource, /onHomeFeedLayoutChange/, '外观页仍接线布局切换回调')

console.log('feed-layout-switcher: 组件行为保留 + 速闻顶栏不再渲染切换器/标语/品牌行 OK')
