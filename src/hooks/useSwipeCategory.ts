import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { commitDurationMs, edgeDampedOffset, settleDurationMs } from '../lib/swipeDamping'

export type SwipeDirection = 'next' | 'prev'

/**
 * 手势阶段：FeedScreen 在非 idle 阶段冻结滚动书签与归档扫描，
 * 保证一次横滑期间列表内容不增删、纵向位置不变。
 */
export type SwipePhase = 'idle' | 'dragging' | 'settling' | 'committing'

/** 判定方向前允许的自由抖动 */
const DIRECTION_LOCK_PX = 12
/** 横向优势倍数：明显偏横才锁横向，避免抢走竖滑 */
const HORIZONTAL_BIAS = 1.2
/** 位移超过容器宽度这个比例即切换 */
const COMMIT_RATIO = 0.22
/** 甩动速度（px/ms）达到这个值也切换 */
const COMMIT_VELOCITY = 0.45

interface Options {
  /** 手势与位移作用在同一条轨道上（外层 track） */
  containerRef: React.RefObject<HTMLElement | null>
  /** 列表纵向滚动容器：横滑期间会被锁定在触摸开始时的 scrollTop */
  scrollRef?: React.RefObject<HTMLElement | null>
  canGo: (direction: SwipeDirection) => boolean
  onCommit: (direction: SwipeDirection) => void
  /** Current category/mode key: defer visual reset until the next page has committed. */
  activeKey?: string
  onHorizontalLock?: () => void
  /** Per-frame compositor progress; when supplied, React only mounts/unmounts neighbours. */
  onDragFrame?: (offset: number, width: number, transitionMs: number, velocity: number) => void
  /** 阶段变化：拖动 / 回弹 / 提交 / 空闲。 */
  onPhaseChange?: (phase: SwipePhase) => void
  disabled?: boolean
  reduced?: boolean
}

/**
 * 列表横滑切换分类：轨道跟手平移，邻页并排露出来；松手后滑满一屏再换分类并
 * 瞬间归零，避免中间露出空白底。
 *
 * 两条硬约束：
 * 1. **只做水平位移**：三层始终写 `translate3d(x, 0, 0)`，绝不写纵向分量；
 *    锁定横向的瞬间把原生手势可能已经滚掉的 `scrollTop` 拉回起点，并持续
 *    兜底，保证长列表在手上不会上下漂移。
 * 2. **阻尼与时长跟手**：两端橡皮筋用渐进指数曲线（见 `lib/swipeDamping`），
 *    收尾时长随松手速度自适应，慢拖不拖尾、快甩不粘手。
 */
