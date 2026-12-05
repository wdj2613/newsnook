import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

import {
  MAX_PULL_PX,
  PULL_THRESHOLD_PX,
  pullCircleFrame,
  resistedPullDistance,
} from '../lib/pullToRefresh'
import { haptics } from '../lib/haptics'
import { log } from '../lib/logger'

export type PullPhase = 'idle' | 'pulling' | 'ready' | 'refreshing'

/**
 * 刷新看守上限：`onRefresh` 必须在这个时间内落定。
 *
 * 刷新本身有网络层超时，但那只覆盖「取数」；一旦某次刷新因为中断、
 * 异常分支或宿主环境没能返回，圆圈会永远停在刷新态，
 * 而且 `begin()` 在 refreshing 阶段直接早退，下拉手势会永久失效。
 * 这里给出一条兜底的收尾路径：到点无论结果如何都把手势链条复位。
 */
export const REFRESH_WATCHDOG_MS = 30_000

const DIRECTION_LOCK_PX = 6
const DIRECTION_BIAS = 1.08
/** 松手后圆圈的淡出时长，与 PullIndicator 的 opacity 过渡对齐。 */
const FADE_OUT_MS = 220

interface Options {
  onRefresh: () => Promise<void> | void
  disabled?: boolean
  reduced?: boolean
  /** 可选：监听既有滚动容器，而不是让 hook 自己持有 scroller ref。 */
  containerRef?: RefObject<HTMLDivElement | null>
  /** 可选：内容层，仅用于「是否仍在顶部」的几何判定；列表本身不再位移。 */
  surfaceRef?: RefObject<HTMLElement | null>
  /** 可选：覆盖刷新看守时长（测试用）。默认 {@link REFRESH_WATCHDOG_MS}。 */
  watchdogMs?: number
}

interface Gesture {
  startX: number
  startY: number
  startDistance: number
  lock: 'none' | 'vertical'
  scrollPath: Element[]
}

/**
 * Pull-to-refresh keeps native list scrolling and only takes over a downward
 * gesture at scrollTop=0. The article list itself never moves: the only visual
 * feedback is a floating circle whose ring fills with the pull progress. Drag
 * frames are painted by mutating CSS variables on that single indicator;
 * React only updates when the semantic phase changes.
 */
