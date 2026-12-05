import assert from 'node:assert/strict'

import {
  MAX_PULL_PX,
  PULL_CIRCLE_CIRCUMFERENCE,
  PULL_THRESHOLD_PX,
  pullCircleFrame,
  pullProgress,
  resistedPullDistance,
} from '../src/lib/pullToRefresh'

assert.equal(resistedPullDistance(-10), 0)
assert.equal(resistedPullDistance(0), 0)
assert.ok(resistedPullDistance(20) > 0)
assert.ok(resistedPullDistance(20) < 20)
assert.ok(resistedPullDistance(120) >= PULL_THRESHOLD_PX)
assert.ok(resistedPullDistance(240) > resistedPullDistance(120))
assert.ok(resistedPullDistance(10_000) <= MAX_PULL_PX)

// 列表不再位移：进度只把圆圈从空环推到满环。NaN 归零，超阈值封顶。
assert.equal(pullProgress(Number.NaN), 0)
assert.equal(pullProgress(-20), 0)
assert.equal(pullProgress(0), 0)
assert.ok(pullProgress(PULL_THRESHOLD_PX / 2) > 0)
assert.ok(pullProgress(PULL_THRESHOLD_PX / 2) < 1)
assert.equal(pullProgress(PULL_THRESHOLD_PX), 1)
assert.equal(pullProgress(PULL_THRESHOLD_PX * 10), 1)
assert.equal(pullProgress(Number.POSITIVE_INFINITY), 1)

// 进度单调递增，环偏移量始终落在 [0, 周长]，透明度和缩放始终可用。
let previousProgress = 0
for (let distance = -20; distance <= MAX_PULL_PX + 40; distance += 1) {
  const frame = pullCircleFrame(distance)
  assert.ok(frame.progress >= 0 && frame.progress <= 1, `progress must be clamped at ${distance}`)
  assert.ok(frame.progress >= previousProgress, `progress must be monotonic at ${distance}`)
  previousProgress = frame.progress
  assert.ok(
    frame.ringOffset >= -1e-9 && frame.ringOffset <= PULL_CIRCLE_CIRCUMFERENCE + 1e-9,
    `ring offset must stay within the circumference at ${distance}`,
  )
  assert.ok(frame.opacity >= 0 && frame.opacity <= 1, `opacity must be usable at ${distance}`)
  assert.ok(frame.scale > 0 && frame.scale <= 1, `scale must be usable at ${distance}`)
}

// 末态：未拉动时整圈为空，拉满时整圈填满。
assert.deepEqual(pullCircleFrame(Number.NaN), {
  progress: 0,
  ringOffset: PULL_CIRCLE_CIRCUMFERENCE,
  opacity: 0.25,
  scale: 0.72,
})
assert.deepEqual(pullCircleFrame(0), {
  progress: 0,
  ringOffset: PULL_CIRCLE_CIRCUMFERENCE,
  opacity: 0.25,
  scale: 0.72,
})
assert.deepEqual(pullCircleFrame(Number.POSITIVE_INFINITY), {
  progress: 1,
  ringOffset: 0,
  opacity: 1,
  scale: 1,
})
assert.deepEqual(pullCircleFrame(MAX_PULL_PX), {
  progress: 1,
  ringOffset: 0,
  opacity: 1,
  scale: 1,
})
assert.equal(pullCircleFrame(PULL_THRESHOLD_PX).ringOffset, 0)

console.log('pull-to-refresh: 列表零位移，圆圈进度随下拉单调填满并封顶')
