import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Archive, ArrowLeft, Inbox, Loader2, Search, X } from 'lucide-react'

import { ArticleRow } from '../components/ArticleItem'
import { Button } from '../components/Button'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { EmptyState } from '../components/EmptyState'
import { FilterChip } from '../components/FilterChip'
import { ViewportArticleRow } from '../components/ViewportArticleRow'
import { ChannelRail, type ChannelRailGestureHandle } from '../components/ChannelRail'
import { SourceFilterChips } from '../components/SourceFilterChips'
import { FeedSkeleton } from '../components/FeedSkeleton'
import { PullIndicator } from '../components/PullIndicator'
import { TitleBar } from '../components/TitleBar'
import { useIsDesktop } from '../hooks/useMediaQuery'
import { usePullToRefresh } from '../hooks/usePullToRefresh'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useSwipeCategory, type SwipeDirection, type SwipePhase } from '../hooks/useSwipeCategory'
import { feedEntranceMode, markRevealedAll, revealItems, type FeedEntranceState } from '../lib/motion'
import { haptics } from '../lib/haptics'
import {
  ARCHIVE_RECHECK_MS,
  groupByVisualRow,
  pickArchivable,
  updateOutSince,
  type ArchiveMeasurement,
} from '../lib/feedArchive'
import { SCROLL_SURFACE_ATTR } from '../lib/gestureStyles'
import type { PaginationViewState } from '../lib/feedPagination'
import { chineseDate } from '../lib/time'
import { TimeAgo } from '../components/RelativeTime'
import type { Article, RefreshProgress, SourceStatus } from '../lib/types'
import { DEFAULT_TRANSLATION_PREFS } from '../features/translation/config'
import { useFeedTranslation } from '../features/translation/useFeedTranslation'
import type { TranslationPrefs } from '../features/translation/types'
import { useCatalogSession } from '../features/siteCatalog/useCatalogSession'
import { catalogProfileFor } from '../features/siteCatalog/profile'
import { catalogSearchRequest } from '../features/siteCatalog/requests'
import { IGNORED_CATEGORY_ID, type CategoryId, type NewsCategory } from '../sources/categories'
import type { HomeFeedLayout } from '../sources/preferences'
import { feedChannelKey, type FeedChannel, type FeedChannelKind } from '../sources/feedChannels'
import { findSource, type NewsSource } from '../sources/registry'

const EMPTY_ARTICLE_IDS: ReadonlySet<string> = new Set()

/**
 * 归档测量的视口下界余量：折叠线以下的条目对「滑出上方」判定无用，
 * 留这一段只是为了让锚点行与整行成组的分组边界不被截断。
 */
const ARCHIVE_MEASURE_MARGIN_PX = 480

interface Props {
  /** 页面标题；主速闻流传品牌名用于 `isBrandedHome` 判定，大字标题改用当前分组名。 */
  title: string
  /** 旧的整句副标题（日期/域名等）。标题栏收敛后不再渲染；保留入参以免调用方改动。 */
  caption: string
  articles: Article[]
  statuses: SourceStatus[]
  refreshing: boolean
  refreshProgress?: RefreshProgress | null
  loadingMore?: boolean
  paginationState?: PaginationViewState
  lastUpdated?: number
  readIds: Set<string>
  laterIds: Set<string>
  /** 持久预存正文 ID；仅用于低权重云朵状态标记 */
  prestoredIds?: ReadonlySet<string>
  /** 主首页信息流版式；未传时保持历史经典列表。 */
  homeFeedLayout?: HomeFeedLayout
  /** 内容全部来自本地缓存，尚未拿到本次联网结果 */
  offline?: boolean
  categories?: NewsCategory[]
  categoryId?: CategoryId
  onCategoryChange?: (id: CategoryId) => void
  /** 频道轨上的全部频道（含已隐藏项）：历史 / 全部 / 收藏 / 分组 / 未分组订阅源 */
  channels?: FeedChannel[]
  onToggleChannelHidden?: (channel: FeedChannel) => void
  onReorderChannel?: (kind: FeedChannelKind, fromId: string, toId: string) => void
  /**
   * 频道轨的统一入口（点击与横滑共用）：分组 = 该分组全部，订阅源 = 全局单源视图。
   * 与桌面信源条的 onSelectSource（只看当前分组内的某个源）不是同一件事。
   */
  onSelectChannel?: (channel: FeedChannel) => void
  /** 桌面（lg+）独立信源筛选条用的信源列表；手机端不再渲染这一行 */
  availableSources?: NewsSource[]
  /** 桌面信源条「从当前分类移出」 */
  onRemoveSource?: (sourceId: string) => void
  /** 当前分类可移动到的普通分类（不含聚合分类） */
  moveTargetCategories?: NewsCategory[]
  onMoveSourceToCategory?: (sourceId: string, targetCategoryId: CategoryId) => void
  /** 已离开信息流（已读或已忽略）的条目 id；普通分组会剔除，'ignored'（界面名「历史」）分组只保留 */
  ignoredIds?: ReadonlySet<string>
  /** 把滚动离开上方且未读的条目归档进「历史」 */
  onIgnoreArticles?: (ids: readonly string[]) => void
  /** 历史频道成为邻页时提前补齐归档时间，保证预览与正式列表的日期口径一致 */
  onPrepareHistory?: () => void
  /**
   * 历史分组的归档时间表 `{ [articleId]: 归档时间 }`。
   * 传入后该分组的日期分桶与条目时间都改用「加入历史的时间」，与分组排序自洽。
   */
  historyStamps?: Readonly<Record<string, number | undefined>>
  /** 当前分类下选中的单个信源 ID（null 为全部） */
  selectedSourceId?: string | null
  /** 切换选中的单个信源 */
  onSelectSource?: (sourceId: string | null) => void
  favoriteSourceIds?: readonly string[]
  onToggleFavoriteSource?: (sourceId: string) => void
  onRenameSource?: (sourceId: string, name: string) => void
  onRemoveCategory?: (categoryId: CategoryId) => void
  onRenameCategory?: (categoryId: CategoryId, name: string) => void
  onMoveCategory?: (categoryId: CategoryId, direction: -1 | 1) => void
  /** 预览邻页用：按分类取已缓存的文章，横滑时并排露出 */
  articlesForCategory?: (id: CategoryId) => Article[]
  /** 预览邻页用：按频道取已缓存的文章（分组走分类，订阅源取该源未归档条目） */
  articlesForChannel?: (channel: FeedChannel) => Article[]
  translationPrefs?: TranslationPrefs
  /** 自定义源，用于刷新进度显示名称 */
  customSources?: NewsSource[]
  onRefresh: () => Promise<void>
  onLoadMore?: () => void
  onOpen: (article: Article) => void
  onBack?: () => void
  /** 打开本地离线搜索；与 searchTemplate 的站内联网搜索是两回事 */
  onOpenLocalSearch?: () => void
  /** 递增时触发与下拉相同的刷新动画与加载（底栏双击速闻） */
  pullRefreshSeq?: number
  catalogSource?: NewsSource
}

/**
 * 每个频道记住的滚动位置：`top` 用于真实列表归位，`anchorId` / `anchorOffset`
 * 用于邻页预览。预览只有 8 条，若只按 `top` 整体上移，深层滚动过的频道在
 * 横滑时整页会空白，落位瞬间又突然出现内容——存下首条可见条目，预览从它
 * 开始渲染，滑入与落位才对得上。
 */
