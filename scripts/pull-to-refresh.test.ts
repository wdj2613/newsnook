import assert from 'node:assert/strict'

import {
  MAX_PULL_PX,
  PULL_THRESHOLD_PX,
  REFRESH_HOLD_PX,
  pullStripFrame,
  resistedPullDistance,
} from '../src/lib/pullToRefresh'

assert.equal(resistedPullDistance(-10), 0)
assert.equal(resistedPullDistance(0), 0)
assert.ok(resistedPullDistance(20) > 0)
assert.ok(resistedPullDistance(20) < 20)
assert.ok(resistedPullDistance(120) >= PULL_THRESHOLD_PX)
assert.ok(resistedPullDistance(240) > resistedPullDistance(120))
assert.ok(resistedPullDistance(10_000) <= MAX_PULL_PX)

// 提示条只占内容让出的空间：任何位移（含收拢过渡帧、异常输入）都不得比位移更高，
// 否则「正在取回」等文案会越过内容顶部压在文章上。
for (let distance = -20; distance <= MAX_PULL_PX + 40; distance += 1) {
  const { offset, height, contentOpacity } = pullStripFrame(distance)
  assert.ok(offset >= 0, `offset must be clamped at ${distance}`)
  assert.ok(offset <= MAX_PULL_PX, `offset must be capped at ${distance}`)
  assert.equal(height, offset, `indicator height must equal content offset at ${distance}`)
  assert.ok(contentOpacity >= 0 && contentOpacity <= 1)
}

assert.deepEqual(pullStripFrame(Number.NaN), { offset: 0, height: 0, contentOpacity: 0 })
assert.deepEqual(pullStripFrame(Number.POSITIVE_INFINITY), {
  offset: MAX_PULL_PX,
  height: MAX_PULL_PX,
  contentOpacity: 1,
})

// 松手后的保持态：位移与条高都是 REFRESH_HOLD_PX，进度文案完全显现。
const held = pullStripFrame(REFRESH_HOLD_PX)
assert.equal(held.offset, REFRESH_HOLD_PX)
assert.equal(held.height, REFRESH_HOLD_PX)
assert.equal(held.contentOpacity, 1)

// 收拢末态：位移与条高同时归零，提示随之消失。
assert.deepEqual(pullStripFrame(0), { offset: 0, height: 0, contentOpacity: 0 })

console.log('pull-to-refresh: ok')
