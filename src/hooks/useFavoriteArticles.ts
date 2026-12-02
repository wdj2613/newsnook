import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { haptics } from '../lib/haptics'
import { loadFavoriteItems, saveFavoriteItems, type FavoriteItem, type FavoriteOrigin } from '../lib/storage'
import type { Article } from '../lib/types'

/**
 * 收藏状态：与稍后读（useLaterArticles）平行，但不碰正文缓存 ——
 * 收藏是永久书架，正文淘汰交给 LRU，不做 pin。
 */
export function useFavoriteArticles() {
  const [favorites, setFavorites] = useState<FavoriteItem[]>(() => loadFavoriteItems())
  const favoritesRef = useRef(favorites)
  useEffect(() => { saveFavoriteItems(favorites) }, [favorites])

  const toggleFavorite = useCallback((article: Article, origin: FavoriteOrigin = 'feed') => {
    if (favoritesRef.current.some((item) => item.article.id === article.id)) {
      const next = favoritesRef.current.filter((item) => item.article.id !== article.id)
      favoritesRef.current = next
      setFavorites(next)
      void haptics.tick()
      return
    }
    const next = [{ article, addedAt: Date.now(), origin }, ...favoritesRef.current]
    favoritesRef.current = next
    setFavorites(next)
    void haptics.success()
  }, [])

  const removeFavorite = useCallback((id: string) => {
    const next = favoritesRef.current.filter((item) => item.article.id !== id)
    favoritesRef.current = next
    setFavorites(next)
    void haptics.tick()
  }, [])

  const removeFavorites = useCallback((ids: Iterable<string>) => {
    const set = new Set(ids)
    if (!set.size) return
    const next = favoritesRef.current.filter((item) => !set.has(item.article.id))
    favoritesRef.current = next
    setFavorites(next)
    void haptics.tick()
  }, [])

  /** WebDAV / 备份恢复整表覆盖后由 App 调用，让 React state 跟上落盘值。 */
  const replaceFavorites = useCallback((items: FavoriteItem[]) => {
    favoritesRef.current = items
    setFavorites(items)
  }, [])

  const favoriteIds = useMemo(() => favorites.map((item) => item.article.id), [favorites])
  const favoriteIdSet = useMemo(() => new Set(favoriteIds), [favoriteIds])

  return { favorites, favoritesRef, favoriteIdSet, toggleFavorite, removeFavorite, removeFavorites, replaceFavorites }
}
