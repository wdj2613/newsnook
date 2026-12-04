import { memo, useState, type Ref } from 'react'
import { BookmarkCheck, Cloud } from 'lucide-react'

import { InkImage } from './InkImage'
import { useArticleCover } from '../hooks/useArticleCover'
import { EditorialCoverPlaceholder } from './EditorialCoverPlaceholder'
import { feedDisplayTitle } from '../lib/articleTitle'
import { cleanSummaryText } from '../lib/cleanSummary'
import type { Article } from '../lib/types'
import { articleArchivedLabel, articleRelativeTime } from '../lib/time'

interface RowProps {
  /** The legacy feed window observes the actual LI without adding layout wrappers. */
  rootRef?: Ref<HTMLLIElement>
  article: Article
  read: boolean
  saved: boolean
  /** 正文已进入持久预存窗口；与普通阅读缓存/稍后读状态分离 */
  prestored?: boolean
  translated?: { title: string; summary?: string }
  displayMode?: 'replace' | 'compare'
  onOpen: (article: Article) => void
  onSourceClick?: (sourceId: string) => void
  /** 邻页预览等场景跳过入场透明，避免横滑露白 */
  revealed?: boolean
  /** 无缩略图或缩略图失败时，仍保留 4:3 编辑封面占位槽（如关注收件箱） */
  fallbackCover?: boolean
  /** 缺失封面图时，按需从本地缓存/原文页补救封面 */
  recoverMissingCover?: boolean
  /** 缺失封面补救成功后的回写通知 */
  onCoverResolved?: (article: Article, imageUrl: string) => void
  /** 布局变体：单列横排 (row) / 移动端双栏卡片 (compact-card) / 桌面网格卡片 (card) / 自适应 (auto) */
  variant?: 'row' | 'compact-card' | 'card' | 'auto'
  /**
   * 行内时间改用「加入历史的时间」（历史分组传入，未传则显示原文发布时间）。
   * 分组排序与日期分桶都按归档时间，行内标注也跟着走，三处才自洽。
   */
  archivedAt?: number
}

/**
 * 文章条目：速闻、搜索、关注收件箱与本地搜索共用的唯一文章卡。
 *
 * 外观按 docs/design-system.md「卡片」执行：`--surface-raised` 底、12px 圆角、
 * 无描边、无阴影；左右外边距 8px 与卡片间距由父级列表给出（速闻为双栏列距 8、
 * 卡距 12）。强调色只用于已收藏标记与未读圆点，标题与正文始终是主/次文字色。
 */
