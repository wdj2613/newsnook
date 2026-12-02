/**
 * 收藏：与「稍后读」相互独立的一份长期保存列表。
 *
 * 与稍后读的差别：
 *   - 稍后读是「待读队列」，加入时固定正文缓存、离开就释放；
 *   - 收藏是「永久书架」，只保存条目元数据，不参与正文缓存的固定与淘汰，
 *     正文仍可被 LRU 回收，但标题、来源与原文地址长期保留。
 *
 * 存储键与形状由 `lib/storage.ts` 定义（`newsnook:favorites:v1` →
 * `{ version: 1, items: [{ article, addedAt }] }`），这样备份、WebDAV 分区与
 * 原生镜像都写同一份结构，恢复时无需再包一层。
 */
import { loadFavoriteItems, saveFavoriteItems, type FavoriteItem, type FavoriteOrigin } from '../../lib/storage'
import type { Article } from '../../lib/types'

export type FavoriteEntry = FavoriteItem
export { FAVORITES_KEY, MAX_FAVORITES } from '../../lib/storage'
export type { FavoriteItem, FavoriteOrigin }

const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0
const short = (value: string | undefined, max: number) => (value ?? '').trim().slice(0, max)

/** 只保留跨设备可用的元数据，并把超长字段截断，防止单条脏数据撑爆同步文件。 */
export function normalizeArticle(article: Article): Article {
  return {
    id: short(article.id, 300),
    title: short(article.title, 280),
    summary: short(article.summary ?? '', 400),
    publishedAt: typeof article.publishedAt === 'number' ? article.publishedAt : 0,
    hasRealDate: Boolean(article.hasRealDate),
    sourceId: short(article.sourceId, 160),
    sourceName: short(article.sourceName, 120),
    sourceLabel: short(article.sourceLabel, 120),
    sourceGroup: article.sourceGroup,
    originUrl: short(article.originUrl, 2000),
    ...(article.image ? { image: short(article.image, 2000) } : {}),
    ...(article.contentType ? { contentType: article.contentType } : {}),
    ...(article.videoUrl ? { videoUrl: short(article.videoUrl, 2000) } : {}),
    ...(article.audioUrl ? { audioUrl: short(article.audioUrl, 2000) } : {}),
    ...(article.neteaseDocId ? { neteaseDocId: short(article.neteaseDocId, 160) } : {}),
  }
}

function validEntry(item: unknown): item is FavoriteEntry {
  if (!item || typeof item !== 'object') return false
  const value = item as Record<string, unknown>
  if (!isTime(value.addedAt)) return false
  const article = value.article as Article | undefined
  return Boolean(article) && isText(article!.id) && isText(article!.title) && isText(article!.originUrl) && isText(article!.sourceId)
}

/** 按来源大类筛选时用的判定：CMS/专栏站点与 RSS 资讯分开。 */
export function favoriteOriginOf(entry: FavoriteEntry): FavoriteOrigin {
  return entry.origin === 'cms' ? 'cms' : 'feed'
}

/** 校验脏数据、按加入时间倒序、按文章 id 去重。备份与同步写入都先过这里。 */
export function normalizeFavoriteEntries(items: unknown): FavoriteEntry[] {
  if (!Array.isArray(items)) return []
  const seen = new Set<string>()
  return items
    .filter(validEntry)
    .map((item) => ({
      addedAt: item.addedAt,
      article: normalizeArticle(item.article),
      origin: item.origin === 'cms' ? ('cms' as const) : ('feed' as const),
    }))
    .sort((a, b) => b.addedAt - a.addedAt)
    .filter((item) => {
      if (seen.has(item.article.id)) return false
      seen.add(item.article.id)
      return true
    })
}

export function listFavorites(): FavoriteEntry[] {
  return loadFavoriteItems()
}

/** 直接按已校验的条目写入；WebDAV 恢复与备份导入走这里。 */
export function writeFavorites(items: unknown): FavoriteEntry[] {
  return saveFavoriteItems(normalizeFavoriteEntries(items))
}

/** 加入收藏；已存在则保持原加入时间（幂等）。 */
export function addFavorite(
  article: Article,
  at = Date.now(),
  origin: FavoriteOrigin = 'feed',
): FavoriteEntry[] {
  if (!isText(article.id) || !isText(article.title) || !isText(article.originUrl)) return listFavorites()
  const entries = listFavorites()
  const existing = entries.find((item) => item.article.id === article.id)
  const entry: FavoriteEntry = {
    article: normalizeArticle(article),
    addedAt: existing?.addedAt ?? at,
    origin: existing?.origin ?? origin,
  }
  return saveFavoriteItems([entry, ...entries.filter((item) => item.article.id !== article.id)])
}

export function removeFavorite(id: string): FavoriteEntry[] {
  return saveFavoriteItems(listFavorites().filter((item) => item.article.id !== id))
}

export function removeFavorites(ids: Iterable<string>): FavoriteEntry[] {
  const set = new Set(ids)
  if (!set.size) return listFavorites()
  return saveFavoriteItems(listFavorites().filter((item) => !set.has(item.article.id)))
}

export function hasFavorite(id: string): boolean {
  return loadFavoriteItems().some((item) => item.article.id === id)
}

export function clearFavorites(): FavoriteEntry[] {
  return saveFavoriteItems([])
}

/** 撤销单条移除 / 批量移除：按文章 id 合并回去，已存在的保持原样。 */
export function restoreFavorites(entries: FavoriteEntry[]): FavoriteEntry[] {
  if (!entries.length) return listFavorites()
  const existing = listFavorites()
  const existingIds = new Set(existing.map((item) => item.article.id))
  const toAdd = normalizeFavoriteEntries(entries).filter((item) => !existingIds.has(item.article.id))
  if (!toAdd.length) return existing
  return saveFavoriteItems([...toAdd, ...existing])
}
