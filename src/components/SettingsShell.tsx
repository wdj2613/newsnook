import { useCallback, useRef, type ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'

import { TitleBar } from './TitleBar'
import { useEdgeSwipeBack } from '../hooks/useEdgeSwipeBack'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { haptics } from '../lib/haptics'

interface Props {
  title: ReactNode
  /** 兼容旧写法：现在渲染为「与标题同行的小字」，不再占标题下方一行。 */
  caption?: ReactNode
  /** 同行小字；优先级高于 count / caption。 */
  meta?: ReactNode
  /** 计数便捷写法，等价于 meta。 */
  count?: ReactNode
  toolbar?: ReactNode
  className?: string
  /** 右侧唯一按钮位：保存 / 创建这类单一提交动作。 */
  action?: ReactNode
  /** 三点菜单内容；给出时右侧渲染「⋯」触发器。 */
  more?: ReactNode
  footer?: ReactNode
  onBack: () => void
  children: ReactNode
}

/** 设置页始终保留不透明背景；返回直接交给路由，内容层负责轻量入场与右滑。 */
export function SettingsShell({
  title,
  caption,
  meta,
  count,
  toolbar,
  className,
  action,
  more,
  footer,
  onBack,
  children,
}: Props) {
  const reduced = useReducedMotion()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const onBackRef = useRef(onBack)
  onBackRef.current = onBack

  const handleBack = useCallback(() => {
    void haptics.tick()
    onBackRef.current()
  }, [])

  // 支持从屏幕左边缘向右平滑滑动返回上一级
  useEdgeSwipeBack({
    containerRef,
    onBack: () => onBackRef.current(),
    reduced,
  })

  // 标题栏只允许「大字标题 + 同行小字 + 至多一个右侧元素」的结构。
  const inlineMeta = meta ?? count ?? caption

  return (
    <div
      className={`paper-settings-shell absolute inset-0 z-30 flex flex-col overflow-hidden bg-canvas ${className ?? ""}`}
      style={{
        paddingBottom: 'var(--sab)',
      }}
    >
      <div ref={containerRef} className="paper-settings-shell-body flex min-h-0 flex-1 flex-col">
        <TitleBar
          className="paper-settings-shell-header shrink-0"
          rowClassName="paper-settings-shell-header-inner"
          titleClassName="paper-settings-shell-title"
          back={(
            <button
              type="button"
              onClick={handleBack}
              aria-label="返回"
              className="titlebar-back-button"
            >
              <ArrowLeft size={19} strokeWidth={1.6} className="text-primary" />
            </button>
          )}
          title={title}
          meta={inlineMeta}
          action={action}
          more={more}
        />

        {toolbar && <div className="paper-settings-shell-toolbar shrink-0">{toolbar}</div>}

        <div
          data-settings-scroll
          className="paper-settings-shell-scroll scroll-hidden min-h-0 flex-1 overflow-y-auto overscroll-contain"
          style={{ paddingBottom: '24px' }}
        >
          <div className="max-w-4xl mx-auto w-full">
            {children}
          </div>
        </div>

        {footer && (
          <footer className="shrink-0 border-t border-rule bg-canvas">
            <div className="page-x lg:px-8 max-w-4xl mx-auto w-full py-2.5">
              {footer}
            </div>
          </footer>
        )}
      </div>
    </div>
  )
}

/** 统一设置分组容器：默认收拢为一块可读的分组表面；瓷片、卡片网格使用 plain 布局。 */
export function SettingsSection({
  title,
  children,
  variant = 'group',
}: {
  title?: string
  children: ReactNode
  variant?: 'group' | 'plain'
}) {
  return (
    <section className={`paper-settings-section paper-settings-section--${variant}`}>
      {title ? (
        <div className="paper-settings-section-heading">
          <h2 className="paper-settings-section-title">{title}</h2>
        </div>
      ) : null}
      <div className="paper-settings-section-content">{children}</div>
    </section>
  )
}

export function SettingsHint({ children }: { children: ReactNode }) {
  return (
    <p className="paper-settings-hint page-x max-w-2xl pt-4 text-meta leading-relaxed text-secondary">
      {children}
    </p>
  )
}
