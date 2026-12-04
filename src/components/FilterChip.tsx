import type { ReactNode } from 'react'

interface Props {
  active?: boolean
  onClick?: () => void
  children: ReactNode
  className?: string
  ariaLabel?: string
}

/** 列表筛选项；只用于筛选，不承担主操作按钮。 */
export function FilterChip({ active = false, onClick, children, className = '', ariaLabel }: Props) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={ariaLabel}
      onClick={onClick}
      className={`ui-chip${className ? ` ${className}` : ''}`}
    >
      {children}
    </button>
  )
}
