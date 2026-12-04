import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Archive, ArrowLeft, Loader2, Search, X } from 'lucide-react'

import { ArticleRow } from '../components/ArticleItem'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ViewportArticleRow } from '../components/ViewportArticleRow'
import { ChannelRail, type ChannelRailGestureHandle } from '../components/ChannelRail'
import { SourceFilterChips } from '../components/SourceFilterChips'
import { FeedSkeleton } from '../components/FeedSkeleton'
import { PullIndicator } from '../components/PullIndicator'
import { TitleBar } from '../components/TitleBar'
import { useIsDesktop } from '../hooks/useMediaQuery'
import { usePullToRefresh } from '../hooks/usePullToRefresh'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useSwipeCategory, type SwipeDirection } from '../hooks/useSwipeCategory'
import { feedEntranceMode, markRevealedAll, revealItems } from '../lib/motion'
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
import { articleGroupBucket, chineseDate, relativeTime } from '../lib/time'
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
 * 邻页预览：排版与正式列表对齐，并恢复该频道上次滚动位置，避免滑入时先顶后跳。
 * 频道既可能是分组，也可能是订阅源（邻页由调用方按频道取数）。
 *
 * 日期标题必须与正式列表同款类名与同款分桶：预览层只带 `font-mono text-meta`
 * 而正页的 `editorial-feed-day` 会被编辑式排版放大到 18px，横向滑入时就会出现
 * 「今天 / 昨天」由小突然变大的跳变。
 */
