import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'

import { AppShell } from './components/AppShell'
import { ReaderEntranceShell } from './components/ReaderEntranceShell'
import { SettingsEntranceShell } from './components/SettingsEntranceShell'
import { StartupPending } from './components/StartupReadiness'
import { useStartupBlocker, useStartupReady } from './hooks/useStartupReadiness'
import { BrowserLauncher } from './features/browser/BrowserLauncher'
import { openBrowserWithUrl } from './features/browser/browserOpen'
import { DlnaCastBanner } from './components/DlnaCastBanner'
import { OpenInAppBanner } from './components/OpenInAppBanner'
import { DesktopSidebar } from './components/DesktopSidebar'
import { TabBar, type TabKey } from './components/TabBar'
import { SchemeOnboardingPrompt } from './components/SchemeOnboardingPrompt'
import { checkWatchedSources } from './features/sourceWatch/runtime'
import { supportsNativeSourceWatch } from './features/sourceWatch/eligibility'
import { muteWatchBannersForNotificationOpen } from './features/sourceWatch/announcements'
import { loadWatchState, markWatchArticleRead, updateWatchArticlePreview } from './features/sourceWatch/store'
import { useWatchUnreadCount } from './features/sourceWatch/useWatchUnreadCount'
import { importNativeWatchEvents, syncNativeWatchRules } from './features/sourceWatch/native'
import { isWebDavSupported } from './features/webdav/config'
import { useFeeds } from './hooks/useFeeds'
import { usePreferences } from './hooks/usePreferences'
import { usePresets } from './hooks/usePresets'
import {
  bodyCacheStats,
  hasCachedBody,
  listCachedArticles,
  saveCachedBody,
  setBodyPinned,
  syncBodyPins,
} from './lib/bodyCache'
import { sortArticles, sortHistoryArticles } from './lib/feedPagination'
import { recoverAppScrollAfterNavigation } from './lib/gestureStyles'
import { dismissTopHardwareBackLayer } from './lib/hardwareBackStack'
import { useLaterArticles } from './hooks/useLaterArticles'
import { useFavoriteArticles } from './hooks/useFavoriteArticles'
import { clearFavorites, restoreFavorites } from './features/favorites/store'
import { log } from './lib/logger'
import { scheduleAfterPaint, scheduleIdleWork } from './lib/idleWork'
import { withArticlePreviewImage } from './lib/articlePreview'
import {
  isAndroidBrowser,
  preferredOpenInAppUrl,
  shareTokenFromAppUrl,
} from './lib/appDeepLink'
import {
  articleFromSharePayload,
  clearShareLocation,
  decodeShareToken,
  shareTokenFromPath,
  type SharePayload,
} from './lib/shareLink'
import {
  hasSeenSchemeOnboarding,
  listCacheStats,
  loadEnabledSources,
  loadIdSet,
  markSchemeOnboardingSeen,
  saveEnabledSources,
  saveIdSet,
} from './lib/storage'
import { chineseDate } from './lib/time'
import type { Article } from './lib/types'
import { backfillHistoryStamps, listHistoryStamps, stampHistoryEntries } from './lib/historyStamps'
import { shouldShowSchemeOnboarding } from './lib/schemeOnboarding'
import { THEME_MODES, THEME_SCHEMES, schemeSeedColors } from './lib/theme'
import { FeedScreen } from './screens/FeedScreen'
import { clearReadingHistory, listReadingHistory, migrateCachedReadingHistory, recordArticleRead, removeReadingHistory, restoreReadingHistories, type ReadingHistoryEntry } from './features/readingHistory/store'
import { ConfirmDialog } from './components/ConfirmDialog'
import { proxyModeLabel } from './features/proxy/config'
import { useProductTour } from './features/productTour/useProductTour'
import { useAppUpdate } from './features/appUpdate/useAppUpdate'
import { usePrestore } from './features/prestore/usePrestore'
import {
  translationDisplayModeLabel,
  translationLanguageLabel,
  translationProviderLabel,
} from './features/translation/config'
import { readAloudEngineLabel } from './features/readAloud/config'
import {
  FAVORITES_CATEGORY_ID,
  IGNORED_CATEGORY_ID,
  type CategoryId,
} from './sources/categories'
import { applySnapshotToPrefs } from './sources/presets'
import {
  channelViewState,
  feedChannels,
  type FeedChannel,
  type FeedChannelKind,
} from './sources/feedChannels'
import {
  FOLLOWS_ENABLED_SOURCES,
  isAggregateCategoryId,
  FONT_FAMILY_OPTIONS,
  FONT_SCALE_OPTIONS,
  addCustomCategory,
  addCustomSource,
  addSourcesToCategory,
  allRegisteredSources,
  automaticSourceIds,
  batchImportSourcesAndCategories,
  defaultFeedCategoryId,
  deleteCustomCategory,
  deleteCustomSource,
  deleteCustomSources,
  renameCategory,
  categorySourceIds as categorySourceIdsFor,
  moveSourceBetweenCategories,
  removeCategorySource,
  reorderCategories,
  reorderRailSources,
  resetCategoryLayout,
  resetCategorySources,
  resetTypography,
  setCategoryOrder,
  moveSourcesToCategory,
  setHomeFeedLayout,
  setPrestoreEnabled,
  setPrestorePerSourceLimit,
  setShowWatchTab,
  setWifiOnlyAutoLoadMedia,
  selectThemeScheme,
  setCustomSchemeColors,
  setThemeMode,
  sourceIdsForCategoryWithPrefs,
  toggleCategorySource,
  toggleFavoriteSource,
  toggleCategoryVisible,
  toggleRailSourceVisible,
  updateCustomCategory,
  updateCustomSource,
  renameSource,
  updateTypography,
  visibleCategories,
  withFavoriteCategory,
  withIgnoredCategory,
  type TypographyPrefs,
} from './sources/preferences'
import { SOURCES, findSource } from './sources/registry'
import { setCustomSourcesPaused } from './features/feedDiscovery/subscriptionActions'
import { lazyScreen } from './lib/lazyScreen'
import { settingsBackRoute, type SettingsRoute } from './lib/settingsNavigation'

// The home feed is the only tab required for a normal cold start.
// The wiki pane is inactive until a user selects text or opens wiki settings.
const WikiSelectionLayer = lazy(() => import('./features/wiki/WikiSelectionLayer').then(module => ({ default: module.WikiSelectionLayer })))
const MeScreen = lazyScreen(() => import('./screens/MeScreen').then(module => ({ default: module.MeScreen })))
const SiteScreen = lazyScreen(() => import('./screens/SiteScreen').then(module => ({ default: module.SiteScreen })))
// Update release notes use Markdown parsing, which is not needed until a dialog opens.
const UpdateDialog = lazy(() => import('./features/appUpdate/UpdateDialog').then(module => ({ default: module.UpdateDialog })))

const AboutScreen = lazyScreen(() => import('./screens/settings/AboutScreen').then(module => ({ default: module.AboutScreen })))
const WebDavSyncScreen = lazyScreen(() => import('./screens/settings/WebDavSyncScreen').then(module => ({ default: module.WebDavSyncScreen })))
const WikiSettingsScreen = lazyScreen(() => import('./screens/settings/WikiSettingsScreen').then(module => ({ default: module.WikiSettingsScreen })))
const ChangelogScreen = lazyScreen(() => import('./screens/settings/ChangelogScreen').then(module => ({ default: module.ChangelogScreen })))
const OpenSourceScreen = lazyScreen(() => import('./screens/settings/OpenSourceScreen').then(module => ({ default: module.OpenSourceScreen })))
const AppearanceScreen = lazyScreen(() => import('./screens/settings/AppearanceScreen').then(module => ({ default: module.AppearanceScreen })))
const CustomSchemeScreen = lazyScreen(() => import('./screens/settings/CustomSchemeScreen').then(module => ({ default: module.CustomSchemeScreen })))
const CategorySettingsScreen = lazyScreen(() => import('./screens/settings/CategorySettingsScreen').then(module => ({ default: module.CategorySettingsScreen })))
const CategorySourcesScreen = lazyScreen(() => import('./screens/settings/CategorySourcesScreen').then(module => ({ default: module.CategorySourcesScreen })))
const CategoryEditScreen = lazyScreen(() => import('./screens/settings/CategoryEditScreen').then(module => ({ default: module.CategoryEditScreen })))
const CustomSourcesScreen = lazyScreen(() => import('./screens/settings/CustomSourcesScreen').then(module => ({ default: module.CustomSourcesScreen })))
const HistoryScreen = lazyScreen(() => Promise.all([
  import('./screens/settings/HistoryScreen'),
  import('./styles/history-editorial.css'),
]).then(([module]) => ({ default: module.HistoryScreen })))
const LaterScreen = lazyScreen(() => import('./screens/settings/LaterScreen').then(module => ({ default: module.LaterScreen })))
const FavoritesScreen = lazyScreen(() => Promise.all([
  import('./screens/settings/FavoritesScreen'),
  import('./styles/history-editorial.css'),
]).then(([module]) => ({ default: module.FavoritesScreen })))
const LocalSearchScreen = lazyScreen(() => import('./screens/settings/LocalSearchScreen').then(module => ({ default: module.LocalSearchScreen })))
const SourceWatchScreen = lazyScreen(() => Promise.all([
  import('./screens/settings/SourceWatchScreen'),
  import('./styles/source-watch.css'),
]).then(([module]) => ({ default: module.SourceWatchScreen })))
const PresetListScreen = lazyScreen(() => import('./screens/settings/PresetListScreen').then(module => ({ default: module.PresetListScreen })))
const StorageScreen = lazyScreen(() => import('./screens/settings/StorageScreen').then(module => ({ default: module.StorageScreen })))
const TypographyScreen = lazyScreen(() => import('./screens/settings/TypographyScreen').then(module => ({ default: module.TypographyScreen })))
const TranslationScreen = lazyScreen(() => import('./screens/settings/TranslationScreen').then(module => ({ default: module.TranslationScreen })))
const ReadAloudScreen = lazyScreen(() => import('./screens/settings/ReadAloudScreen').then(module => ({ default: module.ReadAloudScreen })))
const AiSettingsScreen = lazyScreen(() => import('./screens/settings/AiSettingsScreen').then(module => ({ default: module.AiSettingsScreen })))
const ProxyScreen = lazyScreen(() => import('./screens/settings/ProxyScreen').then(module => ({ default: module.ProxyScreen })))
const ChannelsScreen = lazyScreen(() => import('./screens/ChannelsScreen').then(module => ({ default: module.ChannelsScreen })))

// The global read-aloud controller is not needed until a reader or voice
// settings screen has been visited. Keep its media/translation dependencies
// outside the initial home module graph.
const GlobalReadAloudBar = lazy(() =>
  import('./features/readAloud/ReadAloudBar').then(module => ({
    default: module.GlobalReadAloudBar,
  })),
)


const ReaderScreen = lazyScreen(() =>
  Promise.all([
    import('./screens/ReaderScreen'),
    // 阅读器与播放器样式只在真正进入阅读时加载，首屏不解析。
    import('./styles/reader/typography.css'),
    import('./styles/reader/translation.css'),
    import('./styles/reader/surface.css'),
    import('./styles/reader/images.css'),
    import('./styles/reader/overflow.css'),
    import('./styles/reader/content-elements.css'),
    import('./styles/reader/image-motion.css'),
    import('./styles/reader/progressive-images.css'),
    import('./styles/player/chrome.css'),
    import('./styles/player/floating.css'),
    import('./styles/player/media.css'),
    import('./styles/player/seek.css'),
  ]).then(([module]) => ({
    default: module.ReaderScreen,
  })),
)

