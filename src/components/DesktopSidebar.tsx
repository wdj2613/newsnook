import { memo } from 'react'
import {
  Bookmark,
  BookmarkCheck,
  History,
  Info,
  Moon,
  Newspaper,
  Radio,
  Settings,
  Sun,
} from 'lucide-react'

import { BrandLogo } from './BrandLogo'
import { chineseDate } from '../lib/time'
import type { CategoryId, NewsCategory } from '../sources/categories'
import type { ThemeMode } from '../lib/theme'
import type { TabKey } from './TabBar'

interface Props {
  categories: NewsCategory[]
  activeCategoryId: CategoryId
  onCategoryChange: (id: CategoryId) => void
  activeTab: TabKey
  settingsRouteName: string | null
  laterCount: number
  favoriteCount: number
  historyCount: number
  theme: ThemeMode
  resolvedTheme: 'light' | 'dark'
  onToggleTheme: () => void
  hasUpdate?: boolean
  /** 偏好 `showWatchTab`：为真时桌面侧栏也给出「关注动态」入口，与底栏一致。 */
  showWatchTab?: boolean
  watchUnreadCount?: number
  onNavigateHome: () => void
  onNavigateWatch: () => void
  onNavigateFavorites: () => void
  onNavigateLater: () => void
  onNavigateHistory: () => void
  onNavigateSettings: () => void
  onNavigateAbout: () => void
}

