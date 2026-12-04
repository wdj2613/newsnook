import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  Clock,
  FileText,
  Flame,
  LoaderCircle,
  MessageSquare,
  RefreshCw,
  X,
} from 'lucide-react'

import { Button } from '../../../components/Button'
import { EmptyState } from '../../../components/EmptyState'
import { FilterChip } from '../../../components/FilterChip'
import { fetchArticleComments } from '../service'
import type {
  CommentItem,
  CommentTab,
  CommentTabId,
} from '../types'
import { CommentCard } from './CommentCard'

interface Props {
  open: boolean
  onClose: () => void
  article: {
    id: string
    title: string
    sourceId?: string
    originUrl?: string
    neteaseDocId?: string
  }
}

function renderTabIcon(tabId: CommentTabId) {
  switch (tabId) {
    case 'hot':
      return <Flame size={13} className="shrink-0" />
    case 'latest':
      return <Clock size={13} className="shrink-0" />
    case 'short':
      return <MessageSquare size={13} className="shrink-0" />
    case 'long':
      return <FileText size={13} className="shrink-0" />
    default:
      return null
  }
}

function getDefaultTabForArticle(article: { sourceId?: string; originUrl?: string }): CommentTabId {
  if (article.sourceId === 'jandan' || article.originUrl?.includes('jandan.net')) {
    return 'latest'
  }
  return 'hot'
}

