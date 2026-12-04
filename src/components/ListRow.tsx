import type { ReactNode } from 'react'

interface Props {
  title: ReactNode
  description?: ReactNode
  /** 右侧当前值（13px 次级色），与 trailing 二选一 */
  value?: ReactNode
  icon?: ReactNode
  /** 右侧控件：开关、勾、箭头或一个图标；不要并排多个按钮 */
  trailing?: ReactNode
  onClick?: () => void
  disabled?: boolean
  ariaLabel?: string
  className?: string
  /** 新手引导锚点，渲染为 data-tour。 */
  dataTour?: string
}

/**
 * 列表行：进入子页、显示当前值、承载开关或轻操作。
 * 单行 52px；带说明最小 68px。分隔线由 CSS 从名称左缘画起。
 */
export function ListRow({
  title,
  description,
  value,
  icon,
  trailing,
  onClick,
  disabled = false,
  ariaLabel,
  className = '',
  dataTour,
}: Props) {
  const classes = [
    'ui-row',
    icon ? 'ui-row--icon' : '',
    description ? 'ui-row--with-description' : '',
    className,
  ].filter(Boolean).join(' ')

  const content = (
    <>
      {icon ? <span className="ui-row-icon" aria-hidden="true">{icon}</span> : null}
      <span className="ui-row-main">
        <span className="ui-row-title">{title}</span>
        {description ? <span className="ui-row-description">{description}</span> : null}
      </span>
      {value != null ? <span className="ui-row-value">{value}</span> : null}
      {trailing != null ? <span className="ui-row-trailing">{trailing}</span> : null}
    </>
  )

  if (!onClick) {
    return <div className={classes} data-tour={dataTour} aria-label={ariaLabel} aria-disabled={disabled || undefined}>{content}</div>
  }

  return (
    <button
      type="button"
      className={classes}
      data-tour={dataTour}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
    >
      {content}
    </button>
  )
}
