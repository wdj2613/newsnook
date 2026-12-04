import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BookmarkCheck,
  FileText,
  MoreHorizontal,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { SettingsShell } from '../../components/SettingsShell'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { relativeTime } from '../../lib/time'
import { hasCachedBody } from '../../lib/bodyCache'
import { haptics } from '../../lib/haptics'
import type { FavoriteEntry } from '../../features/favorites/store'

interface Props {
  favorites: FavoriteEntry[]
  onOpen: (entry: FavoriteEntry) => void
  onRemove: (id: string) => void
  onRestore?: (entries: FavoriteEntry[]) => void
  onClear: () => void
  onBack: () => void
}

/**
 * 收藏页：自上而下只有标题栏、固定检索栏与平铺条目流。
 * 不做来源筛选、排序切换与批量选择；时间轴固定为「加入收藏的时间」倒序，
 * 也不再按天分桶 —— 每条自己带相对时间。
 */
export function FavoritesScreen({
  favorites,
  onOpen,
  onRemove,
  onRestore,
  onClear,
  onBack,
}: Props) {
  const [query, setQuery] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const [undoPrompt, setUndoPrompt] = useState<{ text: string; entries: FavoriteEntry[] } | null>(null)
  const [removeCandidate, setRemoveCandidate] = useState<FavoriteEntry | null>(null)
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current)
  }, [])

  const current = useMemo(() => {
    const search = query.trim().toLocaleLowerCase()
    const filtered = search
      ? favorites.filter((item) => {
          const { article } = item
          const corpus = `${article.title} ${article.sourceLabel} ${article.sourceName} ${article.summary || ''}`.toLocaleLowerCase()
          return corpus.includes(search)
        })
      : favorites
    return [...filtered].sort((a, b) => b.addedAt - a.addedAt)
  }, [favorites, query])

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

  // 标题栏右侧只留三点菜单；检索栏位于标题栏与列表之间。
  const more = favorites.length > 0 ? (
    <button
      type="button"
      role="menuitem"
      onClick={() => setConfirmClear(true)}
    >
      <Trash2 size={17} strokeWidth={1.7} aria-hidden />
      清空收藏
    </button>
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
    </div>
  ) : undefined

  return (
    <SettingsShell
      className="history-archive-shell"
      title="收藏"
      meta={favorites.length > 0 ? `共 ${favorites.length} 篇` : undefined}
      more={more}
      toolbar={toolbar}
      onBack={onBack}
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
            <p>试试其他关键词。</p>
            <button type="button" onClick={() => setQuery('')}>
              清除搜索
            </button>
          </div>
        ) : (
          <div className="history-archive-list" role="list">
            {current.map((entry) => {
              const { article } = entry
              const offline = hasCachedBody(article.id)
              return (
                <article key={article.id} role="listitem" className="history-archive-entry">
                  <button
                    type="button"
                    className="history-archive-open"
                    aria-label={`打开：${article.title}`}
                    onClick={() => onOpen(entry)}
                  >
                    <span className="history-archive-entry-meta">
                      <span className="history-archive-entry-source">{article.sourceLabel || article.sourceName}</span>
                      <time
                        dateTime={new Date(entry.addedAt).toISOString()}
                        title={`收藏于${relativeTime(entry.addedAt)}`}
                      >
                        {relativeTime(entry.addedAt)}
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
                  <button
                    type="button"
                    className="history-entry-more"
                    aria-label={`管理收藏：${article.title}`}
                    onClick={() => setRemoveCandidate(entry)}
                  >
                    <MoreHorizontal size={18} strokeWidth={1.65} aria-hidden />
                  </button>
                </article>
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
          onCancel={() => setConfirmClear(false)}
          onConfirm={() => {
            onClear()
            setConfirmClear(false)
            setQuery('')
          }}
        />
      </div>
    </SettingsShell>
  )
}
