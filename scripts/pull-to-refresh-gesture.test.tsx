import assert from 'node:assert/strict'
import React, { act, useRef } from 'react'
import { parseHTML } from 'linkedom'
import { usePullToRefresh } from '../src/hooks/usePullToRefresh'
import { PULL_CIRCLE_CIRCUMFERENCE } from '../src/lib/pullToRefresh'

const { window } = parseHTML('<!doctype html><html><body></body></html>')
Object.assign(globalThis, {
  window, document: window.document, Node: window.Node, Element: window.Element,
  HTMLElement: window.HTMLElement, React, IS_REACT_ACT_ENVIRONMENT: true,
})
const frames = new Map<number, FrameRequestCallback>()
let frameId = 0
window.requestAnimationFrame = (cb) => { frames.set(++frameId, cb); return frameId }
window.cancelAnimationFrame = (id) => { frames.delete(id) }
// 下拉不再位移列表，顶边判定只需内容层自己的顶边（可通过 dataset 模拟已滚出视口）。
window.HTMLElement.prototype.getBoundingClientRect = function () {
  return { top: Number(this.dataset.contentTop ?? 0) } as DOMRect
}
const { createRoot } = await import('react-dom/client')
const host = document.createElement('div')
document.body.append(host)
const root = createRoot(host)
let refreshes = 0
/** 每个用例可替换的刷新实现与看守时长（默认一秒内必落定）。 */
let refreshImpl: () => Promise<void> | void = () => { refreshes++ }
let fixtureReduced = true
let fixtureWatchdogMs = 20
function Fixture() {
  const surfaceRef = useRef<HTMLDivElement>(null)
  const { containerRef, indicatorRef, phase } = usePullToRefresh({
    onRefresh: () => refreshImpl(),
    surfaceRef,
    reduced: fixtureReduced,
    watchdogMs: fixtureWatchdogMs,
  })
  return <div data-ancestor><div ref={indicatorRef} data-phase={phase} />
    <div ref={containerRef} data-scroller><div ref={surfaceRef} data-content><div data-nested>News</div></div></div>
  </div>
}
let scroller: HTMLElement
let nested: HTMLElement
let ancestor: HTMLElement
const phase = () => host.querySelector('[data-phase]')!.getAttribute('data-phase')
const content = () => host.querySelector('[data-content]') as HTMLElement
const flushFrames = () => { const pending = [...frames.values()]; frames.clear(); pending.forEach((cb) => cb(0)) }
async function touch(type: string, y = 0, cancelable = true, target = nested, x = 100) {
  const event = new window.Event(type, { bubbles: true, cancelable })
  Object.assign(event, { touches: type === 'touchend' || type === 'touchcancel' ? [] : [{ clientX: x, clientY: y }] })
  await act(async () => { target.dispatchEvent(event); await Promise.resolve() })
  return event.defaultPrevented
}
async function mount() {
  await act(async () => { root.render(null) })
  refreshes = 0
  refreshImpl = () => { refreshes++ }
  fixtureReduced = true
  fixtureWatchdogMs = 20
  await act(async () => { root.render(<Fixture />) })
  scroller = host.querySelector('[data-scroller]') as HTMLElement
  nested = host.querySelector('[data-nested]') as HTMLElement
  ancestor = host.querySelector('[data-ancestor]') as HTMLElement
  for (const node of [nested, scroller, ancestor, document.body, document.documentElement]) node.scrollTop = 0
  Object.defineProperty(scroller, 'clientTop', { value: 0 })
}
let failures = 0
async function check(name: string, run: () => Promise<void>) {
  await mount()
  try { await run(); console.log(`ok: ${name}`) }
  catch (error) { failures++; console.error(`FAIL: ${name}`, error) }
}
await check('a new downward gesture in the middle leaves native scrolling alone', async () => {
  scroller.scrollTop = 240
  await touch('touchstart')
  assert.equal(await touch('touchmove', 200), false)
  scroller.scrollTop = 0 // Reaching the top during this same contact must not arm refresh.
  assert.equal(await touch('touchmove', 400), false)
  await touch('touchend')
  assert.equal(refreshes, 0)
  assert.equal(phase(), 'idle')
})
await check('an upward start followed by a reversal stays native for the entire contact', async () => {
  await touch('touchstart', 200)
  assert.equal(await touch('touchmove', 100), false)
  assert.equal(await touch('touchmove', 400), false)
  await touch('touchend')
  assert.equal(refreshes, 0)
})
await check('browser-owned noncancelable movement cannot become a refresh', async () => {
  await touch('touchstart')
  await touch('touchmove', 200, false)
  flushFrames()
  assert.equal(phase(), 'idle')
  assert.equal(content().style.transform, '')
  await touch('touchend')
  assert.equal(refreshes, 0)
})
for (const owner of ['ancestor', 'nested'] as const) {
  await check(`a scrolled ${owner} cannot be mistaken for the top`, async () => {
    ;(owner === 'ancestor' ? ancestor : nested).scrollTop = 150
    await touch('touchstart')
    assert.equal(await touch('touchmove', 200), false)
    await touch('touchend')
    assert.equal(refreshes, 0)
  })
}
await check('content still above the viewport cannot be treated as the top', async () => {
  content().dataset.contentTop = '-120'
  await touch('touchstart')
  assert.equal(await touch('touchmove', 200), false)
  await touch('touchend')
  assert.equal(refreshes, 0)
})
await check('losing the top after ready clears phase and pending paint before the next contact', async () => {
  await touch('touchstart')
  await touch('touchmove', 200)
  assert.equal(phase(), 'ready')
  scroller.scrollTop = 150
  assert.equal(await touch('touchmove', 220), false)
  flushFrames()
  assert.equal(phase(), 'idle')
  assert.equal(content().style.transform, '')
  assert.equal(host.querySelector<HTMLElement>('[data-phase]')!.style.getPropertyValue('--pull-progress'), '')
  await touch('touchend')
  scroller.scrollTop = 0
  await touch('touchstart')
  await touch('touchend')
  assert.equal(refreshes, 0, 'a tap must not reuse a previous ready phase')
})
await check('release must recheck the top even without another move event', async () => {
  await touch('touchstart')
  await touch('touchmove', 200)
  scroller.scrollTop = 100
  await touch('touchend')
  assert.equal(refreshes, 0)
  assert.equal(phase(), 'idle')
})
await check('pull movement does not synchronously force geometry reads for each touch frame', async () => {
  await touch('touchstart')
  const originalRect = window.HTMLElement.prototype.getBoundingClientRect
  const originalComputed = window.getComputedStyle
  let layouts = 0
  let computedStyles = 0
  window.HTMLElement.prototype.getBoundingClientRect = function (...args: []) {
    layouts++
    return originalRect.apply(this, args)
  }
  window.getComputedStyle = ((...args: Parameters<typeof getComputedStyle>) => {
    computedStyles++
    return originalComputed(...args)
  }) as typeof getComputedStyle
  try {
    for (let y = 12; y < 200; y += 14) await touch('touchmove', y)
    assert.equal(layouts, 0, 'the gesture must not measure geometry on every move')
    assert.equal(computedStyles, 0, 'the gesture must not inspect transform matrices on every move')
  } finally {
    window.HTMLElement.prototype.getBoundingClientRect = originalRect
    window.getComputedStyle = originalComputed
    await touch('touchend')
  }
})
await check('a legitimate pull at the top refreshes exactly once and resets', async () => {
  await touch('touchstart')
  assert.equal(await touch('touchmove', 200), true)
  flushFrames()
  assert.equal(content().style.transform, '', 'the article list must not move with the pull')
  assert.ok(!scroller.style.transform, 'the scroll viewport must stay stationary')
  await touch('touchend')
  await touch('touchend')
  assert.equal(refreshes, 1)
  assert.equal(phase(), 'idle')
  assert.equal(content().style.transform, '')
})
await check('a pull must not conceal an underlying content offset on release', async () => {
  await touch('touchstart')
  await touch('touchmove', 200)
  flushFrames()
  content().dataset.contentTop = '-80' // The list no longer moves, so this stays above the viewport.
  await touch('touchend')
  assert.equal(refreshes, 0)
  assert.equal(phase(), 'idle')
})
await check('horizontal movement cancels refresh ownership', async () => {
  await touch('touchstart')
  assert.equal(await touch('touchmove', 10, true, nested, 300), false)
  await touch('touchmove', 200)
  await touch('touchend')
  assert.equal(refreshes, 0)
})
const setVisibility = async (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  await act(async () => { document.dispatchEvent(new window.Event('visibilitychange')) })
}
await check('the blocking listener re-arms after scrolling back to the top', async () => {
  scroller.scrollTop = 400
  await act(async () => { scroller.dispatchEvent(new window.Event('scroll')) })
  assert.equal(await touch('touchmove', 200), false, 'a scrolled list keeps native scrolling')
  scroller.scrollTop = 0
  await act(async () => { scroller.dispatchEvent(new window.Event('scroll')) })
  await touch('touchstart')
  assert.equal(await touch('touchmove', 200), true, 'back at the top the pull owns the gesture again')
  flushFrames()
  await touch('touchend')
  assert.equal(refreshes, 1)
})
await check('backgrounding a pull clears the circle without stranding any list transform', async () => {
  fixtureReduced = false
  await act(async () => { root.render(null) })
  await act(async () => { root.render(<Fixture />) })
  scroller = host.querySelector('[data-scroller]') as HTMLElement
  nested = host.querySelector('[data-nested]') as HTMLElement
  ancestor = host.querySelector('[data-ancestor]') as HTMLElement
  for (const node of [nested, scroller, ancestor, document.body, document.documentElement]) node.scrollTop = 0
  Object.defineProperty(scroller, 'clientTop', { value: 0 })

  const indicator = host.querySelector<HTMLElement>('[data-phase]')!
  await touch('touchstart')
  await touch('touchmove', 40)
  flushFrames()
  assert.equal(content().style.transform, '', 'the pull must never translate the content layer')
  assert.ok(Number.parseFloat(indicator.style.getPropertyValue('--pull-progress')) > 0)
  await setVisibility('hidden')
  assert.equal(content().style.transform, '')
  assert.equal(content().style.willChange, '')
  assert.equal(phase(), 'idle')
  assert.equal(indicator.style.getPropertyValue('--pull-progress'), '')
  await setVisibility('visible')
  assert.equal(phase(), 'idle')
  await touch('touchend')
  assert.equal(refreshes, 0, 'an interrupted pull must not fire a refresh')
  // 事后仍可正常下拉：列表从未有位移，下次下拉从零开始。
  await touch('touchstart')
  assert.equal(await touch('touchmove', 200), true)
  flushFrames()
  await touch('touchend')
  assert.equal(refreshes, 1)
})
await check('a refresh that never settles cannot lock the gesture in refreshing', async () => {
  let calls = 0
  refreshImpl = () => { calls++; return new Promise<void>(() => { /* 永不落定 */ }) }
  await touch('touchstart')
  await touch('touchmove', 200)
  flushFrames()
  await touch('touchend')
  assert.equal(phase(), 'refreshing')
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)) })
  assert.equal(phase(), 'idle', 'the watchdog must release the gesture')
  // 看守复位后必须能再次下拉。
  refreshImpl = () => { calls++ }
  await touch('touchstart')
  await touch('touchmove', 200)
  flushFrames()
  await touch('touchend')
  assert.equal(calls, 2)
  assert.equal(phase(), 'idle')
})
await check('a second pull during an in-flight refresh does not start another round', async () => {
  let calls = 0
  let release: () => void = () => {}
  refreshImpl = () => { calls++; return new Promise<void>((resolve) => { release = resolve }) }
  await touch('touchstart')
  await touch('touchmove', 200)
  flushFrames()
  await touch('touchend')
  assert.equal(phase(), 'refreshing')
  await touch('touchstart')
  await touch('touchmove', 220)
  await touch('touchend')
  assert.equal(calls, 1, 'the in-flight round must be reused, not restarted')
  assert.equal(phase(), 'refreshing')
  await act(async () => { release(); await Promise.resolve(); await Promise.resolve() })
  assert.equal(phase(), 'idle')
  assert.equal(content().style.transform, '')
})
const circleVar = (name: string, indicator = host.querySelector<HTMLElement>('[data-phase]')) => {
  const raw = indicator?.style.getPropertyValue(name) ?? ''
  return raw ? Number.parseFloat(raw) : 0
}
await check('the circle fills while the article list stays still', async () => {
  const indicator = host.querySelector<HTMLElement>('[data-phase]')!
  await touch('touchstart')
  await touch('touchmove', 40)
  flushFrames()
  assert.equal(content().style.transform, '', 'the article list must stay still')
  const progress = circleVar('--pull-progress', indicator)
  assert.ok(progress > 0 && progress < 1, 'a partial pull must partially fill the ring')
  const ringOffset = circleVar('--pull-ring-offset', indicator)
  assert.ok(
    ringOffset > 0 && ringOffset < PULL_CIRCLE_CIRCUMFERENCE,
    'the ring must be partially drawn, not full or empty',
  )
  await touch('touchmove', 400)
  flushFrames()
  assert.equal(circleVar('--pull-progress', indicator), 1, 'pulling past the threshold fills the ring')
  assert.equal(circleVar('--pull-ring-offset', indicator), 0)
  assert.equal(content().style.transform, '')
  await touch('touchend')
  assert.equal(refreshes, 1)
  assert.equal(phase(), 'idle')
  assert.equal(indicator.style.getPropertyValue('--pull-progress'), '', 'the circle collapses on release')
})
// Exercise the news screen's actual wiring too: removing its surfaceRef must fail this check.
window.matchMedia = ((query: string) => ({ matches: query.includes('reduced-motion'), addEventListener() {}, removeEventListener() {} })) as any
Object.assign(globalThis, { MutationObserver: window.MutationObserver })
const { FeedScreen } = await import('../src/screens/FeedScreen')
await act(async () => { root.render(null) })
refreshes = 0
await act(async () => {
  root.render(<FeedScreen title="测试新闻" caption="" articles={[]} statuses={[]}
    refreshing={false} readIds={new Set()} laterIds={new Set()}
    onOpen={() => {}} onRefresh={async () => { refreshes++ }} />)
})
scroller = host.querySelector('[data-scroll-surface]') as HTMLElement
assert.ok(scroller)
scroller.scrollTop = 0
Object.defineProperty(scroller, 'clientTop', { value: 0 })
const listBody = scroller.firstElementChild as HTMLElement
const feedIndicator = host.querySelector<HTMLElement>('[role="status"]')!
assert.ok(feedIndicator, 'FeedScreen must render the pull indicator')
assert.equal(feedIndicator.textContent, '', 'the pull indicator must not render visible text')
await touch('touchstart', 0, true, listBody)
await touch('touchmove', 200, true, listBody)
flushFrames()
assert.equal(scroller.style.transform, '', 'FeedScreen must keep its native scroll viewport stationary')
assert.equal(listBody.style.transform, '', 'FeedScreen must not translate the content layer')
assert.equal(circleVar('--pull-progress', feedIndicator), 1)
assert.equal(circleVar('--pull-ring-offset', feedIndicator), 0)
await touch('touchend', 200, true, listBody)
assert.equal(refreshes, 1)
console.log('ok: FeedScreen keeps the list still and fills the floating circle over the pull')
await act(async () => { root.unmount() })

console.log('pull-to-refresh-gesture: ok')
assert.equal(failures, 0, `${failures} gesture regressions failed`)