export function useSwipeCategory({
  containerRef,
  scrollRef,
  canGo,
  onCommit,
  activeKey,
  onHorizontalLock,
  onDragFrame,
  onPhaseChange,
  disabled = false,
  reduced = false,
}: Options) {
  const [dragX, setDragX] = useState(0)
  const [transitionMs, setTransitionMs] = useState(0)
  const [containerWidth, setContainerWidth] = useState(0)
  const dragXRef = useRef(0)
  const startRef = useRef<{ x: number; y: number; scrollTop: number } | null>(null)
  const lastRef = useRef<{ x: number; t: number } | null>(null)
  const recentVelocityRef = useRef(0)
  const lockRef = useRef<'none' | 'horizontal' | 'vertical'>('none')
  const widthRef = useRef(0)
  const busyRef = useRef(false)
  const previousActiveKey = useRef(activeKey)
  const hasActiveKeyRef = useRef(activeKey !== undefined)
  hasActiveKeyRef.current = activeKey !== undefined
  const completeCommitRef = useRef<(() => void) | null>(null)
  useLayoutEffect(() => {
    if (previousActiveKey.current === activeKey) return
    previousActiveKey.current = activeKey
    // Called after React has replaced the article list but before the browser
    // paints it; only now is it safe to remove the outgoing full-page offset.
    completeCommitRef.current?.()
  }, [activeKey])

  const canGoRef = useRef(canGo)
  canGoRef.current = canGo
  const onCommitRef = useRef(onCommit)
  onCommitRef.current = onCommit
  const onLockRef = useRef(onHorizontalLock)
  onLockRef.current = onHorizontalLock
  const onDragFrameRef = useRef(onDragFrame)
  onDragFrameRef.current = onDragFrame
  const onPhaseChangeRef = useRef(onPhaseChange)
  onPhaseChangeRef.current = onPhaseChange
  const scrollRefRef = useRef(scrollRef)
  scrollRefRef.current = scrollRef

  useEffect(() => {
    const element = containerRef.current
    if (!element || disabled) return

    const measureWidth = () => {
      const w =
        element.parentElement?.clientWidth || element.clientWidth || window.innerWidth || 320
      widthRef.current = w
      setContainerWidth(w)
      return w
    }

    measureWidth()
    window.addEventListener('resize', measureWidth)

    let moveRafId = 0
    let pendingDragX: number | null = null
    let lastReactDragUpdate = 0
    let renderedDragX = 0
    let activeTouchId: number | null = null
    let settleTimer = 0
    let commitTimer = 0
    let finishFrame = 0
    /** 合成层是否已为本轮手势提升；拖动中只提升一次，落位后统一降层。 */
    let promoted = false
    let blockingTouchMoveAttached = false
    let phase: SwipePhase = 'idle'

    const setPhase = (next: SwipePhase) => {
      if (phase === next) return
      phase = next
      onPhaseChangeRef.current?.(next)
    }

    const clearTimers = () => {
      if (settleTimer) window.clearTimeout(settleTimer)
      if (commitTimer) window.clearTimeout(commitTimer)
      if (finishFrame) window.cancelAnimationFrame(finishFrame)
      settleTimer = 0
      commitTimer = 0
      finishFrame = 0
    }

    /**
     * 一次性提升三层合成层。旧实现在首帧移动时才各自提升，且方向反转时还会
     * 切换邻页的 `visibility`；旧 WebView 上这一步容易闪白。锁定横向时把
     * 两侧邻页一起放到合成层上，拖动期间不再动 `visibility`。
     */
    const setCompositor = (on: boolean) => {
      if (promoted === on) return
      promoted = on
      if (!on) return
      for (const child of element.children) {
        if (!(child instanceof HTMLElement)) continue
        const role = child.dataset.swipeLayer
        if (!role) continue
        child.style.willChange = 'transform'
        if (role !== 'current') child.style.visibility = 'visible'
      }
    }

    const positionLayers = (value: number, animated: boolean) => {
      // CSS variables on a parent are inherited by every article and invalidate
      // its style tree on old Android WebViews. Move only the 1-3 composited
      // surfaces instead; never touch the long list's inherited styles.
      for (const child of element.children) {
        if (!(child instanceof HTMLElement)) continue
        const role = child.dataset.swipeLayer
        if (!role) continue
        if (!animated) child.style.transition = 'none'
        if (role === 'current') {
          if (value === 0 && !animated) {
            child.style.removeProperty('transform')
            if (!promoted) child.style.removeProperty('will-change')
          } else {
            child.style.transform = `translate3d(${value}px, 0, 0)`
            if (promoted) child.style.willChange = 'transform'
          }
        } else if (role === 'prev' || role === 'next') {
          const shown = role === 'prev' ? value > 0 : value < 0
          const keepUntilSettle = animated && child.style.visibility === 'visible'
          if (!promoted) {
            child.style.visibility = shown || keepUntilSettle ? 'visible' : 'hidden'
          }
          child.style.transform = role === 'prev'
            ? `translate3d(calc(${value}px - 100%), 0, 0)`
            : `translate3d(calc(${value}px + 100%), 0, 0)`
          if (promoted) {
            child.style.willChange = 'transform'
          } else if (shown || keepUntilSettle) {
            child.style.willChange = 'transform'
          } else {
            child.style.removeProperty('will-change')
          }
        }
      }
    }

    const flushDrag = () => {
      moveRafId = 0
      if (pendingDragX === null) return
      const value = pendingDragX
      pendingDragX = null
      positionLayers(value, false)
      onDragFrameRef.current?.(value, widthRef.current, 0, recentVelocityRef.current)
      // Prepared neighbour layers and the header indicator can follow the
      // finger without React: reconciling the full article list on each drag
      // start was the measured cause of 50+ ms frames on Android WebView 69.
      if (!onDragFrameRef.current) {
        const now = performance.now()
        if (Math.sign(value) !== Math.sign(renderedDragX) || now - lastReactDragUpdate >= 48) {
          renderedDragX = value
          lastReactDragUpdate = now
          setDragX(value)
        }
      }
    }

    const cancelDragRaf = () => {
      if (moveRafId) {
        window.cancelAnimationFrame(moveRafId)
        moveRafId = 0
      }
      pendingDragX = null
    }

    const apply = (value: number, ms: number, notifyIndicator = true) => {
      dragXRef.current = value
      if (!onDragFrameRef.current) setTransitionMs(ms)
      if (ms > 0 || value === 0) {
        cancelDragRaf()
        if (ms > 0) {
          for (const child of element.children) {
            if (child instanceof HTMLElement && child.dataset.swipeLayer) {
              child.style.transition = `transform ${ms}ms var(--ease-ink)`
            }
          }
        }
        // The previous painted drag transform is already the transition origin;
        // forcing getBoundingClientRect() here caused synchronous layout at release.
        positionLayers(value, ms > 0)
        if (notifyIndicator) {
          onDragFrameRef.current?.(value, widthRef.current, ms, recentVelocityRef.current)
        }
        renderedDragX = value
        if (!onDragFrameRef.current) setDragX(value)
      } else {
        pendingDragX = value
        if (!moveRafId) {
          moveRafId = window.requestAnimationFrame(flushDrag)
        }
      }
    }

    /**
     * 横滑锁定后阻止浏览器继续纵向滚动。
     *
     * 监听器只在一次触摸序列内存在（touchstart 挂、结束即摘），空闲时零成本；
     * 纵向手势不会被 `preventDefault`，原生滚动照常。若浏览器已经把触点交给
     * 原生滚动手势（`cancelable === false`），`touchmove` 里还会持续把
     * `scrollTop` 拉回起点，双保险保证列表不上下漂移。
     */
    const blockVerticalPan = (event: TouchEvent) => {
      if (lockRef.current !== 'horizontal') return
      if (event.cancelable) event.preventDefault()
    }

    const attachBlockingTouchMove = () => {
      if (blockingTouchMoveAttached) return
      element.addEventListener('touchmove', blockVerticalPan, { passive: false })
      blockingTouchMoveAttached = true
    }

    const detachBlockingTouchMove = () => {
      if (!blockingTouchMoveAttached) return
      element.removeEventListener('touchmove', blockVerticalPan)
      blockingTouchMoveAttached = false
    }

    const resetTouch = () => {
      startRef.current = null
      lastRef.current = null
      recentVelocityRef.current = 0
      lockRef.current = 'none'
      activeTouchId = null
      detachBlockingTouchMove()
    }

    /**
     * 回弹收尾：到点把合成层降下来并清掉 transform。
     *
     * 如果用户在新的回弹途中又起手，不能在别人拖动到一半时把画面拉回 0；
     * 这里改为每 120ms 复查一次，等手势结束再清理。提交路径有 `completeCommit`
     * 自己收尾，不会依赖这个定时器。
     */
    const scheduleSettleCleanup = (delay: number) => {
      settleTimer = window.setTimeout(() => {
        settleTimer = 0
        if (startRef.current || busyRef.current) {
          scheduleSettleCleanup(120)
          return
        }
        setCompositor(false)
        apply(0, 0)
        if (!onDragFrameRef.current) setTransitionMs(0)
        setPhase('idle')
      }, delay)
    }

    const settle = () => {
      clearTimers()
      cancelDragRaf()
      const offset = dragXRef.current
      const width = widthRef.current || measureWidth()
      const velocity = Math.abs(recentVelocityRef.current)
      const needsTransition = offset !== 0
      const ms = needsTransition ? settleDurationMs(offset, width, velocity) : 0
      apply(0, ms)
      resetTouch()
      if (needsTransition) {
        setPhase('settling')
        scheduleSettleCleanup(ms)
      } else {
        setCompositor(false)
        apply(0, 0)
        if (!onDragFrameRef.current) setTransitionMs(0)
        setPhase('idle')
      }
    }

    const completeCommit = () => {
      if (!busyRef.current) return
      clearTimers()
      setCompositor(false)
      apply(0, 0, false)
      if (!onDragFrameRef.current) setTransitionMs(0)
      busyRef.current = false
      setPhase('idle')
    }
    completeCommitRef.current = completeCommit

    const commit = (direction: SwipeDirection, velocity: number) => {
      clearTimers()
      resetTouch()

      const width = widthRef.current || measureWidth()
      const out = direction === 'next' ? -width : width

      const finish = () => {
        // With an active key, keep the destination preview fully covering the
        // viewport until React commits the new page. Clearing it now exposed the
        // old article list for one frame when React was busy.
        onCommitRef.current(direction)
        if (!busyRef.current) return
        if (hasActiveKeyRef.current && onDragFrameRef.current) {
          // Defensive recovery if the parent rejects/drops the category change.
          commitTimer = window.setTimeout(() => {
            commitTimer = 0
            completeCommit()
          }, 800)
        } else {
          completeCommit()
        }
      }

      busyRef.current = true
      setPhase('committing')
      setCompositor(true)

      if (reduced) {
        apply(out, 0)
        finishFrame = window.requestAnimationFrame(() => {
          finishFrame = 0
          finish()
        })
        return
      }

      const remaining = Math.abs(out - dragXRef.current)
      // 已经几乎滑满时不再拖很长收尾，直接对接换页
      if (remaining < width * 0.04) {
        apply(out, 0)
        finishFrame = window.requestAnimationFrame(() => {
          finishFrame = 0
          finish()
        })
        return
      }

      const ms = commitDurationMs(remaining, width, velocity)
      apply(out, ms)
      commitTimer = window.setTimeout(() => {
        commitTimer = 0
        finish()
      }, ms)
    }

    const abortInteraction = () => {
      clearTimers()
      cancelDragRaf()
      busyRef.current = false
      resetTouch()
      setCompositor(false)
      apply(0, 0)
      setPhase('idle')
    }

    const findTouch = (touches: TouchList, identifier: number) => {
      for (let index = 0; index < touches.length; index += 1) {
        const touch = touches.item(index)
        if (touch?.identifier === identifier) return touch
      }
      return null
    }

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        if (startRef.current) abortInteraction()
        return
      }
      if (busyRef.current) return
      if (startRef.current) abortInteraction()
      const touch = event.touches[0]
      // The width was measured at mount and is refreshed on resize. Re-reading
      // clientWidth at every touchstart can force layout before a scroll gesture.
      if (widthRef.current <= 0) measureWidth()
      activeTouchId = touch.identifier
      startRef.current = {
        x: touch.clientX,
        y: touch.clientY,
        scrollTop: scrollRefRef.current?.current?.scrollTop ?? 0,
      }
      lastRef.current = { x: touch.clientX, t: event.timeStamp }
      recentVelocityRef.current = 0
      lockRef.current = 'none'
      attachBlockingTouchMove()
    }

    const onTouchMove = (event: TouchEvent) => {
      const start = startRef.current
      if (!start || busyRef.current || activeTouchId === null) return

      const touch = findTouch(event.touches, activeTouchId)
      if (!touch) {
        abortInteraction()
        return
      }
      const dx = touch.clientX - start.x
      const dy = touch.clientY - start.y

      if (lockRef.current === 'none') {
        if (Math.abs(dx) < DIRECTION_LOCK_PX && Math.abs(dy) < DIRECTION_LOCK_PX) return
        if (Math.abs(dx) > Math.abs(dy) * HORIZONTAL_BIAS) {
          lockRef.current = 'horizontal'
          // 锁定瞬间提升合成层，同时把原生滚动可能已经吃掉的纵向偏移拉回。
          setCompositor(true)
          const scroller = scrollRefRef.current?.current
          if (scroller && scroller.scrollTop !== start.scrollTop) {
            scroller.scrollTop = start.scrollTop
          }
          onLockRef.current?.()
          setPhase('dragging')
        } else {
          lockRef.current = 'vertical'
          resetTouch()
          return
        }
      }

      if (lockRef.current !== 'horizontal') return

      // 兜底：浏览器若已开始纵向滚动（cancelable 为 false），每帧拉回起点。
      const scroller = scrollRefRef.current?.current
      if (scroller && scroller.scrollTop !== start.scrollTop) {
        scroller.scrollTop = start.scrollTop
      }

      // The track declares touch-action: pan-y; once horizontal wins the gesture
      // this hook prevents the browser from panning vertically (non-passive
      // listener attached per gesture), so the article list never drifts.
      const last = lastRef.current
      const elapsed = last ? event.timeStamp - last.t : 0
      // Velocity must be sampled from successive positions, not the entire
      // drag distance divided by only the final release-to-move interval.
      if (last && elapsed > 0 && elapsed < 150) {
        recentVelocityRef.current = (touch.clientX - last.x) / elapsed
      }
      lastRef.current = { x: touch.clientX, t: event.timeStamp }

      const direction: SwipeDirection = dx < 0 ? 'next' : 'prev'
      const width = widthRef.current || measureWidth()
      const offset = canGoRef.current(direction) ? dx : edgeDampedOffset(dx, width)
      apply(offset, 0)
    }

    const onTouchEnd = (event: TouchEvent) => {
      if (activeTouchId === null) return
      const endedTouch = findTouch(event.changedTouches, activeTouchId)
      if (!endedTouch) {
        if (!findTouch(event.touches, activeTouchId)) abortInteraction()
        return
      }
      cancelDragRaf()
      detachBlockingTouchMove()
      const start = startRef.current
      if (!start || lockRef.current !== 'horizontal') {
        resetTouch()
        return
      }

      const offset = dragXRef.current
      const direction: SwipeDirection = offset < 0 ? 'next' : 'prev'
      const last = lastRef.current
      const releaseLag = last ? event.timeStamp - last.t : Infinity
      const velocity = releaseLag >= 0 && releaseLag <= 75 ? Math.abs(recentVelocityRef.current) : 0
      const width = widthRef.current || measureWidth()

      const passed =
        Math.abs(offset) > width * COMMIT_RATIO || velocity > COMMIT_VELOCITY

      if (passed && canGoRef.current(direction)) commit(direction, velocity)
      else settle()
    }

    const onTouchCancel = () => abortInteraction()
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') abortInteraction()
    }

    element.addEventListener('touchstart', onTouchStart, { passive: true })
    element.addEventListener('touchmove', onTouchMove, { passive: true })
    element.addEventListener('touchend', onTouchEnd)
    element.addEventListener('touchcancel', onTouchCancel)
    window.addEventListener('blur', abortInteraction)
    window.addEventListener('pagehide', abortInteraction)
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      abortInteraction()
      completeCommitRef.current = null
      window.removeEventListener('resize', measureWidth)
      element.removeEventListener('touchstart', onTouchStart)
      element.removeEventListener('touchmove', onTouchMove)
      element.removeEventListener('touchend', onTouchEnd)
      element.removeEventListener('touchcancel', onTouchCancel)
      element.removeEventListener('touchmove', blockVerticalPan)
      window.removeEventListener('blur', abortInteraction)
      window.removeEventListener('pagehide', abortInteraction)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [containerRef, disabled, reduced])

  return { dragX, transitionMs, containerWidth }
}
