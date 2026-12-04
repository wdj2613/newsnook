import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

interface Props {
  icon: LucideIcon
  /** 一句话说明：只允许一句，不再叠第二段解释。 */
  title: ReactNode
  /** 至多一个主按钮；浏览类辅助动作放内容区，不塞进空态。 */
  action?: ReactNode
  className?: string
}

/**
 * 全 App 统一空状态：图标 + 一句话 + 至多 1 个主按钮（需求 G-6）。
 * 内容页、归档页与内置浏览器共用，页面不得再自绘第二套空态。
 */
export function EmptyState({ icon: Icon, title, action, className = '' }: Props) {
  return (
    <div className={`ui-empty${className ? ` ${className}` : ''}`} role="status">
      <span className="ui-empty-icon" aria-hidden="true">
        <Icon size={26} strokeWidth={1.5} />
      </span>
      <p className="ui-empty-title">{title}</p>
      {action ? <div className="ui-empty-action">{action}</div> : null}
    </div>
  )
}
