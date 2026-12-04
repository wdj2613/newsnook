import type { ReactNode } from 'react'

interface Props {
  children: ReactNode
  className?: string
  /** 页面主滚动区默认使用 main；嵌套滚动区可换成 div */
  as?: 'main' | 'div'
  id?: string
}

/**
 * 页面滚动容器：画布底、卡片左右 8px、底部安全区。
 * 标题栏不属于 Page，由 TitleBar / SettingsShell 单独渲染。
 */
export function Page({ children, className = '', as = 'main', id }: Props) {
  const Tag = as
  return (
    <Tag id={id} className={`ui-page${className ? ` ${className}` : ''}`}>
      {children}
    </Tag>
  )
}
