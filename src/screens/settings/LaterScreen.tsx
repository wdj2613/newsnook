import { useMemo, useState } from 'react'
import { Bookmark, FileText, MoreHorizontal, Search, X } from 'lucide-react'

import { SettingsShell } from '../../components/SettingsShell'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { articleRelativeTime } from '../../lib/time'
import { hasCachedBody } from '../../lib/bodyCache'
import type { Article } from '../../lib/types'

interface Props {
  later: Article[]
  onOpen: (article: Article) => void
  onRemoveLater: (id: string) => void
  onBack: () => void
}

/**
 * 稍后读页：与收藏 / 阅读历史同一套结构 —— 标题栏 + 固定检索栏 + 平铺条目流。
 * 不做来源筛选、排序切换、批量选择与按天分桶；顺序保持加入时的「最近加入在最前」。
 */
export function LaterScreen({ later, onOpen, onRemoveLater, onBack }: Props) {
  const [query, setQuery] = useState('')
  const [removeCandidate, setRemoveCandidate] = useState<Article | null>(null)

  const current = useMemo(() => {
    const search = query.trim().toLocaleLowerCase()
    if (!search) return later
    return later.filter((article) => {
      const corpus = `${article.title} ${article.sourceLabel} ${article.sourceName} ${article.summary || ''}`.toLocaleLowerCase()
      return corpus.includes(search)
    })
  }, [later, query])

  const toolbar = later.length > 0 ? (
    <div className="history-archive-toolbar">
      <label className="history-archive-search">
        <Search size={18} strokeWidth={1.7} aria-hidden />
        <input
          type="search"
          value={query}
          onInput={(event) => setQuery(event.currentTarget.value)}
          placeholder="搜索稍后读"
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
      title="稍后读"
      meta={later.length > 0 ? `共 ${later.length} 篇` : undefined}
      toolbar={toolbar}
      onBack={onBack}
    >
      <div className="history-archive-content">
        {later.length === 0 ? (
          <div className="history-archive-empty">
            <div className="history-archive-empty-icon"><Bookmark size={34} strokeWidth={1.3} aria-hidden /></div>
            <h2>暂无稍后读内容</h2>
            <p>阅读页顶栏点「稍后读」，文章会留在这里并预先缓存正文。</p>
          </div>
        ) : current.length === 0 ? (
          <div className="history-archive-empty">
            <div className="history-archive-empty-icon"><Search size={30} strokeWidth={1.3} aria-hidden /></div>
            <h2>没有找到相关文章</h2>
            <p>试试其他关键词。</p>
            <button type="button" onClick={() => setQuery('')}>
              清除搜索
            </button>
          </div>
        ) : (
          <div className="history-archive-list" role="list">
            {current.map((article) => {
              const offline = hasCachedBody(article.id)
              return (
                <article key={article.id} role="listitem" className="history-archive-entry">
                  <button
                    type="button"
                    className="history-archive-open"
                    aria-label={`打开：${article.title}`}
                    onClick={() => onOpen(article)}
                  >
                    <span className="history-archive-entry-meta">
                      <span className="history-archive-entry-source">{article.sourceLabel || article.sourceName}</span>
                      <time dateTime={new Date(article.publishedAt).toISOString()}>
                        {articleRelativeTime(article)}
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
                    aria-label={`移出稍后读：${article.title}`}
                    onClick={() => setRemoveCandidate(article)}
                  >
                    <MoreHorizontal size={18} strokeWidth={1.65} aria-hidden />
                  </button>
                </article>
              )
            })}
          </div>
        )}

        <ConfirmDialog
          open={Boolean(removeCandidate)}
          title="移出稍后读？"
          message={removeCandidate?.title ?? ''}
          confirmLabel="移出稍后读"
          danger
          onCancel={() => setRemoveCandidate(null)}
          onConfirm={() => {
            if (removeCandidate) onRemoveLater(removeCandidate.id)
            setRemoveCandidate(null)
          }}
        />
      </div>
    </SettingsShell>
  )
}
