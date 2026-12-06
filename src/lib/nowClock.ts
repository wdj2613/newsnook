import { useSyncExternalStore } from 'react'

import { minuteStamp, nextMinuteDelay } from './time'

/**
 * 全应用共享的「当前时间」时钟，粒度是一整分钟。
 *
 * 为什么需要它：列表卡上的相对时间（「3 小时前」）如果每次渲染用 `Date.now()` 现算，
 * 切 Tab / 切频道触发的那一次渲染就会把文案换成新值，用户看到的是「先旧值、再跳新值」。
 * 把「现在」收敛成唯一的整分钟快照后，切到哪个页面第一眼读到的都是同一个最新值，
 * 文案只会随时间在整分钟边界上静默前进，不会因为切换而重新计算。
 *
 * 细节：
 * - 只有存在订阅者时才起定时器，最后一个退订就停；
 * - 定时器按「距下一个整分钟」对齐续排，长驻不会累积漂移；
 * - 页面隐藏时停表，回前台 / 聚焦 / 页面从往返缓存恢复时先对齐再排程，
 *   避免带着后台期间已经过期的旧值回到屏幕上。
 */

type Listener = () => void

const listeners = new Set<Listener>()
let snapshot = minuteStamp()
let timer: number | undefined
let attached = false

function isHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden'
}

/** 只在整分钟真的变了时通知：同一分钟内重复调用不会触发任何渲染。 */
function align(): void {
  const next = minuteStamp()
  if (next === snapshot) return
  snapshot = next
  for (const listener of [...listeners]) listener()
}

function stopTimer(): void {
  if (timer === undefined) return
  window.clearTimeout(timer)
  timer = undefined
}

function schedule(): void {
  if (typeof window === 'undefined' || listeners.size === 0 || isHidden()) return
  stopTimer()
  timer = window.setTimeout(() => {
    timer = undefined
    align()
    schedule()
  }, nextMinuteDelay())
}

function onVisibilityChange(): void {
  if (isHidden()) {
    stopTimer()
    return
  }
  align()
  schedule()
}

function onResume(): void {
  align()
  schedule()
}

function attach(): void {
  if (attached || typeof window === 'undefined') return
  attached = true
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('focus', onResume)
  window.addEventListener('pageshow', onResume)
}

function detach(): void {
  if (!attached) return
  attached = false
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('focus', onResume)
  window.removeEventListener('pageshow', onResume)
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener)
  attach()
  // 挂载这一刻先对齐：切回页面时第一眼拿到的就是最新值，不需要等下一分钟。
  align()
  schedule()
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    stopTimer()
    detach()
  }
}

function getSnapshot(): number {
  return snapshot
}

/** 相对时间文案统一读这个整分钟快照，不要在组件里直接 `Date.now()`。 */
export function useNowMinute(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