export function CommentsDrawer({ open, onClose, article }: Props) {
  const [activeTab, setActiveTab] = useState<CommentTabId>(() => getDefaultTabForArticle(article))
  const [availableTabs, setAvailableTabs] = useState<CommentTab[]>([])
  const [comments, setComments] = useState<CommentItem[]>([])
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [nextOffset, setNextOffset] = useState<number | string | undefined>(0)
  const [error, setError] = useState<string | null>(null)

  // 当 article 改变或打开时，同步默认 tab
  useEffect(() => {
    if (open) {
      const defTab = getDefaultTabForArticle(article)
      setActiveTab(defTab)
    }
  }, [open, article.id, article.sourceId, article.originUrl])

  const loadComments = useCallback(
    async (tab: CommentTabId, isRefresh = false) => {
      if (!open) return
      setLoading(true)
      setError(null)
      if (isRefresh) {
        setComments([])
      }

      try {
        const res = await fetchArticleComments(article, tab, 0)
        setComments(res.comments)
        setAvailableTabs(res.availableTabs)
        setHasMore(res.hasMore)
        setNextOffset(res.nextOffset)
        if (res.availableTabs.length > 0 && !res.availableTabs.some((t) => t.id === tab)) {
          setActiveTab(res.availableTabs[0].id)
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载评论失败，请重试')
      } finally {
        setLoading(false)
      }
    },
    [open, article],
  )

  const scrollContainerRef = useRef<HTMLDivElement>(null)

  const handleLoadMore = useCallback(async () => {
    if (loadingMore || !hasMore || nextOffset == null) return
    setLoadingMore(true)
    try {
      const res = await fetchArticleComments(article, activeTab, nextOffset)
      setComments((prev) => {
        const existingIds = new Set(prev.map((c) => c.id))
        const newItems = res.comments.filter((c) => !existingIds.has(c.id))
        return [...prev, ...newItems]
      })
      setHasMore(res.hasMore)
      setNextOffset(res.nextOffset)
    } catch {
      // 忽略分页加载失败
    } finally {
      setLoadingMore(false)
    }
  }, [article, activeTab, hasMore, loadingMore, nextOffset])

  const handleListScroll = useCallback(() => {
    const el = scrollContainerRef.current
    if (!el || loading || loadingMore || !hasMore) return
    // 距离底部 250px 以内自动触发无感上拉加载
    if (el.scrollHeight - el.scrollTop - el.clientHeight <= 250) {
      void handleLoadMore()
    }
  }, [handleLoadMore, hasMore, loading, loadingMore])

  useEffect(() => {
    if (open) {
      void loadComments(activeTab, true)
    }
  }, [open, activeTab, loadComments])

  // 按 Esc 键关闭
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* 遮罩背景 */}
      <div
        className="fixed inset-0 bg-canvas/60 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* 抽屉面板 */}
      <div
        className="relative z-10 flex h-full w-full max-w-lg flex-col bg-canvas text-primary shadow-2xl"
        style={{ animation: 'drawer-slide-in 240ms var(--ease-ink, cubic-bezier(0.22, 1, 0.36, 1)) both' }}
      >
        <style>{`@keyframes drawer-slide-in { from { opacity: 0.6; transform: translateX(20px) } to { opacity: 1; transform: none } }`}</style>

        {/* 顶部标题栏 */}
        <div
          className="flex min-h-[52px] shrink-0 items-center justify-between border-b border-rule bg-raised px-2"
          style={{ paddingTop: 'var(--sat, 0px)' }}
        >
          <div className="flex min-w-0 items-center gap-2 pl-2">
            <MessageSquare size={20} className="shrink-0 text-secondary" />
            <div className="min-w-0">
              <h2 className="truncate text-heading font-semibold text-primary">
                网友跟贴讨论
              </h2>
              <p className="max-w-xs truncate text-label text-secondary">
                {article.title}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void loadComments(activeTab, true)}
              disabled={loading}
              title="刷新评论"
              className="flex h-11 w-11 items-center justify-center rounded-full text-secondary transition-colors active:bg-pressed disabled:opacity-50"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="关闭"
              className="flex h-11 w-11 items-center justify-center rounded-full text-secondary transition-colors active:bg-pressed"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Tab 栏（如有多个分类，如 热门 / 最新 / 短评 / 长评） */}
        {availableTabs.length > 1 && (
          <div className="flex shrink-0 gap-2 overflow-x-auto border-b border-rule bg-raised px-2 py-1 scrollbar-none">
            {availableTabs.map((tab) => (
              <FilterChip
                key={tab.id}
                active={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                ariaLabel={`只看${tab.label}`}
              >
                {renderTabIcon(tab.id)}
                <span>{tab.label}</span>
                {tab.count != null && tab.count > 0 && (
                  <span className="text-secondary">({tab.count})</span>
                )}
              </FilterChip>
            ))}
          </div>
        )}

        {/* 评论列表区域 */}
        <div
          ref={scrollContainerRef}
          onScroll={handleListScroll}
          className="page-x flex-1 space-y-3 overflow-y-auto bg-canvas py-3 safe-pb-24"
        >
          {loading && comments.length === 0 && (
            <div className="flex flex-col items-center justify-center py-20 text-secondary">
              <LoaderCircle size={28} className="animate-spin text-accent" />
              <p className="mt-3 text-ui">正在探索跟贴与讨论...</p>
            </div>
          )}

          {error && comments.length === 0 && (
            <EmptyState
              icon={AlertCircle}
              title={error}
              action={<Button variant="primary" onClick={() => void loadComments(activeTab, true)}>重试加载</Button>}
            />
          )}

          {!loading && !error && comments.length === 0 && (
            <EmptyState icon={MessageSquare} title="暂无跟贴评论，或这篇的讨论已关闭。" />
          )}

          {comments.map((comment) => (
            <CommentCard key={comment.id} comment={comment} />
          ))}

          {/* 自动连续触底加载 / 加载中指示器 */}
          {hasMore && (
            <div className="py-4 text-center">
              {loadingMore ? (
                <div className="inline-flex items-center gap-2 rounded-control bg-raised px-4 py-2 text-ui text-secondary">
                  <LoaderCircle size={16} className="animate-spin text-accent" />
                  <span>正在加载更多跟贴...</span>
                </div>
              ) : (
                <Button variant="secondary" onClick={() => void handleLoadMore()}>继续上拉或点击加载更多</Button>
              )}
            </div>
          )}

          {/* 已加载完毕提示 */}
          {!hasMore && !loading && comments.length > 0 && (
            <div className="py-6 text-center text-label text-secondary">
              — 已展示全部跟贴讨论 —
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
