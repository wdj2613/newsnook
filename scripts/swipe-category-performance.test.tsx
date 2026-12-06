import assert from 'node:assert/strict'
import React, { act, useRef, useState } from 'react'
import { parseHTML } from 'linkedom'

import { useSwipeCategory } from '../src/hooks/useSwipeCategory'
import {
  EDGE_MAX_RATIO,
  commitDurationMs,
  edgeDampedOffset,
  settleDurationMs,
} from '../src/lib/swipeDamping'

const { window } = parseHTML('<!doctype html><html><body><div id="root"></div></body></html>')
Object.assign(globalThis, {
  window,
  document: window.document,
  Node: window.Node,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  React,
  IS_REACT_ACT_ENVIRONMENT: true,
})
const frames = new Map<number, FrameRequestCallback>()
let frameId = 0
window.innerWidth = 360
window.requestAnimationFrame = (cb) => {
  frames.set(++frameId, cb)
  return frameId
}
window.cancelAnimationFrame = (id) => {
  frames.delete(id)
}
const flush = () => {
  const callbacks = [...frames.values()]
  frames.clear()
  callbacks.forEach((cb) => cb(0))
}

/* ---- 阻尼纯函数契约 ---- */

assert.equal(edgeDampedOffset(0, 360), 0, 'zero drag stays at zero')
const dampedMid = edgeDampedOffset(-120, 360)
assert.ok(dampedMid < -1, 'edge drag still follows the finger a little')
assert.ok(Math.abs(dampedMid) < 120, 'edge drag is damped before the finger distance')
assert.ok(
  Math.abs(edgeDampedOffset(-1200, 360)) < 360 * EDGE_MAX_RATIO + 1,
  'edge drag asymptotically stops at the maximum offset',
)
assert.ok(
  Math.abs(edgeDampedOffset(-2000, 360)) > Math.abs(edgeDampedOffset(-400, 360)),
  'edge resistance grows monotonically with finger travel',
)
assert.ok(
  commitDurationMs(200, 360, 1.2) < commitDurationMs(200, 360, 0),
  'a faster release shortens the commit animation',
)
assert.ok(
  commitDurationMs(10, 360, 0) >= 120 && commitDurationMs(360, 360, 0) <= 280,
  'commit duration stays inside its clamp',
)
assert.ok(
  settleDurationMs(20, 360, 0) >= 140 && settleDurationMs(360, 360, 0) <= 300,
  'settle duration stays inside its clamp',
)

/* ---- 手势行为契约 ---- */

const { createRoot } = await import('react-dom/client')
const root = createRoot(document.getElementById('root')!)
const commits: string[] = []
const phases: string[] = []
const compositorFrames: number[] = []
const boundaryOnCommit: string[] = []
let renders = 0
/** 模拟原生滚动容器：只关心 hook 是否在横滑时把 scrollTop 拉回起点。 */
let scrollTop = 0
const scrollWrites: number[] = []
const scrollSurface = {
  get scrollTop() {
    return scrollTop
  },
  set scrollTop(value: number) {
    scrollTop = value
    scrollWrites.push(value)
  },
} as unknown as HTMLElement

function Fixture() {
  renders++
  const [activeKey, setActiveKey] = useState('first')
  const containerRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLElement | null>(scrollSurface)
  const { dragX, transitionMs } = useSwipeCategory({
    containerRef,
    scrollRef,
    activeKey,
    reduced: true,
    canGo: () => true,
    onCommit: (direction) => {
      boundaryOnCommit.push(
        document.querySelector<HTMLElement>('[data-current]')?.style.transform ?? '',
      )
      commits.push(direction)
      setActiveKey((current) => (current === 'first' ? 'second' : 'first'))
    },
    onDragFrame: (offset) => compositorFrames.push(offset),
    onPhaseChange: (phase) => phases.push(phase),
  })
  return (
    <div data-parent>
      <div
        ref={containerRef}
        data-track
        data-drag-x={dragX}
        data-transition={transitionMs}
        style={{ touchAction: 'pan-y' }}
      >
        <div data-swipe-layer="current" data-current />
        <div data-swipe-layer="next" data-next />
      </div>
    </div>
  )
}
await act(async () => root.render(<Fixture />))
const parent = document.querySelector('[data-parent]') as HTMLElement
const track = document.querySelector('[data-track]') as HTMLElement
const currentLayer = document.querySelector('[data-current]') as HTMLElement
const nextLayer = document.querySelector('[data-next]') as HTMLElement
let reads = 0
Object.defineProperty(parent, 'clientWidth', {
  configurable: true,
  get() {
    reads++
    return 360
  },
})
Object.defineProperty(track, 'clientWidth', {
  configurable: true,
  get() {
    reads++
    return 360
  },
})