interface ChannelBookmark {
  top: number
  anchorId?: string
  anchorOffset?: number
}

/**
 * 邻页预览：排版与正式列表对齐，并从该频道上次停住的那一条开始，避免滑入时
 * 先顶后跳。频道既可能是分组，也可能是订阅源（邻页由调用方按频道取数）。
 *
 * 速闻列表已去掉「今天 / 昨天 / 更早」日期行，预览层也保持同样的平铺结构：
 * 两侧结构不一致会在横滑落位时出现列表高度与滚动位置的跳动。
 */
const ChannelPeek = memo(function ChannelPeek({
  articles,
  readIds,
  laterIds,
  prestoredIds,
  homeFeedLayout,
  bookmark,
  archivedStamps,
  onOpen,
}: {
  articles: Article[]
  readIds: Set<string>
  laterIds: Set<string>
  prestoredIds: ReadonlySet<string>
  homeFeedLayout: HomeFeedLayout
  bookmark?: ChannelBookmark
  /** 历史频道的归档时间表；预览必须与正式列表同口径，否则落位时日期会变 */
  archivedStamps?: Readonly<Record<string, number | undefined>>
  onOpen: (article: Article) => void
}) {
  // 邻页预览只取 8 篇，既满足横滑露出的视觉效果，又避免在横滑拖拽时三页 DOM
  // 爆炸引发掉帧；起点取锚点条，深层滚动的位置也能看到正确内容。
  const { startIndex, offset } = useMemo(() => {
    const anchorId = bookmark?.anchorId
    if (!anchorId) return { startIndex: 0, offset: 0 }
    const index = articles.findIndex((article) => article.id === anchorId)
    if (index < 0) return { startIndex: 0, offset: 0 }
    return { startIndex: index, offset: bookmark?.anchorOffset ?? 0 }
  }, [articles, bookmark?.anchorId, bookmark?.anchorOffset])
  const rest = useMemo(
    () => articles.slice(startIndex, startIndex + 8),
    [articles, startIndex],
  )

  if (articles.length === 0) {
    return (
      <div className="page-x h-full bg-canvas pt-10">
        <div className="space-y-4">
          <div className="h-4 w-1/3 rounded bg-rule/80" />
          <div className="h-14 rounded-card bg-rule/60" />
          <div className="h-14 rounded-card bg-rule/50" />
          <div className="h-14 rounded-card bg-rule/40" />
        </div>
        <p className="mt-8 text-center font-body text-label tracking-[0.14em] text-secondary">
          邻页加载中
        </p>
      </div>
    )
  }

  return (
    <div className="h-full overflow-hidden bg-canvas">
      {/* 锚点条从视口顶部开始渲染，并用不足一行高的静态偏移还原被裁掉的部分 */}
      <div style={{ transform: offset ? `translateY(${offset}px)` : undefined }}>
        {homeFeedLayout === 'cards' ? (
          <ul className="editorial-mobile-card-grid grid grid-cols-1 items-start gap-x-2 gap-y-2 px-2 pb-2 min-[360px]:grid-cols-2">
            {rest.map((article) => (
              <ArticleRow
                key={article.id}
                article={article}
                read={readIds.has(article.id)}
                saved={laterIds.has(article.id)}
                prestored={prestoredIds.has(article.id)}
                archivedAt={archivedStamps?.[article.id]}
                onOpen={onOpen}
                revealed
                variant="compact-card"
              />
            ))}
          </ul>
        ) : (
          <ul className="editorial-feed-rows page-x space-y-2 pt-3 pb-2">
            {rest.map((article) => (
              <ArticleRow
                key={article.id}
                article={article}
                read={readIds.has(article.id)}
                saved={laterIds.has(article.id)}
                prestored={prestoredIds.has(article.id)}
                archivedAt={archivedStamps?.[article.id]}
                onOpen={onOpen}
                revealed
                variant="row"
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  )
})

export const FeedScreen = memo(function FeedScreen({
  title,
  articles,
  statuses,
  refreshing,
  refreshProgress,
  loadingMore = false,
  paginationState = 'unsupported',
  lastUpdated,
  readIds,
  laterIds,
  prestoredIds = EMPTY_ARTICLE_IDS,
  homeFeedLayout = 'classic',
  offline,
  categories,
  categoryId,
  onCategoryChange,
  channels,
  onToggleChannelHidden,
  onReorderChannel,
  onSelectChannel,
  availableSources,
  onRemoveSource,
  moveTargetCategories,
  onMoveSourceToCategory,
  ignoredIds = EMPTY_ARTICLE_IDS,
  onIgnoreArticles,
  onPrepareHistory,
  historyStamps,
  selectedSourceId,
  onSelectSource,
  favoriteSourceIds,
  onToggleFavoriteSource,
  onRenameSource,
  onRemoveCategory,
  onRenameCategory,
  onMoveCategory,
  articlesForCategory,
  articlesForChannel,
  translationPrefs,
  customSources,
  onRefresh,
  onLoadMore,
  onOpen,
  onBack,
  onOpenLocalSearch,
  pullRefreshSeq = 0,
  catalogSource,
}: Props) {
  const isDesktop = useIsDesktop()
  const reduced = useReducedMotion()
  const isBrandedHome = title === '有所闻X'
  const useCompactCards = !isDesktop && homeFeedLayout === 'cards'
  const listRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const channelRailGestureRef = useRef<ChannelRailGestureHandle>(null)
  const followSwipe = useCallback(
    (offset: number, width: number, animationMs: number, velocity = 0) => {
      channelRailGestureRef.current?.followSwipe(offset, width, animationMs, velocity)
    },
    [],
  )
  /** 每个频道独立记住滚动位置与锚点，避免共用滚动容器时互相串位（订阅源也有自己的位置） */
  const scrollByChannel = useRef<Record<string, ChannelBookmark>>({})
  const activeChannelRef = useRef('')
  const scrollTopRef = useRef(0)
  /** 锚点命中测试最多每 120ms 一次，不让滚动帧里做频繁的 elementFromPoint。 */
  const lastBookmarkAtRef = useRef(0)
  const onLoadMoreRef = useRef(onLoadMore)
  onLoadMoreRef.current = onLoadMore

  const { session: catalogSession, state: catalogState } = useCatalogSession(catalogSource)
  const [searchQuery, setSearchQuery] = useState('')
  const [catalogMode, setCatalogMode] = useState<'search' | 'category' | null>(null)
  const [activeFwCat, setActiveFwCat] = useState<number | null>(null)
  const profile = catalogState.page?.profile ?? (catalogSource ? catalogProfileFor(catalogSource) : undefined)
  const searchTemplate = Boolean(profile?.search)
  const frameworkCategories = profile?.categories
  const searching = catalogMode === 'search' && catalogState.loading
  // Catalog pagination may contain duplicates. Deduplicate once per history
  // update instead of doing O(n²) findIndex work on every gesture render.
  const catalogArticles = useMemo(() => {
    if (catalogMode === null) return null
    const seen = new Set<string>()
    return catalogState.history.flatMap((page) => page.articles).filter((article) => {
      if (seen.has(article.id)) return false
      seen.add(article.id)
      return true
    })
  }, [catalogMode, catalogState.history])
  const searchResults = catalogMode === 'search' ? catalogArticles : null
  const searchError = catalogState.error ?? null
  const fwCatArticles = catalogMode === 'category' ? catalogArticles : null
  const fwCatLoading = catalogMode === 'category' && catalogState.loading
  const fwCatExhausted = catalogState.exhausted
  useEffect(() => {
    setCatalogMode(null)
    setActiveFwCat(null)
    setSearchQuery('')
    if (catalogSource) void catalogSession?.open({ method: 'GET', url: catalogSource.url })
  }, [catalogSession, catalogSource])
  const handleSearch = useCallback(() => {
    const request = profile && catalogSearchRequest(profile, searchQuery.trim())
    if (!request || !searchQuery.trim()) return
    setCatalogMode('search')
    setActiveFwCat(null)
    void catalogSession?.open(request)
  }, [profile, searchQuery, catalogSession])
  const clearSearch = useCallback(() => {
    catalogSession?.cancel()
    setSearchQuery('')
    setCatalogMode(null)
    if (catalogSource) void catalogSession?.open({ method: 'GET', url: catalogSource.url })
  }, [catalogSession, catalogSource])
  const selectFwCategory = useCallback((idx: number | null) => {
    setActiveFwCat(idx)
    setCatalogMode(idx === null ? null : 'category')
    const url = idx === null ? catalogSource?.url : frameworkCategories?.[idx]?.url
    if (url) void catalogSession?.open({ method: 'GET', url })
  }, [frameworkCategories, catalogSession, catalogSource?.url])
  const loadMoreFwCat = useCallback(() => { void catalogSession?.next() }, [catalogSession])

  const loadingMoreRef = useRef(loadingMore)
  loadingMoreRef.current = loadingMore
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null)
  const loadRequestedForRef = useRef('')
  /**
   * 上一次列表属于哪个频道、当时有多少条。切换分组或订阅源（点击或横滑）时
   * 整页内容已经换过一遍，再让前 8 行从 opacity:0 淡入就会先空一屏；切到尚未
   * 加载的频道时数据往往晚一拍才到，如果只按「频道 key 是否变化」判断，那次
   * 到达会被误判成同页更新，列表就会从下方 16px 滑上来——横滑必须只有水平
   * 位移，所以空列表被第一次填满同样算 `instant`。
   */
  const entranceStateRef = useRef<FeedEntranceState | null>(null)
  /** 横滑手势阶段：拖动/收尾/提交期间禁止任何纵向入场动画。 */
  const swipePhaseRef = useRef<SwipePhase>('idle')

  const activeTranslationPrefs = translationPrefs ?? DEFAULT_TRANSLATION_PREFS
  /** 「历史」分组本身不参与归档；刷新中列表在重建，也不归档 */
  const ignoreDisabled = categoryId === IGNORED_CATEGORY_ID || refreshing
  const { translations } = useFeedTranslation(
    articles,
    activeTranslationPrefs,
    { enabled: activeTranslationPrefs.translateFeed !== false },
  )

  const { containerRef, indicatorRef, phase, cancel: cancelPull, trigger: triggerPullRefresh } =
    usePullToRefresh({
      onRefresh,
      reduced,
      surfaceRef: listRef,
    })
  const lastPullRefreshSeq = useRef(pullRefreshSeq)

  useEffect(() => {
    if (pullRefreshSeq === lastPullRefreshSeq.current) return
    lastPullRefreshSeq.current = pullRefreshSeq
    if (refreshing) return
    triggerPullRefresh()
  }, [pullRefreshSeq, triggerPullRefresh, refreshing])

  /**
   * 横滑沿轨道**整串频道**逐个切换（历史 → 全部 → 收藏 → 各分组 → 各订阅源），
   * 顺序必须与频道轨完全一致，否则指示器会滑向另一个 tab、邻页预览也会错位。
   * 频道轨因此是唯一顺序来源；没拿到频道表时（理论上只有测试路径）退回分类顺序。
   */
  const swipeChannels = useMemo<FeedChannel[]>(
    () =>
      channels?.length
        ? channels.filter((channel) => !channel.hidden)
        : (categories ?? []).map((category) => ({
            key: feedChannelKey('category', category.id),
            kind: 'category' as const,
            id: category.id,
            label: category.label,
            fixed: false,
            hidden: false,
          })),
    [categories, channels],
  )
  /** 当前落在轨道上的频道 key：选中单个订阅源时是源，否则是分组 */
  const activeChannelKey = selectedSourceId
    ? feedChannelKey('source', selectedSourceId)
    : categoryId
      ? feedChannelKey('category', categoryId)
      : ''
  const activeIndex = swipeChannels.findIndex((channel) => channel.key === activeChannelKey)
  const swipeEnabled =
    Boolean(onCategoryChange) && activeIndex >= 0 && swipeChannels.length > 1

  const neighbourOf = (direction: SwipeDirection) => {
    if (activeIndex < 0) return undefined
    return swipeChannels[direction === 'next' ? activeIndex + 1 : activeIndex - 1]
  }

  const prevChannel = neighbourOf('prev')
  const nextChannel = neighbourOf('next')

  /** 预览与正式列表的行内时间口径：历史频道用归档时间，其余用发布时间。 */
  const archivedStampsFor = (channel: FeedChannel | undefined) =>
    channel?.kind === 'category' && channel.id === IGNORED_CATEGORY_ID ? historyStamps : undefined
  const historyIsNeighbour =
    (prevChannel?.kind === 'category' && prevChannel.id === IGNORED_CATEGORY_ID) ||
    (nextChannel?.kind === 'category' && nextChannel.id === IGNORED_CATEGORY_ID)

  // 切到历史之前，右侧/左侧预览已经会露出历史条目：先把归档时间补齐，
  // 否则预览显示发布时间、落位后才换成归档时间——日期会在眼前变一次。
  useEffect(() => {
    if (!historyIsNeighbour) return
    onPrepareHistory?.()
  }, [historyIsNeighbour, onPrepareHistory])

  const neighbourArticles = useCallback(
    (channel: FeedChannel | undefined) => {
      if (!channel) return []
      if (articlesForChannel) return articlesForChannel(channel)
      return channel.kind === 'category' && articlesForCategory
        ? articlesForCategory(channel.id)
        : []
    },
    [articlesForCategory, articlesForChannel],
  )
  const prevArticles = useMemo(
    () => neighbourArticles(prevChannel),
    [neighbourArticles, prevChannel],
  )
  const nextArticles = useMemo(
    () => neighbourArticles(nextChannel),
    [neighbourArticles, nextChannel],
  )

  /**
   * 把当前频道的滚动位置连同「首条可见条目」一起记下来：
   * 预览层只有 8 条，仅按 scrollTop 整体上移会在深层滚动时露出空白页。
   */
  const captureBookmark = useCallback((scroller: HTMLElement | null = containerRef.current) => {
    if (!scroller || !activeChannelKey) return
    const top = scroller.scrollTop
    const entry: ChannelBookmark = { top }
    if (top > 0) {
      const containerRect = scroller.getBoundingClientRect()
      // 先用命中测试取 O(1) 快路径（视口顶部附近探三处，避开行间距），
      // 取不到才退回逐行扫描，避免深层滚动时在锁定那一帧量几百个矩形。
      let row: HTMLElement | null = null
      for (const probe of [24, 48, 72]) {
        const hit = document
          .elementFromPoint?.(containerRect.left + 24, containerRect.top + probe)
          ?.closest<HTMLElement>('[data-article-id]')
        if (hit) {
          row = hit
          break
        }
      }
      if (!row) {
        for (const candidate of scroller.querySelectorAll<HTMLElement>('[data-article-id]')) {
          if (candidate.getBoundingClientRect().bottom > containerRect.top + 1) {
            row = candidate
            break
          }
        }
      }
      const id = row?.dataset.articleId
      if (row && id) {
        entry.anchorId = id
        entry.anchorOffset = row.getBoundingClientRect().top - containerRect.top
      }
    }
    // 引用只在内容变化时更新：邻页预览按对象身份 memo，避免滚动时反复渲染。
    const previous = scrollByChannel.current[activeChannelKey]
    if (
      previous
      && previous.top === entry.top
      && previous.anchorId === entry.anchorId
      && previous.anchorOffset === entry.anchorOffset
    ) {
      return
    }
    scrollByChannel.current[activeChannelKey] = entry
  }, [activeChannelKey, containerRef])

  const { dragX, transitionMs, containerWidth } = useSwipeCategory({
    containerRef: trackRef,
    scrollRef: containerRef,
    activeKey: activeChannelKey,
    disabled: !swipeEnabled,
    reduced,
    canGo: (direction) => Boolean(neighbourOf(direction)),
    onCommit: (direction) => {
      const target = neighbourOf(direction)
      if (!target) return
      // 订阅源走统一入口（全局单源视图），分组直接切分组。
      if (target.kind === 'source') onSelectChannel?.(target)
      else onCategoryChange?.(target.id)
    },
    onHorizontalLock: () => {
      cancelPull()
      captureBookmark()
    },
    onDragFrame: followSwipe,
    onPhaseChange: (phase) => {
      swipePhaseRef.current = phase
    },
  })

  // 头条大卡已移除：所有条目统一走卡片/列表渲染，归档后版式不会因「谁被提拔成头条」而跳动
  const rest = articles

  /**
   * 历史分组行内时间用归档时间：用户在这个分组里关心的是「什么时候加进来的」；
   * 没有归档时间的条目回落到发布时间。列表不再渲染日期分组标题。
   */
  const inHistory = categoryId === IGNORED_CATEGORY_ID
  const groupStampOf = useCallback(
    (article: Article) => (inHistory ? historyStamps?.[article.id] : undefined),
    [historyStamps, inHistory],
  )

  // 同一频道内列表内容更新（刷新/分页/已读）时执行优雅入场交错；
  // 首次挂载、切换频道、切到冷门分组后数据才到达，以及横滑手势进行中的任何
  // 列表变化，都改为就地就绪：横滑切换只允许出现水平位移。
  useLayoutEffect(() => {
    const next: FeedEntranceState = { channelKey: activeChannelKey, count: articles.length }
    const mode = swipePhaseRef.current === 'idle'
      ? feedEntranceMode(entranceStateRef.current, next)
      : 'instant'
    entranceStateRef.current = next
    if (!listRef.current) return
    if (mode === 'instant') {
      markRevealedAll(listRef.current)
      return
    }
    // 速闻列表只允许左右滑动：入场只淡入，不做 16px 上移。
    revealItems(listRef.current, reduced, '[data-reveal]', { lift: false })
  }, [activeChannelKey, articles, reduced])

  // 切换频道时，恢复该频道上次记住的滚动位置（若初次访问则平滑归零）
  useLayoutEffect(() => {
    const previous = activeChannelRef.current
    activeChannelRef.current = activeChannelKey
    const container = containerRef.current
    if (!container || !activeChannelKey) return

    const savedTop = scrollByChannel.current[activeChannelKey]?.top ?? 0
    if (previous !== activeChannelKey) {
      container.scrollTop = savedTop
      scrollTopRef.current = savedTop
    }
  }, [activeChannelKey, containerRef])

  useEffect(() => {
    loadRequestedForRef.current = ''
  }, [categoryId, selectedSourceId])

  useEffect(() => {
    const canLoadMore = paginationState === 'available' || paginationState === 'error'
    if (!onLoadMoreRef.current || !canLoadMore) return
    const sentinel = loadMoreSentinelRef.current
    const root = containerRef.current
    if (!sentinel || !root) return

    const observer = new IntersectionObserver(
      (entries) => {
        const first = entries[0]
        if (!first?.isIntersecting) return
        if (loadingMoreRef.current) return
        const lastArticle = articles[articles.length - 1]
        const requestKey = `${categoryId ?? 'all'}:${selectedSourceId ?? 'all'}:${lastArticle?.id ?? ''}`
        if (!requestKey || loadRequestedForRef.current === requestKey) return
        loadRequestedForRef.current = requestKey
        onLoadMoreRef.current?.()
      },
      {
        root,
        rootMargin: '240px 0px',
        threshold: 0.01,
      },
    )

    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [articles, categoryId, containerRef, paginationState, selectedSourceId])

  useEffect(
    () => () => {
      if (archiveTimerRef.current) window.clearInterval(archiveTimerRef.current)
      if (scanFrameRef.current) window.cancelAnimationFrame(scanFrameRef.current)
    },
    [],
  )

  const failed = statuses.filter((status) => status.state === 'error')
  const activeCategory = categories?.find((item) => item.id === categoryId)

  /**
   * 大字标题只写「当前分组名」：主速闻流不再出现品牌名与标语，单源页沿用信源名。
   * 主速闻流的 caption 是「日期 · 分组 · N 源」这类整句说明，不能当标题用，
   * 分类还没传进来时统一退回「速闻」。
   */
  const displayTitle = isBrandedHome ? activeCategory?.label ?? '速闻' : title

  const swipeTransition =
    transitionMs > 0 ? `transform ${transitionMs}ms var(--ease-ink)` : 'none'

  /**
   * 滚动归档：完整滑出阅读视口上方、并持续超过 1 秒的未读条目归档进「历史」。
   *
   * 三条硬要求（改动前请先读完）：
   * 1. 只有**整条彻底移出**才算数，露出一像素都不归；
   * 2. 移出后要**持续超过 1 秒**才提交，来回滑动或回弹不会误伤；
   * 3. 归档只从列表头部连续发生，且按视觉行整行成组——卡片网格里并列的两条
   *    不会被拆开，剩余行整体上移，版式（首行一篇、其后并列两篇）保持整齐。
   *
   * 补偿滚动放在渲染提交之后（useLayoutEffect），先移除再对齐，肉眼看不到跳动。
   */
  const archiveOutSinceRef = useRef(new Map<string, number>())
  const archiveTimerRef = useRef(0)
  /** scroll 触发的归档测量合并到每帧一次 */
  const scanFrameRef = useRef(0)
  const scanTargetRef = useRef<HTMLDivElement | null>(null)
  /** 移除后要保住的锚点：让用户正在看的那一条停在原来的屏幕位置 */
  const ignoreAnchorRef = useRef<{ id: string; screenY: number } | null>(null)

  /** 量一遍列表：按渲染顺序返回每条的顶/底边；量不到的占位靠邻居推断位置。 */
  const measureList = useCallback((scroller: HTMLElement): ArchiveMeasurement[] => {
    const domRows = scroller.querySelectorAll<HTMLElement>('[data-article-id]')
    const positions = new Map<string, { top: number; bottom: number }>()
    const containerTop = scroller.getBoundingClientRect().top
    // 归档只关心「已经在视口上方」的行；视口下方的行量了也用不上。
    // 往下多留一段余量保证锚点行与整行成组判定不丢，再往下就整批跳过，
    // 避免每次滚动都为一个长列表做几十次强制布局读取。
    const foldTop = containerTop + scroller.clientHeight + ARCHIVE_MEASURE_MARGIN_PX
    let belowFold = 0
    for (const row of domRows) {
      const id = row.dataset.articleId
      if (!id) continue
      // 视口下方连着的行都量不到也用不上：整批停手，别为一个长列表逐行强制布局。
      if (belowFold >= 2) break
      const rect = row.getBoundingClientRect()
      if (rect.top > foldTop) belowFold += 1
      positions.set(id, { top: rect.top - containerTop, bottom: rect.bottom - containerTop })
    }
    const measured: ArchiveMeasurement[] = rest.map((item) => {
      const pos = positions.get(item.id)
      return pos
        ? { id: item.id, top: pos.top, bottom: pos.bottom }
        : { id: item.id, top: null, bottom: null }
    })

    // 被窗口化成占位的远端条目没有 DOM。从后往前看：只要排在它后面最近的一个
    // 已测量条目已经在视口上方，那么排在它前面的占位必然也在上方；
    // 反过来，后面的条目还在屏幕里，就说明占位可能也在屏幕里，一律保守跳过。
    let followingAbove: boolean | undefined
    for (let i = measured.length - 1; i >= 0; i -= 1) {
      const m = measured[i]
      if (m.top === null) {
        m.assumedAbove = followingAbove
        continue
      }
      followingAbove = m.bottom !== null && m.bottom <= 0
    }
    return measured
  }, [rest])

  const commitArchivable = useCallback((scroller: HTMLElement) => {
    if (!onIgnoreArticles) return
    const measurements = measureList(scroller)
    if (!measurements.length) return
    const groups = groupByVisualRow(measurements)
    const skip = new Set<string>(ignoredIds)
    readIds.forEach((id) => skip.add(id))
    const ids = pickArchivable(
      measurements.map((m) => m.id),
      groups,
      archiveOutSinceRef.current,
      skip,
      Date.now(),
    )
    if (!ids.length) return

    // 记住第一条没被归档、且在 DOM 里的行：移除后让它停在原来的屏幕位置。
    // 极端情况下（整屏都已在视口上方）找不到锚点，此时不再补偿，直接归档即可。
    const removed = new Set(ids)
    const anchor = measurements.find((m) => !removed.has(m.id) && m.top !== null)
    ignoreAnchorRef.current =
      anchor && anchor.top !== null ? { id: anchor.id, screenY: anchor.top } : null
    onIgnoreArticles(ids)
  }, [ignoredIds, measureList, onIgnoreArticles, readIds])

  /** 滚动时只更新计时，不立刻提交；离开屏幕满 1 秒后才归档。 */
  const scheduleIgnoreScan = useCallback((scroller: HTMLElement | null) => {
    if (!scroller || !onIgnoreArticles || ignoreDisabled) return
    // 横滑手势期间不归档：删行会让列表内容在手上变化，破坏「只做水平位移」。
    if (swipePhaseRef.current !== 'idle') return
    // 在顶部时不可能有「已滑出屏幕上方的条目」：省掉一次同步布局读取。
    // 这条分支在回弹、下拉刷新与每次回到列表头部时都会命中。
    if (scroller.scrollTop <= 0) return
    const measurements = measureList(scroller)
    if (!measurements.length) return
    archiveOutSinceRef.current = updateOutSince(
      archiveOutSinceRef.current,
      measurements,
      Date.now(),
    )
    if (archiveTimerRef.current) return
    // 每 250ms 复查一次：既保证 1 秒的精度，又不为滚动事件做额外渲染。
    // 没有候选可归档时自己收表，不在静止的页面上常驻定时器。
    archiveTimerRef.current = window.setInterval(() => {
      const el = containerRef.current
      if (!el || !onIgnoreArticles || ignoreDisabled) {
        window.clearInterval(archiveTimerRef.current)
        archiveTimerRef.current = 0
        return
      }
      // 横滑期间只跳过本次复查，不拆定时器：手势结束后归档继续。
      if (swipePhaseRef.current !== 'idle') return
      const next = measureList(el)
      archiveOutSinceRef.current = updateOutSince(archiveOutSinceRef.current, next, Date.now())
      commitArchivable(el)
      if (!archiveOutSinceRef.current.size) {
        window.clearInterval(archiveTimerRef.current)
        archiveTimerRef.current = 0
      }
    }, ARCHIVE_RECHECK_MS)
  }, [commitArchivable, containerRef, ignoreDisabled, measureList, onIgnoreArticles])

  // 条目真正从列表移除（React 已提交）之后再补偿滚动，避免列表先跳一下。
  // 容器显式关闭了 overflow-anchor，所以必须自己把锚点行拉回原来的屏幕位置。
  useLayoutEffect(() => {
    const anchor = ignoreAnchorRef.current
    if (!anchor) return
    ignoreAnchorRef.current = null
    const scroller = containerRef.current
    if (!scroller) return
    const row = scroller.querySelector<HTMLElement>(`[data-article-id="${CSS.escape(anchor.id)}"]`)
    if (!row) return
    const offset = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    const nextTop = Math.max(0, scroller.scrollTop + (offset - anchor.screenY))
    scroller.scrollTop = nextTop
    scrollTopRef.current = nextTop
    if (activeChannelKey) scrollByChannel.current[activeChannelKey] = { top: nextTop }
  }, [activeChannelKey, articles, containerRef])

  // 下拉回弹只作用在纵向；切勿和横滑共用同一个 transition，否则松手归零会再播一遍水平滑入
  const onListScroll = (event: React.UIEvent<HTMLDivElement>) => {
    // 横滑期间写入书签会把原生滚动的残余漂移记进去，提交后新旧位置就对不上了。
    if (swipePhaseRef.current !== 'idle') return
    const target = event.currentTarget
    const top = target.scrollTop
    scrollTopRef.current = top
    if (activeChannelKey) {
      // 保留已记录的锚点，滚动位置实时更新；锚点命中测试按 120ms 节流。
      const entry = scrollByChannel.current[activeChannelKey] ?? { top }
      entry.top = top
      scrollByChannel.current[activeChannelKey] = entry
      const now = performance.now()
      if (now - lastBookmarkAtRef.current >= 120) {
        lastBookmarkAtRef.current = now
        captureBookmark(target)
      }
    }
    // 归档测量要读几何，会把脏样式同步刷一遍。scroll 事件可能高于屏幕刷新率，
    // 每帧最多测一次，避免和用户滑动抢主线程时间片。
    scanTargetRef.current = target
    if (scanFrameRef.current) return
    scanFrameRef.current = window.requestAnimationFrame(() => {
      scanFrameRef.current = 0
      const el = scanTargetRef.current
      scanTargetRef.current = null
      scheduleIgnoreScan(el)
    })
  }

  /**
   * 信源筛选芯片上的小字是「未读数」，不是文章总数：该信源在当前分组里还没读过的条数。
   *
   * 分母取**分组全量**而不是本页的 `articles`：后者在选中单个信源时已被收窄，
   * 只看它会以为其它信源一条未读都没有。`articlesForCategory` 由调用方给同一套
   * 过滤/排序（「历史」分组全是已读，未读自然为 0）；单源聚焦页没有分类，
   * 直接退回本页 articles。
   */
  const unreadArticles = useMemo(
    () => (categoryId && articlesForCategory ? articlesForCategory(categoryId) : articles),
    [articles, articlesForCategory, categoryId],
  )
  const unreadCounts = useMemo(() => {
    const bySource: Record<string, number> = {}
    let total = 0
    unreadArticles.forEach((article) => {
      if (readIds.has(article.id)) return
      bySource[article.sourceId] = (bySource[article.sourceId] || 0) + 1
      total += 1
    })
    return { bySource, total }
  }, [readIds, unreadArticles])

  /**
   * 列表末端的「忽略全部」：只出现在普通分组（历史分组本身不归档），
   * 把当前这一屏列表里的条目一次性归进「历史」，省得靠滚动逐行划出。
   * 二次确认走主题内 ConfirmDialog，不弹原生 confirm。
   */
  const canIgnoreAll = !inHistory && Boolean(onIgnoreArticles)
  /** 刷新中列表正在重建：保留入口但禁用，避免按旧列表提交 */
  const ignoreAllBusy = ignoreDisabled
  const listIds = useMemo(() => rest.map((article) => article.id), [rest])
  const [ignoreAllAsking, setIgnoreAllAsking] = useState(false)
  /** 刚「忽略全部」清空列表：空态改成「已归入历史」，别显示「下拉刷新」误导用户 */
  const [justArchivedAll, setJustArchivedAll] = useState(false)
  const handleIgnoreAll = useCallback(() => {
    if (!listIds.length || !onIgnoreArticles) return
    setIgnoreAllAsking(false)
    setJustArchivedAll(true)
    void haptics.snap()
    onIgnoreArticles(listIds)
    // 整屏归档后列表会空掉，滚动位置一并归零，切回本分组时从头开始。
    const scroller = containerRef.current
    if (scroller) scroller.scrollTop = 0
    scrollTopRef.current = 0
    if (activeChannelKey) scrollByChannel.current[activeChannelKey] = { top: 0 }
  }, [activeChannelKey, containerRef, listIds, onIgnoreArticles])
  // 有新内容回到列表时把「刚清空」的空态复位，下次空列表仍用通用文案。
  useEffect(() => {
    if (articles.length > 0) setJustArchivedAll(false)
  }, [articles.length])

  const listBody = (
    <div ref={listRef} className="editorial-feed-list w-full max-w-[2400px] mx-auto pb-12">
      {searchTemplate && (
        <div className="page-x flex items-center gap-2 py-2 lg:px-6 xl:px-8 2xl:px-10">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="站内搜索…"
              className="h-11 w-full rounded-control bg-raised py-2 pl-9 pr-9 text-body text-primary placeholder:text-secondary focus:outline-2 focus:outline-offset-[-2px] focus:outline-accent"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="清除搜索"
                className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-secondary active:bg-pressed"
              >
                <X size={16} />
              </button>
            )}
          </div>
          <Button variant="secondary" onClick={handleSearch} disabled={searching || !searchQuery.trim()}>
            {searching ? <Loader2 size={16} className="animate-spin" aria-label="正在搜索" /> : '搜索'}
          </Button>
        </div>
      )}

      {searchError && (
        <p className="page-x py-2 text-meta text-secondary lg:px-6 xl:px-8 2xl:px-10">{searchError}
          <button type="button" className="ml-3 text-primary underline-offset-2 hover:underline" onClick={() => void catalogSession?.retry()}>重试</button>
        </p>
      )}

      {frameworkCategories && frameworkCategories.length > 0 && (
        <div className="page-x flex gap-2 overflow-x-auto pb-1 lg:px-6 xl:px-8 2xl:px-10">
          <FilterChip active={activeFwCat === null} onClick={() => selectFwCategory(null)}>全部</FilterChip>
          {frameworkCategories.map((cat, idx) => (
            <FilterChip key={cat.url} active={activeFwCat === idx} onClick={() => selectFwCategory(idx)}>
              {cat.title}
            </FilterChip>
          ))}
        </div>
      )}

      {searchResults !== null ? (
        <div className="page-x lg:px-6 xl:px-8 2xl:px-10">
          <div className="flex items-center justify-between py-2">
            <span className="text-meta text-secondary">搜索结果：{searchResults.length} 条</span>
            <button
              type="button"
              onClick={clearSearch}
              className="text-meta text-primary hover:underline hover:underline-offset-2"
            >
              返回列表
            </button>
          </div>
          <ul className="space-y-3 pb-2">
            {searchResults.map((article) => (
              <ArticleRow
                key={article.id}
                article={article}
                read={readIds.has(article.id)}
                saved={laterIds.has(article.id)}
                prestored={prestoredIds.has(article.id)}
                onOpen={onOpen}
                variant="row"
              />
            ))}
          </ul>
          {!catalogState.exhausted && searchResults.length > 0 && (
            <div className="flex justify-center py-4">
              <Button variant="secondary" disabled={searching} onClick={() => void catalogSession?.next()}>加载更多</Button>
            </div>
          )}
          {!searching && !searchError && !searchResults.length && (
            <EmptyState icon={Search} title="没有找到相关内容，换个关键词或返回列表。" />
          )}
        </div>
      ) : fwCatArticles !== null ? (
        <div className="page-x lg:px-6 xl:px-8 2xl:px-10">
          {fwCatLoading && !fwCatArticles.length && <FeedSkeleton />}
          <ul className="space-y-3 pb-2">
            {fwCatArticles.map((article) => (
              <ArticleRow
                key={article.id}
                article={article}
                read={readIds.has(article.id)}
                saved={laterIds.has(article.id)}
                prestored={prestoredIds.has(article.id)}
                onOpen={onOpen}
                variant="row"
              />
            ))}
          </ul>
          {!fwCatExhausted && fwCatArticles.length > 0 && (
            <div className="flex justify-center py-6">
              <Button variant="secondary" onClick={loadMoreFwCat} disabled={fwCatLoading}>
                {fwCatLoading ? <Loader2 size={16} className="animate-spin" aria-label="正在加载" /> : '加载更多'}
              </Button>
            </div>
          )}
          {fwCatExhausted && fwCatArticles.length > 0 && (
            <p className="py-4 text-center text-label text-secondary">没有更多了</p>
          )}
        </div>
      ) : (
        <>
          {articles.length === 0 && refreshing && (
            <FeedSkeleton layout={homeFeedLayout} />
          )}

          {articles.length === 0 && !refreshing && (
            selectedSourceId ? (
              <EmptyState
                icon={Search}
                title="该信源暂无已缓存文章。"
                action={<Button variant="secondary" onClick={() => onSelectSource?.(null)}>查看分类全部信源</Button>}
              />
            ) : categoryId === IGNORED_CATEGORY_ID ? (
              <EmptyState icon={Archive} title="历史里还没有文章，读过的条目会自动归到这里。" />
            ) : justArchivedAll ? (
              <EmptyState
                icon={Archive}
                title="这些文章都已归入「历史」，随时可以找回。"
                action={onCategoryChange
                  ? <Button variant="secondary" onClick={() => onCategoryChange(IGNORED_CATEGORY_ID)}>去历史看看</Button>
                  : undefined}
              />
            ) : (
              <EmptyState icon={Inbox} title="还没有取到内容，下拉刷新试试。" />
            )
          )}

          {useCompactCards ? (
            /* 手机双列卡片：保留双列高密度，首条变为跨列编辑特写以建立阅读节奏。 */
            <ul className="editorial-mobile-card-grid grid grid-cols-1 items-start gap-x-2 gap-y-2 px-2 pb-2 min-[360px]:grid-cols-2">
              {rest.map((article) => (
                <ViewportArticleRow
                  key={article.id}
                  article={article}
                  read={readIds.has(article.id)}
                  saved={laterIds.has(article.id)}
                  prestored={prestoredIds.has(article.id)}
                  translated={translations.get(article.id)}
                  displayMode={activeTranslationPrefs.displayMode}
                  archivedAt={groupStampOf(article)}
                  onOpen={onOpen}
                  onSourceClick={onSelectSource}
                  variant="compact-card"
                />
              ))}
            </ul>
          ) : !isDesktop ? (
            /* 移动端经典单列：连续卡片流，不再渲染「今天 / 昨天 / 更早」日期行 */
            <ul className="editorial-feed-rows page-x space-y-2 pt-3 pb-2">
              {rest.map((article) => (
                <ViewportArticleRow
                  key={article.id}
                  article={article}
                  read={readIds.has(article.id)}
                  saved={laterIds.has(article.id)}
                  prestored={prestoredIds.has(article.id)}
                  translated={translations.get(article.id)}
                  displayMode={activeTranslationPrefs.displayMode}
                  archivedAt={groupStampOf(article)}
                  onOpen={onOpen}
                  onSourceClick={onSelectSource}
                  variant="row"
                />
              ))}
            </ul>
          ) : homeFeedLayout === 'classic' ? (
            /* 桌面端经典单列：居中舒适宽度，与移动端一致不显示日期行 */
            <div className="editorial-feed-timeline mx-auto w-full max-w-4xl px-2 py-2">
              <ul className="editorial-feed-rows page-x space-y-2 pt-3 pb-2">
                {rest.map((article) => (
                  <ArticleRow
                    key={article.id}
                    article={article}
                    read={readIds.has(article.id)}
                    saved={laterIds.has(article.id)}
                    prestored={prestoredIds.has(article.id)}
                    translated={translations.get(article.id)}
                    displayMode={activeTranslationPrefs.displayMode}
                    archivedAt={groupStampOf(article)}
                    onOpen={onOpen}
                    onSourceClick={onSelectSource}
                    variant="row"
                  />
                ))}
              </ul>
            </div>
          ) : (
            /* 桌面端规则多列网格：双栏/多栏卡片杂志流 */
            <ul className="editorial-desktop-card-grid grid grid-cols-2 gap-x-2 gap-y-2 px-2 py-3 xl:grid-cols-3 2xl:grid-cols-4 min-[2100px]:grid-cols-5">
              {rest.map((article) => (
                <ArticleRow
                  key={article.id}
                  article={article}
                  read={readIds.has(article.id)}
                  saved={laterIds.has(article.id)}
                  prestored={prestoredIds.has(article.id)}
                  translated={translations.get(article.id)}
                  displayMode={activeTranslationPrefs.displayMode}
                  archivedAt={groupStampOf(article)}
                  onOpen={onOpen}
                  onSourceClick={onSelectSource}
                  variant="card"
                />
              ))}
            </ul>
          )}
        </>
      )}

      {canIgnoreAll && listIds.length > 0 && catalogMode === null && (
        /* 按钮与计数说明同属一个交互单元：数量文案就是这条入口的副标题，
           去掉独立居中 wrapper 后，父容器同时给出 44px 胶囊与说明文字。 */
        <div className="page-x pt-8 text-center lg:px-6 xl:px-8 2xl:px-10">
          <Button
            variant="secondary"
            icon={<Archive size={16} strokeWidth={1.7} aria-hidden />}
            disabled={ignoreAllBusy}
            onClick={() => setIgnoreAllAsking(true)}
          >
            忽略全部
          </Button>
          <p className="mt-2.5 text-label leading-relaxed text-secondary">
            {ignoreAllBusy
              ? '刷新中，稍后可一次性归入「历史」'
              : `将上方 ${listIds.length} 篇移到「历史」，之后可在历史分组找回`}
          </p>
        </div>
      )}

      <footer
        className={`page-x lg:px-6 xl:px-8 2xl:px-10 pt-10 pb-8 text-center text-label leading-relaxed text-secondary ${
          articles.length === 0 && refreshing ? 'hidden' : ''
        }`}
      >
        {offline && !refreshing ? (
          <>
            <span className="text-secondary">
              离线内容 · 缓存于 {lastUpdated ? <TimeAgo timestamp={lastUpdated} /> : '较早'}
            </span>
            <br />
          </>
        ) : (
          <>
            {lastUpdated ? <>更新于 <TimeAgo timestamp={lastUpdated} /></> : '尚未更新'}
            <br />
          </>
        )}
        {chineseDate()} · 共 {articles.length} 条
        {paginationState === 'loading' && (
          <>
            <br />
            <span className="text-secondary">正在加载更早内容…</span>
          </>
        )}
        {paginationState === 'error' && articles.length > 0 && (
          <>
            <br />
            <Button variant="secondary" onClick={onLoadMore}>较早内容加载失败 · 点击重试</Button>
          </>
        )}
        {paginationState === 'exhausted' && articles.length > 0 && (
          <>
            <br />
            <span className="text-secondary">已加载全部更早内容</span>
          </>
        )}
        {paginationState === 'unsupported' && articles.length > 0 && (
          <>
            <br />
            <span className="text-secondary">当前分类暂无可续载来源</span>
          </>
        )}
        {failed.length > 0 && (
          <>
            <br />
            <span className="text-secondary">{failed.length} 个来源本次未取回</span>
          </>
        )}
      </footer>
      <div ref={loadMoreSentinelRef} className="h-px w-full" aria-hidden />
    </div>
  )

  const listScroller = (
    <div
      ref={containerRef}
      {...{ [SCROLL_SURFACE_ATTR]: '' }}
      onScroll={onListScroll}
      className="scroll-hidden h-full overflow-x-hidden overflow-y-auto overscroll-contain bg-canvas"
      style={{
        overflowAnchor: 'none',
      }}
    >
      {listBody}
    </div>
  )

  return (
    <section className="editorial-feed-shell relative flex min-h-0 flex-1 flex-col">
      {/*
        速闻页顶栏只剩一行（见 docs/design-system.md「标题栏」）：
        频道轨 —— 历史 / 全部 / 收藏 / 分组 / 未分组订阅源 + 右侧「≡」（打开「我的频道」）。
        手机端原第二行信源筛选条已并入这一行（小字是未读数，为 0 时不渲染）；
        桌面端（lg+）没有频道轨，仍保留那一行独立信源条，见下方 hidden lg:block 分支。
        原先夹在中间的共享 TitleBar（大字标题 + 同行「N 篇」）整段删除：
        分组身份已由选中 tab 表达，再写一遍标题就是第二块画布。
        两处例外仍是共享 TitleBar 的合法用法，不是速闻页的第二行：
        · 桌面（lg+）分类轨交给侧栏，这一行换成标题栏的「分组名 + 篇数 + ⋯/搜索」；
        · 单源聚焦页（无分类轨）用标题栏给出返回与信源名。
      */}
      <div className="editorial-feed-header relative z-20 shrink-0">
        {categoryId && categories && categories.length > 0 && onCategoryChange ? (
          <div className="lg:hidden" data-tour="category-rail">
            <ChannelRail
              ref={channelRailGestureRef}
              channels={channels ?? []}
              activeCategoryId={categoryId}
              onCategoryChange={onCategoryChange}
              selectedSourceId={selectedSourceId ?? null}
              onSelectChannel={onSelectChannel}
              favoriteSourceIds={favoriteSourceIds}
              onToggleFavoriteSource={onToggleFavoriteSource}
              onRenameSource={onRenameSource}
              moveTargetCategories={moveTargetCategories}
              onMoveSourceToCategory={onMoveSourceToCategory}
              onRemoveCategory={onRemoveCategory}
              onRenameCategory={onRenameCategory}
              onMoveCategory={onMoveCategory}
              onToggleChannelHidden={onToggleChannelHidden}
              onReorderChannel={onReorderChannel}
              onOpenLocalSearch={onOpenLocalSearch}
              dragX={dragX}
              containerWidth={containerWidth}
              transitionMs={transitionMs}
              reduced={reduced}
            />
          </div>
        ) : null}

        {categoryId && categories && categories.length > 0 && onCategoryChange ? (
          <div className="hidden lg:block">
            <TitleBar
              title={displayTitle}
              meta={`${articles.length} 篇`}
              more={onOpenLocalSearch ? (
                <button type="button" role="menuitem" onClick={onOpenLocalSearch}>
                  <Search size={15} strokeWidth={1.7} aria-hidden />
                  搜索
                </button>
              ) : undefined}
            />
          </div>
        ) : (
          <TitleBar
            back={onBack ? (
              <button
                type="button"
                onClick={onBack}
                aria-label="返回"
                className="titlebar-back-button"
              >
                <ArrowLeft size={19} strokeWidth={1.6} aria-hidden />
              </button>
            ) : undefined}
            title={displayTitle}
            meta={`${articles.length} 篇`}
          />
        )}

        {/*
          桌面（lg+）保留独立信源筛选条：手机端这一行已并入频道轨的第一行，
          桌面用侧栏分组、没有频道轨，因此信源筛选仍需要自己的入口。
        */}
        {availableSources && availableSources.length > 0 && onSelectSource && (
          <div className="mt-1 hidden lg:block lg:mt-1.5">
            <SourceFilterChips
              sources={availableSources}
              selectedSourceId={selectedSourceId ?? null}
              onSelect={onSelectSource}
              counts={unreadCounts.bySource}
              unreadTotal={unreadCounts.total}
              favoriteSourceIds={favoriteSourceIds}
              onToggleFavorite={onToggleFavoriteSource}
              onRenameSource={onRenameSource}
              onRemoveSource={onRemoveSource}
              moveTargets={moveTargetCategories}
              onMoveSource={onMoveSourceToCategory}
            />
          </div>
        )}

        {refreshing && refreshProgress && phase === 'idle' && (
          <div className="page-x lg:px-6 xl:px-8 pt-1.5 pb-0.5 animate-fade-in">
            <div className="flex items-center justify-between gap-2 text-label leading-tight text-secondary">
              <span className="min-w-0 truncate">
                {(() => {
                  const currentSource = refreshProgress.pendingSourceIds
                    .map((id) => findSource(id, customSources))
                    .find((source) => Boolean(source))
                  const pendingCount = refreshProgress.pendingSourceIds.length
                  return currentSource
                    ? `正在同步 ${currentSource.name}${pendingCount > 1 ? ` · 另 ${pendingCount - 1} 个` : ''}`
                    : '正在同步信源…'
                })()}
              </span>
              <span className="shrink-0 font-normal tabular-nums text-primary">
                已同步 {refreshProgress.synced} / {refreshProgress.total}
              </span>
            </div>
          </div>
        )}

      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden" data-tour="feed-list">
        <PullIndicator indicatorRef={indicatorRef} phase={phase} reduced={reduced} />

        <div
          ref={trackRef}
          className="relative h-full w-full"
          style={{ touchAction: swipeEnabled ? 'pan-y' : undefined }}
        >
          {/* 预先准备两侧各 8 条邻页预览。拖动期间只更新合成层，不再挂载 React 子树。 */}
          {swipeEnabled && prevChannel && (
            <div
              data-swipe-layer="prev"
              className="pointer-events-none absolute inset-0 overflow-hidden bg-canvas"
              style={{
                transform: 'translate3d(-100%, 0, 0)',
                visibility: 'hidden',
                transition: swipeTransition,
                backfaceVisibility: 'hidden',
              }}
              aria-hidden
            >
              <ChannelPeek
                articles={prevArticles}
                readIds={readIds}
                laterIds={laterIds}
                prestoredIds={prestoredIds}
                homeFeedLayout={homeFeedLayout}
                bookmark={scrollByChannel.current[prevChannel.key]}
                archivedStamps={archivedStampsFor(prevChannel)}
                onOpen={onOpen}
              />
            </div>
          )}

          {swipeEnabled ? (
            <div
              data-swipe-layer="current"
              className="absolute inset-0"
              style={{
                // 静止时不要让纵向滚动容器常驻合成层；Android WebView 在触摸
                // 序列被系统打断后，偶尔会让这种嵌套滚动层停止接收后续手势。
                transform:
                  dragX === 0 && transitionMs === 0
                    ? undefined
                    : `translate3d(${dragX}px, 0, 0)`,
                transition: swipeTransition,
                backfaceVisibility:
                  dragX === 0 && transitionMs === 0 ? undefined : 'hidden',
              }}
            >
              {listScroller}
            </div>
          ) : (
            listScroller
          )}

          {swipeEnabled && nextChannel && (
            <div
              data-swipe-layer="next"
              className="pointer-events-none absolute inset-0 overflow-hidden bg-canvas"
              style={{
                transform: 'translate3d(100%, 0, 0)',
                visibility: 'hidden',
                transition: swipeTransition,
                backfaceVisibility: 'hidden',
              }}
              aria-hidden
            >
              <ChannelPeek
                articles={nextArticles}
                readIds={readIds}
                laterIds={laterIds}
                prestoredIds={prestoredIds}
                homeFeedLayout={homeFeedLayout}
                bookmark={scrollByChannel.current[nextChannel.key]}
                archivedStamps={archivedStampsFor(nextChannel)}
                onOpen={onOpen}
              />
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={ignoreAllAsking && canIgnoreAll && !ignoreAllBusy && listIds.length > 0}
        title="忽略全部文章"
        message={`将上方 ${listIds.length} 篇文章一起移到「历史」分组。它们只是离开信息流，随时可以在历史里找回。`}
        confirmLabel="移到历史"
        onConfirm={handleIgnoreAll}
        onCancel={() => setIgnoreAllAsking(false)}
      />
    </section>
  )
})
