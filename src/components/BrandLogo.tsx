import { brandLogo, type ResolvedTheme } from '../lib/theme'

interface Props {
  /**
   * @deprecated 品牌标固定填充 `var(--accent)`，明暗切换不再改变图形颜色；
   * 入参仅为兼容既有调用方（AboutScreen / DesktopSidebar）保留。
   */
  resolvedTheme?: ResolvedTheme
  size?: number
  className?: string
  /**
   * 是否采用紧贴图形边界的 tight 矢量模式（裁剪掉 adaptive icon 周围约 22% 的透明留白）
   * 专用于行内紧凑排版与底部基准线严密对齐。
   */
  tight?: boolean
}

/** 图形真实边界（1080 画布中 x: 217.5~877, y: 234.1~838.1） */
const TIGHT_VIEW_BOX = '217.5 234.1 659.5 604'
const TIGHT_ASPECT = 604 / 659.5
/** 与 public/favicon.svg、Android 自适应图标同一画布：保留 adaptive icon 的安全留白 */
const SOLID_VIEW_BOX = '0 0 1080 1080'

/**
 * 品牌标（B-1）：内联 SVG，填充走 `var(--accent)`。
 *
 * 不引静态 SVG 位图/文件，是让强调色切换在 DOM 上立即生效（不做二次请求、
 * 也不需要按明暗维护两份位图）。tight 只改变视框，不改变填充色。
 */
export function BrandLogo({ size = 36, className, tight }: Props) {
  const { path, fill } = brandLogo()
  const height = tight ? Math.round(size * TIGHT_ASPECT) : size

  return (
    <svg
      viewBox={tight ? TIGHT_VIEW_BOX : SOLID_VIEW_BOX}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      width={size}
      height={height}
      aria-hidden="true"
      data-brand-logo={tight ? 'tight' : 'solid'}
    >
      <path fillRule="evenodd" clipRule="evenodd" fill={fill} d={path} />
    </svg>
  )
}