const ChannelPeek = memo(function ChannelPeek({
  articles,
  readIds,
  laterIds,
  prestoredIds,
  homeFeedLayout,
  scrollTop = 0,
  historyGroup = false,
  historyStamps,
  onOpen,
}: {
  articles: Article[]
  readIds: Set<string>
  laterIds: Set<string>
  prestoredIds: ReadonlySet<string>
  homeFeedLayout: HomeFeedLayout
  scrollTop?: number
  /** 该邻页是不是「历史」分组：决定分桶用归档时间还是发布时间 */
  historyGroup?: boolean
  historyStamps?: Readonly<Record<string, number | undefined>>
  onOpen: (article: Article) => void
}) {
  // 邻页预览只取前 8 篇，既满足横滑露出的视觉效果，又避免在横滑拖拽时三页 DOM 爆炸引发严重掉帧
  const previewArticles = useMemo(() => articles.slice(0, 8), [articles])
  const rest = previewArticles
  const stampOf = useCallback(
    (article: Article) => (historyGroup ? historyStamps?.[article.id] : undefined),
    [historyGroup, historyStamps],
  )
  const grouped = useMemo(() => {
    const map = new Map<string, Article[]>()
    rest.forEach((article) => {
      const key = articleGroupBucket(article, stampOf(article))
      const list = map.get(key)
      if (list) list.push(article)
      else map.set(key, [article])
    })
    return [...map.entries()]
  }, [rest, stampOf])

  if (articles.length === 0) {
    return (
      <div className="h-full bg-ink px-4 pt-10">
        <div className="space-y-4">
          <div className="h-4 w-1/3 rounded bg-haze/80" />
          <div className="h-14 rounded-xl bg-haze/60" />
          <div className="h-14 rounded-xl bg-haze/50" />
          <div className="h-14 rounded-xl bg-haze/40" />
        </div>
        <p className="mt-8 text-center font-body text-label tracking-[0.14em] text-paper-faint">
          邻页加载中
        </p>
      </div>
    )
  }

  return (
    <div className="h-full overflow-hidden bg-ink">
      {/* 用位移模拟该分类上次的 scrollTop，松手进页后与真实列表对齐 */}
      <div style={{ transform: scrollTop ? `translateY(-${scrollTop}px)` : undefined }}>
        {homeFeedLayout === 'cards' ? (
          <ul className="editorial-mobile-card-grid grid grid-cols-1 items-start gap-2.5 px-3.5 py-2.5 min-[360px]:grid-cols-2 min-[430px]:gap-3 min-[430px]:px-4">
            {rest.map((article) => (
              <ArticleRow
                key={article.id}
                article={article}
                read={readIds.has(article.id)}
                saved={laterIds.has(article.id)}
                prestored={prestoredIds.has(article.id)}
                onOpen={onOpen}
                revealed
                variant="compact-card"
              />
            ))}
          </ul>
        ) : (
          grouped.map(([bucket, items]) => (
            <div key={bucket} className="editorial-feed-day-group">
              <div className="editorial-feed-day page-x flex items-center gap-2.5 pt-5 pb-2 lg:px-6 xl:px-8 2xl:px-10">
                <span className="font-mono text-meta font-medium tracking-[0.18em] text-paper-muted/90">{bucket}</span>
                <span className="h-px w-8 bg-gradient-to-r from-haze/80 to-transparent" aria-hidden />
              </div>
              <ul className="editorial-feed-rows divide-y divide-haze/35">
                {items.map((article) => (
                  <ArticleRow
                    key={article.id}
                    article={article}
                    read={readIds.has(article.id)}
                    saved={laterIds.has(article.id)}
                    prestored={prestoredIds.has(article.id)}
                    onOpen={onOpen}
                    revealed
                    variant="row"
                  />
                ))}
              </ul>
            </div>
          ))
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
  const followSwipe = useCallback((offset: number, width: number, animationMs: number) => {
    channelRailGestureRef.current?.followSwipe(offset, width, animationMs)
  }, [])
  /** 每个频道独立记住滚动位置，避免共用滚动容器时互相串位（订阅源也有自己的位置） */
  const scrollByChannel = useRef<Record<string, number>>({})
  const activeChannelRef = useRef('')
  const scrollTopRef = useRef(0)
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
   * 上一次已经播过入场动画的分类。切换分组（点击分类或横滑）时整页内容已经
   * 换过一遍，再让前 8 行从 opacity:0 淡入就会先空一屏，所以只在「同一分组
   * 内列表内容更新」（刷新、分页、已读变化）时保留错落入场。
   */
  const entranceCategoryRef = useRef<CategoryId | undefined>(undefined)
  /** 首次提交只负责记录分类，是否播入场交给下一帧的 listRef 可用性判断 */
  const entranceSeededRef = useRef(false)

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
  const isHistoryChannel = (channel: FeedChannel) =>
    channel.kind === 'category' && channel.id === IGNORED_CATEGORY_ID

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

  const { dragX, transitionMs, containerWidth } = useSwipeCategory({
    containerRef: trackRef,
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
    onHorizontalLock: cancelPull,
    onDragFrame: followSwipe,
  })

  // 头条大卡已移除：所有条目统一走卡片/列表渲染，归档后版式不会因「谁被提拔成头条」而跳动
  const rest = articles

  /**
   * 历史分组按归档时间分桶：否则会出现「今天」组里躺着一条上个月发布的文章，
   * 与按归档时间排好的顺序互相矛盾。没有归档时间的条目回落到发布时间。
   */
  const inHistory = categoryId === IGNORED_CATEGORY_ID
  const groupStampOf = useCallback(
    (article: Article) => (inHistory ? historyStamps?.[article.id] : undefined),
    [historyStamps, inHistory],
  )
  const grouped = useMemo(() => {
    const map = new Map<string, Article[]>()
    rest.forEach((article) => {
      const key = articleGroupBucket(article, groupStampOf(article))
      const list = map.get(key)
      if (list) list.push(article)
      else map.set(key, [article])
    })
    return Array.from(map.entries())
  }, [groupStampOf, rest])

  // 同一分组内列表内容更新（刷新/分页/已读）时执行优雅入场交错；
  // 首次挂载（含从「我的」切回「速闻」重新挂载）与切换分组时内容已整页换新，
  // 播入场只会先空一屏或重播一段由下往上的动画，改为就地就绪。
  useLayoutEffect(() => {
    const mode = feedEntranceMode(
      entranceSeededRef.current,
      entranceCategoryRef.current !== categoryId,
    )
    entranceSeededRef.current = true
    entranceCategoryRef.current = categoryId
    if (!listRef.current) return
    if (mode === 'instant') {
      markRevealedAll(listRef.current)
      return
    }
    revealItems(listRef.current, reduced)
  }, [categoryId, articles, reduced])

  // 切换频道时，恢复该频道上次记住的滚动位置（若初次访问则平滑归零）
  useLayoutEffect(() => {
    const previous = activeChannelRef.current
    activeChannelRef.current = activeChannelKey
    const container = containerRef.current
    if (!container || !activeChannelKey) return

    const savedTop = scrollByChannel.current[activeChannelKey] ?? 0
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
    if (activeChannelKey) scrollByChannel.current[activeChannelKey] = nextTop
  }, [activeChannelKey, articles, containerRef])

  // 下拉回弹只作用在纵向；切勿和横滑共用同一个 transition，否则松手归零会再播一遍水平滑入
  const onListScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const target = event.currentTarget
    const top = target.scrollTop
    scrollTopRef.current = top
    if (activeChannelKey) scrollByChannel.current[activeChannelKey] = top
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
    if (activeChannelKey) scrollByChannel.current[activeChannelKey] = 0
  }, [activeChannelKey, containerRef, listIds, onIgnoreArticles])
  // 有新内容回到列表时把「刚清空」的空态复位，下次空列表仍用通用文案。
  useEffect(() => {
    if (articles.length > 0) setJustArchivedAll(false)
  }, [articles.length])

  const listBody = (
    <div ref={listRef} className="editorial-feed-list w-full max-w-[2400px] mx-auto pb-12">
      {searchTemplate && (
        <div className="page-x lg:px-6 xl:px-8 2xl:px-10 flex items-center gap-2 py-2">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-paper-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="站内搜索…"
              className="w-full rounded-xl border border-haze bg-ink py-2 pl-8 pr-8 text-ui text-paper placeholder:text-paper-muted/50 focus:border-cinnabar/40 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={clearSearch}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-paper-muted hover:text-paper"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={handleSearch}
            disabled={searching || !searchQuery.trim()}
            className="rounded-xl border border-haze bg-paper/5 px-3 py-2 font-mono text-meta text-paper-muted transition-colors hover:border-cinnabar/60 hover:text-paper disabled:opacity-40"
          >
            {searching ? <Loader2 size={13} className="animate-spin" /> : '搜索'}
          </button>
        </div>
      )}

      {searchError && (
        <p className="page-x lg:px-6 xl:px-8 2xl:px-10 py-2 text-meta text-cinnabar">{searchError}<button type="button" className="ml-3 text-cinnabar" onClick={() => void catalogSession?.retry()}>重试</button></p>
      )}

      {frameworkCategories && frameworkCategories.length > 0 && (
        <div className="page-x lg:px-6 xl:px-8 2xl:px-10 flex gap-1.5 overflow-x-auto py-2 scrollbar-none">
          <button
            type="button"
            onClick={() => selectFwCategory(null)}
            className={`shrink-0 rounded-full px-3 py-1 text-meta transition-colors ${
              activeFwCat === null
                ? 'bg-cinnabar text-white'
                : 'bg-paper/10 text-paper-muted hover:bg-paper/20'
            }`}
          >
            全部
          </button>
          {frameworkCategories.map((cat, idx) => (
            <button
              key={cat.url}
              type="button"
              onClick={() => selectFwCategory(idx)}
              className={`shrink-0 rounded-full px-3 py-1 text-meta transition-colors ${
                activeFwCat === idx
                  ? 'bg-cinnabar text-white'
                  : 'bg-paper/10 text-paper-muted hover:bg-paper/20'
              }`}
            >
              {cat.title}
            </button>
          ))}
        </div>
      )}

      {searchResults !== null ? (
        <div className="page-x lg:px-6 xl:px-8 2xl:px-10">
          <div className="flex items-center justify-between py-2">
            <span className="font-mono text-meta text-paper-muted">
              搜索结果：{searchResults.length} 条
            </span>
            <button
              type="button"
              onClick={clearSearch}
              className="font-body text-meta text-cinnabar-soft hover:text-cinnabar"
            >
              返回列表
            </button>
          </div>
          <ul className="divide-y divide-haze">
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
          {!catalogState.exhausted && searchResults.length > 0 && <button type="button" disabled={searching} onClick={() => void catalogSession?.next()} className="my-4 rounded-xl border border-haze px-4 py-2 text-meta text-paper-muted">加载更多</button>}
          {!searching && !searchError && !searchResults.length && <p className="py-6 text-center text-ui text-paper-muted">未找到相关内容</p>}
        </div>
      ) : fwCatArticles !== null ? (
        <div className="page-x lg:px-6 xl:px-8 2xl:px-10">
          {fwCatLoading && !fwCatArticles.length && <FeedSkeleton />}
          <ul className="divide-y divide-haze">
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
              <button
                type="button"
                onClick={loadMoreFwCat}
                disabled={fwCatLoading}
                className="rounded-xl border border-haze bg-paper/5 px-4 py-2 font-mono text-meta text-paper-muted transition-colors hover:border-cinnabar/60 hover:text-paper disabled:opacity-40"
              >
                {fwCatLoading ? <Loader2 size={13} className="animate-spin" /> : '加载更多'}
              </button>
            </div>
          )}
          {fwCatExhausted && fwCatArticles.length > 0 && (
            <p className="py-4 text-center font-body text-label text-paper-faint">没有更多了</p>
          )}
        </div>
      ) : (
        <>
          {articles.length === 0 && refreshing && (
            <FeedSkeleton layout={homeFeedLayout} />
          )}

          {articles.length === 0 && !refreshing && (
            <div className="page-x py-16 text-center text-ui leading-relaxed text-paper-faint">
              {selectedSourceId ? (
                <>
                  <p>该信源暂无已缓存文章。</p>
                  <button
                    type="button"
                    onClick={() => onSelectSource?.(null)}
                    className="mt-3 inline-flex items-center gap-1 rounded-full border border-haze bg-ink-raised px-3.5 py-1 text-meta text-paper-muted transition-colors hover:text-paper hover:border-paper-faint"
                  >
                    查看分类全部信源
                  </button>
                </>
              ) : categoryId === IGNORED_CATEGORY_ID ? (
                <p>
                  历史里还没有文章。
                  <br />
                  打开读过的文章，以及向下滚动时划出屏幕、没读过的条目，都会自动归到这里。
                </p>
              ) : justArchivedAll ? (
                <p>
                  这些文章都已归入「历史」。
                  <br />
                  随时可以在历史分组里找回。
                  {onCategoryChange && (
                    <>
                      <br />
                      <button
                        type="button"
                        onClick={() => onCategoryChange(IGNORED_CATEGORY_ID)}
                        className="mt-3 inline-flex items-center gap-1 rounded-full border border-haze bg-ink-raised px-3.5 py-1 text-meta text-paper-muted transition-colors hover:text-paper hover:border-paper-faint"
                      >
                        去历史看看
                      </button>
                    </>
                  )}
                </p>
              ) : (
                <p>
                  还没有取到内容。
                  <br />
                  下拉刷新试试。
                </p>
              )}
            </div>
          )}

          {useCompactCards ? (
            /* 手机双列卡片：保留双列高密度，首条变为跨列编辑特写以建立阅读节奏。 */
            <ul className="editorial-mobile-card-grid grid grid-cols-1 items-start gap-2.5 px-3.5 py-2.5 min-[360px]:grid-cols-2 min-[430px]:gap-3 min-[430px]:px-4">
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
            /* 移动端经典单列时间线：按今天/昨天/更早分组 */
            grouped.map(([bucket, items]) => (
              <div key={bucket} className="editorial-feed-day-group">
                <div className="editorial-feed-day page-x flex items-center gap-2.5 pt-5 pb-2 lg:px-6 xl:px-8 2xl:px-10">
                  <span className="font-mono text-meta font-medium tracking-[0.18em] text-paper-muted/90">{bucket}</span>
                  <span className="h-px w-8 bg-gradient-to-r from-haze/80 to-transparent" aria-hidden />
                </div>
                <ul className="editorial-feed-rows divide-y divide-haze/35">
                  {items.map((article) => (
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
              </div>
            ))
          ) : homeFeedLayout === 'classic' ? (
            /* 桌面端经典单列时间线：居中舒适宽度，保持与移动端一致的经典阅读节奏 */
            <div className="editorial-feed-timeline mx-auto w-full max-w-4xl px-4 py-2">
              {grouped.map(([bucket, items]) => (
                <div key={bucket} className="editorial-feed-day-group">
                  <div className="editorial-feed-day flex items-center gap-2.5 pt-5 pb-2">
                    <span className="font-mono text-meta font-medium tracking-[0.18em] text-paper-muted/90">{bucket}</span>
                    <span className="h-px w-8 bg-gradient-to-r from-haze/80 to-transparent" aria-hidden />
                  </div>
                  <ul className="editorial-feed-rows divide-y divide-haze/35">
                    {items.map((article) => (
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
              ))}
            </div>
          ) : (
            /* 桌面端规则多列网格：双栏/多栏卡片杂志流 */
            <ul className="editorial-desktop-card-grid grid grid-cols-2 gap-4 px-6 py-4 xl:grid-cols-3 2xl:grid-cols-4 min-[2100px]:grid-cols-5 xl:px-8 2xl:px-10 min-[2100px]:gap-5">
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
        <div className="page-x lg:px-6 xl:px-8 2xl:px-10 pt-8">
          <button
            type="button"
            disabled={ignoreAllBusy}
            onClick={() => setIgnoreAllAsking(true)}
            className="mx-auto flex items-center justify-center gap-2 rounded-full border border-haze bg-ink-raised/50 px-5 py-2 font-body text-meta text-paper-muted transition-colors hover:border-cinnabar/50 hover:text-paper active:scale-[0.99] disabled:opacity-40 disabled:hover:border-haze disabled:hover:text-paper-muted"
          >
            <Archive size={14} strokeWidth={1.7} aria-hidden />
            忽略全部
          </button>
          <p className="mt-2.5 text-center font-mono text-label leading-relaxed text-paper-faint">
            {ignoreAllBusy
              ? '刷新中，稍后可一次性归入「历史」'
              : `将上方 ${listIds.length} 篇移到「历史」，之后可在历史分组找回`}
          </p>
        </div>
      )}

      <footer
        className={`page-x lg:px-6 xl:px-8 2xl:px-10 pt-10 pb-8 text-center font-mono text-label leading-relaxed text-paper-faint ${
          articles.length === 0 && refreshing ? 'hidden' : ''
        }`}
      >
        {offline && !refreshing ? (
          <>
            <span className="text-paper-muted">
              离线内容 · 缓存于 {lastUpdated ? relativeTime(lastUpdated) : '较早'}
            </span>
            <br />
          </>
        ) : (
          <>
            {lastUpdated ? `更新于 ${relativeTime(lastUpdated)}` : '尚未更新'}
            <br />
          </>
        )}
        {chineseDate()} · 共 {articles.length} 条
        {paginationState === 'loading' && (
          <>
            <br />
            <span className="text-paper-muted">正在加载更早内容…</span>
          </>
        )}
        {paginationState === 'error' && articles.length > 0 && (
          <>
            <br />
            <button
              type="button"
              onClick={onLoadMore}
              className="mt-2 rounded-full border border-cinnabar/35 px-3 py-1.5 text-cinnabar/85"
            >
              较早内容加载失败 · 点击重试
            </button>
          </>
        )}
        {paginationState === 'exhausted' && articles.length > 0 && (
          <>
            <br />
            <span className="text-paper-faint">已加载全部更早内容</span>
          </>
        )}
        {paginationState === 'unsupported' && articles.length > 0 && (
          <>
            <br />
            <span className="text-paper-faint">当前分类暂无可续载来源</span>
          </>
        )}
        {failed.length > 0 && (
          <>
            <br />
            <span className="text-cinnabar/80">{failed.length} 个来源本次未取回</span>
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
      className="scroll-hidden h-full overflow-x-hidden overflow-y-auto overscroll-contain bg-ink"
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
              counts={unreadCounts}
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
            <div className="flex items-center justify-between gap-2 font-mono text-label leading-tight text-paper-muted">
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
              <span className="shrink-0 tabular-nums text-cinnabar-soft font-medium">
                已同步 {refreshProgress.synced} / {refreshProgress.total}
              </span>
            </div>
          </div>
        )}

      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden" data-tour="feed-list">
        <PullIndicator
          indicatorRef={indicatorRef}
          phase={phase}
          progress={refreshProgress}
          customSources={customSources}
        />

        <div
          ref={trackRef}
          className="relative h-full w-full"
          style={{ touchAction: swipeEnabled ? 'pan-y' : undefined }}
        >
          {/* 预先准备两侧各 8 条邻页预览。拖动期间只更新合成层，不再挂载 React 子树。 */}
          {swipeEnabled && prevChannel && (
            <div
              data-swipe-layer="prev"
              className="pointer-events-none absolute inset-0 overflow-hidden bg-ink"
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
                scrollTop={scrollByChannel.current[prevChannel.key] ?? 0}
                historyGroup={isHistoryChannel(prevChannel)}
                historyStamps={historyStamps}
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
              className="pointer-events-none absolute inset-0 overflow-hidden bg-ink"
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
                scrollTop={scrollByChannel.current[nextChannel.key] ?? 0}
                historyGroup={isHistoryChannel(nextChannel)}
                historyStamps={historyStamps}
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
