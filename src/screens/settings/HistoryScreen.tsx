import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpen,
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
import type { ReadingHistoryEntry } from '../../features/readingHistory/store'

interface Props {
  history: ReadingHistoryEntry[]
  onOpen: (entry: ReadingHistoryEntry) => void
  onRemove: (key: string) => void
  onRestore?: (entries: ReadingHistoryEntry[]) => void
  onClear: () => void
  onBack: () => void
}

/**
 * 阅读历史页：结构与收藏页一致 —— 标题栏 + 固定检索栏 + 平铺条目流。
 * 不做来源筛选、排序切换与批量选择，也不按天分桶；时间固定为最近浏览时间倒序。
 * 「重温 N 次」是历史页独有的阅读痕迹，收藏页没有。
 */
export function HistoryScreen({
  history,
  onOpen,
  onRemove,
  onRestore,
  onClear,
  onBack,
}: Props) {
  const [query, setQuery] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const [undoPrompt, setUndoPrompt] = useState<{
    text: string
    entries: ReadingHistoryEntry[]
  } | null>(null)
  const [removeCandidate, setRemoveCandidate] = useState<ReadingHistoryEntry | null>(null)
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // 清除定时器
  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current)
    }
  }, [])

  const current = useMemo(() => {
    const search = query.trim().toLocaleLowerCase()
    const filtered = search
      ? history.filter((item) => {
          const corpus = `${item.title} ${item.sourceLabel} ${item.excerpt || ''}`.toLocaleLowerCase()
          return corpus.includes(search)
        })
      : history
    return [...filtered].sort((a, b) => b.readAt - a.readAt)
  }, [history, query])

  // 触发单条移除并支持撤销
  const handleRemoveSingle = useCallback(
    (entry: ReadingHistoryEntry) => {
      void haptics.tick()
      onRemove(entry.key)

      if (onRestore) {
        if (undoTimerRef.current) clearTimeout(undoTimerRef.current)
        setUndoPrompt({
          text: `已移出「${entry.title.slice(0, 14)}${entry.title.length > 14 ? '…' : ''}」`,
          entries: [entry],
        })
        undoTimerRef.current = setTimeout(() => {
          setUndoPrompt(null)
          undoTimerRef.current = null
        }, 5000)
      }
    },
    [onRemove, onRestore],
  )

  const handleUndo = useCallback(() => {
    if (!undoPrompt || !onRestore) return
    void haptics.snap()
    onRestore(undoPrompt.entries)
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current)
    setUndoPrompt(null)
  }, [onRestore, undoPrompt])

  // 标题栏右侧只留三点菜单；检索栏位于标题栏与列表之间。
  const more = history.length > 0 ? (
    <button
      type="button"
      role="menuitem"
      onClick={() => setConfirmClear(true)}
    >
      <Trash2 size={17} strokeWidth={1.7} aria-hidden />
      清空阅读记录
    </button>
  ) : undefined

  const toolbar = history.length > 0 ? (
    <div className="history-archive-toolbar">
      <label className="history-archive-search">
        <Search size={18} strokeWidth={1.7} aria-hidden />
        <input
          type="search"
          value={query}
          onInput={(event) => setQuery(event.currentTarget.value)}
          placeholder="搜索阅读记录"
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
      title="阅读历史"
      meta={history.length > 0 ? `共 ${history.length} 篇` : undefined}
      more={more}
      toolbar={toolbar}
      onBack={onBack}
    >
      <div className="history-archive-content">
        {history.length === 0 ? (
          <div className="history-archive-empty">
            <div className="history-archive-empty-icon"><BookOpen size={34} strokeWidth={1.3} aria-hidden /></div>
            <h2>暂无阅读记录</h2>
            <p>打开过的文章和社区帖子会出现在这里。</p>
          </div>
        ) : current.length === 0 ? (
          <div className="history-archive-empty">
            <div className="history-archive-empty-icon"><Search size={30} strokeWidth={1.3} aria-hidden /></div>
            <h2>没有找到相关记录</h2>
            <p>试试其他关键词。</p>
            <button type="button" onClick={() => setQuery('')}>
              清除搜索
            </button>
          </div>
        ) : (
          <div className="history-archive-list" role="list">
            {current.map((entry) => {
              const offline = entry.kind === 'article' && hasCachedBody(entry.article.id)
              return (
                <article key={entry.key} role="listitem" className="history-archive-entry">
                  <button
                    type="button"
                    className="history-archive-open"
                    aria-label={`打开：${entry.title}`}
                    onClick={() => onOpen(entry)}
                  >
                    <span className="history-archive-entry-meta">
                      <span className="history-archive-entry-source">{entry.sourceLabel}</span>
                      <time
                        dateTime={new Date(entry.readAt).toISOString()}
                        title={relativeTime(entry.readAt)}
                      >
                        {relativeTime(entry.readAt)}
                      </time>
                    </span>
                    <span className="history-archive-entry-body">
                      <span className="history-archive-entry-copy">
                        <span className="history-archive-entry-title">{entry.title}</span>
                        {entry.excerpt && <span className="history-archive-entry-excerpt">{entry.excerpt}</span>}
                        {(offline || entry.visits > 1) && (
                          <span className="history-archive-entry-tags">
                            {offline && (
                              <span><FileText size={12} strokeWidth={1.6} aria-hidden />离线可读</span>
                            )}
                            {entry.visits > 1 && (
                              <span><RotateCcw size={12} strokeWidth={1.6} aria-hidden />重温 {entry.visits} 次</span>
                            )}
                          </span>
                        )}
                      </span>
                      {entry.image && (
                        <img
                          src={entry.image}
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
                    aria-label={`管理记录：${entry.title}`}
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
          title="移出阅读历史？"
          message={removeCandidate?.title ?? ''}
          confirmLabel="移出记录"
          danger
          onCancel={() => setRemoveCandidate(null)}
          onConfirm={() => {
            if (removeCandidate) handleRemoveSingle(removeCandidate)
            setRemoveCandidate(null)
          }}
        />
        <ConfirmDialog
          open={confirmClear}
          title="清空全部阅读记录？"
          message="将从本机移除全部阅读历史。收藏、稍后读、订阅与缓存不受影响。"
          confirmLabel="清空记录"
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