export const DesktopSidebar = memo(function DesktopSidebar({
  categories,
  activeCategoryId,
  onCategoryChange,
  activeTab,
  settingsRouteName,
  laterCount,
  favoriteCount,
  historyCount,
  resolvedTheme,
  onToggleTheme,
  hasUpdate,
  showWatchTab = false,
  watchUnreadCount = 0,
  onNavigateHome,
  onNavigateWatch,
  onNavigateFavorites,
  onNavigateLater,
  onNavigateHistory,
  onNavigateSettings,
  onNavigateAbout,
}: Props) {
  const isHomeActive = activeTab === 'today' && !settingsRouteName
  const isWatchActive = showWatchTab && activeTab === 'watch' && !settingsRouteName
  const isFavoritesActive = settingsRouteName === 'favorites'
  const isLaterActive = settingsRouteName === 'later'
  const isHistoryActive = settingsRouteName === 'history'
  const isAboutBranch =
    settingsRouteName === 'about' ||
    settingsRouteName === 'changelog' ||
    settingsRouteName === 'licenses'
  const isSettingsActive =
    activeTab === 'me' ||
    (Boolean(settingsRouteName) &&
      settingsRouteName !== 'favorites' &&
      settingsRouteName !== 'later' &&
      settingsRouteName !== 'history' &&
      !isAboutBranch)
  const isAboutActive = isAboutBranch

  return (
    <aside
      aria-label="桌面导航"
      className="editorial-desktop-sidebar hidden lg:flex w-64 xl:w-72 shrink-0 flex-col border-r border-rule bg-canvas select-none h-full overflow-hidden"
    >
      {/* 顶部品牌与题头 */}
      <div className="p-5 pb-3">
        <div className="flex items-center gap-3">
          <BrandLogo
            resolvedTheme={resolvedTheme}
            size={48}
            className="h-12 w-12 shrink-0"
          />

          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-title font-normal tracking-wide text-primary">
                有所闻X
              </span>
              <span className="font-mono text-label tracking-[0.14em] text-secondary font-semibold">
                NEWSNOOK
              </span>
            </div>
            <p className="mt-0.5 truncate font-mono text-label tracking-[0.12em] text-secondary">
              {chineseDate()} · 案头静读
            </p>
          </div>
        </div>
      </div>

      {/* 中间主导航与分类列表 */}
      <div className="scroll-hidden min-h-0 flex-1 overflow-y-auto px-3 py-2 space-y-5">
        {/* 核心主视图 */}
        <section>
          <div className="px-2 pb-1.5 font-body text-label tracking-[0.2em] text-secondary">
            阅读概览
          </div>
          <ul data-tour="desktop-navigation" className="space-y-0.5">
            <li>
              <button
                type="button"
                onClick={onNavigateHome}
                className={`group flex w-full items-center justify-between rounded-card px-3 py-2 text-left transition-all duration-200 ${
                  isHomeActive
                    ? 'bg-raised text-primary font-normal shadow-xs border border-rule'
                    : 'text-secondary hover:bg-raised/50 hover:text-primary'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Newspaper
                    size={16}
                    strokeWidth={isHomeActive ? 2 : 1.6}
                    className={isHomeActive ? 'text-accent' : 'text-secondary group-hover:text-secondary'}
                  />
                  <span className="text-meta tracking-wide">速闻</span>
                </div>
                {isHomeActive && (
                  <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />
                )}
              </button>
            </li>

            {showWatchTab && (
              <li>
                <button
                  type="button"
                  onClick={onNavigateWatch}
                  className={`group flex w-full items-center justify-between rounded-card px-3 py-2 text-left transition-all duration-200 ${
                    isWatchActive
                      ? 'bg-raised text-primary font-normal shadow-xs border border-rule'
                      : 'text-secondary hover:bg-raised/50 hover:text-primary'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Radio
                      size={16}
                      strokeWidth={isWatchActive ? 2 : 1.6}
                      className={isWatchActive ? 'text-accent' : 'text-secondary group-hover:text-secondary'}
                    />
                    <span className="text-meta tracking-wide">关注动态</span>
                  </div>
                  {watchUnreadCount > 0 && (
                    <span className="flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-accent px-1.5 font-mono text-label font-semibold text-white">
                      {watchUnreadCount > 99 ? '99+' : watchUnreadCount}
                    </span>
                  )}
                </button>
              </li>
            )}

            <li>
              <button
                type="button"
                onClick={onNavigateFavorites}
                className={`group flex w-full items-center justify-between rounded-card px-3 py-2 text-left transition-all duration-200 ${
                  isFavoritesActive
                    ? 'bg-raised text-primary font-normal shadow-xs border border-rule'
                    : 'text-secondary hover:bg-raised/50 hover:text-primary'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <BookmarkCheck
                    size={16}
                    strokeWidth={isFavoritesActive ? 2 : 1.6}
                    className={isFavoritesActive ? 'text-accent' : 'text-secondary group-hover:text-secondary'}
                  />
                  <span className="text-meta tracking-wide">收藏</span>
                </div>
                {favoriteCount > 0 && (
                  <span className="font-mono text-label text-secondary">
                    {favoriteCount} 篇
                  </span>
                )}
              </button>
            </li>

            <li>
              <button
                type="button"
                onClick={onNavigateLater}
                className={`group flex w-full items-center justify-between rounded-card px-3 py-2 text-left transition-all duration-200 ${
                  isLaterActive
                    ? 'bg-raised text-primary font-normal shadow-xs border border-rule'
                    : 'text-secondary hover:bg-raised/50 hover:text-primary'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Bookmark
                    size={16}
                    strokeWidth={isLaterActive ? 2 : 1.6}
                    className={isLaterActive ? 'text-accent' : 'text-secondary group-hover:text-secondary'}
                  />
                  <span className="text-meta tracking-wide">稍后读</span>
                </div>
                {laterCount > 0 && (
                  <span className="flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-accent px-1.5 font-mono text-label font-semibold text-white">
                    {laterCount > 99 ? '99+' : laterCount}
                  </span>
                )}
              </button>
            </li>

            <li>
              <button
                type="button"
                onClick={onNavigateHistory}
                className={`group flex w-full items-center justify-between rounded-card px-3 py-2 text-left transition-all duration-200 ${
                  isHistoryActive
                    ? 'bg-raised text-primary font-normal shadow-xs border border-rule'
                    : 'text-secondary hover:bg-raised/50 hover:text-primary'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <History
                    size={16}
                    strokeWidth={isHistoryActive ? 2 : 1.6}
                    className={isHistoryActive ? 'text-accent' : 'text-secondary group-hover:text-secondary'}
                  />
                  <span className="text-meta tracking-wide">阅读历史</span>
                </div>
                {historyCount > 0 && (
                  <span className="font-mono text-label text-secondary">
                    {historyCount} 篇
                  </span>
                )}
              </button>
            </li>

            <li>
              <button
                type="button"
                onClick={onNavigateSettings}
                className={`group flex w-full items-center justify-between rounded-card px-3 py-2 text-left transition-all duration-200 ${
                  isSettingsActive
                    ? 'bg-raised text-primary font-normal shadow-xs border border-rule'
                    : 'text-secondary hover:bg-raised/50 hover:text-primary'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Settings
                    size={16}
                    strokeWidth={isSettingsActive ? 2 : 1.6}
                    className={isSettingsActive ? 'text-accent' : 'text-secondary group-hover:text-secondary'}
                  />
                  <span className="text-meta tracking-wide">偏好与设置</span>
                </div>
                {hasUpdate && (
                  <span className="flex h-4 items-center justify-center rounded-full bg-accent px-1.5 font-mono text-label font-semibold text-white shadow-xs">
                    NEW
                  </span>
                )}
              </button>
            </li>
          </ul>
        </section>

        {/* 频道分类专区 */}
        <section>
          <div className="flex items-center justify-between px-2 pb-1.5">
            <span className="font-body text-label tracking-[0.2em] text-secondary">
              频道分类
            </span>
            <span className="font-mono text-label text-secondary">
              {categories.length} 个
            </span>
          </div>

          <div className="space-y-0.5">
            {categories.map((category) => {
              const isCategoryActive = isHomeActive && category.id === activeCategoryId
              return (
                <button
                  key={category.id}
                  type="button"
                  data-tour={isCategoryActive ? 'desktop-category-rail' : undefined}
                  onClick={() => onCategoryChange(category.id)}
                  className={`group relative flex w-full items-center justify-between rounded-card px-3 py-2 text-left transition-all duration-200 ${
                    isCategoryActive
                      ? 'bg-raised text-primary font-normal shadow-xs border border-rule/90'
                      : 'text-secondary/90 hover:bg-raised/40 hover:text-primary'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`h-1.5 w-1.5 rounded-full shrink-0 transition-colors duration-200 ${
                        isCategoryActive
                          ? 'bg-accent shadow-[0_0_6px_rgba(196,92,74,0.4)]'
                          : 'bg-transparent group-hover:bg-secondary/40'
                      }`}
                    />
                    <span className="truncate font-display text-ui tracking-wide">
                      {category.label || category.short}
                    </span>
                  </div>
                  {category.caption && (
                    <span className="truncate max-w-[80px] font-mono text-label text-secondary text-right">
                      {category.short}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </section>
      </div>

      {/* 底部实用工具栏 */}
      <div className="shrink-0 border-t border-rule/60 p-3">
        <div className="flex items-center justify-between gap-1">
          {/* 主题切换按钮 */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={`当前主题：${resolvedTheme === 'dark' ? '深色' : '浅色'}，点击切换`}
            className="group flex flex-1 items-center gap-2 rounded-card px-2.5 py-2 text-left transition-colors hover:bg-raised text-secondary hover:text-primary"
          >
            {resolvedTheme === 'dark' ? (
              <Moon size={15} strokeWidth={1.7} className="text-accent-strong" />
            ) : (
              <Sun size={15} strokeWidth={1.7} className="text-accent-strong" />
            )}
            <span className="font-mono text-meta tracking-wide">
              {resolvedTheme === 'dark' ? '深色' : '浅色'}
            </span>
          </button>

          {/* 关于有所闻X */}
          <button
            type="button"
            onClick={onNavigateAbout}
            aria-label="关于有所闻X"
            className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-card transition-colors ${
              isAboutActive
                ? 'bg-raised text-accent border border-rule'
                : 'text-secondary hover:bg-raised hover:text-primary'
            }`}
          >
            <Info size={15} strokeWidth={1.7} />
            {hasUpdate && (
              <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-accent ring-2 ring-raised shadow-xs" />
            )}
          </button>
        </div>
      </div>
    </aside>
  )
})
