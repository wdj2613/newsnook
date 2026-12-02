import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownUp,
  BookmarkCheck,
  Check,
  FileText,
  MoreHorizontal,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { SettingsShell } from '../../components/SettingsShell'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { clockTime, dayBucket, relativeTime } from '../../lib/time'
import { hasCachedBody } from '../../lib/bodyCache'
import { haptics } from '../../lib/haptics'
import { useHardwareBackLayer } from '../../hooks/useHardwareBackLayer'
import { favoriteOriginOf, type FavoriteEntry, type FavoriteOrigin } from '../../features/favorites/store'

interface Props {
  favorites: FavoriteEntry[]
  onOpen: (entry: FavoriteEntry) => void
  onRemove: (id: string) => void
  onBatchRemove?: (ids: string[]) => void
  onRestore?: (entries: FavoriteEntry[]) => void
  onClear: () => void
  onBack: () => void
}

type SortMode = 'recent' | 'published'

interface FilterOption { id: 'all' | FavoriteOrigin; label: string }
const FILTERS: FilterOption[] = [
  { id: 'all', label: '全部' },
  { id: 'feed', label: '资讯 / RSS' },
  { id: 'cms', label: '专栏 / CMS' },
]
const SOURCE_LETTERS: Record<FavoriteOrigin, string> = { feed: 'R', cms: 'C' }

const formatGroupDay = (timestamp: number, now = Date.now()) => {
  const bucket = dayBucket(timestamp, now)
  if (bucket === '今天' || bucket === '昨天') return bucket
  const date = new Date(timestamp)
  const currentYear = new Date(now).getFullYear()
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  const weekday = weekdays[date.getDay()]
  if (date.getFullYear() === currentYear) {
    return `${date.getMonth() + 1}月${date.getDate()}日 · ${weekday}`
  }
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
}

/**
 * 收藏页：结构与「阅读历史」一致（固定检索栏 + 按日期分组的条目流），
 * 只是时间轴换成「加入收藏的时间」，并去掉「重温次数」这类阅读痕迹。
 */
