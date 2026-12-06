/**
 * 横滑切换的物理参数。
 *
 * 手感的两个来源：
 * 1. 两端橡皮筋：起步阶段几乎跟手，越拉越硬，位移渐近于 0.34 屏宽而永不脱出；
 * 2. 收尾时长跟松手速度走：甩得越快收得越短，慢慢拖到阈值则更从容。
 *
 * 这里只做纯函数，方便 `scripts/swipe-category-performance.test.tsx` 直接断言。
 */

/** 两端能拉出的最大位移（屏宽比例）。 */
export const EDGE_MAX_RATIO = 0.34
/** 阻尼曲线的尺度：越小越早变硬。 */
export const EDGE_CURVE_RATIO = 0.55

/** 提交动画时长上下限（ms）。 */
export const COMMIT_MIN_MS = 120
export const COMMIT_MAX_MS = 280
/** 回弹动画时长上下限（ms）。 */
export const SETTLE_MIN_MS = 140
export const SETTLE_MAX_MS = 300

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

/**
 * 两端橡皮筋：`W·A·(1 − e^(−|dx|/(W·B)))`。
 *
 * 与旧的固定 `dx × 0.3` 相比，起步更跟手、末端明显变硬：拉满一屏也只会露出
 * 约 0.3 屏宽，不会把整页拖出画布，松手时也不需要再飞很长一段。
 */
export function edgeDampedOffset(dx: number, width: number): number {
  if (!Number.isFinite(dx) || dx === 0) return 0
  const safeWidth = width > 0 ? width : 1
  const magnitude = Math.abs(dx)
  const damped =
    safeWidth * EDGE_MAX_RATIO * (1 - Math.exp(-magnitude / (safeWidth * EDGE_CURVE_RATIO)))
  return dx < 0 ? -damped : damped
}

/**
 * 提交（补满一屏并换页）的时长：剩余距离越短、松手越快，收尾越短。
 *
 * 旧实现固定按剩余距离线性给 90–260ms，慢速轻推也会拖出一段长尾巴；
 * 这里把松手速度作为分母，快速轻甩直接落在 ~120ms，慢拖到阈值则接近 280ms。
 */
export function commitDurationMs(remaining: number, width: number, velocity: number): number {
  const safeWidth = width > 0 ? width : 1
  const safeVelocity = Number.isFinite(velocity) ? Math.abs(velocity) : 0
  const distance = Math.min(safeWidth, Math.abs(remaining))
  return clamp(Math.round(distance / (0.85 + safeVelocity * 1.4)), COMMIT_MIN_MS, COMMIT_MAX_MS)
}

/** 回弹时长：拉得越远越久，回弹速度越快越短。 */
export function settleDurationMs(offset: number, width: number, velocity: number): number {
  const safeWidth = width > 0 ? width : 1
  const safeVelocity = Number.isFinite(velocity) ? Math.abs(velocity) : 0
  const distance = Math.min(safeWidth, Math.abs(offset))
  return clamp(
    Math.round(distance / (1.1 + safeVelocity * 1.6)),
    SETTLE_MIN_MS,
    SETTLE_MAX_MS,
  )
}

/**
 * 频道轨指示器的拉伸量：原有 sin(progress·π) 的「液滴」形状不变，
 * 叠加一点随甩动速度增长的额外拉伸，让轨道跟手更明显。
 */
export function railStretch(progress: number, velocity = 0): number {
  const safeProgress = clamp(progress, 0, 1)
  const safeVelocity = Number.isFinite(velocity) ? Math.abs(velocity) : 0
  return Math.sin(safeProgress * Math.PI) * 5 + Math.min(3, safeVelocity * 2)
}