export function usePullToRefresh({
  onRefresh,
  disabled = false,
  reduced = false,
  containerRef: externalContainerRef,
  surfaceRef: externalSurfaceRef,
  watchdogMs = REFRESH_WATCHDOG_MS,
}: Options) {
  const ownedContainerRef = useRef<HTMLDivElement | null>(null)
  const containerRef = externalContainerRef ?? ownedContainerRef
  const indicatorRef = useRef<HTMLDivElement | null>(null)
  const onRefreshRef = useRef(onRefresh)
  const cancelRef = useRef<() => void>(() => undefined)
  const triggerRef = useRef<() => void>(() => undefined)
  const [phase, setPhase] = useState<PullPhase>('idle')
  const phaseRef = useRef<PullPhase>('idle')

  onRefreshRef.current = onRefresh

  const setPhaseSafe = useCallback((next: PullPhase) => {
    if (phaseRef.current === next) return
    const prev = phaseRef.current
    phaseRef.current = next
    if (next === 'ready' && prev !== 'ready') {
      void haptics.snap()
    }
    setPhase(next)
  }, [])

  const cancel = useCallback(() => cancelRef.current(), [])
  const trigger = useCallback(() => triggerRef.current(), [])

  useEffect(() => {
    const element = containerRef.current
    const surface = externalSurfaceRef?.current ?? element
    const indicator = indicatorRef.current
    if (!element || !surface || !indicator || disabled) return

    let gesture: Gesture | null = null
    let activePointer: number | null = null
    let distance = 0
    let pendingDistance = 0
    let frame = 0
    let settleTimer = 0
    let disposed = false
    let blockingTouchMoveAttached = false
    // 原生滚动的时间片不该被 JS 的 touchmove 拖住，所以非被动监听只在「可能变成
    // 下拉」时存在。但它的挂载时机必须跟着「是否在顶部」走，而不是等 touchstart：
    // 若在 touchstart 回调里才挂上去，浏览器可能已经把这个触点交给了原生滚动手势，
    // 之后每一帧的 cancelable 都是 false，本次下拉直接报废（概率性失效的根因）。
    const detachBlockingTouchMove = () => {
      if (!blockingTouchMoveAttached) return
      element.removeEventListener('touchmove', onTouchMove)
      blockingTouchMoveAttached = false
    }
    const attachBlockingTouchMove = () => {
      if (blockingTouchMoveAttached) return
      element.addEventListener('touchmove', onTouchMove, { passive: false })
      blockingTouchMoveAttached = true
    }

    /** 只读 scrollTop，不做布局读取：这里每次滚动都会跑，不能碰几何。 */
    const containerAtTop = () => element.scrollTop <= 0

    const syncBlockingTouchMove = () => {
      if (phaseRef.current === 'refreshing' || !containerAtTop()) detachBlockingTouchMove()
      else attachBlockingTouchMove()
    }

    const clearTimer = () => {
      if (settleTimer) window.clearTimeout(settleTimer)
      settleTimer = 0
    }

    /**
     * 只更新浮层圆圈的 CSS 变量，绝不触碰列表的几何或合成层：
     * 下拉时文章列表必须原地不动。
     */
    const render = (value: number) => {
      distance = value
      const circle = pullCircleFrame(value)
      indicator.style.setProperty('--pull-progress', String(circle.progress))
      indicator.style.setProperty('--pull-ring-offset', String(circle.ringOffset))
      indicator.style.setProperty('--pull-circle-opacity', String(circle.opacity))
      indicator.style.setProperty('--pull-circle-scale', String(circle.scale))
    }

    const flushFrame = () => {
      frame = 0
      render(pendingDistance)
    }

    const scheduleRender = (value: number) => {
      pendingDistance = value
      distance = value
      if (!frame) frame = window.requestAnimationFrame(flushFrame)
    }

    const cancelFrame = () => {
      if (!frame) return
      window.cancelAnimationFrame(frame)
      frame = 0
    }

    const clearGesture = () => {
      gesture = null
      if (activePointer !== null && element.hasPointerCapture(activePointer)) {
        element.releasePointerCapture(activePointer)
      }
      activePointer = null
    }

    const clearVisual = () => {
      cancelFrame()
      clearTimer()
      distance = 0
      pendingDistance = 0
      indicator.style.removeProperty('--pull-progress')
      indicator.style.removeProperty('--pull-ring-offset')
      indicator.style.removeProperty('--pull-circle-opacity')
      indicator.style.removeProperty('--pull-circle-scale')
    }

    const settle = (immediate = false) => {
      clearGesture()
      clearTimer()
      if (distance <= 0 || immediate || reduced) {
        clearVisual()
        setPhaseSafe('idle')
        syncBlockingTouchMove()
        return
      }
      // 圆圈由 PullIndicator 的 opacity 过渡淡出；淡出期间保留当前进度变量，
      // 结束后再清掉。相位立刻回到 idle，下一次触摸不会继承半途进度。
      setPhaseSafe('idle')
      distance = 0
      pendingDistance = 0
      settleTimer = window.setTimeout(() => {
        clearVisual()
        syncBlockingTouchMove()
      }, FADE_OUT_MS)
    }

    const runRefreshing = async () => {
      if (phaseRef.current === 'refreshing') return
      clearGesture()
      clearTimer()
      setPhaseSafe('refreshing')
      // 刷新态固定满圈；不再有内容层让位或保持高度。
      render(PULL_THRESHOLD_PX)
      // 看守到点必须收尾：刷新即使永不落定，也不能把下拉手势锁死在 refreshing。
      let watchdog = 0
      const timeout = new Promise<void>((resolve) => {
        watchdog = window.setTimeout(() => {
          watchdog = 0
          log.feed.warn('下拉刷新超过看守时长仍未落定，强制复位手势')
          resolve()
        }, watchdogMs)
      })
      try {
        await Promise.race([
          timeout,
          Promise.resolve(onRefreshRef.current()).catch((error: unknown) => {
            log.feed.warn('下拉刷新回调失败', error)
          }),
        ])
      } finally {
        if (watchdog) window.clearTimeout(watchdog)
        if (!disposed) settle()
      }
    }

    // A zero on the listener alone is insufficient: native scrolling can belong
    // to a descendant or a clipping ancestor. Keep the touched path, not unrelated rails.
    const isAtTop = (scrollPath: Element[]) => {
      if (scrollPath.some((node) => node.scrollTop > 0)) return false
      if (surface === element) return true
      // 内容层不再有下拉位移，直接比较顶边与滚动容器顶边即可。
      const contentTop = surface.getBoundingClientRect().top
      const viewportTop = element.getBoundingClientRect().top + element.clientTop
      return contentTop >= viewportTop - 0.5
    }

    const finish = async () => {
      const eligible = gesture && isAtTop(gesture.scrollPath)
      clearGesture()
      if (!eligible) {
        settle(true)
        return
      }
      if (phaseRef.current !== 'ready') {
        settle()
        return
      }
      await runRefreshing()
    }

    const begin = (x: number, y: number, target: EventTarget | null) => {
      if (phaseRef.current === 'refreshing') return
      const scrollPath: Element[] = []
      for (let node: Element | null = target instanceof Element ? target : element; node; node = node.parentElement) {
        scrollPath.push(node)
      }
      if (!scrollPath.includes(element) || !isAtTop(scrollPath)) {
        settle(true)
        return
      }
      // 正常情况下上一次松手已经把进度清零；中断后残留的进度只用于继续本次下拉，
      // 不再从内容层的 transform 反推（列表已没有下拉位移）。
      const visualDistance = Math.max(0, distance)
      clearTimer()
      gesture = {
        startX: x,
        startY: y,
        startDistance: visualDistance,
        scrollPath,
        lock: 'none',
      }
      if (visualDistance > 0) {
        setPhaseSafe(visualDistance >= PULL_THRESHOLD_PX ? 'ready' : 'pulling')
      }
    }

    const move = (x: number, y: number, prevent: () => void) => {
      if (!gesture || phaseRef.current === 'refreshing') return
      // Geometry is established at touchstart, then verified again on release.
      // Reading layout on each touchmove can synchronously block WebView's
      // scrolling frame; only check the current scroll owners while moving.
      if (gesture.scrollPath.some((node) => node.scrollTop > 0)) {
        // Drop the whole sequence, including a queued paint and a previous ready phase.
        settle(true)
        return
      }

      const dx = x - gesture.startX
      const dy = y - gesture.startY
      if (gesture.lock === 'none') {
        const absX = Math.abs(dx)
        const absY = Math.abs(dy)
        if (absX < DIRECTION_LOCK_PX && absY < DIRECTION_LOCK_PX) return
        if (dy <= 0 || absX >= absY * DIRECTION_BIAS) {
          if (distance > 0 || gesture.startDistance > 0) settle()
          else clearGesture()
          return
        }
        if (absY < absX * DIRECTION_BIAS) return

        gesture.lock = 'vertical'
        setPhaseSafe('pulling')
      }

      prevent()
      const nextDistance =
        dy >= 0
          ? Math.min(MAX_PULL_PX, gesture.startDistance + resistedPullDistance(dy))
          : Math.max(0, gesture.startDistance + dy)
      scheduleRender(nextDistance)
      setPhaseSafe(nextDistance >= PULL_THRESHOLD_PX ? 'ready' : 'pulling')
    }

    cancelRef.current = () => {
      if (phaseRef.current !== 'refreshing') settle()
      syncBlockingTouchMove()
    }

    triggerRef.current = () => {
      if (phaseRef.current === 'refreshing' || disposed) return
      element.scrollTop = 0
      void runRefreshing()
      syncBlockingTouchMove()
    }

    const onTouchStart = (event: TouchEvent) => {
      // 监听器由「是否在顶部」维护，这里只兜一次：刚回到顶部、scroll 事件还没派发时也能用。
      syncBlockingTouchMove()
      if (event.touches.length !== 1) {
        if (gesture) settle(true)
        return
      }
      const touch = event.touches[0]
      begin(touch.clientX, touch.clientY, event.target)
    }
    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 1 || !event.cancelable) {
        // Once the browser owns scrolling we cannot take it back, even after a reversal.
        if (gesture) settle(true)
        return
      }
      const touch = event.touches[0]
      move(touch.clientX, touch.clientY, () => {
        if (event.cancelable) event.preventDefault()
      })
    }
    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length !== 0) return
      if (gesture) void finish()
      syncBlockingTouchMove()
    }
    const onTouchCancel = () => {
      settle()
      syncBlockingTouchMove()
    }

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || !event.isPrimary) return
      begin(event.clientX, event.clientY, event.target)
      if (gesture) activePointer = event.pointerId
    }
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || activePointer !== event.pointerId) return
      move(event.clientX, event.clientY, () => {
        if (event.cancelable) event.preventDefault()
      })
    }
    const onPointerUp = (event: PointerEvent) => {
      if (activePointer !== event.pointerId) return
      if (gesture) void finish()
      else activePointer = null
    }
    const onPointerCancel = (event: PointerEvent) => {
      if (activePointer === event.pointerId) settle()
    }

    const resetInterruptedGesture = () => {
      clearGesture()
      // 刷新仍在进行：指示器只是纯浮层，没有需要回滚的滚动层位移，
      // 保留刷新态即可，回到前台后再按满圈重绘。
      if (phaseRef.current !== 'refreshing') settle(true)
    }

    /**
     * 回到前台/重新获得焦点：恢复被中断的手势现场。
     *
     * 旧实现会清掉内容层上残留的 translate3d；现在列表从不位移，
     * 这里只负责把中断的下拉进度收干，刷新态则重绘一次满圈。
     */
    const resumeFromInterruption = () => {
      if (disposed || gesture) return
      if (phaseRef.current === 'refreshing') {
        render(PULL_THRESHOLD_PX)
      } else if (phaseRef.current !== 'idle') {
        settle(true)
      }
      syncBlockingTouchMove()
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') resumeFromInterruption()
      else resetInterruptedGesture()
    }
    const onScrollSync = () => syncBlockingTouchMove()

    element.addEventListener('touchstart', onTouchStart, { passive: true })
    element.addEventListener('touchend', onTouchEnd)
    element.addEventListener('touchcancel', onTouchCancel)
    element.addEventListener('scroll', onScrollSync, { passive: true })
    element.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointermove', onPointerMove, { passive: false })
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    window.addEventListener('blur', resetInterruptedGesture)
    window.addEventListener('pagehide', resetInterruptedGesture)
    window.addEventListener('focus', resumeFromInterruption)
    window.addEventListener('pageshow', resumeFromInterruption)
    document.addEventListener('visibilitychange', onVisibilityChange)
    syncBlockingTouchMove()

    return () => {
      disposed = true
      element.removeEventListener('touchstart', onTouchStart)
      detachBlockingTouchMove()
      element.removeEventListener('touchend', onTouchEnd)
      element.removeEventListener('touchcancel', onTouchCancel)
      element.removeEventListener('scroll', onScrollSync)
      element.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
      window.removeEventListener('blur', resetInterruptedGesture)
      window.removeEventListener('pagehide', resetInterruptedGesture)
      window.removeEventListener('focus', resumeFromInterruption)
      window.removeEventListener('pageshow', resumeFromInterruption)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      cancelRef.current = () => undefined
      triggerRef.current = () => undefined
      clearGesture()
      clearVisual()
    }
  }, [containerRef, disabled, externalSurfaceRef, reduced, setPhaseSafe, watchdogMs])

  return { containerRef, indicatorRef, phase, cancel, trigger }
}
