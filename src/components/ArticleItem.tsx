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
        className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-mono font-medium transition-all cursor-pointer select-none active:scale-90 ${
          isTranslated
            ? 'text-cinnabar border border-cinnabar/30 bg-cinnabar/10 shadow-xs'
            : 'text-paper-muted border border-haze bg-paper/5 hover:bg-paper/10 hover:text-paper'
        }`}
      >
        {isTranslated ? '译' : '原'}
      </span>
    )
  }

  return (
    <li
      ref={rootRef}
      data-article-id={article.id}
      data-reveal={revealed ? undefined : true}
      data-read={read ? 'true' : 'false'}
      data-variant={variant}
      className={`editorial-article-item article-row-item relative transition-colors duration-300 ${
        variant === 'card'
          ? 'h-full bg-transparent'
          : variant === 'compact-card'
            ? 'bg-transparent'
            : read
              ? 'bg-ink/30'
              : 'bg-ink-raised/60 md:bg-transparent'
      }`}
    >
      {/* 移动端横排布局 (Mobile: < md) */}
      {showRow && (
        <button
          type="button"
          onClick={() => onOpen(article)}
          className={`editorial-article-row group pressable-card relative flex w-full items-center gap-4 px-4 py-3.5 text-left sm:px-5 sm:py-4 ${
            variant === 'auto' ? 'md:hidden' : ''
          } ${
            read
              ? 'bg-transparent hover:bg-ink/50'
              : 'bg-gradient-to-b from-ink-raised/35 to-transparent hover:bg-ink-raised/80'
          }`}
        >
          <span className="min-w-0 flex-1">
            {/* 顶部信源与时间元数据 */}
            <span
              className={`editorial-article-meta flex items-center gap-1.5 font-mono text-[11px] tracking-[0.04em] ${
                read ? 'text-paper-faint/75' : 'text-paper-faint'
              }`}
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
                className={`${
                  read ? 'text-paper-faint' : 'text-paper-muted font-[450]'
                } ${onSourceClick ? 'hover:text-cinnabar transition-colors cursor-pointer' : ''}`}
              >
                {article.sourceLabel}
              </span>
              <span aria-hidden className="text-paper-faint/45">·</span>
              <span className="tabular-nums">{timeLabel}</span>
              {saved && <BookmarkCheck size={11} strokeWidth={1.8} className="text-cinnabar ml-0.5" />}
              {prestored && (
                <Cloud
                  size={11}
                  strokeWidth={1.35}
                  className="ml-0.5 text-paper-faint/70"
                  aria-label="已预存，可离线阅读"
                />
              )}
              {renderTranslateBadge()}
            </span>

            {/* 文章标题：450~500 挺拔字重，典雅深墨色，消除暴力加粗 */}
            <span
              className={`editorial-article-title row-title mt-1.5 line-clamp-2 text-[16.5px] leading-[1.5] tracking-[-0.012em] transition-colors ${
                read
                  ? 'font-normal text-paper-muted/70'
                  : 'font-medium text-paper/93 group-hover:text-cinnabar'
              }`}
            >
              {activeTitle}
            </span>

            {/* 双语对照模式下的外文原标题 */}
            {isTranslated && displayMode === 'compare' && (
              <span className="mt-0.5 font-sans text-[12px] leading-snug text-paper-faint/85 line-clamp-1 italic">
                {originalDisplayTitle}
              </span>
            )}

            {/* 清洗后的正文摘要：灰度回填至 92%，消除黑度断层 */}
            {displaySummary && (
              <span
                className={`editorial-article-summary mt-2 line-clamp-2 text-[13px] leading-[1.62] ${
                  read ? 'text-paper-faint/75' : 'text-paper-muted/92'
                }`}
              >
                {displaySummary}
              </span>
            )}
          </span>

          {/* 缩略图容器：升级为 4:3 比例杂志画幅，配合微倒角与轻柔阴影；原图失败或显式占位时保留编辑艺术封面 */}
          {showRowCover && (
            <span className="editorial-article-cover relative h-16 w-[5.35rem] shrink-0 overflow-hidden rounded-[10px] border border-haze/60 bg-ink-deep/25 shadow-[0_2px_8px_rgba(0,0,0,0.04)] sm:h-[4.5rem] sm:w-[6rem]">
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
                  className={`relative h-full w-full object-cover transition-all duration-300 ${
                    read
                      ? 'opacity-[0.62] grayscale-[0.25] saturate-[0.8] group-active:opacity-85'
                      : 'opacity-[0.98] group-active:opacity-100'
                  }`}
                />
              )}
              {article.contentType === 'video' && (
                <span className="absolute z-10 bottom-1 right-1 rounded bg-black/60 px-1 py-0.5 font-mono text-[8.5px] leading-none text-white/90 backdrop-blur-sm">
                  视频
                </span>
              )}
            </span>
          )}
        </button>
      )}

      {/* 移动端双栏杂志卡片：首页主信息流使用；窄屏由外层网格退回单列 */}
      {showCompactCard && (
        <button
          type="button"
          onClick={() => onOpen(article)}
          className={`group pressable-card chamfer-surface relative flex w-full flex-col overflow-hidden rounded-[13px] border text-left transition-[transform,background-color,border-color,box-shadow] duration-150 ${
            read
              ? 'border-haze/65 bg-ink-raised/30 active:bg-ink-raised/55'
              : 'border-haze/85 bg-ink-raised/65 active:border-cinnabar/25 active:bg-ink-raised/90'
          }`}
        >
          {cover ? (
            <span className={`relative block w-full overflow-hidden border-b border-haze/55 bg-ink-deep/30 ${article.contentType === 'video' ? 'aspect-video' : 'aspect-[4/3]'}`}>
              <InkImage
                src={cover}
                onFailed={onFailed}
                collapseOnError
                className={`h-full w-full object-cover transition-[transform,filter,opacity] duration-300 ${
                  read
                    ? 'opacity-[0.76] saturate-[0.72] contrast-[0.96]'
                    : 'opacity-[0.98] group-active:opacity-90'
                }`}
              />
              {article.contentType === 'video' && (
                <span className="absolute bottom-2 right-2 rounded-full border border-white/12 bg-black/55 px-1.5 py-0.5 font-mono text-[9px] tracking-[0.08em] text-white/85 backdrop-blur-sm">
                  视频
                </span>
              )}
            </span>
          ) : (
            <EditorialCoverPlaceholder
              article={article}
              read={read}
              className={`relative block w-full overflow-hidden border-b border-haze/55 ${article.contentType === 'video' ? 'aspect-video' : 'aspect-[4/3]'}`}
            />
          )}

          <span className="flex min-w-0 flex-1 flex-col p-2.5 sm:p-3">
            <span
              className={`row-title line-clamp-3 text-[15px] leading-[1.42] tracking-[0.005em] transition-colors min-[430px]:text-[15.5px] ${
                read ? 'font-normal text-paper-muted/78' : 'font-medium text-paper'
              }`}
            >
              {activeTitle}
            </span>

            {isTranslated && displayMode === 'compare' && (
              <span className="mt-1 line-clamp-1 font-sans text-[10.5px] leading-snug text-paper-faint/80 italic">
                {originalDisplayTitle}
              </span>
            )}

            {displaySummary && (
              <span
                className={`mt-1.5 line-clamp-2 text-[11.5px] leading-[1.55] min-[430px]:text-[12px] ${
                  read ? 'text-paper-faint/75' : 'text-paper-muted/92'
                }`}
              >
                {displaySummary}
              </span>
            )}

            <span className="mt-2.5 flex min-w-0 items-center gap-1 border-t border-haze/45 pt-2 font-mono text-[9.5px] leading-none tracking-[0.04em] text-paper-faint min-[430px]:text-[10px]">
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
                className={`min-w-0 truncate ${
                  read ? 'text-paper-faint' : 'text-paper-muted'
                } ${onSourceClick ? 'transition-colors hover:text-cinnabar' : ''}`}
              >
                {article.sourceLabel}
              </span>
              <span aria-hidden className="shrink-0 text-paper-faint/45">·</span>
              <span className="shrink-0">{timeLabel}</span>
              <span className="ml-auto flex shrink-0 items-center gap-1 text-paper-faint/75">
                {saved && <BookmarkCheck size={11} strokeWidth={1.65} className="text-cinnabar/85" aria-label="已收藏" />}
                {prestored && <Cloud size={10.5} strokeWidth={1.35} aria-label="已预存，可离线阅读" />}
                {renderTranslateBadge()}
              </span>
            </span>
          </span>
        </button>
      )}

      {/* 桌面端/平板端杂志卡片布局 (Desktop & Tablet: >= md) */}
      {showCard && (
        <button
          type="button"
          onClick={() => onOpen(article)}
          className={`editorial-story-tile group pressable-card chamfer-surface relative h-full w-full flex-col justify-between rounded-xl border p-5 text-left transition-all duration-300 ${
            variant === 'auto' ? 'hidden md:flex' : 'flex'
          } ${
            read
              ? 'border-haze/60 bg-ink/40 hover:border-haze hover:bg-ink-raised/40'
              : 'border-haze bg-ink-raised/60 hover:-translate-y-0.5 hover:border-paper-faint/35 hover:bg-ink-raised hover:shadow-md'
          }`}
        >
          <div className="w-full">
            {/* 大图展示 (如果有图)，无图时展示形式化编辑封面以维持网格对齐 */}
            {cover ? (
              <div className="editorial-card-media relative mb-3.5 overflow-hidden rounded-lg bg-ink border border-haze/60">
                <InkImage
                  src={cover}
                  onFailed={onFailed}
                  collapseOnError
                  className={`${article.contentType === 'video' ? 'aspect-video h-auto' : 'h-38'} w-full object-cover transition-all duration-500 group-hover:scale-105 ${
                    read
                      ? 'opacity-70 grayscale-[0.2] saturate-[0.8]'
                      : 'opacity-95 group-hover:opacity-100'
                  }`}
                />
                {article.contentType === 'video' && (
                  <span className="absolute bottom-2 right-2 rounded-full border border-white/12 bg-black/55 px-1.5 py-0.5 font-mono text-[9px] tracking-[0.08em] text-white/85 backdrop-blur-sm">
                    视频
                  </span>
                )}
              </div>
            ) : (
              <div className="editorial-card-media relative mb-3.5 overflow-hidden rounded-lg border border-haze/60">
                <EditorialCoverPlaceholder
                  article={article}
                  read={read}
                  className={`${article.contentType === 'video' ? 'aspect-video h-auto' : 'h-38'} w-full`}
                />
              </div>
            )}

            {/* 信源与时间 */}
            <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] tracking-[0.1em] text-paper-faint">
              <div className="flex items-center gap-1.5 min-w-0">
                {!read && (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-cinnabar/90 shrink-0"
                    aria-hidden
                  />
                )}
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
                  className={`truncate ${
                    read ? 'text-paper-faint' : 'text-paper-muted font-medium'
                  } ${onSourceClick ? 'hover:text-cinnabar transition-colors cursor-pointer' : ''}`}
                >
                  {article.sourceLabel}
                </span>
                {renderTranslateBadge()}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span>{timeLabel}</span>
                {saved && <BookmarkCheck size={12} strokeWidth={1.8} className="text-cinnabar" />}
                {prestored && (
                  <Cloud
                    size={11}
                    strokeWidth={1.35}
                    className="text-paper-faint/70"
                    aria-label="已预存，可离线阅读"
                  />
                )}
              </div>
            </div>

            {/* 文章标题 */}
            <h2
              className={`editorial-card-title row-title mt-2 line-clamp-3 text-[18px] xl:text-[19px] leading-[1.42] tracking-[0.005em] transition-colors duration-200 ${
                read
                  ? 'font-normal text-paper-muted/80'
                  : 'font-medium text-paper group-hover:text-cinnabar'
              }`}
            >
              {activeTitle}
            </h2>

            {/* 双语对照模式下的外文原标题 */}
            {isTranslated && displayMode === 'compare' && (
              <p className="mt-1 font-sans text-[12px] leading-snug text-paper-faint/85 line-clamp-1 italic">
                {originalDisplayTitle}
              </p>
            )}

            {/* 摘要导读 */}
            {displaySummary && (
              <p
                className={`editorial-card-summary mt-2 line-clamp-3 text-[13.5px] leading-[1.65] ${
                  read ? 'text-paper-faint/80' : 'text-paper-muted'
                }`}
              >
                {displaySummary}
              </p>
            )}
          </div>

          {/* 卡片底栏提示 */}
          <div className="editorial-card-footer mt-4 flex items-center justify-between pt-3 border-t border-haze/50 font-mono text-[10.5px] text-paper-faint">
            <span>{read ? '已读 · 点击重温' : '点击阅读全文'}</span>
            <span className="text-paper-muted group-hover:text-cinnabar group-hover:translate-x-0.5 transition-all">
              →
            </span>
          </div>
        </button>
      )}
    </li>
  )
})

