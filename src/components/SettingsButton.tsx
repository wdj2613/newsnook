import type { ButtonHTMLAttributes, ReactNode } from 'react'

export type SettingsButtonVariant = 'primary' | 'secondary' | 'danger' | 'quiet'
export type SettingsButtonSize = 'md' | 'sm'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: SettingsButtonVariant
  size?: SettingsButtonSize
  /** 独占一行时使用；并排按钮请放进 .settings-btn-row，不要自己叠加 w-full。 */
  block?: boolean
  /** 纯图标按钮：正方形、零横向内边距；必须自行提供 aria-label。 */
  iconOnly?: boolean
  icon?: ReactNode
  children?: ReactNode
}

/**
 * 设置工作区统一按钮。四种语义（主/次/危险/轻量）× 两种尺寸，
 * 样式集中在 settings-paper.css 的 .settings-btn*，禁止各页手写圆角/描边/高度。
 */
export function SettingsButton({
  variant = 'secondary',
  size = 'md',
  block = false,
  iconOnly = false,
  icon,
  className = '',
  children,
  type = 'button',
  ...rest
}: Props) {
  return (
    <button
      type={type}
      {...rest}
      className={[
        'settings-btn',
        `settings-btn--${variant}`,
        `settings-btn--${size}`,
        block ? 'settings-btn--block' : '',
        iconOnly ? 'settings-btn--icon' : '',
        className,
      ].filter(Boolean).join(' ')}
    >
      {icon ? <span className="settings-btn-icon" aria-hidden="true">{icon}</span> : null}
      {children != null ? <span className="settings-btn-label">{children}</span> : null}
    </button>
  )
}
