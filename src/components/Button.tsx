import type { ButtonHTMLAttributes, ReactNode } from 'react'

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'icon'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  /** 图标按钮与文字按钮共用；图标 20px 线性 */
  icon?: ReactNode
  /** 独占一行 */
  block?: boolean
  children?: ReactNode
}

/**
 * 全 App 唯一按钮：primary / secondary / danger / icon。
 * 只有 44px 一种高度、胶囊圆角；几何与颜色在 styles/components.css，页面不得覆盖。
 */
export function Button({
  variant = 'secondary',
  icon,
  block = false,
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
        'ui-btn',
        `ui-btn--${variant}`,
        block ? 'ui-btn--block' : '',
        className,
      ].filter(Boolean).join(' ')}
    >
      {icon ? <span aria-hidden="true" className="inline-flex flex-none items-center">{icon}</span> : null}
      {children != null ? <span className="min-w-0 overflow-wrap-anywhere">{children}</span> : null}
    </button>
  )
}
