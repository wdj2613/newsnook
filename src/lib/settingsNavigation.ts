import type { CategoryId } from '../sources/categories'

type CategoryReturnTo = 'me'

/** AI 服务返回时回到的入口；translation 语义指向「翻译与百科」。 */
export type AiReturnTo = 'read-aloud' | 'translation' | 'me'

export type SettingsRoute =
  | { name: 'source-watch' }
  | { name: 'categories'; returnTo?: CategoryReturnTo }
  | { name: 'category-sources'; categoryId: CategoryId; returnTo?: CategoryReturnTo }
  | { name: 'category-edit'; categoryId?: CategoryId; returnTo?: CategoryReturnTo }
  | { name: 'custom-sources' }
  | { name: 'feed-store'; returnTo?: 'custom-sources' }
  | { name: 'channels'; returnTo?: CategoryReturnTo }
  | { name: 'reading-settings' }
  | { name: 'reading-appearance' }
  | { name: 'translation-wiki' }
  | { name: 'translation-provider' }
  | { name: 'read-aloud' }
  | { name: 'ai'; returnTo?: AiReturnTo }
  | { name: 'ai-editor'; providerId?: string; feature?: 'translation' | 'speedRead'; returnTo?: AiReturnTo }
  | { name: 'proxy' }
  | { name: 'proxy-domains' }
  | { name: 'data-sync' }
  | { name: 'webdav-sync' }
  | { name: 'webdav-scope' }
  | { name: 'webdav-server' }
  | { name: 'offline-cache' }
  | { name: 'later' }
  | { name: 'favorites' }
  | { name: 'history' }
  | { name: 'local-search' }
  | { name: 'about' }
  | { name: 'changelog' }
  | { name: 'licenses' }

/** The header, swipe and Android back actions must resolve the same parent. */
export function settingsBackRoute(route: SettingsRoute): SettingsRoute | null {
  switch (route.name) {
    case 'category-sources':
    case 'category-edit':
    case 'channels':
      return { name: 'categories', returnTo: route.returnTo }
    case 'categories':
      return null
    case 'changelog':
    case 'licenses':
      return { name: 'about' }
    case 'feed-store':
      return route.returnTo ? { name: route.returnTo } : null
    case 'translation-provider':
      return { name: 'translation-wiki' }
    case 'ai-editor':
      return route.returnTo ? { name: 'ai', returnTo: route.returnTo } : { name: 'ai' }
    case 'ai':
      if (route.returnTo === 'read-aloud') return { name: 'read-aloud' }
      if (route.returnTo === 'translation') return { name: 'translation-wiki' }
      return null
    case 'proxy-domains':
      return { name: 'proxy' }
    case 'webdav-server':
    case 'webdav-sync':
    case 'offline-cache':
      return { name: 'data-sync' }
    case 'webdav-scope':
      return { name: 'webdav-sync' }
    default:
      return null
  }
}
