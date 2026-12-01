import { useEffect, useRef, type ReactNode } from 'react'

import { PAGE_EXIT_MS, pageMotionActive, type PageTransition } from '../lib/pageTransition'

interface SurfaceProps {
  /** overlay 覆盖内容区（阅读器 / 设置页 / 工作区）；content 是内容区本身（Tab / 单源列表）。 */
  surface: 'overlay' | 'content'
  transition: PageTransition
  /** 退出中：先播收束动画，动画结束再通知宿主卸载。 */
  leaving?: boolean
  /** 退出动画结束（或兜底超时）时触发一次。 */
  onLeaveEnd?: () => void
  /** 额外类名，仅用于保持既有布局。 */
  className?: string
  children: ReactNode
}

/**
 * 页面表面包装层。
 *
 * 进入动画用 `animation-fill-mode: backwards`，动画一结束样式就完全脱离元素：
 * 包装层不能在结束后继续持有 `transform`，否则它会成为后代的 `fixed` 包含块，
 * 也会压掉边缘右滑、分类横滑这些直接写内联 `transform` 的手势层。
 */
export function PageTransitionSurface({
  surface,
  transition,
  leaving = false,
  onLeaveEnd,
  className,
  children,
}: SurfaceProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const doneRef = useRef(onLeaveEnd)
  doneRef.current = onLeaveEnd

  useEffect(() => {
    if (!leaving) return
    const host = hostRef.current
    let finished = false
    const finish = () => {
      if (finished) return
      finished = true
      doneRef.current?.()
    }
    // 动画被跳过（系统关闭动效、墨水屏、调试关闭）或动画事件丢失时，
    // 兜底定时器保证页面一定卸载，绝不把用户留在退出中途。
    // 注意：关闭动效时动画不会触发 animationend，所以这里必须显式同步收尾。
    if (!host || !pageMotionActive()) {
      finish()
      return
    }
    const onEnd = (event: AnimationEvent) => {
      if (event.target === host) finish()
    }
    host.addEventListener('animationend', onEnd)
    const timer = window.setTimeout(finish, PAGE_EXIT_MS + 60)
    return () => {
      host.removeEventListener('animationend', onEnd)
      window.clearTimeout(timer)
    }
  }, [leaving])

  const base = surface === 'overlay'
    ? 'absolute inset-0 z-30 flex flex-col'
    : 'flex min-h-0 w-full flex-1 flex-col'
  const entering = transition !== 'none' && !leaving

  return (
    <div
      ref={hostRef}
      className={`${base}${className ? ` ${className}` : ''}`}
      data-page-enter={entering ? transition : undefined}
      data-page-leave={leaving ? 'back' : undefined}
    >
      {children}
    </div>
  )
}
