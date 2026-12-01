import type { CategoryId } from '../sources/categories'

type CategoryReturnTo = 'presets' | 'me'

export type SettingsRoute =
  | { name: 'presets' }
  | { name: 'source-watch' }
  | { name: 'categories'; returnTo?: CategoryReturnTo }
  | { name: 'category-sources'; categoryId: CategoryId; returnTo?: CategoryReturnTo }
  | { name: 'category-edit'; categoryId?: CategoryId; returnTo?: CategoryReturnTo }
  | { name: 'custom-sources' }
  | { name: 'feed-store'; returnTo?: 'custom-sources' }
  | { name: 'channels'; returnTo?: CategoryReturnTo }
  | { name: 'typography' }
  | { name: 'appearance' }
  | { name: 'custom-scheme' }
  | { name: 'storage' }
  | { name: 'translation' }
  | { name: 'read-aloud' }
  | { name: 'ai'; returnTo?: 'translation' | 'read-aloud' }
  | { name: 'proxy' }
  | { name: 'later' }
  | { name: 'history' }
  | { name: 'local-search' }
  | { name: 'webdav-sync' }
  | { name: 'wiki' }
  | { name: 'about' }
  | { name: 'changelog' }
  | { name: 'licenses' }

/** 一级页（从「我的」直接进入）；其余为它们的下钻目标。 */
const ROOT_ROUTES = new Set<SettingsRoute['name']>([
  'presets',
  'source-watch',
  'categories',
  'custom-sources',
  'typography',
  'appearance',
  'storage',
  'translation',
  'read-aloud',
  'ai',
  'proxy',
  'later',
  'history',
  'local-search',
  'webdav-sync',
  'wiki',
  'about',
])

/**
 * 设置栈深度：`null`（没有设置页）为 0，一级页为 1，下钻页为 2。
 *
 * 深度只用于判断页面切换方向，不参与导航本身——父页仍由
 * `settingsBackRoute()` 决定，两者不得各自演化成两套层级。
 */
export function settingsRouteDepth(route: SettingsRoute | null): number {
  if (!route) return 0
  return ROOT_ROUTES.has(route.name) ? 1 : 2
}

/** The header, swipe and Android back actions must resolve the same parent. */
export function settingsBackRoute(route: SettingsRoute): SettingsRoute | null {
  switch (route.name) {
    case 'category-sources':
    case 'category-edit':
    case 'channels':
      return { name: 'categories', returnTo: route.returnTo }
    case 'categories':
      return route.returnTo === 'presets' ? { name: 'presets' } : null
    case 'changelog':
    case 'licenses':
      return { name: 'about' }
    case 'custom-scheme':
      return { name: 'appearance' }
    case 'feed-store':
    case 'ai':
      return route.returnTo ? { name: route.returnTo } : null
    default:
      return null
  }
}
