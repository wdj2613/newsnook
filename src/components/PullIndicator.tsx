import type { RefObject } from 'react'

import type { PullPhase } from '../hooks/usePullToRefresh'
import {
  PULL_CIRCLE_CIRCUMFERENCE,
  PULL_CIRCLE_RADIUS_PX,
  PULL_CIRCLE_SIZE_PX,
} from '../lib/pullToRefresh'

interface Props {
  phase: PullPhase
  indicatorRef: RefObject<HTMLDivElement | null>
  /** 降低动态效果时不做旋转，只保留静态满圈。 */
  reduced?: boolean
}

/** 仅用于无障碍播报，视觉上不渲染任何文字。 */
const STATUS_LABEL: Record<PullPhase, string> = {
  idle: '',
  pulling: '下拉刷新',
  ready: '松开刷新',
  refreshing: '正在刷新',
}

const RING_VIEWBOX = 22
const RING_SIZE_PX = 22

/**
 * 下拉刷新指示：列表保持不动，只在列表顶部浮出一个小圆圈。
 *
 * 下拉时圆环随进度逐渐填满（`--pull-ring-offset` 由 hook 逐帧写入），
 * 松手达到阈值后留出缺口旋转表示刷新中；全程不显示文字，
 * 也不占布局高度，因此不会把文章列表推下去。
 */
export function PullIndicator({ phase, indicatorRef, reduced = false }: Props) {
  const visible = phase !== 'idle'
  const spinning = phase === 'refreshing' && !reduced
  // 刷新中保留约 72% 的圆弧并旋转，整圈旋转看起来会像静止。
  const refreshingRingOffset = PULL_CIRCLE_CIRCUMFERENCE * 0.28

  return (
    <div
      ref={indicatorRef}
      className="pointer-events-none absolute inset-x-0 top-0 z-20 flex justify-center pt-1.5"
      role="status"
      aria-live="polite"
      aria-hidden={!visible}
      aria-label={visible ? STATUS_LABEL[phase] : undefined}
    >
      <span
        className="flex items-center justify-center rounded-full border border-rule/70 bg-raised transition-[opacity,transform] duration-200 ease-out"
        style={{
          width: PULL_CIRCLE_SIZE_PX,
          height: PULL_CIRCLE_SIZE_PX,
          opacity: visible ? 'var(--pull-circle-opacity, 0.25)' : 0,
          transform: 'scale(var(--pull-circle-scale, 0.72))',
        }}
      >
        <span
          className={`flex items-center justify-center ${
            spinning ? 'animate-spin motion-reduce:animate-none' : ''
          }`}
          style={{ width: RING_SIZE_PX, height: RING_SIZE_PX }}
        >
          <svg
            viewBox={`0 0 ${RING_VIEWBOX} ${RING_VIEWBOX}`}
            width={RING_SIZE_PX}
            height={RING_SIZE_PX}
            aria-hidden
          >
            <circle
              cx={RING_VIEWBOX / 2}
              cy={RING_VIEWBOX / 2}
              r={PULL_CIRCLE_RADIUS_PX}
              fill="none"
              stroke="var(--rule)"
              strokeWidth={2.4}
            />
            <circle
              cx={RING_VIEWBOX / 2}
              cy={RING_VIEWBOX / 2}
              r={PULL_CIRCLE_RADIUS_PX}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeDasharray={PULL_CIRCLE_CIRCUMFERENCE}
              strokeDashoffset={
                phase === 'refreshing'
                  ? refreshingRingOffset
                  : `var(--pull-ring-offset, ${PULL_CIRCLE_CIRCUMFERENCE})`
              }
              transform={`rotate(-90 ${RING_VIEWBOX / 2} ${RING_VIEWBOX / 2})`}
              style={{
                transition: phase === 'refreshing' ? 'stroke-dashoffset 180ms var(--ease-ink)' : 'none',
              }}
            />
          </svg>
        </span>
      </span>
    </div>
  )
}
