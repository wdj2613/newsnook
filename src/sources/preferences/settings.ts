/**
 * 外观与阅读行为 setter：主题/配色、Wi-Fi 媒体、预存、排版与代理。
 */

import { type AccentId, type ThemeMode } from '../../lib/theme'
import { DEFAULT_PROXY_PREFS, normalizeProxyPrefs } from '../../features/proxy/config'
import type { ProxyPrefs } from '../../features/proxy/types'
import {
  DEFAULT_TYPOGRAPHY,
  normalizePrestoreLimit,
  type HomeFeedLayout,
  type Preferences,
  type TypographyPrefs,
} from './model'

export function setThemeMode(prefs: Preferences, theme: ThemeMode): Preferences {
  return prefs.theme === theme ? prefs : { ...prefs, theme }
}

export function setAccent(prefs: Preferences, accent: AccentId): Preferences {
  return prefs.accent === accent ? prefs : { ...prefs, accent }
}

export function setHomeFeedLayout(prefs: Preferences, layout: HomeFeedLayout): Preferences {
  return prefs.homeFeedLayout === layout ? prefs : { ...prefs, homeFeedLayout: layout }
}

export function setWifiOnlyAutoLoadMedia(prefs: Preferences, enabled: boolean): Preferences {
  return prefs.wifiOnlyAutoLoadMedia === enabled
    ? prefs
    : { ...prefs, wifiOnlyAutoLoadMedia: enabled }
}

/** 底栏「动态」入口开关；关闭后 App 会把停留在关注页的用户送回速闻。 */
export function setShowWatchTab(prefs: Preferences, enabled: boolean): Preferences {
  return prefs.showWatchTab === enabled ? prefs : { ...prefs, showWatchTab: enabled }
}

/** 首页滑出屏幕自动归档开关；关闭只停用自动归档，手动「忽略全部」仍可用。 */
export function setAutoArchiveOnScroll(prefs: Preferences, enabled: boolean): Preferences {
  return prefs.autoArchiveOnScroll === enabled
    ? prefs
    : { ...prefs, autoArchiveOnScroll: enabled }
}

export function setPrestoreEnabled(prefs: Preferences, enabled: boolean): Preferences {
  if (prefs.prestore.enabled === enabled) return prefs
  return { ...prefs, prestore: { ...prefs.prestore, enabled } }
}

export function setPrestorePerSourceLimit(prefs: Preferences, perSourceLimit: number): Preferences {
  const normalized = normalizePrestoreLimit(perSourceLimit)
  if (prefs.prestore.perSourceLimit === normalized) return prefs
  return { ...prefs, prestore: { ...prefs.prestore, perSourceLimit: normalized } }
}

export function updateTypography(
  prefs: Preferences,
  patch: Partial<TypographyPrefs>,
): Preferences {
  return { ...prefs, typography: { ...prefs.typography, ...patch } }
}

export function resetTypography(prefs: Preferences): Preferences {
  return { ...prefs, typography: DEFAULT_TYPOGRAPHY }
}

export function updateProxyPrefs(
  prefs: Preferences,
  patch: Partial<ProxyPrefs>,
): Preferences {
  return { ...prefs, proxy: normalizeProxyPrefs({ ...prefs.proxy, ...patch }) }
}

export function resetProxyPrefs(prefs: Preferences): Preferences {
  return { ...prefs, proxy: DEFAULT_PROXY_PREFS }
}