export const ArticleRow = memo(function ArticleRow({
  rootRef,
  article,
  read,
  saved,
  prestored = false,
  translated,
  displayMode = 'replace',
  onOpen,
  onSourceClick,
  revealed = false,
  fallbackCover = false,
  recoverMissingCover = false,
  onCoverResolved,
  variant = 'auto',
  archivedAt,
}: RowProps) {
  const [showOriginal, setShowOriginal] = useState(false)
  const showRow = variant === 'row' || variant === 'auto'
  const showCompactCard = variant === 'compact-card'
  const showCard = variant === 'card' || variant === 'auto'
  const hasTranslation = Boolean(translated?.title)
  const isTranslated = hasTranslation && !showOriginal
  const activeSummary = isTranslated ? (translated?.summary || article.summary) : article.summary
  const activeTitle = feedDisplayTitle(
    isTranslated ? (translated?.title || article.title) : article.title,
    activeSummary,
  )
  const originalDisplayTitle = feedDisplayTitle(article.title, article.summary)
  const displaySummary = cleanSummaryText(activeSummary, activeTitle)
  const timeLabel = archivedAt
    ? articleArchivedLabel(article, archivedAt)
    : articleRelativeTime(article)
  const { cover, hasOriginal, onFailed } = useArticleCover(article, {
    recoverMissing: recoverMissingCover,
    onResolved: onCoverResolved,
  })
  const showRowCover = Boolean(cover || hasOriginal || fallbackCover)

  const renderTranslateBadge = () => {
    if (!hasTranslation) return null
    return (
      <span
        role="button"
        tabIndex={0}
        onClick={(e) => {
          e.stopPropagation()
          setShowOriginal((prev) => !prev)
        }}
        title={isTranslated ? '点击查看原文' : '点击查看译文'}
        className={`inline-flex items-center rounded-full px-1.5 text-label font-normal transition-colors cursor-pointer select-none active:scale-90 ${
          isTranslated
            ? 'bg-accent-wash text-primary'
            : 'bg-sunken text-secondary'
        }`}
      >
        {isTranslated ? '译' : '原'}
      </span>
    )
  }

  /* 来源 · 时间：11px 次级色；已收藏 / 已预存只给一个强调色小图标。 */
  const renderMeta = (extraClass = '') => (
    <span
      className={`editorial-article-meta flex min-w-0 items-center gap-1.5 text-label leading-none text-secondary ${extraClass}`}
    >
      <span
        role={onSourceClick ? 'button' : undefined}
        tabIndex={onSourceClick ? 0 : undefined}
        onClick={
          onSourceClick
            ? (e) => {
                e.stopPropagation()
                onSourceClick(article.sourceId)
              }
            : undefined
        }
        className={`min-w-0 truncate ${onSourceClick ? 'transition-colors hover:text-primary' : ''}`}
      >
        {article.sourceLabel}
      </span>
      <span aria-hidden className="shrink-0 text-secondary/50">·</span>
      <span className="shrink-0 tabular-nums">{timeLabel}</span>
      {saved && <BookmarkCheck size={12} strokeWidth={1.8} className="shrink-0 text-accent" aria-label="已收藏" />}
      {prestored && (
        <Cloud
          size={11}
          strokeWidth={1.4}
          className="shrink-0 text-secondary"
          aria-label="已预存，可离线阅读"
        />
      )}
      {renderTranslateBadge()}
    </span>
  )

  /* 左图右文的封面槽：4:3、10px 圆角，失败后仍保留占位槽，避免整行塌陷。 */
  const renderRowCover = () => (
    <span className="editorial-article-cover relative h-[72px] w-[96px] shrink-0 overflow-hidden rounded-card bg-sunken">
      <EditorialCoverPlaceholder
        article={article}
        read={read}
        showVideoBadge={false}
        className="absolute inset-0 h-full w-full"
      />
      {cover && (
        <InkImage
          src={cover}
          onFailed={onFailed}
          collapseOnError
          className={`relative h-full w-full object-cover transition-opacity duration-300 ${
            read ? 'opacity-[0.72]' : 'opacity-100'
          }`}
        />
      )}
      {article.contentType === 'video' && (
        <span className="absolute bottom-1 right-1 z-10 rounded-full bg-canvas/70 px-1.5 py-0.5 text-label leading-none text-primary">
          视频
        </span>
      )}
    </span>
  )

  /* 大卡的 4:3 画幅：与卡片同宽，顶部两角随卡片圆角。 */
  const renderCardMedia = () => (
    <span
      className={`relative block w-full overflow-hidden bg-sunken ${
        article.contentType === 'video' ? 'aspect-video' : 'aspect-[4/3]'
      }`}
    >
      {cover ? (
        <InkImage
          src={cover}
          onFailed={onFailed}
          collapseOnError
          className={`h-full w-full object-cover transition-opacity duration-300 ${read ? 'opacity-[0.76]' : 'opacity-100'}`}
        />
      ) : (
        <EditorialCoverPlaceholder
          article={article}
          read={read}
          className="absolute inset-0 h-full w-full"
        />
      )}
      {article.contentType === 'video' && (
        <span className="absolute bottom-2 right-2 z-10 rounded-full bg-canvas/70 px-1.5 py-0.5 text-label leading-none text-primary">
          视频
        </span>
      )}
    </span>
  )

  return (
    <li
      ref={rootRef}
      data-article-id={article.id}
      data-reveal={revealed ? undefined : true}
      data-read={read ? 'true' : 'false'}
      data-variant={variant}
      className="editorial-article-item article-row-item relative"
    >
      {/* 单列横排卡片：速闻经典列表、搜索、本地搜索与关注收件箱共用 */}
      {showRow && (
        <button
          type="button"
          onClick={() => onOpen(article)}
          className={`editorial-article-row group relative flex w-full items-start gap-3 rounded-card bg-raised px-4 py-3 text-left transition-colors active:bg-pressed ${
            variant === 'auto' ? 'md:hidden' : ''
          }`}
        >
          <span className="min-w-0 flex-1">
            {renderMeta('mb-1.5')}
            <span
              className={`editorial-article-title row-title line-clamp-3 text-heading leading-[1.45] tracking-[-0.01em] ${
                read ? 'font-normal text-secondary' : 'font-semibold text-primary'
              }`}
            >
              {activeTitle}
            </span>
            {isTranslated && displayMode === 'compare' && (
              <span className="mt-1 block line-clamp-1 text-ui leading-snug text-secondary">
                {originalDisplayTitle}
              </span>
            )}
            {displaySummary && (
              <span className="editorial-article-summary mt-1.5 line-clamp-2 block text-ui leading-[1.6] text-secondary">
                {displaySummary}
              </span>
            )}
          </span>
          {showRowCover && renderRowCover()}
        </button>
      )}

      {/* 移动端双栏卡片：速闻首页主信息流 */}
      {showCompactCard && (
        <button
          type="button"
          onClick={() => onOpen(article)}
          className="editorial-article-card group flex w-full flex-col overflow-hidden rounded-card bg-raised text-left transition-colors active:bg-pressed"
        >
          {renderCardMedia()}
          <span className="flex min-w-0 flex-1 flex-col p-3">
            <span
              className={`row-title line-clamp-3 text-heading leading-[1.42] tracking-[-0.01em] ${
                read ? 'font-normal text-secondary' : 'font-semibold text-primary'
              }`}
            >
              {activeTitle}
            </span>
            {isTranslated && displayMode === 'compare' && (
              <span className="mt-1 line-clamp-1 text-label leading-snug text-secondary">
                {originalDisplayTitle}
              </span>
            )}
            {displaySummary && (
              <span className="mt-1.5 line-clamp-2 text-ui leading-[1.55] text-secondary">
                {displaySummary}
              </span>
            )}
            {renderMeta('mt-2 pt-2 border-t border-rule')}
          </span>
        </button>
      )}

      {/* 桌面 / 平板网格卡片 */}
      {showCard && (
        <button
          type="button"
          onClick={() => onOpen(article)}
          className={`editorial-story-tile group h-full w-full flex-col overflow-hidden rounded-card bg-raised text-left transition-colors active:bg-pressed ${
            variant === 'auto' ? 'hidden md:flex' : 'flex'
          }`}
        >
          {renderCardMedia()}
          <span className="flex w-full flex-1 flex-col p-4">
            {renderMeta()}
            <span
              className={`editorial-card-title row-title mt-2 line-clamp-3 text-heading leading-[1.42] tracking-[-0.01em] ${
                read ? 'font-normal text-secondary' : 'font-semibold text-primary'
              }`}
            >
              {activeTitle}
            </span>
            {isTranslated && displayMode === 'compare' && (
              <span className="mt-1 line-clamp-1 text-label leading-snug text-secondary">
                {originalDisplayTitle}
              </span>
            )}
            {displaySummary && (
              <span className="editorial-card-summary mt-2 line-clamp-3 text-ui leading-[1.6] text-secondary">
                {displaySummary}
              </span>
            )}
          </span>
        </button>
      )}
    </li>
  )
})