export function FavoritesScreen({
  favorites,
  onOpen,
  onRemove,
  onBatchRemove,
  onRestore,
  onClear,
  onBack,
}: Props) {
  const [filter, setFilter] = useState<'all' | FavoriteOrigin>('all')
  const [query, setQuery] = useState('')
  const [sortMode, setSortMode] = useState<SortMode>('recent')
  const [isManaging, setIsManaging] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [confirmClear, setConfirmClear] = useState(false)
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false)
  const [undoPrompt, setUndoPrompt] = useState<{ text: string; entries: FavoriteEntry[] } | null>(null)
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false)
  const [removeCandidate, setRemoveCandidate] = useState<FavoriteEntry | null>(null)
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const headerMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => () => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current)
  }, [])

  const originCounts = useMemo(() => {
    const counts: Record<string, number> = { all: favorites.length }
    for (const item of favorites) {
      const origin = favoriteOriginOf(item)
      counts[origin] = (counts[origin] ?? 0) + 1
    }
    return counts
  }, [favorites])

  const current = useMemo(() => {
    const search = query.trim().toLocaleLowerCase()
    const filtered = favorites.filter((item) => {
      if (filter !== 'all' && favoriteOriginOf(item) !== filter) return false
      if (!search) return true
      const { article } = item
      const corpus = `${article.title} ${article.sourceLabel} ${article.sourceName} ${article.summary || ''}`.toLocaleLowerCase()
      return corpus.includes(search)
    })
    if (sortMode === 'published') {
      return [...filtered].sort((a, b) => b.article.publishedAt - a.article.publishedAt || b.addedAt - a.addedAt)
    }
    return [...filtered].sort((a, b) => b.addedAt - a.addedAt)
  }, [favorites, filter, query, sortMode])

  const groups = useMemo(() => {
    const map = new Map<string, FavoriteEntry[]>()
    for (const item of current) {
      const label = formatGroupDay(item.addedAt)
      const list = map.get(label)
      if (list) list.push(item)
      else map.set(label, [item])
    }
    return [...map.entries()]
  }, [current])

  const isAllCurrentSelected = useMemo(
    () => current.length > 0 && current.every((item) => selectedIds.has(item.article.id)),
    [current, selectedIds],
  )

  const showUndo = useCallback((text: string, entries: FavoriteEntry[], timeout: number) => {
    if (!onRestore) return
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current)
    setUndoPrompt({ text, entries })
    undoTimerRef.current = setTimeout(() => {
      setUndoPrompt(null)
      undoTimerRef.current = null
    }, timeout)
  }, [onRestore])

  const handleRemoveSingle = useCallback((entry: FavoriteEntry) => {
    void haptics.tick()
    onRemove(entry.article.id)
    const title = entry.article.title
    showUndo(`已取消收藏「${title.slice(0, 14)}${title.length > 14 ? '…' : ''}」`, [entry], 5000)
  }, [onRemove, showUndo])

  const handleUndo = useCallback(() => {
    if (!undoPrompt || !onRestore) return
    void haptics.snap()
    onRestore(undoPrompt.entries)
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current)
    setUndoPrompt(null)
  }, [onRestore, undoPrompt])

  const toggleSelectId = useCallback((id: string) => {
    void haptics.selection()
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const handleToggleSelectAll = useCallback(() => {
    void haptics.tick()
    if (isAllCurrentSelected) setSelectedIds(new Set())
    else setSelectedIds(new Set(current.map((item) => item.article.id)))
  }, [current, isAllCurrentSelected])

  const handleConfirmBatchDelete = useCallback(() => {
    if (selectedIds.size === 0) return
    void haptics.snap()
    const ids = Array.from(selectedIds)
    const removed = favorites.filter((item) => selectedIds.has(item.article.id))
    if (onBatchRemove) onBatchRemove(ids)
    else for (const id of ids) onRemove(id)
    setSelectedIds(new Set())
    setIsManaging(false)
    setConfirmBatchDelete(false)
    if (removed.length) showUndo(`已取消收藏 ${removed.length} 篇`, removed, 5500)
  }, [favorites, onBatchRemove, onRemove, selectedIds, showUndo])

  useEffect(() => {
    if (!headerMenuOpen) return
    const closeOnOutside = (event: PointerEvent) => {
      if (!headerMenuRef.current?.contains(event.target as Node)) setHeaderMenuOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setHeaderMenuOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [headerMenuOpen])

  useHardwareBackLayer(headerMenuOpen, () => {
    setHeaderMenuOpen(false)
    return true
  })

  const stopManaging = useCallback(() => {
    void haptics.tick()
    setIsManaging(false)
    setSelectedIds(new Set())
  }, [])

  const handleBack = useCallback(() => {
    if (headerMenuOpen) {
      setHeaderMenuOpen(false)
      return
    }
    if (isManaging) {
      stopManaging()
      return
    }
    onBack()
  }, [headerMenuOpen, isManaging, onBack, stopManaging])

  const actions = favorites.length > 0 ? (
    <div ref={headerMenuRef} className="history-archive-header-actions">
      <button
        type="button"
        className={`history-archive-manage ${isManaging ? 'history-archive-manage--active' : ''}`}
        onClick={() => {
          if (isManaging) stopManaging()
          else {
            void haptics.tick()
            setHeaderMenuOpen(false)
            setIsManaging(true)
          }
        }}
      >
        {isManaging ? '完成' : '选择'}
      </button>
      {!isManaging && (
        <div className="history-archive-header-menu-anchor">
          <button
            type="button"
            className="history-archive-header-more"
            aria-label="更多操作"
            aria-haspopup="menu"
            aria-expanded={headerMenuOpen}
            onClick={() => setHeaderMenuOpen((open) => !open)}
          >
            <MoreHorizontal size={20} strokeWidth={1.7} />
          </button>
          {headerMenuOpen && (
            <div className="history-archive-menu" role="menu">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setHeaderMenuOpen(false)
                  setConfirmClear(true)
                }}
              >
                <Trash2 size={17} strokeWidth={1.7} aria-hidden />
                清空收藏
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  ) : undefined

  const toolbar = favorites.length > 0 ? (
    <div className="history-archive-toolbar">
      <label className="history-archive-search">
        <Search size={18} strokeWidth={1.7} aria-hidden />
        <input
          type="search"
          value={query}
          onInput={(event) => setQuery(event.currentTarget.value)}
          placeholder="搜索收藏"
          aria-label="搜索标题、来源和摘要"
        />
        {query && (
          <button
            type="button"
            className="history-archive-search-clear"
            onClick={() => setQuery('')}
            aria-label="清除搜索"
          >
            <X size={13} />
          </button>
        )}
      </label>

      <div className="history-archive-filter-scroll" role="group" aria-label="按来源筛选">
        <div className="history-archive-filters">
          {FILTERS.map((item) => {
            const count = originCounts[item.id] ?? 0
            if (item.id !== 'all' && count === 0) return null
            return (
              <button
                key={item.id}
                type="button"
                className="history-archive-filter"
                aria-pressed={filter === item.id}
                onClick={() => {
                  void haptics.selection()
                  setFilter(item.id)
                }}
              >
                <span>{item.label}</span>
                <span className="history-archive-filter-count">{count}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="history-archive-sortbar">
        <span>
          {query.trim() || filter !== 'all' ? `找到 ${current.length} 篇` : `${current.length} 篇收藏`}
        </span>
        <button
          type="button"
          className="history-archive-sort"
          onClick={() => {
            void haptics.tick()
            setSortMode((mode) => (mode === 'recent' ? 'published' : 'recent'))
          }}
          aria-label={sortMode === 'recent' ? '按发布时间排序' : '按收藏时间排序'}
        >
          <ArrowDownUp size={14} strokeWidth={1.6} aria-hidden />
          <span>{sortMode === 'recent' ? '收藏时间' : '发布时间'}</span>
        </button>
      </div>
    </div>
  ) : undefined

  const footer = isManaging && favorites.length > 0 ? (
    <div className="history-archive-manage-footer">
      <button type="button" className="history-archive-select-all" onClick={handleToggleSelectAll}>
        {isAllCurrentSelected ? '取消全选' : `全选当前 (${current.length})`}
      </button>
      <div className="history-archive-manage-right">
        <span>已选 {selectedIds.size} 篇</span>
        <button
          type="button"
          disabled={!selectedIds.size}
          className="history-archive-delete-selected"
          onClick={() => setConfirmBatchDelete(true)}
        >
          取消收藏
        </button>
      </div>
    </div>
  ) : undefined

  return (
    <SettingsShell
      className="history-archive-shell"
      title={
        <>
          <span>{isManaging ? '选择收藏' : '收藏'}</span>
          {favorites.length > 0 && (
            <span className="history-archive-head-count">
              {isManaging ? `已选 ${selectedIds.size} 篇` : `共 ${favorites.length} 篇`}
            </span>
          )}
        </>
      }
      action={actions}
      toolbar={toolbar}
      footer={footer}
      onBack={handleBack}
    >
      <div className="history-archive-content">
        {favorites.length === 0 ? (
          <div className="history-archive-empty">
            <div className="history-archive-empty-icon"><BookmarkCheck size={34} strokeWidth={1.3} aria-hidden /></div>
            <h2>暂无收藏</h2>
            <p>阅读页顶栏点「收藏」，文章会永久留在这里，不受缓存清理影响。</p>
          </div>
        ) : current.length === 0 ? (
          <div className="history-archive-empty">
            <div className="history-archive-empty-icon"><Search size={30} strokeWidth={1.3} aria-hidden /></div>
            <h2>没有找到相关收藏</h2>
            <p>试试其他关键词，或切换来源分类。</p>
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setFilter('all')
              }}
            >
              清除筛选
            </button>
          </div>
        ) : (
          <div className="history-archive-groups">
            {groups.map(([day, items]) => {
              const date = new Date(items[0].addedAt)
              const formattedDate = `${date.getMonth() + 1}月${date.getDate()}日`
              const isRelativeDay = day === '今天' || day === '昨天'
              return (
                <section key={day} className="history-archive-group" aria-label={day}>
                  <div className="history-archive-day">
                    <h2>
                      {isRelativeDay ? day : day.split(' · ')[0]}
                      {isRelativeDay && <span>{formattedDate}</span>}
                    </h2>
                    <span className="history-archive-day-count">{items.length} 篇</span>
                  </div>
                  <div role="list">
                    {items.map((entry) => {
                      const { article } = entry
                      const origin = favoriteOriginOf(entry)
                      const offline = hasCachedBody(article.id)
                      const isSelected = selectedIds.has(article.id)
                      return (
                        <article
                          key={article.id}
                          role="listitem"
                          onClick={isManaging ? () => toggleSelectId(article.id) : undefined}
                          className={`history-archive-entry ${isManaging ? 'history-archive-entry--managing' : ''} ${isSelected ? 'history-archive-entry--selected' : ''}`}
                        >
                          {isManaging && (
                            <span className="history-archive-check" aria-hidden>
                              {isSelected && <Check size={15} strokeWidth={2.5} />}
                            </span>
                          )}
                          <button
                            type="button"
                            className="history-archive-open"
                            aria-label={isManaging ? `${isSelected ? '取消选择' : '选择'}：${article.title}` : `打开：${article.title}`}
                            aria-pressed={isManaging ? isSelected : undefined}
                            onClick={() => {
                              if (!isManaging) onOpen(entry)
                            }}
                          >
                            <span className="history-archive-entry-meta">
                              <span className={`history-entry-source-sign history-entry-source--${origin}`} aria-hidden>
                                {SOURCE_LETTERS[origin]}
                              </span>
                              <span className="history-archive-entry-source">{article.sourceLabel || article.sourceName}</span>
                              <time dateTime={new Date(entry.addedAt).toISOString()} title={`收藏于${relativeTime(entry.addedAt)}`}>
                                {clockTime(entry.addedAt)}
                              </time>
                            </span>
                            <span className="history-archive-entry-body">
                              <span className="history-archive-entry-copy">
                                <span className="history-archive-entry-title">{article.title}</span>
                                {article.summary && <span className="history-archive-entry-excerpt">{article.summary}</span>}
                                {offline && (
                                  <span className="history-archive-entry-tags">
                                    <span><FileText size={12} strokeWidth={1.6} aria-hidden />离线可读</span>
                                  </span>
                                )}
                              </span>
                              {article.image && (
                                <img
                                  src={article.image}
                                  alt=""
                                  loading="lazy"
                                  className="history-archive-entry-image"
                                  referrerPolicy="no-referrer"
                                />
                              )}
                            </span>
                          </button>
                          {!isManaging && (
                            <button
                              type="button"
                              className="history-entry-more"
                              aria-label={`管理收藏：${article.title}`}
                              onClick={() => setRemoveCandidate(entry)}
                            >
                              <MoreHorizontal size={18} strokeWidth={1.65} aria-hidden />
                            </button>
                          )}
                        </article>
                      )
                    })}
                  </div>
                </section>
              )
            })}
          </div>
        )}

        {undoPrompt && (
          <div className="history-archive-undo" role="status">
            <span>{undoPrompt.text}</span>
            <button type="button" onClick={handleUndo}><RotateCcw size={14} aria-hidden />撤销</button>
          </div>
        )}

        <ConfirmDialog
          open={Boolean(removeCandidate)}
          title="取消收藏？"
          message={removeCandidate?.article.title ?? ''}
          confirmLabel="取消收藏"
          danger
          placement="bottom"
          onCancel={() => setRemoveCandidate(null)}
          onConfirm={() => {
            if (removeCandidate) handleRemoveSingle(removeCandidate)
            setRemoveCandidate(null)
          }}
        />
        <ConfirmDialog
          open={confirmClear}
          title="清空全部收藏？"
          message="将从本机移除全部收藏。稍后读、阅读历史、订阅与缓存不受影响。"
          confirmLabel="清空收藏"
          danger
          placement="bottom"
          onCancel={() => setConfirmClear(false)}
          onConfirm={() => {
            onClear()
            setConfirmClear(false)
            setSelectedIds(new Set())
            setIsManaging(false)
            setQuery('')
            setFilter('all')
          }}
        />
        <ConfirmDialog
          open={confirmBatchDelete}
          title={`取消收藏选中的 ${selectedIds.size} 篇？`}
          message="取消后可短时间内撤销。稍后读、阅读历史与订阅不受影响。"
          confirmLabel="取消收藏"
          danger
          placement="bottom"
          onCancel={() => setConfirmBatchDelete(false)}
          onConfirm={handleConfirmBatchDelete}
        />
      </div>
    </SettingsShell>
  )
}
