import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MoreHorizontal } from 'lucide-react'

import { useHardwareBackLayer } from '../hooks/useHardwareBackLayer'

/**
 * 标题栏：全 App 唯一结构，见 docs/design-system.md「标题栏」。
 *
 * 返回（有则最左）+ 大字标题 + 同行小字（可选）+ 右侧至多一个元素。
 * 三点菜单自带触发器；调用方只提供菜单内容（`more`），不重复实现开合逻辑。
 */
export interface TitleBarProps {
  /** 最左侧返回按钮/链接；有则必须自带 aria-label。 */
  back?: ReactNode
  /** 大字标题：20px / 600 / 界面无衬线，单行省略。 */
  title: ReactNode
  /** 与标题同行的小字：13px / 次级文字色，不换行。 */
  meta?: ReactNode
  /**
   * 右侧唯一按钮位（保存、创建这类单一提交动作，或任意自定义控件）。
   * 与 `more` 互斥：两者同时给出时以 `action` 为准。
   */
  action?: ReactNode
  /** 三点菜单内容。给出后右侧渲染「⋯」触发器，展开显示这里的菜单项。 */
  more?: ReactNode
  className?: string
  /** 附加到内层行容器的类名，供设置域沿用 `.paper-settings-shell-header-inner` 等既有引用。 */
  rowClassName?: string
  /** 附加到标题主区的类名，供内置浏览器沿用 `.browser-page-heading` 等既有引用。 */
  mainClassName?: string
  /** 附加到 h1 的类名，供设置域沿用 `.paper-settings-shell-title` 等既有引用。 */
  titleClassName?: string
}

export function TitleBar({
  back,
  title,
  meta,
  action,
  more,
  className,
  rowClassName,
  mainClassName,
  titleClassName,
}: TitleBarProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!menuOpen) return
    const closeOnOutside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [menuOpen])

  useHardwareBackLayer(menuOpen, () => {
    setMenuOpen(false)
    return true
  })

  const trailing = action ?? (more ? (
    <div ref={menuRef} className="titlebar-more">
      <button
        type="button"
        className="titlebar-more-trigger"
        aria-label="更多操作"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((open) => !open)}
      >
        <MoreHorizontal size={20} strokeWidth={1.7} aria-hidden />
      </button>
      {menuOpen && (
        <div
          className="titlebar-more-menu"
          role="menu"
          onClick={(event) => {
            // 点中任一条动作后收起菜单；点空白处不改变菜单状态。
            if ((event.target as HTMLElement).closest('button')) setMenuOpen(false)
          }}
        >
          {more}
        </div>
      )}
    </div>
  ) : null)

  return (
    <header className={`titlebar${className ? ` ${className}` : ''}`}>
      <div className={`titlebar-row${rowClassName ? ` ${rowClassName}` : ''}`}>
        {back ? <div className="titlebar-back">{back}</div> : null}
        <div className={`titlebar-main${mainClassName ? ` ${mainClassName}` : ''}`}>
          <h1 className={`titlebar-title${titleClassName ? ` ${titleClassName}` : ''}`}>{title}</h1>
          {meta ? <p className="titlebar-meta">{meta}</p> : null}
        </div>
        {trailing ? <div className="titlebar-trailing">{trailing}</div> : null}
      </div>
    </header>
  )
}
