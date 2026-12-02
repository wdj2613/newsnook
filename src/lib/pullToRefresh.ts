export const PULL_THRESHOLD_PX = 72
export const MAX_PULL_PX = 132
export const PULL_RESISTANCE_PX = 152

/** 松手后的保持高度：内容层让出的空间，也是提示条停留的高度。 */
export const REFRESH_HOLD_PX = 72

/** 提示文案完全显现所需的位移；更小时按比例淡出。 */
const CONTENT_FADE_PX = 40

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

export interface PullStripFrame {
  /** 内容层向下位移，也是提示条可占用的全部空间。 */
  offset: number
  /** 提示条高度：恒等于 offset。 */
  height: number
  /** 提示文案不透明度。 */
  contentOpacity: number
}

/**
 * 下拉提示条的几何：位移与高度同源。
 *
 * 高度必须恒等于位移——提示条只占据内容层让出的那段空间，
 * 任何一帧（含刷新保持、松手收拢的过渡帧）都不会越过内容顶部，
 * 「正在取回」等文案因此不可能压在文章上。
 */
export function pullStripFrame(distance: number): PullStripFrame {
  // NaN 会污染 Math.min/Math.max（结果仍是 NaN），先挡掉；±Infinity 交给夹取处理。
  const raw = Number.isNaN(distance) ? 0 : distance
  const offset = Math.min(MAX_PULL_PX, Math.max(0, raw))
  return {
    offset,
    height: offset,
    contentOpacity: Math.min(1, offset / CONTENT_FADE_PX),
  }
}
