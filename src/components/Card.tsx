import type { HTMLAttributes, ReactNode } from 'react'

interface Props extends HTMLAttributes<HTMLElement> {
  children: ReactNode
}

/** 卡片：12px 圆角、无描边、无阴影，左右外边距 8px、卡片间距 12px。 */
export function Card({ children, className = '', ...rest }: Props) {
  return (
    <section {...rest} className={`ui-card${className ? ` ${className}` : ''}`}>
      {children}
    </section>
  )
}