// Warm local page code after the first usable frame, one idle turn at a time.
// Importing a screen does not mount it or start its data requests.
const navigationScreens = [
  // Reader is the first destination from the feed. Warm its module graph before
  // settings screens so the first article tap never waits behind idle imports.
  ReaderScreen, MeScreen,
  // 首页右上角提醒按钮与「我的 → 划词百科」是进 App 后最先能点到的两个设置入口。
  // 预热按顺序每次只取一个模块，排在尾部会晚于用户第一次点击，所以放在最前。
  SourceWatchScreen, WikiSettingsScreen,
  AppearanceScreen, TypographyScreen,
  CategorySettingsScreen, CustomSourcesScreen, LaterScreen, FavoritesScreen, HistoryScreen,
  LocalSearchScreen, PresetListScreen, CategorySourcesScreen, CategoryEditScreen,
  CustomSchemeScreen, StorageScreen, TranslationScreen, ReadAloudScreen,
  AiSettingsScreen, ProxyScreen, WebDavSyncScreen, AboutScreen,
  ChangelogScreen, OpenSourceScreen, ChannelsScreen, SiteScreen,
]

const DEFAULT_ENABLED = SOURCES.filter((source) => source.enabled).map((source) => source.id)

function emptyCacheSnapshot() {
  return {
    bodies: { count: 0, bytes: 0, pinned: 0, pinnedBytes: 0 },
    lists: { count: 0, bytes: 0 },
    history: [] as ReturnType<typeof listCachedArticles>,
  }
}

function readCacheSnapshot() {
  return {
    bodies: bodyCacheStats(),
    lists: listCacheStats(),
    history: listCachedArticles(30),
  }
}

interface BodyPrefetchTask {
  article: Article
  signal: AbortSignal
  shouldPin: () => boolean
  onCacheChange: (article?: Article) => void
  extraSources?: import('./sources/registry').NewsSource[]
}

const bodyPrefetchQueue: BodyPrefetchTask[] = []
const queuedBodyTasks = new Map<string, BodyPrefetchTask>()
let activeBodyPrefetches = 0
const BODY_PREFETCH_CONCURRENCY = 2

function drainBodyPrefetchQueue(): void {
  while (activeBodyPrefetches < BODY_PREFETCH_CONCURRENCY && bodyPrefetchQueue.length) {
    const task = bodyPrefetchQueue.shift()!
    activeBodyPrefetches += 1

    void (async () => {
      try {
        // 排队期间已被移出稍后读，不再为未浏览内容消耗弱网流量。
        if (task.signal.aborted || !task.shouldPin()) return
        // Article extraction pulls in Readability, HTML parsing and media sniffing.
        // Defer all of that until an actual offline-body prefetch is requested.
        const { resolveArticleBody } = await import('./lib/resolveBody')
        if (task.signal.aborted || !task.shouldPin()) return
        const resolved = await resolveArticleBody(task.article, task.signal, task.extraSources)
        if (task.signal.aborted) return
        if (resolved.bodySource === 'video') return
        const previewArticle = withArticlePreviewImage(task.article, resolved.contentHtml, resolved.image)
        const cached = saveCachedBody(
          previewArticle,
          {
            html: resolved.contentHtml,
            bodySource: resolved.bodySource,
          },
          { pinned: task.shouldPin() },
        )
        if (cached) task.onCacheChange(previewArticle)
      } catch {
        // 离线或抽取失败时静默跳过；下次启动、重新收藏或实际阅读时会再试。
      } finally {
        if (queuedBodyTasks.get(task.article.id) === task) queuedBodyTasks.delete(task.article.id)
        activeBodyPrefetches -= 1
        drainBodyPrefetchQueue()
      }
    })()
  }
}

/** 稍后读是明确的离线意图，限并发补齐正文，避免弱网下同时发起大量请求。 */
function prefetchBody(task: BodyPrefetchTask): void {
  if (task.article.contentType === 'video') return
  if (hasCachedBody(task.article.id)) {
    setBodyPinned(task.article.id, task.shouldPin())
    task.onCacheChange()
    return
  }
  const existing = queuedBodyTasks.get(task.article.id)
  if (existing && !existing.signal.aborted) return

  queuedBodyTasks.set(task.article.id, task)
  bodyPrefetchQueue.push(task)
  drainBodyPrefetchQueue()
}

