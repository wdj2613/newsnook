export const PULL_THRESHOLD_PX = 72
export const MAX_PULL_PX = 132
export const PULL_RESISTANCE_PX = 152

/** 下拉提示圆圈的直径（浮层，不占列表布局）。 */
export const PULL_CIRCLE_SIZE_PX = 32
/** 圆圈内进度环的半径；与 PullIndicator 的 SVG viewBox 同源。 */
export const PULL_CIRCLE_RADIUS_PX = 9
/** 进度环周长：`strokeDashoffset` 从整圈（未填充）收敛到 0（填满）。 */
export const PULL_CIRCLE_CIRCUMFERENCE = 2 * Math.PI * PULL_CIRCLE_RADIUS_PX

/**
 * Rubber-band resistance: responsive at the start, progressively firmer near
 * the limit. This avoids the mechanical feel of a fixed multiplier.
 */
export function resistedPullDistance(rawDistance: number): number {
  if (rawDistance <= 0) return 0
  return Math.min(
    MAX_PULL_PX,
    MAX_PULL_PX * (1 - Math.exp(-rawDistance / PULL_RESISTANCE_PX)),
  )
}

/**
 * 下拉进度：0 表示未拉动，1 表示达到松手刷新阈值。
 *
 * 列表本身不再位移，圆圈是唯一的下拉反馈，所以进度必须单调、可夹取：
 * NaN 归零，超过阈值的继续下拉保持在满圈，松手过程也不会出现负数。
 */
export function pullProgress(distance: number): number {
  const raw = Number.isNaN(distance) ? 0 : distance
  return Math.min(1, Math.max(0, raw / PULL_THRESHOLD_PX))
}

export interface PullCircleFrame {
  /** 0–1：进度环填充比例，也是圆圈淡入/缩放的驱动量。 */
  progress: number
  /** 进度环 `strokeDashoffset`：整圈表示空环，0 表示填满。 */
  ringOffset: number
  /** 圆圈不透明度：刚下拉时很淡，拉满时完全显现。 */
  opacity: number
  /** 圆圈缩放：从 0.72 长到 1，避免突然出现。 */
  scale: number
}

/**
 * 下拉圆圈的视觉状态。
 *
 * 与旧的「内容层位移 + 提示条」模型不同：这里只产出浮层圆圈的样式量，
 * 文章列表的几何在任何一帧都不参与，因此下拉时列表不会跟着动。
 */
export function pullCircleFrame(distance: number): PullCircleFrame {
  const progress = pullProgress(distance)
  return {
    progress,
    ringOffset: PULL_CIRCLE_CIRCUMFERENCE * (1 - progress),
    opacity: 0.25 + progress * 0.75,
    scale: 0.72 + progress * 0.28,
  }
}
