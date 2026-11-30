import type { SiteDescriptor, SiteId } from '../../features/sites/types'

/**
 * 独立站点工作区注册表。
 * 与 SOURCES 分开：站点入口描述 UI/adapter，NewsSource 只负责公共 Article 桥接。
 */
export const SITES: readonly SiteDescriptor[] = []

export function findSite(id: string | null | undefined): SiteDescriptor | undefined {
  return SITES.find((site) => site.id === id)
}

export function isSiteId(id: string | null | undefined): id is SiteId {
  return Boolean(findSite(id))
}