export default function App() {
  const { prefs, resolvedTheme, update } = usePreferences()
  const [launchUrlReady, setLaunchUrlReady] = useState(() => !Capacitor.isNativePlatform())
  const [browserOpen, setBrowserOpen] = useState(false)
  useStartupBlocker(!launchUrlReady)
  const startupReady = useStartupReady()
  useEffect(() => {
    if (!startupReady) return
    let active = true
    let index = 0
    let cancelIdle = () => {}
    const next = () => {
      if (!active || index >= navigationScreens.length) return
      const screen = navigationScreens[index++]
      cancelIdle = scheduleIdleWork(() => {
        void screen.preload()
          .catch(error => log.app.debug('Screen preload deferred', error))
          .finally(next)
      })
    }
    next()
    return () => { active = false; cancelIdle() }
  }, [startupReady])
  // The speech singleton does not exist at cold startup. The reader initializes
  // it with current preferences when opened; only subsequent preference changes
  // need to reach an already-active speech session.
  const readAloudPrefsRef = useRef({ readAloud: prefs.readAloud, ai: prefs.translation.ai })
  useEffect(() => {
    const previous = readAloudPrefsRef.current
    if (previous.readAloud === prefs.readAloud && previous.ai === prefs.translation.ai) return
    readAloudPrefsRef.current = { readAloud: prefs.readAloud, ai: prefs.translation.ai }
    let active = true
    void import('./features/readAloud/service').then(({ updateActiveReadAloudPreferences }) => {
      if (active) void updateActiveReadAloudPreferences(prefs.readAloud, prefs.translation.ai)
    }).catch(error => log.app.warn('Failed to update read-aloud preferences', error))
    return () => { active = false }
  }, [prefs.readAloud, prefs.translation.ai])

  const [wikiReady, setWikiReady] = useState(false)
  useEffect(() => {
    // Load the wiki/HTML parser after the real home page gets its first paint.
    // Do not make its import part of React's cold-start critical path.
    let secondFrame = 0
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => setWikiReady(true))
    })
    return () => {
      cancelAnimationFrame(firstFrame)
      if (secondFrame) cancelAnimationFrame(secondFrame)
    }
  }, [])

  const [tab, setTab] = useState<TabKey>('today')
  const [todayPullRefreshSeq, setTodayPullRefreshSeq] = useState(0)
  const [categoryId, setCategoryId] = useState<CategoryId>(
    () => defaultFeedCategoryId(visibleCategories(prefs)),
  )
  const [settingsRoute, commitSettingsRoute] = useState<SettingsRoute | null>(null)
  // Navigation is an urgent user action: commit the route synchronously so the
  // Suspense boundary can show feedback immediately even when the page is cold.
  const setSettingsRoute = useCallback((route: SettingsRoute | null) => {
    commitSettingsRoute(route)
  }, [])
  const appUpdate = useAppUpdate({ settingsOpen: settingsRoute != null })
  const watchUnreadCount = useWatchUnreadCount()
  const [focusReturnRoute, setFocusReturnRoute] = useState<SettingsRoute | null>(null)
  const [enabledIds, setEnabledIds] = useState<string[]>(() => (loadEnabledSources() ?? DEFAULT_ENABLED).filter((id) => prefs.customSources?.some((source) => source.id === id)))
  useEffect(() => {
    if (!startupReady) return
    const sources = allRegisteredSources(prefs)
    let disposed = false
    let timer: ReturnType<typeof setInterval> | undefined
    let previousSchedule = ''
    let previousNativeRules = ''

    const checkWhenVisible = () => {
      if (disposed || document.visibilityState !== 'visible') return
      // Native events are reconciled first, so a foreground fetch cannot
      // re-discover them before the Android inbox has been imported.
      void importNativeWatchEvents(sources).catch(() => 0).then(imported => {
        if (disposed || document.visibilityState !== 'visible') return
        // Native RSS only knows title and URL. Reparse the newly imported
        // source once with the existing foreground adapter so the inbox can
        // display the same image, summary and publication time as the home feed.
        // This never fetches unmonitored sources or adds extra alerts.
        const hydrateIds = imported > 0
          ? new Set(loadWatchState().events.filter(event =>
              !event.article.hasRealDate && event.article.id === event.key,
            ).map(event => event.sourceId))
          : undefined
        void checkWatchedSources(sources, false, hydrateIds)
      })
    }
    const configure = () => {
      if (disposed) return
      const state = loadWatchState()
      const watched = sources.filter(source => !source.paused && state.rules.some(rule => rule.sourceId === source.id && rule.enabled))
      const eligible = watched.filter(supportsNativeSourceWatch)
      const nativeRules = eligible.map(source => ({
        id: source.id, name: source.name, url: source.url,
        mode: state.rules.find(rule => rule.sourceId === source.id)?.mode || 'inbox',
        seen: (state.cursors[source.id] || []).map(key => key.slice(source.id.length + 1)),
      }))
      const nativeSignature = JSON.stringify([nativeRules, state.intervalMinutes, state.quietHours, state.wifiOnly])
      if (nativeSignature !== previousNativeRules) {
        previousNativeRules = nativeSignature
        void syncNativeWatchRules(nativeRules, state.intervalMinutes, state.quietHours, state.wifiOnly)
          .then(() => window.dispatchEvent(new Event('newsnook:source-watch-native-synced')))
          .catch(error => log.app.warn('Android source-watch schedule sync failed', error))
      }
      const scheduleSignature = JSON.stringify([watched.map(source => source.id), state.intervalMinutes])
      if (scheduleSignature === previousSchedule) return
      previousSchedule = scheduleSignature
      if (timer) clearInterval(timer)
      timer = undefined
      if (watched.length) {
        timer = setInterval(checkWhenVisible, 60000)
        checkWhenVisible()
      }
    }
    const visible = () => { if (document.visibilityState === 'visible') checkWhenVisible() }
    window.addEventListener('newsnook:source-watch-changed', configure)
    document.addEventListener('visibilitychange', visible)
    configure()
    // Native jobs may have found new articles while the WebView was suspended,
    // even when all watch rules were disabled in the meantime.
    void importNativeWatchEvents(sources).catch(() => {})
    return () => {
      disposed = true
      if (timer) clearInterval(timer)
      window.removeEventListener('newsnook:source-watch-changed', configure)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [prefs, startupReady])
  const presets = usePresets({
    prefs,
    enabledIds,
    updatePrefs: update,
    setEnabledIds,
  })
  const [schemeOnboardingSeen, setSchemeOnboardingSeen] = useState(() => hasSeenSchemeOnboarding())
  const schemeOnboardingCloserRef = useRef<(() => boolean) | null>(null)
  const confirmSchemeOnboarding = useCallback(
    (scheme: typeof prefs.scheme) => {
      update((prev) => selectThemeScheme(prev, scheme))
      markSchemeOnboardingSeen()
      setSchemeOnboardingSeen(true)
    },
    [update],
  )
  const dismissSchemeOnboarding = useCallback(() => {
    markSchemeOnboardingSeen()
    setSchemeOnboardingSeen(true)
  }, [])
  const openAccountSync = useCallback(() => {
    setTab('me')
    setSettingsRoute({ name: 'webdav-sync' })
  }, [setSettingsRoute])
  /** 阅读浮层的设置齿轮与「我的 → 划词百科」共用同一个设置路由入口。 */
  useEffect(() => {
    function openWikiSettings() {
      setTab('me')
      setSettingsRoute({ name: 'wiki' })
    }
    window.addEventListener('newsnook:open-wiki-settings', openWikiSettings)
    return () => window.removeEventListener('newsnook:open-wiki-settings', openWikiSettings)
  }, [setSettingsRoute])
  /**
   * 冷启动深链 `/a/<token>`：本地解码后直接进阅读器（正文仍走 resolveBody 站内抽取）。
   * 显式写成 lazy initializer，token 也留一份给「在 App 中打开」引导条拼深链。
   * `sharedEntry` 为 null = 普通访问；`payload` 为 null = token 损坏，
   * 给中文提示后停在首页。query（如卡片页逃生门的 `?app=1`）不影响 pathname 解码。
   */
  const [sharedEntry] = useState<{ token: string; payload: SharePayload | null } | null>(() => {
    const pathname = typeof window === 'undefined' ? '' : window.location.pathname
    const token = shareTokenFromPath(pathname)
    if (!token) return null
    return { token, payload: decodeShareToken(token) }
  })
  const [reading, setReading] = useState<Article | null>(() => {
    if (!sharedEntry?.payload) return null
    return articleFromSharePayload(sharedEntry.payload, prefs.customSources)
  })
  const readingRef = useRef(reading)
  readingRef.current = reading
  const [readerShellOnly, setReaderShellOnly] = useState(false)
  const readerEntranceSeq = useRef(0)
  /**
   * 本次打开文章是否先渲染过不透明的 ReaderEntranceShell。若为真，完整阅读页
   * 不能再播一次淡入，否则会有几帧露出底下的信息流。
   */
  const readerShellHandoff = useRef(false)
  const [deepLinkError, setDeepLinkError] = useState(sharedEntry?.payload === null)

  const [readAloudUiEnabled, setReadAloudUiEnabled] = useState(() => Boolean(reading))
  useEffect(() => {
    if (reading || settingsRoute?.name === 'read-aloud') setReadAloudUiEnabled(true)
  }, [reading, settingsRoute?.name])

  useEffect(() => {
    if (!sharedEntry) return
    if (sharedEntry.payload === null) {
      log.app.warn('share deep link rejected: token corrupted or truncated')
    } else {
      log.app.info('share deep link opened', sharedEntry.payload.sourceId)
    }
  }, [sharedEntry])
  /** 阅读中区进设置时暂存文章，从「我的」返回时恢复阅读 */
  const [readerReturnArticle, setReaderReturnArticle] = useState<Article | null>(null)
  const readerOverlayCloserRef = useRef<(() => boolean) | null>(null)
  const [focusSourceId, setFocusSourceId] = useState<string | null>(null)
  const [categoryFilterSourceId, setCategoryFilterSourceId] = useState<string | null>(null)

  // 底栏「动态」入口默认关闭（偏好 showWatchTab，旧数据缺键按 false）。
  // 开关被关掉时，停在关注页的人要平滑回到速闻：直接 replace 当前 tab，
  // 不压历史，否则返回键会回到一个已经没有入口的页面。
  const showWatchTab = prefs.showWatchTab === true
  useEffect(() => {
    if (showWatchTab || tab !== 'watch') return
    setTab('today')
    setFocusSourceId(null)
    setFocusReturnRoute(null)
  }, [showWatchTab, tab])

  /**
   * 功能引导：首次进首页（启动页撤除后）自动播放一次；「关于」页可重看。
   * ready 限定在无遮挡层的「速闻」页，分享深链冷启动等场景会等回到首页再播。
   */
  const tourFinish = useCallback(() => setTab('today'), [])
  const { start: startProductTourNow, stopIfActive: stopProductTourIfActive } = useProductTour({
    ready:
      tab === 'today' &&
      !reading &&
      !settingsRoute &&
      !focusSourceId &&
      !deepLinkError &&
      schemeOnboardingSeen,
    setTab,
    onFinish: tourFinish,
  })

  const replayProductTour = useCallback(() => {
    setSettingsRoute(null)
    setFocusSourceId(null)
    setTab('today')
    startProductTourNow()
  }, [setSettingsRoute, startProductTourNow])
  const [readIds, setReadIds] = useState<Set<string>>(() => loadIdSet('read'))
  /** 推荐排序经 ref 读取已读集合：打开文章返回时不重排，避免列表跳动 */
  const readIdsRef = useRef(readIds)
  readIdsRef.current = readIds
  /**
   * 「历史」归档集合之一：滚动离开屏幕且未读的条目 id（老数据沿用 `ignored` 键）。纯本机状态，
   * 不进云同步 / WebDAV / 备份分区；清空该键即可让这些文章回到信息流。
   * 「历史」分组同时包含已读条目（`readIds`），见下方 `historyIds`。
   */
  const [ignoredIds, setIgnoredIds] = useState<Set<string>>(() => loadIdSet('ignored'))
  const ignoredIdsRef = useRef(ignoredIds)
  ignoredIdsRef.current = ignoredIds
  /**
   * 「历史」分组的归档时间表：`{ [articleId]: 归档时间 }`。首页历史分组按它倒序排列，
   * 新归档的条目排在最前，方便及时找回老文章；只在首次归档时写入，重读不刷新顺序。
   * 与 read / ignored 集合分开存，不进 WebDAV 同步与备份。
   */
  const [historyStamps, setHistoryStamps] = useState<Readonly<Record<string, number>>>(() =>
    listHistoryStamps(),
  )
  /** 升级回填只跑一次，避免每次切回历史分组都重读阅读历史表 */
  const historyStampsBackfilledRef = useRef(false)
  const [readingHistory, setReadingHistory] = useState<ReadingHistoryEntry[]>(() => listReadingHistory())
  const [cacheSnapshot, setCacheSnapshot] = useState(emptyCacheSnapshot)
  const cacheSnapshotReadyRef = useRef(false)
  const refreshCacheSnapshot = useCallback(() => {
    cacheSnapshotReadyRef.current = true
    setCacheSnapshot(readCacheSnapshot())
    const migrated = migrateCachedReadingHistory(listCachedArticles(500), readIdsRef.current)
    setReadingHistory(migrated)
    // 老数据回填：用「最近阅读」里的真实 readAt 给已读条目补归档时间，
    // 避免升级后所有历史条目都退回按发布时间排、看不出「什么时候进来的」。
    const backfilled = backfillHistoryStamps(
      migrated
        .filter((entry) => entry.kind === 'article')
        .map((entry) => ({ id: entry.article.id, readAt: entry.readAt })),
    )
    if (backfilled) setHistoryStamps(backfilled)
  }, [])
  const notifyCacheChange = useCallback(() => {
    // 首屏不主动扫正文/列表统计；等「我的 / 存储 / 历史」真正需要时再计算
    if (!cacheSnapshotReadyRef.current) return
    setCacheSnapshot(readCacheSnapshot())
  }, [])
  const { later, laterRef, toggleLater, removeLater } = useLaterArticles(notifyCacheChange)
  const { favorites, favoriteIdSet, toggleFavorite, removeFavorite, replaceFavorites } = useFavoriteArticles()

  useEffect(() => {
    const needsSnapshot =
      tab === 'me' ||
      settingsRoute?.name === 'storage' ||
      settingsRoute?.name === 'history' ||
      settingsRoute?.name === 'later' ||
      settingsRoute?.name === 'favorites' ||
      settingsRoute?.name === 'local-search'
    if (!needsSnapshot) return
    refreshCacheSnapshot()
  }, [tab, settingsRoute, refreshCacheSnapshot])

  /**
   * 升级回填：老版本只有 read / ignored 集合、没有归档时间。
   * 首次进历史分组时用「最近阅读」里真实的 readAt 补一次，之后不再重复。
   * 只在真正需要时跑，避免冷启动就去读整张阅读历史表。
   */
  useEffect(() => {
    if (categoryId !== IGNORED_CATEGORY_ID) return
    if (historyStampsBackfilledRef.current) return
    historyStampsBackfilledRef.current = true
    const backfilled = backfillHistoryStamps(
      listReadingHistory()
        .filter((entry) => entry.kind === 'article')
        .map((entry) => ({ id: entry.article.id, readAt: entry.readAt })),
    )
    if (backfilled) setHistoryStamps(backfilled)
  }, [categoryId])

  const regularCategories = useMemo(() => visibleCategories(prefs), [prefs])

  /**
   * 推荐候选池：严格取当前预设启用的全部信源（可见分类并集，综合贡献频道启用列表）。
   * 以内容 key 记忆 Set，避免无关偏好变化（如排版）触发就绪判定与画像重算。
   */
  const categories = useMemo(
    () => withIgnoredCategory(withFavoriteCategory(regularCategories, prefs.favoriteSourceIds)),
    [regularCategories, prefs.favoriteSourceIds],
  )

  /**
   * 首页频道轨：一行容纳 历史 / 全部 / 收藏 / 各分组 / 未分组订阅源。
   * 归入分组的源由分组代表，只有未分组源才作为独立频道出现；
   * 这里给的是完整表（含已隐藏项）：轨道自己过滤隐藏，面板用它做恢复。
   */
  const channels = useMemo(() => feedChannels(prefs), [prefs])

  /**
   * 批量忽略：只登记「未读且未忽略」的 id，一次提交。
   * 已读文章不因滚动被移出信息流——忽略的意思只是「没看、也不打算现在看」。
   * 同时记下归档时间，历史分组据此把新归档的条目排在最前（已登记时间的条目不变）。
   */
  const ignoreArticles = useCallback((ids: readonly string[]) => {
    if (!ids.length) return
    const archived: string[] = []
    setIgnoredIds((prev) => {
      let next: Set<string> | null = null
      for (const id of ids) {
        if (!id || prev.has(id) || readIdsRef.current.has(id)) continue
        if (!next) next = new Set(prev)
        next.add(id)
      }
      return next ?? prev
    })
    // 用同一套判定算出真正新归档的 id（updater 里只改状态，不放副作用）。
    for (const id of ids) {
      if (!id || ignoredIdsRef.current.has(id) || readIdsRef.current.has(id)) continue
      archived.push(id)
    }
    if (!archived.length) return
    const stamped = stampHistoryEntries(archived)
    if (stamped) setHistoryStamps(stamped)
  }, [])

  // 当前分类失效（被隐藏 / 推荐熄灭 / 首次进入不可见）时退回第一个普通分类，绝不自动落到推荐
  useEffect(() => {
    if (!categories.length) return
    if (!categories.some((category) => category.id === categoryId)) {
      setCategoryId(defaultFeedCategoryId(categories))
      setCategoryFilterSourceId(null)
    }
  }, [categories, categoryId])

  // 切换预设后回到新预设的第一个普通分类：推荐池随预设而变，不静默延续推荐 Tab
  const activePresetId = presets.state.activePresetId
  const activePresetFirstCategoryId = useMemo(() => {
    const active = presets.activePreset
    if (!active) return defaultFeedCategoryId(regularCategories)
    return defaultFeedCategoryId(visibleCategories(applySnapshotToPrefs(prefs, active.snapshot)))
  }, [prefs, presets.activePreset, regularCategories])
  const prevPresetIdRef = useRef(activePresetId)
  useLayoutEffect(() => {
    if (prevPresetIdRef.current === activePresetId) return
    prevPresetIdRef.current = activePresetId
    setCategoryId(activePresetFirstCategoryId)
    setCategoryFilterSourceId(null)
  }, [activePresetFirstCategoryId, activePresetId])

  const categorySourceIds = useMemo(
    () => sourceIdsForCategoryWithPrefs(categoryId, prefs, enabledIds),
    [categoryId, prefs, enabledIds],
  )

  /** 桌面（lg+）独立信源筛选条：当前分组下可供筛选的信源 */
  const availableCategorySources = useMemo(
    () =>
      categorySourceIds
        .map((id) => allRegisteredSources(prefs).find((source) => source.id === id))
        .filter((source): source is NonNullable<ReturnType<typeof findSource>> => Boolean(source)),
    [categorySourceIds, prefs],
  )

  // 若切换分类导致已选信源不在新分类中，自动重置回全部
  useEffect(() => {
    if (categoryFilterSourceId && !categorySourceIds.includes(categoryFilterSourceId)) {
      setCategoryFilterSourceId(null)
    }
  }, [categoryFilterSourceId, categorySourceIds])

  /**
   * 只抓当前分类（或单源聚焦）已开启的源。
   * 综合 Tab 的 categorySourceIds 本身就是频道启用列表；
   * 其它分类以分类信源设置为准，不再并入全部综合源。
   */
  const fetchIds = useMemo(() => {
    const ids = new Set(categorySourceIds)
    if (focusSourceId) ids.add(focusSourceId)
    return [...ids]
  }, [categorySourceIds, focusSourceId])

  /** 自动网络作用域与展示成员关系分离：暂停源仍从缓存展示，但不会后台抓取。 */
  const automaticFetchIds = useMemo(
    () => automaticSourceIds(fetchIds, prefs),
    [fetchIds, prefs],
  )

  /**
   * 下拉刷新 / 加载更多 / 进度提示：与当前列表可见范围一致。
   * 选中单个信源时只更新该源；选「全部」时更新分类下全部开启源；聚焦源页只更新该源。
   */
  const listScopeIds = useMemo(() => {
    if (focusSourceId) return [focusSourceId]
    if (categoryFilterSourceId) return [categoryFilterSourceId]
    return categorySourceIds
  }, [focusSourceId, categoryFilterSourceId, categorySourceIds])

  const openSourceFeed = useCallback(
    (sourceId: string, returnTo: SettingsRoute | null = null) => {
      setFocusReturnRoute(returnTo)
      setSettingsRoute(null)
      setFocusSourceId(sourceId)
    },
    [setSettingsRoute],
  )

  const closeSourceFeed = useCallback(() => {
    setFocusSourceId(null)
    if (focusReturnRoute) {
      setSettingsRoute(focusReturnRoute)
      setFocusReturnRoute(null)
    }
  }, [focusReturnRoute, setSettingsRoute])

  const closeReader = useCallback(() => {
    readerEntranceSeq.current += 1
    setReaderShellOnly(false)
    setReading(null)
    clearShareLocation()
    window.requestAnimationFrame(() => {
      recoverAppScrollAfterNavigation()
    })
  }, [])

  const dismissDeepLinkError = useCallback(() => {
    setDeepLinkError(false)
    clearShareLocation()
  }, [])

  const restoreReaderFromSettings = useCallback(() => {
    if (!readerReturnArticle) return
    setSettingsRoute(null)
    // Returning from Settings shows no entrance shell first, so let the reader
    // fade in instead of hard-cutting over the settings page.
    readerShellHandoff.current = false
    setReading(readerReturnArticle)
    setReaderReturnArticle(null)
  }, [readerReturnArticle, setSettingsRoute])

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return

    let disposed = false
    let removeListener: (() => Promise<void>) | undefined

    void CapacitorApp.addListener('backButton', () => {
      if (dismissTopHardwareBackLayer()) {
        return
      }
      if (schemeOnboardingCloserRef.current?.()) {
        return
      }
      if (stopProductTourIfActive()) {
        return
      }
      if (reading && readerOverlayCloserRef.current?.()) {
        return
      }
      if (reading) {
        closeReader()
        return
      }
      if (settingsRoute) {
        if (readerReturnArticle && settingsRoute.name === 'translation') {
          restoreReaderFromSettings()
          return
        }
        setSettingsRoute(settingsBackRoute(settingsRoute))
        return
      }
      if (readerReturnArticle) {
        restoreReaderFromSettings()
        return
      }
      if (focusSourceId) {
        closeSourceFeed()
        return
      }
      if (tab !== 'today') {
        setTab('today')
        return
      }
      // Keep the root Activity, Capacitor bridge and WebView alive when leaving
      // the home screen. Android may reclaim the process later as usual.
      void CapacitorApp.minimizeApp()
    }).then((handle) => {
      if (disposed) {
        void handle.remove()
        return
      }
      removeListener = () => handle.remove()
    })

    return () => {
      disposed = true
      if (removeListener) void removeListener()
    }
  }, [closeReader, closeSourceFeed, focusSourceId, readerReturnArticle, reading, restoreReaderFromSettings, setSettingsRoute, settingsRoute, stopProductTourIfActive, tab])

  const {
    articles: fetchedArticles,
    statuses,
    refreshing,
    refreshProgress,
    loadingMore,
    lastUpdated,
    offline,
    paginationState,
    refresh,
    loadMore,
    updateArticlePreview,
  } = useFeeds(fetchIds, notifyCacheChange, prefs.customSources, activePresetId, automaticFetchIds)

  const prestore = usePrestore({
    prefs,
    enabledIds,
    presetId: presets.state.activePresetId,
    // 首页刷新、加载历史和主动阅读优先，自动预存不与前台关键路径争抢网络/CPU。
    suspend: refreshing || loadingMore || Boolean(reading),
  })
  const updatePrestorePreview = prestore.updateArticlePreview
  const handleBodyCacheChange = useCallback((article?: Article) => {
    if (article) {
      updateArticlePreview(article)
      updatePrestorePreview(article)
      updateWatchArticlePreview(article)
    }
    notifyCacheChange()
  }, [notifyCacheChange, updateArticlePreview, updatePrestorePreview])

  // 预存清单自身携带文章元数据，离线时无需依赖 localStorage 列表缓存。
  // 当前在线/列表缓存版本覆盖同 ID 的旧元数据，随后统一按发布时间排序。
  const availableArticles = useMemo(() => {
    const byId = new Map(prestore.snapshot.articles.map((article) => [article.id, article]))
    fetchedArticles.forEach((article) => {
      const image = article.image || byId.get(article.id)?.image
      byId.set(article.id, image && !article.image ? { ...article, image } : article)
    })
    return sortArticles([...byId.values()])
  }, [fetchedArticles, prestore.snapshot.articles])

  const runRefresh = useCallback(() => refresh(listScopeIds), [refresh, listScopeIds])

  // 进入列表页不自动联网：首次挂载、切换分类、信源集合变化都只读本地缓存，
  // 更新一律由下拉刷新 / 顶栏刷新 / 双击速闻手动触发。

  const categorySourceSet = useMemo(() => new Set(categorySourceIds), [categorySourceIds])
  /**
   * 「历史」归档集合：已读（打开过）与划出屏幕未读的条目并集。
   * 普通分组只留未读；「历史」分组反过来只展示这个并集。
   */
  const historyIds = useMemo(
    () => (ignoredIds.size ? new Set([...ignoredIds, ...readIds]) : readIds),
    [ignoredIds, readIds],
  )
  const viewingHistory = categoryId === IGNORED_CATEGORY_ID
  const articles = useMemo(() => {
    const visible = availableArticles.filter(
      (item) =>
        categorySourceSet.has(item.sourceId) &&
        // 「历史」反向过滤：普通分组只展示未读条目，该分组只展示已读/已忽略的条目。
        viewingHistory ? historyIds.has(item.id) : !historyIds.has(item.id),
    )
    // 历史分组按「归档时间」倒序：新加入的排最前，老文章不必翻到底部才能找回。
    return viewingHistory ? sortHistoryArticles(visible, historyStamps) : visible
  }, [availableArticles, categorySourceSet, historyIds, historyStamps, viewingHistory])

  const availableArticlesRef = useRef(availableArticles)
  availableArticlesRef.current = availableArticles

  /** 单源筛选时保持数组引用稳定：每次渲染现算会让列表翻译等依赖 articles 的 effect 反复中止重启 */
  const displayedArticles = useMemo(() => {
    return categoryFilterSourceId
      ? articles.filter((item) => item.sourceId === categoryFilterSourceId)
      : articles
  }, [articles, categoryFilterSourceId])

  const articlesForCategory = useCallback(
    (id: CategoryId) => {
      const ids = new Set(sourceIdsForCategoryWithPrefs(id, prefs, enabledIds))
      const visible = availableArticles.filter(
        (item) =>
          ids.has(item.sourceId) &&
          (id === IGNORED_CATEGORY_ID ? historyIds.has(item.id) : !historyIds.has(item.id)),
      )
      // 横滑预览与正式列表保持同一套历史排序，滑过去不会先看到另一种顺序再跳。
      return id === IGNORED_CATEGORY_ID ? sortHistoryArticles(visible, historyStamps) : visible
    },
    [availableArticles, prefs, enabledIds, historyIds, historyStamps],
  )

  const handleCategoryChange = useCallback((newId: CategoryId) => {
    setCategoryId(newId)
    setCategoryFilterSourceId(null)
  }, [])

  /**
   * 频道轨的统一入口（点击与横滑共用）：分组 = 该分组全部；订阅源 = 全局单源视图。
   * 一次性批处理设置分组与筛选，不留「先清筛选再设回」的中间态。
   */
  const handleSelectChannel = useCallback((channel: FeedChannel) => {
    const view = channelViewState(channel)
    setCategoryId(view.categoryId)
    setCategoryFilterSourceId(view.sourceId)
  }, [])

  /** 邻页预览：分组走分类取数，订阅源取该源未归档的条目（与正式列表同一套过滤）。 */
  const articlesForChannel = useCallback(
    (channel: FeedChannel) =>
      channel.kind === 'source'
        ? availableArticles.filter(
            (item) => item.sourceId === channel.id && !historyIds.has(item.id),
          )
        : articlesForCategory(channel.id),
    [articlesForCategory, availableArticles, historyIds],
  )

  /** 「我的频道」面板：隐藏 / 恢复一个频道。分组走既有显隐，未分组源只动轨道显示。 */
  const handleToggleChannelHidden = useCallback(
    (channel: FeedChannel) => {
      update((prev) =>
        channel.kind === 'category'
          ? toggleCategoryVisible(prev, channel.id)
          : toggleRailSourceVisible(prev, channel.id),
      )
    },
    [update],
  )

  /** 「我的频道」面板：段内换位。分组沿用分类顺序，未分组源写在轨道顺序里。 */
  const handleReorderChannel = useCallback(
    (kind: FeedChannelKind, fromId: string, toId: string) => {
      update((prev) =>
        kind === 'category'
          ? reorderCategories(prev, fromId, toId)
          : reorderRailSources(prev, fromId, toId),
      )
    },
    [update],
  )

  const handleToggleFavoriteSource = useCallback(
    (sourceId: string) => update((prev) => toggleFavoriteSource(prev, sourceId)),
    [update],
  )

  const handleRemoveCategorySource = useCallback(
    (sourceId: string) => {
      if (categoryId === FAVORITES_CATEGORY_ID) return
      if (categoryId === FOLLOWS_ENABLED_SOURCES) {
        setEnabledIds((prev) => prev.filter((id) => id !== sourceId))
      } else {
        update((prev) => removeCategorySource(prev, categoryId, sourceId))
      }
      setCategoryFilterSourceId((prev) => (prev === sourceId ? null : prev))
    },
    [categoryId, update],
  )

  /**
   * 「移动到分类」同时服务两处入口，语义按当前视图分流：
   * · 桌面信源条 + 当前普通分组：调整当前分组与目标分组的归属，保留其它分组关系；
   * · 手机频道轨上的未分组源、以及「全部 / 历史」这类聚合视图：直接加入目标分组
   *   （加入后由分组代表，会从轨道上消失）。
   */
  const handleMoveSourceToCategory = useCallback(
    (sourceId: string, targetCategoryId: CategoryId) => {
      update((prev) => {
        const fromCurrent =
          categoryId !== FOLLOWS_ENABLED_SOURCES &&
          categoryId !== IGNORED_CATEGORY_ID &&
          categorySourceIdsFor(categoryId, prev).includes(sourceId)
        return fromCurrent
          ? moveSourceBetweenCategories(prev, sourceId, categoryId, targetCategoryId)
          : addSourcesToCategory(prev, [sourceId], targetCategoryId)
      })
      setCategoryFilterSourceId((prev) => (prev === sourceId ? null : prev))
    },
    [categoryId, update],
  )

  const handleRemoveCategory = useCallback(
    (id: CategoryId) => update((prev) => toggleCategoryVisible(prev, id)),
    [update],
  )

  /**
   * 频道的「向前 / 向后移动」只在**自建分组段**内换位：
   * 历史 / 全部 / 收藏 钉在段首（与「我的频道」面板的拖动口径一致），
   * 因此不能沿用按分类注册顺序移动的旧逻辑。
   */
  const handleMoveCategory = useCallback(
    (id: CategoryId, direction: -1 | 1) =>
      update((prev) => {
        const movable = feedChannels(prev).filter(
          (channel) => channel.kind === 'category' && !channel.fixed && !channel.hidden,
        )
        const index = movable.findIndex((channel) => channel.id === id)
        const target = movable[index + direction]
        return target ? reorderCategories(prev, id, target.id) : prev
      }),
    [update],
  )

  const handleRenameCategory = useCallback(
    (id: CategoryId, name: string) => {
      update((prev) => renameCategory(prev, id, name))
    },
    [update],
  )

  const handleRenameSource = useCallback(
    (id: string, name: string) => update((prev) => renameSource(prev, id, name)),
    [update],
  )

  const laterIds = useMemo(() => new Set(later.map((item) => item.id)), [later])
  const initialBodyPinsReconciledRef = useRef(false)

  useEffect(() => saveEnabledSources(enabledIds), [enabledIds])
  useEffect(() => saveIdSet('read', readIds), [readIds])
  useEffect(() => saveIdSet('ignored', ignoredIds), [ignoredIds])

  useEffect(() => {
    laterRef.current = later
    if (!startupReady) return
    const controller = new AbortController()
    // Reconciliation parses every cached body. Preserve offline pin repair and
    // prefetch, but let the initial usable surface display before this scan.
    const maintainBodies = () => {
      if (controller.signal.aborted || laterRef.current !== later) return
      const pinnedIds = new Set(later.map((item) => item.id))
      syncBodyPins(pinnedIds)
      initialBodyPinsReconciledRef.current = true

      later.forEach((article) => {
        if (article.contentType === 'video' || hasCachedBody(article.id)) return
        if (findSource(article.sourceId, prefs.customSources)?.paused) return
        prefetchBody({
          article,
          signal: controller.signal,
          shouldPin: () => laterRef.current.some((item) => item.id === article.id),
          onCacheChange: handleBodyCacheChange,
          extraSources: prefs.customSources,
        })
      })
      notifyCacheChange()
    }
    // Only the startup scan waits for idle. Later saves keep their existing
    // post-commit prefetch timing, with cached bodies already pinned by the action.
    let cancelMaintenance: (() => void) | undefined
    if (initialBodyPinsReconciledRef.current) maintainBodies()
    else cancelMaintenance = scheduleIdleWork(maintainBodies)
    return () => {
      cancelMaintenance?.()
      controller.abort()
    }
  }, [later, laterRef, notifyCacheChange, handleBodyCacheChange, prefs.customSources, startupReady])

  const customSourcesRef = useRef(prefs.customSources)
  customSourcesRef.current = prefs.customSources

  const openArticle = useCallback((article: Article) => {
    // React can show the reader on this tap without first parsing watch state
    // and serializing up to 500 reading-history entries on the JS main thread.
    setReaderReturnArticle(null)
    const fromFeed = readingRef.current === null
    const sequence = ++readerEntranceSeq.current
    // The full ReaderScreen initializes media, translation and article hooks.
    // Render the inexpensive title shell in the first click commit; mount those
    // heavy hooks only after the browser has painted that immediate feedback.
    readerShellHandoff.current = fromFeed
    setReaderShellOnly(fromFeed)
    setReading(article)
    if (fromFeed) {
      window.requestAnimationFrame(() => {
        window.setTimeout(() => {
          if (readerEntranceSeq.current === sequence) setReaderShellOnly(false)
        }, 0)
      })
    }
    // Marking an item as read changes every feed row's props and invalidates
    // recommendation readiness. On Android 9 this used to share the same React
    // commit as navigation through a 150+ item feed, delaying the reader shell.
    // Keep history/read indicators accurate, but update them only after the
    // requested reader surface has had a chance to paint.
    const historyOrigin = findSource(article.sourceId, customSourcesRef.current)?.kind === 'web-catalog' ? 'cms' : 'feed'
    scheduleAfterPaint(() => {
      setReadIds((prev) => prev.has(article.id) ? prev : new Set(prev).add(article.id))
      markWatchArticleRead(article)
      setReadingHistory(recordArticleRead(article, historyOrigin))
      // 历史分组按归档时间倒序：首次读过时记下时间，再次阅读不刷新，列表不会跳动。
      const stamped = stampHistoryEntries([article.id])
      if (stamped) setHistoryStamps(stamped)
    })
  }, [])

  /**
   * App 唤起深链：Android 的 https App Links 与 `newsnook://` 自定义 scheme
   * 都经 Capacitor 的 launchUrl（冷启动）/ appUrlOpen（运行中）送进来，
   * 与 Web 冷启动共用同一套 token 解码，直接进阅读器。
   * 同时支持被注册为系统浏览器后，外部应用唤起通用 http/https 链接直接进入内置浏览器。
   * 防抖：短时间（1500ms 内）相同的 URL 不重复响应，避免冷启动时 launchUrl 与 appUrlOpen 双重触发。
   */
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return

    let disposed = false
    let removeListener: (() => Promise<void>) | undefined
    let lastHandledUrl = ''
    let lastHandledAt = 0

    const openFromUrl = (url: string) => {
      const trimmed = url?.trim()
      if (!trimmed) return
      const now = Date.now()
      if (trimmed === lastHandledUrl && now - lastHandledAt < 1500) return
      lastHandledUrl = trimmed
      lastHandledAt = now

      // The test notification is an inbox shortcut, not an artificial article.
      if (trimmed === 'newsnook://watch/inbox') {
        muteWatchBannersForNotificationOpen()
        setTab('me')
        setSettingsRoute({ name: 'source-watch' })
        // When the watch screen is already mounted on its Settings tab, navigate
        // within that screen instead of merely redisplaying the current route.
        window.dispatchEvent(new Event('newsnook:source-watch-open-inbox'))
        return
      }

      // Local source-watch notification opens the exact article without switching presets.
      if (trimmed.startsWith('newsnook://watch?')) {
        muteWatchBannersForNotificationOpen()
        const params = new URLSearchParams(trimmed.slice('newsnook://watch?'.length))
        const sourceId = params.get('source') || ''
        const url = params.get('url') || ''
        const title = params.get('title') || ''
        if (sourceId && title && /^https?:\/\//i.test(url)) {
          const source = findSource(sourceId, customSourcesRef.current)
          const article: Article = { id: sourceId + ':' + url, sourceId, sourceName: source?.name || sourceId,
            sourceLabel: source?.label || sourceId, sourceGroup: source?.group || 'custom',
            title, summary: '', originUrl: url, publishedAt: Date.now(), hasRealDate: false }
          openArticle(article)
          // The notification may have opened a cold app before native pending
          // events were hydrated into the WebView inbox. Reconcile, then mark read.
          void importNativeWatchEvents([...SOURCES, ...(customSourcesRef.current ?? [])])
            .then(() => { markWatchArticleRead(article) }).catch(() => {})
        }
        return
      }

      // 1. 同步通知点开后落到「WebDAV 同步」，不是分享深链
      if (trimmed.toLowerCase().startsWith('newsnook://sync/')) {
        openAccountSync()
        return
      }

      // 2. 站内文章分享短链（news.aizeek.com/a/<token> 或 newsnook://a/<token>）
      const token = shareTokenFromAppUrl(trimmed)
      if (token) {
        const payload = decodeShareToken(token)
        if (!payload) {
          log.app.warn('app deep link rejected: token corrupted or truncated')
          setDeepLinkError(true)
          return
        }
        log.app.info('app deep link opened', payload.sourceId)
        openArticle(articleFromSharePayload(payload, customSourcesRef.current))
        return
      }

      // 3. 作为 Android 系统浏览器唤起的外部通用网页链接
      if (/^https?:\/\//i.test(trimmed)) {
        log.app.info('external web url opened in browser workspace', trimmed)
        openBrowserWithUrl(trimmed)
        return
      }
    }

    void CapacitorApp.getLaunchUrl()
      .then((launch) => {
        if (!disposed && launch?.url) openFromUrl(launch.url)
      })
      .catch(() => {})
      .finally(() => { if (!disposed) setLaunchUrlReady(true) })

    void CapacitorApp.addListener('appUrlOpen', (event) => {
      if (!disposed) openFromUrl(event.url)
    }).then((handle) => {
      if (disposed) {
        void handle.remove()
        return
      }
      removeListener = () => handle.remove()
    })

    return () => {
      disposed = true
      if (removeListener) void removeListener()
    }
  }, [openAccountSync, openArticle, setSettingsRoute])

  /**
   * 「在 App 中打开」引导条：网页版打开分享深链、且是 Android 浏览器时才给。
   * 链接由 lib/appDeepLink 按浏览器选 intent:// 或 newsnook://，
   * 未安装 App 时点击无事发生，网页阅读不受影响。
   */
  const [openInAppDismissed, setOpenInAppDismissed] = useState(false)
  const openInAppUrl = useMemo(() => {
    if (!sharedEntry?.payload) return null
    if (Capacitor.isNativePlatform()) return null
    if (typeof navigator === 'undefined' || !isAndroidBrowser(navigator.userAgent)) return null
    return preferredOpenInAppUrl(sharedEntry.token, navigator.userAgent)
  }, [sharedEntry])
  const showOpenInAppBanner = Boolean(
    openInAppUrl &&
      !openInAppDismissed &&
      reading &&
      sharedEntry?.payload &&
      reading.originUrl === sharedEntry.payload.originUrl,
  )
  const showSchemeOnboarding = shouldShowSchemeOnboarding({
    seen: schemeOnboardingSeen,
    tab,
    reading: Boolean(reading),
    settingsOpen: Boolean(settingsRoute),
    sourceFocused: Boolean(focusSourceId),
    deepLinkError,
  })
  // A first-use style choice is already usable. A returning feed must first
  // restore its local offline snapshot; network refresh never blocks readiness.
  // Covered lazy pages do not delay the selected browser, reader or onboarding.
  const mainSurfaceVisible = !showSchemeOnboarding && !reading && !browserOpen
  useStartupBlocker(
    mainSurfaceVisible && !settingsRoute && tab === 'today' && !prestore.restored,
  )
  const toggleSource = useCallback((id: string) => {
    setEnabledIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }, [])

  const focusSource = focusSourceId ? findSource(focusSourceId, prefs.customSources) : undefined
  const focusArticles = useMemo(
    () =>
      focusSource
        ? availableArticles.filter((item) => item.sourceId === focusSource.id)
        : [],
    [availableArticles, focusSource],
  )

  const activeCategory = categories.find((item) => item.id === categoryId)

  const cmsSources = useMemo(
    () => (prefs.customSources ?? []).filter((s) => s.kind === 'web-catalog'),
    [prefs.customSources],
  )

  const cachedHistory = useMemo(
    () => readingHistory.filter((entry): entry is Extract<ReadingHistoryEntry, { kind: 'article' }> => entry.kind === 'article').map((entry) => entry.article),
    [readingHistory],
  )

  const openHistoryEntry = useCallback((entry: ReadingHistoryEntry) => {
    if (entry.kind !== 'article') return
    openArticle(entry.article)
  }, [openArticle])

  // 「我的」各入口的小字只放真实计数：解释性文案（怎么导入、支持什么格式）不进列表行，
  // 否则每行都在说明功能，标题栏规范里也没有第二行位置。
  const customSourcesSummary = useMemo(() => {
    const count = prefs.customSources?.length ?? 0
    return count ? `${count} 个自建订阅源` : '未添加订阅源'
  }, [prefs.customSources])

  // 缓存模块显式刷新快照，避免返回设置页后显示旧统计。
  const storageSummary = useMemo(() => {
    if (tab !== 'me') return ''
    const bytes = cacheSnapshot.bodies.bytes + cacheSnapshot.lists.bytes + prestore.snapshot.stats.bytes
    const size =
      bytes === 0
        ? '0 KB'
        : bytes < 1024 * 1024
        ? `${Math.max(1, Math.round(bytes / 1024))} KB`
        : `${(bytes / 1024 / 1024).toFixed(1)} MB`
    return `${prestore.snapshot.stats.articleCount} 篇预存 · ${cacheSnapshot.bodies.count} 篇阅读缓存 · 占用 ${size}`
  }, [cacheSnapshot, prestore.snapshot.stats.articleCount, prestore.snapshot.stats.bytes, tab])

  const typographySummary = useMemo(() => {
    const family = FONT_FAMILY_OPTIONS.find((item) => item.id === prefs.typography.fontFamily)
    const scale = FONT_SCALE_OPTIONS.find((item) => item.value === prefs.typography.fontScale)
    const indent = prefs.typography.firstLineIndent ? ' · 首行缩进' : ''
    return `${family?.label ?? '黑体'} · 字号${scale?.label ?? '自定义'} · 行高 ${prefs.typography.lineHeight}${indent}`
  }, [prefs.typography])

  const appearanceSummary = useMemo(() => {
    const mode = THEME_MODES.find((item) => item.id === prefs.theme)
    const scheme = THEME_SCHEMES.find((item) => item.id === prefs.scheme)
    const current = resolvedTheme === 'dark' ? '夜读深色' : '昼读浅色'
    const themeSummary =
      prefs.theme === 'system'
        ? `跟随系统 · 当前${current}`
        : `${mode?.label ?? '夜读'} · ${mode?.caption ?? ''}`
    const layoutSummary = prefs.homeFeedLayout === 'cards' ? '双栏卡片' : '经典列表'
    return `${scheme?.label ?? '墨问'} · ${themeSummary} · ${layoutSummary}`
  }, [prefs.homeFeedLayout, prefs.scheme, prefs.theme, resolvedTheme])

  const translationSummary = useMemo(
    () =>
      `${translationProviderLabel(prefs.translation.provider)} · ${translationDisplayModeLabel(prefs.translation.displayMode)} · ${translationLanguageLabel(prefs.translation.sourceLanguage)} → ${translationLanguageLabel(prefs.translation.targetLanguage)}`,
    [prefs.translation],
  )

  const aiSummary = useMemo(() => {
    const { providers, translation, speedRead } = prefs.translation.ai
    const translationModel = translation.model.trim() || '未选模型'
    const speedReadModel = speedRead.model.trim() || '未选模型'
    const ttsCount = providers.filter((provider) => provider.capabilities.tts).length
    return `${providers.length} 个提供商 · 翻译 ${translationModel} · 速读 ${speedReadModel} · TTS ${ttsCount}`
  }, [prefs.translation.ai])

  const readAloudSummary = useMemo(
    () =>
      `${readAloudEngineLabel(prefs.readAloud.engine)} · ${prefs.readAloud.rate.toFixed(2)}× · ${
        prefs.readAloud.autoContinue ? '连续朗读' : '单段'
      }`,
    [prefs.readAloud],
  )

  const proxySummary = useMemo(() => {
    const mode = proxyModeLabel(prefs.proxy.mode)
    if (prefs.proxy.mode === 'off') return '未启用'
    return `${mode} · ${prefs.proxy.proxyUrl ? '已配置' : '未填写地址'}`
  }, [prefs.proxy])

  const renderSettings = () => {
    if (!settingsRoute) return null

    if (settingsRoute.name === 'typography') {
      return (
        <TypographyScreen
          prefs={prefs}
          onChange={(patch: Partial<TypographyPrefs>) =>
            update((prev) => updateTypography(prev, patch))
          }
          onReset={() => update(resetTypography)}
          onBack={() => setSettingsRoute(null)}
        />
      )
    }

    if (settingsRoute.name === 'appearance') {
      return (
        <AppearanceScreen
          theme={prefs.theme}
          resolved={resolvedTheme}
          scheme={prefs.scheme}
          customScheme={prefs.customScheme}
          homeFeedLayout={prefs.homeFeedLayout}
          onChange={(theme) => update((prev) => setThemeMode(prev, theme))}
          onSchemeChange={(scheme) => update((prev) => selectThemeScheme(prev, scheme))}
          onEditCustomScheme={() => setSettingsRoute({ name: 'custom-scheme' })}
          onHomeFeedLayoutChange={(layout) => update((prev) => setHomeFeedLayout(prev, layout))}
          onBack={() => setSettingsRoute(null)}
        />
      )
    }

    if (settingsRoute.name === 'custom-scheme') {
      return (
        <CustomSchemeScreen
          customScheme={prefs.customScheme ?? schemeSeedColors('ink')}
          resolved={resolvedTheme}
          onChange={(mode, colors) => update((prev) => setCustomSchemeColors(prev, mode, colors))}
          onBack={() => setSettingsRoute({ name: 'appearance' })}
        />
      )
    }

    if (settingsRoute.name === 'storage') {
      return (
        <StorageScreen
          laterCount={later.length}
          usage={{ bodies: cacheSnapshot.bodies, lists: cacheSnapshot.lists }}
          prestore={{
            enabled: prefs.prestore.enabled,
            perSourceLimit: prefs.prestore.perSourceLimit,
            sourceCount: prestore.sourceCount,
            presetName: presets.activePreset?.name ?? '当前预设',
            stats: prestore.snapshot.stats,
            syncing: prestore.syncing,
            progress: prestore.progress,
            error: prestore.error,
            onEnabledChange: (enabled) =>
              update((prev) => setPrestoreEnabled(prev, enabled)),
            onPerSourceLimitChange: (limit) =>
              update((prev) => setPrestorePerSourceLimit(prev, limit)),
            onSync: prestore.syncNow,
            onClear: prestore.clear,
          }}
          onCacheChange={notifyCacheChange}
          onBack={() => setSettingsRoute(null)}
        />
      )
    }

    if (settingsRoute.name === 'translation') {
      return (
        <TranslationScreen
          prefs={prefs.translation}
          onChange={(translation) => update((prev) => ({ ...prev, translation }))}
          onBack={() => {
            if (readerReturnArticle) {
              restoreReaderFromSettings()
            } else {
              setSettingsRoute(null)
            }
          }}
          onOpenAiSettings={() => setSettingsRoute({ name: 'ai', returnTo: 'translation' })}
        />
      )
    }

    if (settingsRoute.name === 'read-aloud') {
      return (
        <ReadAloudScreen
          prefs={prefs.readAloud}
          ai={prefs.translation.ai}
          onChange={(readAloud) => update((prev) => ({ ...prev, readAloud }))}
          onBack={() => setSettingsRoute(null)}
          onOpenAiSettings={() => setSettingsRoute({ name: 'ai', returnTo: 'read-aloud' })}
        />
      )
    }

    if (settingsRoute.name === 'ai') {
      return (
        <AiSettingsScreen
          prefs={prefs.translation}
          onChange={(translation) => update((prev) => ({ ...prev, translation }))}
          onBack={() => setSettingsRoute(settingsBackRoute(settingsRoute))}
        />
      )
    }

    if (settingsRoute.name === 'proxy') {
      return (
        <ProxyScreen
          prefs={prefs.proxy}
          wifiOnlyAutoLoadMedia={Boolean(prefs.wifiOnlyAutoLoadMedia)}
          onChange={(proxy) => update((prev) => ({ ...prev, proxy }))}
          onWifiOnlyAutoLoadMediaChange={(enabled) =>
            update((prev) => setWifiOnlyAutoLoadMedia(prev, enabled))
          }
          onBack={() => setSettingsRoute(null)}
        />
      )
    }

    if (settingsRoute.name === 'source-watch') {
      return <SourceWatchScreen
        sources={allRegisteredSources(prefs)}
        homeFeedLayout={prefs.homeFeedLayout}
        readIds={readIds}
        savedIds={laterIds}
        prestoredIds={prestore.articleIds}
        translationPrefs={prefs.translation}
        showWatchTab={prefs.showWatchTab === true}
        onShowWatchTabChange={(enabled) => update((prev) => setShowWatchTab(prev, enabled))}
        onBack={() => setSettingsRoute(null)}
        onOpenArticle={(article) => { setSettingsRoute(null); openArticle(article) }}
      />
    }

    if (settingsRoute.name === 'presets') {
      return (
        <PresetListScreen
          state={presets.state}
          builtins={presets.builtins}
          onApply={(id) => {
            presets.applyPreset(id)
            setSettingsRoute(null)
            setTab('today')
          }}
          onEditPreset={(id) => {
            if (presets.state.activePresetId !== id) {
              presets.applyPreset(id)
            }
            setSettingsRoute({ name: 'categories', returnTo: 'presets' })
          }}
          onEditLayout={() => setSettingsRoute({ name: 'categories', returnTo: 'presets' })}
          onSaveAs={(name) => presets.saveAs(name)}
          onCreateBlank={(name) => presets.createBlank(name)}
          onRestoreFactory={(id) => presets.restoreFactory(id)}
          onRename={(id, name) => presets.rename(id, name)}
          onDelete={(id) => presets.remove(id)}
          onBack={() => setSettingsRoute(null)}
        />
      )
    }

    if (settingsRoute.name === 'custom-sources') {
      return (
        <CustomSourcesScreen
          prefs={prefs}
          onAddCustomSource={(source, targetCatId) =>
            update((prev) => addCustomSource(prev, source, targetCatId).nextPrefs)
          }
          onUpdateCustomSource={(sourceId, patch) =>
            update((prev) => updateCustomSource(prev, sourceId, patch))
          }
          onDeleteCustomSource={(sourceId) => {
            update((prev) => deleteCustomSource(prev, sourceId))
            setEnabledIds((prev) => prev.filter((id) => id !== sourceId))
            presets.removeSourceReferences(sourceId)
          }}
          onDeleteCustomSources={(sourceIds) => {
            update((prev) => deleteCustomSources(prev, sourceIds))
            const deleted = new Set(sourceIds)
            setEnabledIds((prev) => prev.filter((id) => !deleted.has(id)))
            presets.removeSourceReferences(sourceIds)
          }}
          onMoveCustomSourcesToCategory={(sourceIds, categoryId) =>
            update((prev) => moveSourcesToCategory(prev, sourceIds, categoryId))
          }
          onAddCustomSourcesToCategory={(sourceIds, categoryId) =>
            update((prev) => addSourcesToCategory(prev, sourceIds, categoryId))
          }
          onSetCustomSourcesPaused={(sourceIds, paused) =>
            update((prev) => setCustomSourcesPaused(prev, sourceIds, paused))
          }
          onBatchImport={(sources, categories) =>
            update((prev) => batchImportSourcesAndCategories(prev, sources, categories))
          }
          onBack={() => setSettingsRoute(null)}
        />
      )
    }

    if (settingsRoute.name === 'channels') {
      return (
        <ChannelsScreen
          allSources={allRegisteredSources(prefs)}
          enabledIds={enabledIds}
          statuses={statuses}
          onToggle={toggleSource}
          onInspect={(id) => openSourceFeed(id, settingsRoute)}
          onBack={() => setSettingsRoute(settingsBackRoute(settingsRoute))}
        />
      )
    }

    if (settingsRoute.name === 'category-sources') {
      return (
        <CategorySourcesScreen
          categoryId={settingsRoute.categoryId}
          prefs={prefs}
          onToggleSource={(id, sourceId) =>
            update((prev) => toggleCategorySource(prev, id, sourceId))
          }
          onReset={(id) => update((prev) => resetCategorySources(prev, id))}
          onBack={() => setSettingsRoute(settingsBackRoute(settingsRoute))}
        />
      )
    }

    if (settingsRoute.name === 'category-edit') {
      return (
        <CategoryEditScreen
          categoryId={settingsRoute.categoryId}
          prefs={prefs}
          onSave={(draft) => {
            if (settingsRoute.categoryId) {
              update((prev) =>
                updateCustomCategory(prev, settingsRoute.categoryId!, draft),
              )
            } else {
              update((prev) => addCustomCategory(prev, draft).nextPrefs)
            }
            setSettingsRoute(settingsBackRoute(settingsRoute))
          }}
          onDelete={(id) => {
            update((prev) => deleteCustomCategory(prev, id))
            setSettingsRoute(settingsBackRoute(settingsRoute))
          }}
          onBack={() => setSettingsRoute(settingsBackRoute(settingsRoute))}
        />
      )
    }

    if (settingsRoute.name === 'later') {
      return (
        <LaterScreen
          later={later}
          onOpen={openArticle}
          onRemoveLater={removeLater}
          onBack={() => setSettingsRoute(null)}
        />
      )
    }

    if (settingsRoute.name === 'favorites') {
      return (
        <FavoritesScreen
          favorites={favorites}
          onOpen={(entry) => openArticle(entry.article)}
          onRemove={removeFavorite}
          onRestore={(entries) => replaceFavorites(restoreFavorites(entries))}
          onClear={() => replaceFavorites(clearFavorites())}
          onBack={() => setSettingsRoute(null)}
        />
      )
    }

    if (settingsRoute.name === 'history') {
      return (
        <HistoryScreen
          history={readingHistory}
          onOpen={openHistoryEntry}
          onRemove={(key) => setReadingHistory(removeReadingHistory(key))}
          onRestore={(entries) => setReadingHistory(restoreReadingHistories(entries))}
          onClear={() => setReadingHistory(clearReadingHistory())}
          onBack={() => setSettingsRoute(null)}
        />
      )
    }

    if (settingsRoute.name === 'local-search') {
      return (
        <LocalSearchScreen
          feedArticles={availableArticles}
          later={later}
          history={cachedHistory}
          readIds={readIds}
          laterIds={laterIds}
          onOpen={(article) => {
            setSettingsRoute(null)
            openArticle(article)
          }}
          onBack={() => setSettingsRoute(null)}
        />
      )
    }

    if (settingsRoute.name === 'webdav-sync') {
      return <WebDavSyncScreen onBack={() => setSettingsRoute(null)} />
    }

    if (settingsRoute.name === 'wiki') {
      return <WikiSettingsScreen onBack={() => setSettingsRoute(null)} />
    }

    if (settingsRoute.name === 'about') {
      return (
        <AboutScreen
          onBack={() => setSettingsRoute(null)}
          resolvedTheme={resolvedTheme}
          updateSupported={appUpdate.supported}
          updateCaption={appUpdate.manualCaption}
          hasUpdate={appUpdate.hasUpdate}
          availableVersion={appUpdate.availableVersion}
          onCheckUpdate={() => void appUpdate.promptManualCheck()}
          onOpenChangelog={() => setSettingsRoute({ name: 'changelog' })}
          onOpenLicenses={() => setSettingsRoute({ name: 'licenses' })}
          onReplayTour={replayProductTour}
          channel={appUpdate.track}
          localCommit={appUpdate.localCommit}
          onSelectChannel={appUpdate.onSelectTrack}
        />
      )
    }

    if (settingsRoute.name === 'changelog') {
      return <ChangelogScreen onBack={() => setSettingsRoute({ name: 'about' })} />
    }

    if (settingsRoute.name === 'licenses') {
      return <OpenSourceScreen onBack={() => setSettingsRoute({ name: 'about' })} />
    }

    return (
      <CategorySettingsScreen
        prefs={prefs}
        enabledCount={enabledIds.length}
        restoreFactory={false}
        onReorder={(order) => update((prev) => setCategoryOrder(prev, order))}
        onToggleVisible={(id) => update((prev) => toggleCategoryVisible(prev, id))}
        onEditSources={(id) => setSettingsRoute({ name: 'category-sources', categoryId: id, returnTo: 'me' })}
        onEditCategory={(id) => setSettingsRoute({ name: 'category-edit', categoryId: id, returnTo: 'me' })}
        onNewCategory={() => setSettingsRoute({ name: 'category-edit', returnTo: 'me' })}
        onOpenChannels={() => setSettingsRoute({ name: 'channels', returnTo: 'me' })}
        onResetLayout={(opts) => {
          if (presets.activePreset?.builtin) {
            presets.restoreFactory()
            return
          }
          update((prev) => resetCategoryLayout(prev, opts))
        }}
        onBack={() => setSettingsRoute(settingsBackRoute(settingsRoute))}
      />
    )
  }

  const renderTab = () => {
    if (focusSource) {
      return (
        <FeedScreen
          title={focusSource.name}
          caption={focusSource.url.replace(/^https?:\/\//, '').slice(0, 38)}
          articles={focusArticles}
          statuses={statuses.filter((status) => status.sourceId === focusSource.id)}
          refreshing={refreshing}
          refreshProgress={refreshProgress}
          loadingMore={loadingMore}
          paginationState={paginationState([focusSource.id])}
          lastUpdated={lastUpdated}
          readIds={readIds}
          laterIds={laterIds}
          prestoredIds={prestore.articleIds}
          homeFeedLayout={prefs.homeFeedLayout}
          offline={offline}
          translationPrefs={prefs.translation}
          customSources={prefs.customSources}
          onRefresh={runRefresh}
          onLoadMore={() => void loadMore([focusSource.id])}
          onOpen={openArticle}
          onBack={closeSourceFeed}
          catalogSource={focusSource.kind === 'web-catalog' ? focusSource : undefined}
        />
      )
    }

    if (tab === 'me') {
      // 「关注动态」行的小字只放真实状态：关注了几个源、还有几篇没看。
      // 计数与底栏徽标同源（loadWatchState + useWatchUnreadCount），不在两处各算一套。
      const watchState = loadWatchState()
      const watchFollowed = watchState.rules.filter((rule) => rule.enabled).length
      const watchSummary = watchFollowed
        ? `${watchFollowed} 个信源${watchUnreadCount ? ` · ${watchUnreadCount} 篇未读` : ''}`
        : '未关注信源'
      return (
        <MeScreen
          favoriteCount={favorites.length}
          later={later}
          historyCount={readingHistory.length}
          readCount={readIds.size}
          customSourcesSummary={customSourcesSummary}
          categoriesSummary={`${regularCategories.length} 个启用分类`}
          typographySummary={typographySummary}
          appearanceSummary={appearanceSummary}
          translationSummary={translationSummary}
          readAloudSummary={readAloudSummary}
          aiSummary={aiSummary}
          proxySummary={proxySummary}
          storageSummary={storageSummary}
          accountSummary={isWebDavSupported() ? 'WebDAV 同步' : '同步（仅 Android）'}
          hasUpdate={appUpdate.hasUpdate}
          availableVersion={appUpdate.availableVersion}
          onBackToReading={readerReturnArticle ? restoreReaderFromSettings : undefined}
          onOpenFavorites={() => setSettingsRoute({ name: 'favorites' })}
          onOpenLater={() => setSettingsRoute({ name: 'later' })}
          onOpenHistory={() => setSettingsRoute({ name: 'history' })}
          onOpenLocalSearch={() => setSettingsRoute({ name: 'local-search' })}
          watchSummary={watchSummary}
          onOpenSourceWatch={() => setSettingsRoute({ name: 'source-watch' })}
          onOpenCustomSources={() => setSettingsRoute({ name: 'custom-sources' })}
          onOpenCategories={() => setSettingsRoute({ name: 'categories', returnTo: 'me' })}
          onOpenTypographySettings={() => setSettingsRoute({ name: 'typography' })}
          onOpenAppearanceSettings={() => setSettingsRoute({ name: 'appearance' })}
          onOpenTranslationSettings={() => setSettingsRoute({ name: 'translation' })}
          onOpenWikiSettings={() => setSettingsRoute({ name: 'wiki' })}
          onOpenReadAloudSettings={() => setSettingsRoute({ name: 'read-aloud' })}
          onOpenAiSettings={() => setSettingsRoute({ name: 'ai' })}
          onOpenProxySettings={() => setSettingsRoute({ name: 'proxy' })}
          onOpenStorageSettings={() => setSettingsRoute({ name: 'storage' })}
          onOpenAccountSync={() => setSettingsRoute({ name: 'webdav-sync' })}
          onOpenAbout={() => setSettingsRoute({ name: 'about' })}
        />
      )
    }

    if (tab === 'watch') {
      return (
        <SourceWatchScreen
          sources={allRegisteredSources(prefs)}
          homeFeedLayout={prefs.homeFeedLayout}
          readIds={readIds}
          savedIds={laterIds}
          prestoredIds={prestore.articleIds}
          translationPrefs={prefs.translation}
          showWatchTab={prefs.showWatchTab === true}
          onShowWatchTabChange={(enabled) => update((prev) => setShowWatchTab(prev, enabled))}
          onBack={() => setTab('today')}
          onOpenArticle={(article) => {
            setTab('today')
            openArticle(article)
          }}
        />
      )
    }

    if (tab === 'sites') {
      const allFrameworkSites = cmsSources.map((s) => ({
        source: s,
        hint: s.frameworkHint!,
      }))
      return (
        <SiteScreen
          key="cms-site-workspace"
          sites={allFrameworkSites}
          readIds={readIds}
          onOpen={openArticle}
          onManageSites={() => {
            setTab('me')
            setSettingsRoute({ name: 'custom-sources' })
          }}
          onBack={() => {
            setTab('today')
          }}
        />
      )
    }

    const activeFilterSource = categoryFilterSourceId
      ? findSource(categoryFilterSourceId, prefs.customSources)
      : null

    return (
      <FeedScreen
        key={`preset:${activePresetId}`}
        title="有所闻X"
        caption={
          activeFilterSource
            ? `${chineseDate()} · ${activeCategory?.label ?? ''} · ${activeFilterSource.name}`
            : `${chineseDate()} · ${activeCategory?.label ?? ''} · ${categorySourceIds.length} 源`
        }
        articles={displayedArticles}
        statuses={statuses.filter((status) => listScopeIds.includes(status.sourceId))}
        refreshing={refreshing}
        refreshProgress={refreshProgress}
        loadingMore={loadingMore}
        paginationState={paginationState(listScopeIds)}
        lastUpdated={lastUpdated}
        readIds={readIds}
        laterIds={laterIds}
        prestoredIds={prestore.articleIds}
        homeFeedLayout={prefs.homeFeedLayout}
        offline={offline}
        categories={categories}
        categoryId={categoryId}
        onCategoryChange={handleCategoryChange}
        ignoredIds={ignoredIds}
        onIgnoreArticles={ignoreArticles}
        historyStamps={historyStamps}
        channels={channels}
        onToggleChannelHidden={handleToggleChannelHidden}
        onReorderChannel={handleReorderChannel}
        selectedSourceId={categoryFilterSourceId}
        onSelectChannel={handleSelectChannel}
        onSelectSource={setCategoryFilterSourceId}
        favoriteSourceIds={prefs.favoriteSourceIds}
        onToggleFavoriteSource={handleToggleFavoriteSource}
        onRenameSource={handleRenameSource}
        availableSources={availableCategorySources}
        onRemoveSource={
          categoryId === FAVORITES_CATEGORY_ID || categoryId === IGNORED_CATEGORY_ID
            ? undefined
            : handleRemoveCategorySource
        }
        moveTargetCategories={regularCategories.filter(
          (category) => !isAggregateCategoryId(category.id),
        )}
        onMoveSourceToCategory={handleMoveSourceToCategory}
        onRemoveCategory={handleRemoveCategory}
        onRenameCategory={handleRenameCategory}
        onMoveCategory={handleMoveCategory}
        articlesForCategory={articlesForCategory}
        articlesForChannel={articlesForChannel}
        translationPrefs={prefs.translation}
        customSources={prefs.customSources}
        onRefresh={runRefresh}
        onLoadMore={() => void loadMore(listScopeIds)}
        onOpen={openArticle}
        onOpenLocalSearch={() => setSettingsRoute({ name: 'local-search' })}
        pullRefreshSeq={todayPullRefreshSeq}
        catalogSource={activeFilterSource?.kind === 'web-catalog' ? activeFilterSource : undefined}
      />
    )
  }

  return (
    <AppShell>
      <BrowserLauncher onVisibilityChange={setBrowserOpen} />
      <div className="flex h-full w-full flex-row overflow-hidden">
        <DesktopSidebar
          categories={categories}
          activeCategoryId={categoryId}
          onCategoryChange={(newId) => {
            setCategoryId(newId)
            setCategoryFilterSourceId(null)
            setTab('today')
            setSettingsRoute(null)
            setFocusSourceId(null)
          }}
          activeTab={tab}
          settingsRouteName={settingsRoute ? settingsRoute.name : null}
          laterCount={later.length}
          favoriteCount={favorites.length}
          historyCount={readingHistory.length}
          theme={prefs.theme}
          resolvedTheme={resolvedTheme}
          hasUpdate={appUpdate.hasUpdate}
          showWatchTab={showWatchTab}
          watchUnreadCount={watchUnreadCount}
          onToggleTheme={() => {
            update((prev) => setThemeMode(prev, resolvedTheme === 'dark' ? 'light' : 'dark'))
          }}
          onNavigateHome={() => {
            setTab('today')
            setSettingsRoute(null)
            setFocusSourceId(null)
          }}
          onNavigateWatch={() => {
            setTab('watch')
            setSettingsRoute(null)
            setFocusSourceId(null)
            setFocusReturnRoute(null)
          }}
          onNavigateFavorites={() => setSettingsRoute({ name: 'favorites' })}
          onNavigateLater={() => setSettingsRoute({ name: 'later' })}
          onNavigateHistory={() => setSettingsRoute({ name: 'history' })}
          onNavigateSettings={() => {
            setTab('me')
            setSettingsRoute(null)
          }}
          onNavigateAbout={() => setSettingsRoute({ name: 'about' })}
          />

        {/*
          风格引导期间把内容区搁起：Chrome 69–84 用 display:none 兼容回退，Chrome 85+
          渐进增强为 content-visibility:hidden。两条路径都保留 React DOM/状态，并让下层长列表
          退出主题预览的渲染热路径；现代内核额外保留布局盒与滚动状态。
        */}
        <main
          className={`relative flex min-h-0 flex-1 flex-col overflow-hidden bg-ink${
            showSchemeOnboarding ? ' content-parked' : ''
          }`}
        >
              <Suspense fallback={<StartupPending pending={mainSurfaceVisible && !settingsRoute}><div role="status" className="page-x min-h-0 flex-1 py-4 text-sm text-paper-muted">正在打开页面…</div></StartupPending>}>
                {renderTab()}
              </Suspense>

              {readAloudUiEnabled && (
                <Suspense fallback={null}>
                  <GlobalReadAloudBar currentReaderArticleId={reading?.id ?? null} />
                </Suspense>
              )}

              {/* 关注页与站点页一样是整屏自有标题栏，底栏让位给页面自己的返回。 */}
              {!focusSource && tab !== 'sites' && tab !== 'watch' && (
                <TabBar
                  active={tab}
                  laterCount={later.length}
                  watchUnreadCount={watchUnreadCount}
                  hasUpdate={appUpdate.hasUpdate}
                  showWatchTab={showWatchTab}
                  onChange={(key) => {
                    // Tab taps are urgent; Suspense shows a loading state for cold tabs.
                    setFocusSourceId(null)
                    setFocusReturnRoute(null)
                    if (key !== 'me') setReaderReturnArticle(null)
                    setTab(key)
                  }}
                  onTodayDoubleTap={() => setTodayPullRefreshSeq((seq) => seq + 1)}
                />
              )}

              <Suspense fallback={
                <StartupPending pending={mainSurfaceVisible}><SettingsEntranceShell /></StartupPending>
              }>
                {renderSettings()}
              </Suspense>
        </main>
      </div>

      <DlnaCastBanner />

      {reading && (readerShellOnly ? (
        <ReaderEntranceShell article={reading} onBack={closeReader} />
      ) : (
        <Suspense fallback={
          <StartupPending pending={!browserOpen}>
            <ReaderEntranceShell article={reading} onBack={closeReader} shared={Boolean(sharedEntry?.payload)} />
          </StartupPending>
        }>
          <ReaderScreen
            article={reading}
            startupVisible={!browserOpen}
            entrance={readerShellHandoff.current ? 'instant' : 'fade'}
            saved={laterIds.has(reading.id)}
            favorited={favoriteIdSet.has(reading.id)}
            onClose={closeReader}
            onToggleLater={toggleLater}
            onToggleFavorite={(article) =>
              toggleFavorite(
                article,
                findSource(article.sourceId, customSourcesRef.current)?.kind === 'web-catalog' ? 'cms' : 'feed',
              )
            }
            onCacheChange={handleBodyCacheChange}
            overlayCloserRef={readerOverlayCloserRef}
            translationPrefs={prefs.translation}
            onTranslationPrefsChange={(patch) =>
              update((prev) => ({
                ...prev,
                translation: { ...prev.translation, ...patch },
              }))
            }
            onOpenTranslationSettings={() => {
              setReaderReturnArticle(reading)
              setReading(null)
              setSettingsRoute({ name: 'translation' })
              setTab('me')
            }}
            readAloudPrefs={prefs.readAloud}
            customSources={prefs.customSources}
            wifiOnlyAutoLoadMedia={Boolean(prefs.wifiOnlyAutoLoadMedia)}
            fontScale={prefs.typography.fontScale}
            onTypographyChange={(patch) => update((prev) => updateTypography(prev, patch))}
            onOpenRelated={openArticle}
          />
        </Suspense>
      ))}

      {showOpenInAppBanner && openInAppUrl && (
        <OpenInAppBanner href={openInAppUrl} onDismiss={() => setOpenInAppDismissed(true)} />
      )}

      {wikiReady && (
        <Suspense fallback={null}>
          <WikiSelectionLayer />
        </Suspense>
      )}

      <SchemeOnboardingPrompt
        open={showSchemeOnboarding}
        initialScheme={prefs.scheme}
        customScheme={prefs.customScheme}
        onConfirm={confirmSchemeOnboarding}
        onDismiss={dismissSchemeOnboarding}
        closeRef={schemeOnboardingCloserRef}
      />


      <ConfirmDialog
        open={deepLinkError}
        title="打不开这条分享"
        message="链接可能已损坏或被截断。请让分享的人重新发一次，或先在首页看看今天的更新。"
        confirmLabel="知道了"
        cancelLabel="关闭"
        onConfirm={dismissDeepLinkError}
        onCancel={dismissDeepLinkError}
      />
      {appUpdate.dialogOpen && appUpdate.dialogRelease && (
        <Suspense fallback={null}>
          <UpdateDialog
            open={appUpdate.dialogOpen}
            release={appUpdate.dialogRelease}
            localVersion={appUpdate.localVersion}
            onUpdate={appUpdate.onUpdate}
            onLater={appUpdate.onLater}
            onSkip={appUpdate.onSkip}
            allowPermanentSkip={appUpdate.dialogOrigin === 'manual'}
          />
        </Suspense>
      )}
      <ConfirmDialog
        open={appUpdate.installPermissionOpen}
        title="需要安装权限"
        message="更新需要允许安装未知应用。请在系统设置中开启后返回继续。"
        confirmLabel="去设置"
        cancelLabel="取消"
        onConfirm={appUpdate.onConfirmInstallPermission}
        onCancel={appUpdate.onCancelInstallPermission}
      />
    </AppShell>
  )
}
