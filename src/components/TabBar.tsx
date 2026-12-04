import { memo, useRef } from 'react'
import { Bookmark, Newspaper, Radio } from 'lucide-react'

import { haptics } from '../lib/haptics'

const TODAY_DOUBLE_TAP_MS = 360

export type TabKey = 'today' | 'sites' | 'watch' | 'me'

const TABS: { key: TabKey; label: string; Icon: typeof Newspaper }[] = [
  { key: 'today', label: '速闻', Icon: Newspaper },
  { key: 'watch', label: '动态', Icon: Radio },
  { key: 'me', label: '我的', Icon: Bookmark },
]

interface Props {
  active: TabKey
  laterCount: number
  watchUnreadCount?: number
  hasUpdate?: boolean
  /** 偏好 `showWatchTab`：为真时底栏多一个「动态」入口，为假时仍是「速闻 / 我的」。 */
  showWatchTab?: boolean
  onChange: (key: TabKey) => void
  onTodayDoubleTap?: () => void
}

/**
 * 底栏导航：经典竖向图文布局，朱砂色彩点睛，配色温润纯净，无多余胶囊或杂质。
 * 「动态」入口默认关闭；未读数徽标默认跟随该入口，入口隐藏时仍挂在「我的」上。
 */
export const TabBar = memo(function TabBar({
  active,
  laterCount,
  watchUnreadCount = 0,
  hasUpdate,
  showWatchTab = false,
  onChange,
  onTodayDoubleTap,
}: Props) {
  const lastTodayTapAt = useRef(0)
  const tabs = showWatchTab ? [TABS[0], TABS[1], TABS[2]] : [TABS[0], TABS[2]]
  const watchTabVisible = showWatchTab
  const watchBadgeTab: TabKey = watchTabVisible ? 'watch' : 'me'

  const renderTab = ({ key, label, Icon }: (typeof TABS)[number]) => {
    const isActive = key === active
    return (
      <li key={key} className={`${tabs.length > 2 ? 'w-20' : 'w-24'} shrink-0`}>
        <button
          type="button"
          onClick={() => {
            if (key === 'today' && isActive && onTodayDoubleTap) {
              const now = performance.now()
              if (now - lastTodayTapAt.current < TODAY_DOUBLE_TAP_MS) {
                lastTodayTapAt.current = 0
                void haptics.snap()
                onTodayDoubleTap()
                return
              }
              lastTodayTapAt.current = now
            }
            if (!isActive) {
              void haptics.selection()
            }
            onChange(key)
          }}
          aria-current={isActive ? 'page' : undefined}
          aria-label={key === 'today' && isActive
            ? '速闻，双击刷新'
            : key === watchBadgeTab && watchUnreadCount > 0
              ? `${label}，关注动态有 ${watchUnreadCount} 篇未读`
              : undefined}
          className="group relative flex h-full w-full flex-col items-center justify-center gap-0.5 transition-transform duration-100 active:scale-[0.93]"
        >
          <span className="relative flex items-center justify-center">
            <Icon
              size={20}
              strokeWidth={isActive ? 2 : 1.5}
              className={`transition-all duration-200 ${
                isActive
                  ? 'scale-105 text-accent'
                  : 'text-secondary group-hover:text-primary group-active:scale-95'
              }`}
            />
            {key === watchBadgeTab && watchUnreadCount > 0 && <span className="absolute -left-1.5 -top-1 h-[7px] w-[7px] rounded-full bg-accent ring-2 ring-raised" aria-hidden="true" />}
            {key === 'me' && (
              laterCount > 0 ? (
                <span className="absolute -top-1 -right-2 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-accent-strong px-1 font-mono text-label font-normal leading-none text-accent-on shadow-sm">
                  {laterCount > 99 ? '99+' : laterCount}
                </span>
              ) : hasUpdate ? (
                <span className="absolute -top-0.5 -right-1 flex h-2 w-2 rounded-full bg-accent ring-2 ring-raised shadow-xs" />
              ) : null
            )}
          </span>
          <span
            className={`font-body text-label tracking-[0.14em] transition-colors duration-200 ${
              isActive
                ? 'font-normal text-primary'
                : 'text-secondary group-hover:text-primary'
            }`}
          >
            {label}
          </span>
        </button>
      </li>
    )
  }

  return (
    <nav
      data-surface="tabbar"
      data-tour="tab-bar"
      className="relative z-20 shrink-0 overflow-visible border-t border-rule/50 bg-canvas/94 backdrop-blur-xl transition-colors duration-300 lg:hidden"
      style={{ paddingBottom: 'var(--sab)' }}
    >
      <ul className={`flex h-14 items-stretch justify-center px-2 ${tabs.length > 2 ? 'gap-6' : 'gap-12'}`}>
        {tabs.map(renderTab)}
      </ul>
    </nav>
  )
})
