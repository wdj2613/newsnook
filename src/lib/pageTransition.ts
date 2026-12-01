import { createContext, useContext } from 'react'

import { settingsBackRoute, settingsRouteDepth, type SettingsRoute } from './settingsNavigation'

/**
 * 全应用页面切换动效的唯一内核。
 *
 * 只做三件事：判断方向（前进 / 返回 / 淡入）、给出承载表面、把方向写到 DOM 上。
 * 动画本身全部由 `styles/page-transition.css` 承担，这里不排任何 JS 动画帧，
 * 因而点击路径上没有额外的主线程工作。
 */
export type PageTransition = 'forward' | 'back' | 'fade' | 'none'

/** 与 `--pt-exit` 保持一致：退出动画的兜底时长从这里派生。 */
export const PAGE_EXIT_MS = 160

/** 路由的稳定键：只用于比较「是不是同一页」，不参与导航。 */
function routeKey(route: SettingsRoute): string {
  const fields = route as unknown as Record<string, unknown>
  return Object.keys(fields)
    .sort()
    .map((name) => `${name}=${String(fields[name])}`)
    .join('|')
}

/** 页面身份键；切换它等于换了一页，需要重播进入动效。 */
export function routeTransitionKey(route: SettingsRoute | null): string {
  return route ? routeKey(route) : ''
}

/**
 * 设置栈的方向：下钻是前进，回到父级是返回，同级跳转按前进处理。
 *
 * 返回判定复用 `settingsBackRoute()`，避免动效层和导航层各自演化出一套层级。
 */
export function routeTransition(
  from: SettingsRoute | null,
  to: SettingsRoute | null,
): PageTransition {
  if (!from && !to) return 'none'
  if (!from) return 'forward'
  if (!to) return 'back'
  if (routeKey(from) === routeKey(to)) return 'none'

  const fromDepth = settingsRouteDepth(from)
  const toDepth = settingsRouteDepth(to)
  if (toDepth > fromDepth) return 'forward'
  if (toDepth < fromDepth) return 'back'

  // 同深度时按父子关系定方向：`presets → categories` 是下钻，
  // `changelog → about` 是返回。两侧都要看，否则同级下钻会被判成返回。
  const parentOfTo = settingsBackRoute(to)
  if (parentOfTo && routeKey(parentOfTo) === routeKey(from)) return 'forward'
  const parentOfFrom = settingsBackRoute(from)
  if (parentOfFrom && routeKey(parentOfFrom) === routeKey(to)) return 'back'
  return 'forward'
}

/**
 * 页面切换动效此刻是否生效。
 *
 * 关闭动效时必须让退出流程保持同步：先播 160ms 再卸载会让墨水屏和
 * 「减少动效」用户每一次返回都白等一帧动画的时长。
 */
export function pageMotionActive(): boolean {
  if (typeof document === 'undefined') return false
  const root = document.documentElement
  // 调试逃逸口：真机排查与性能对照用，不入 UI、不入偏好、不同步。
  if (root.dataset.pageMotion === 'off') return false
  // 墨水屏模式关闭一切过渡（见 styles/accessibility.css 的同名约定）。
  if (root.dataset.eink === '1') return false
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * 当前设置路由的方向。
 *
 * 用 context 而不是给 24 个设置页逐个加 prop：`SettingsShell` 同时被
 * 设置栈内页和它自己弹出的子页（订阅商店里的 RSSHub 页）使用，方向只该由
 * App 的路由变化决定，页面本身不参与判断。
 */
export const PageTransitionContext = createContext<PageTransition>('none')

export function usePageTransition(): PageTransition {
  return useContext(PageTransitionContext)
}
