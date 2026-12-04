import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'

import { ArticleRow } from '../../components/ArticleItem'
import { EmptyState } from '../../components/EmptyState'
import { FilterChip } from '../../components/FilterChip'
import { SettingsShell } from '../../components/SettingsShell'
import {
  LOCAL_SEARCH_ORIGIN_LABELS,
  buildLocalSearchCorpus,
  loadCachedListArticles,
  searchLocalArticles,
  type LocalSearchOrigin,
} from '../../lib/localSearch'
import type { Article } from '../../lib/types'

interface Props {
  /** 当前已加载进内存的列表内容；本机其余信源的列表缓存由本页自行读出 */
  feedArticles: Article[]
  later: Article[]
  history: Article[]
  readIds: Set<string>
  laterIds: Set<string>
  onOpen: (article: Article) => void
  onBack: () => void
}

const ORIGIN_FILTERS: { id: LocalSearchOrigin | 'all'; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'feed', label: LOCAL_SEARCH_ORIGIN_LABELS.feed },
  { id: 'later', label: LOCAL_SEARCH_ORIGIN_LABELS.later },
  { id: 'history', label: LOCAL_SEARCH_ORIGIN_LABELS.history },
]

export function LocalSearchScreen({
  feedArticles,
  later,
  history,
  readIds,
  laterIds,
  onOpen,
  onBack,
}: Props) {
  const [query, setQuery] = useState('')
  const [origin, setOrigin] = useState<LocalSearchOrigin | 'all'>('all')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  // 只在进入本页时读一次列表缓存：几十个信源的解析开销不该跟着每次按键跑
  const cachedListArticles = useMemo(() => loadCachedListArticles(), [])

  const corpus = useMemo(
    () => buildLocalSearchCorpus({ feed: [...cachedListArticles, ...feedArticles], later, history }),
    [cachedListArticles, feedArticles, later, history],
  )

  // 打字时先渲染上一版结果，避免大语料下每个按键都卡住输入框
  const deferredQuery = useDeferredValue(query)
  const results = useMemo(
    () =>
      searchLocalArticles(corpus, deferredQuery, {
        origins: origin === 'all' ? undefined : [origin],
      }),
    [corpus, deferredQuery, origin],
  )

  const trimmed = deferredQuery.trim()
  const originCounts = useMemo(() => {
    const counts: Record<LocalSearchOrigin, number> = { feed: 0, later: 0, history: 0 }
    corpus.forEach((entry) => {
      counts[entry.origin] += 1
    })
    return counts
  }, [corpus])

  return (
    <SettingsShell
      className="history-archive-shell"
      title="本地搜索"
      meta={`共 ${corpus.length} 篇`}
      onBack={onBack}
    >
      <div className="page-x pt-3">
        <label className="history-archive-search">
          <Search size={18} strokeWidth={1.7} aria-hidden />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索标题、摘要或来源"
            aria-label="搜索标题、摘要或来源"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="清空搜索"
              className="history-archive-search-clear"
            >
              <X size={14} />
            </button>
          )}
        </label>

        <div className="mt-2 flex gap-2 overflow-x-auto scrollbar-none">
          {ORIGIN_FILTERS.map((filter) => {
            const count = filter.id === 'all' ? corpus.length : originCounts[filter.id]
            return (
              <FilterChip
                key={filter.id}
                active={origin === filter.id}
                onClick={() => setOrigin(filter.id)}
                ariaLabel={`只看${filter.label}`}
              >
                {filter.label} {count}
              </FilterChip>
            )
          })}
        </div>
      </div>

      {!trimmed ? (
        <EmptyState
          icon={Search}
          title="搜索本地内容，查找已缓存文章的标题、摘要与来源。"
        />
      ) : results.length === 0 ? (
        <EmptyState
          icon={Search}
          title="没有匹配的内容，换个关键词或切换上方范围。"
        />
      ) : (
        <>
          <p className="page-x pt-3 pb-2 text-meta text-secondary">
            命中 {results.length} 条
          </p>
          <ul className="page-x space-y-3 pb-4">
            {results.map((result) => (
              <ArticleRow
                key={result.article.id}
                article={result.article}
                read={readIds.has(result.article.id)}
                saved={laterIds.has(result.article.id)}
                onOpen={onOpen}
                revealed
                variant="row"
              />
            ))}
          </ul>
        </>
      )}
    </SettingsShell>
  )
}