async function touch(type: string, x: number, y = 200, timestamp?: number) {
  const point = { identifier: 1, clientX: x, clientY: y }
  const event = new window.Event(type, { bubbles: true, cancelable: true })
  if (timestamp !== undefined) Object.defineProperty(event, 'timeStamp', { value: timestamp })
  Object.assign(event, {
    touches: Object.assign(type === 'touchend' ? [] : [point], {
      item(index: number) {
        return this[index] ?? null
      },
    }),
    changedTouches: Object.assign(type === 'touchend' ? [point] : [], {
      item(index: number) {
        return this[index] ?? null
      },
    }),
  })
  await act(async () => {
    track.dispatchEvent(event)
    flush()
  })
  return event.defaultPrevented
}

for (let index = 0; index < 8; index++) {
  await touch('touchstart', 280)
  await touch('touchend', 280)
}
assert.equal(reads, 0, 'touchstart reuses the measured width until resize, without synchronous layout reads')
await touch('touchstart', 280, 200, 1000)
await touch('touchmove', 260, 200, 1200)
await touch('touchmove', 250, 200, 1400)
await touch('touchend', 250, 200, 1408)
assert.equal(commits.length, 0, 'a slow short drag must not be mistaken for a fast fling')

// 纵向手势留给浏览器原生滚动：不阻止、不接管，也不触发换页。
scrollTop = 0
await touch('touchstart', 280, 200)
const verticalBlocked = await touch('touchmove', 274, 270)
assert.equal(verticalBlocked, false, 'vertical gestures are never default-prevented')
assert.equal(commits.length, 0, 'vertical gestures never switch channel')
await touch('touchend', 274, 270)

// 横向手势：锁定后阻止原生纵向滚动，并把原生手势已经滚掉的 scrollTop 拉回起点。
scrollTop = 0
await touch('touchstart', 280)
scrollTop = 24
const horizontalBlocked = await touch('touchmove', 140)
assert.equal(horizontalBlocked, true, 'once horizontal wins, the gesture blocks native vertical panning')
assert.equal(scrollTop, 0, 'horizontal lock restores the scrollTop captured at touchstart')
assert.equal(track.dataset.dragX, '0', 'finger movement no longer re-renders the React feed')
assert.equal(currentLayer.style.transform, 'translate3d(-140px, 0, 0)', 'composited feed still moves with the finger')
assert.doesNotMatch(currentLayer.style.transform, /translateY/, 'the article list never moves vertically')

const rendersBeforeContinuousDrag = renders
for (let x = 130; x >= 30; x -= 5) {
  await touch('touchmove', x)
  assert.equal(currentLayer.style.transform, `translate3d(${x - 280}px, 0, 0)`, 'only the current composite layer tracks each pointer frame')
  assert.equal(nextLayer.style.transform, `translate3d(calc(${x - 280}px + 100%), 0, 0)`, 'the next composite layer follows precisely')
  assert.equal(track.style.getPropertyValue('--feed-swipe-x'), '', 'no inherited CSS variable invalidates every article')
}
assert.equal(renders - rendersBeforeContinuousDrag, 0, 'continuous drag never reconciles the article feed')
assert.ok(compositorFrames.length >= 20, 'the swipe compositor still receives every touch frame')
assert.equal(compositorFrames.at(-1), -250, 'the final touch offset reaches the rail compositor')
assert.ok(phases.includes('dragging'), 'the hook reports the dragging phase')
await touch('touchend', 30)
assert.deepEqual(commits, ['next'])
assert.equal(boundaryOnCommit[0], 'translate3d(-360px, 0, 0)', 'outgoing preview stays fully visible until React replaces the page')
assert.equal(track.dataset.dragX, '0', 'commit resets the previous category transform after DOM commit')
assert.ok(phases.includes('committing'), 'the hook reports the committing phase')
assert.ok(phases.includes('idle'), 'the hook returns to idle once the commit lands')

// 松手触发回弹：不换页，但阶段依次是 dragging → settling → idle。
await touch('touchstart', 280, 200, 3000)
await touch('touchmove', 262, 200, 3050)
await touch('touchend', 262, 200, 3100)
assert.equal(commits.length, 1, 'a damped short drag settles instead of switching')
assert.ok(phases.includes('settling'), 'the hook reports the settling phase')

// 快速轻甩仍然换页（速度阈值不变）。
await touch('touchstart', 280, 200, 4000)
await touch('touchmove', 240, 200, 4020)
await touch('touchend', 240, 200, 4030)
assert.deepEqual(commits, ['next', 'next'], 'a genuine short fast fling still switches category')
assert.equal(currentLayer.style.transform, '', 'the idle scroll surface leaves the compositor layer')

await act(async () => root.unmount())
console.log(
  'swipe-category-performance: horizontal-only lock, adaptive damping and unchanged gesture semantics OK',
)
