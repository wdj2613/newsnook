import { useEffect, useRef } from 'react'
import {
  ArrowLeft,
  Bell,
  Bookmark,
  BookmarkCheck,
  Bot,
  Database,
  Globe,
  History,
  Info,
  Languages,
  LayoutGrid,
  Rss,
  Search,
  SunMoon,
  Volume2,
} from 'lucide-react'

import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { ListRow } from '../components/ListRow'
import { formatVersionString } from '../features/appUpdate/channel'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { revealItems } from '../lib/motion'
import type { Article } from '../lib/types'

interface Props {
  favoriteCount: number
  later: Article[]
  historyCount: number
  customSourcesSummary?: string
  /** 「关注动态」行的真实状态（N 个信源 · M 篇未读），由 App 计算，本页不读存储 */
  watchSummary?: string
  categoriesSummary?: string
  /** 阅读与外观合并后的当前值：主题 · 强调色 · 布局 */
  appearanceSummary: string
  translationSummary: string
  readAloudSummary: string
  aiSummary: string
  proxySummary: string
  storageSummary: string
  hasUpdate?: boolean
  availableVersion?: string
  onOpenFavorites: () => void
  onOpenLater: () => void
  onOpenHistory: () => void
  onOpenLocalSearch: () => void
  onOpenSourceWatch: () => void
  onOpenCustomSources: () => void
  onOpenCategories: () => void
  onOpenReadingAppearance: () => void
  onOpenTranslationWiki: () => void
  onOpenReadAloud: () => void
  onOpenAi: () => void
  onOpenProxy: () => void
  onOpenDataSync: () => void
  onOpenAbout: () => void
  /** 从阅读中区进入时：显示返回并回到原文 */
  onBackToReading?: () => void
}

function Shortcut({
  icon: Icon,
  title,
  caption,
  onClick,
}: {
  icon: typeof Bookmark
  title: string
  caption: string
  onClick: () => void
}) {
  return (
    <button type="button" className="me-shortcut" onClick={onClick}>
      <Icon size={20} strokeWidth={1.7} className="me-shortcut-icon" aria-hidden />
      <span className="text-heading font-semibold text-primary">{title}</span>
      <span className="me-shortcut-caption">{caption}</span>
    </button>
  )
}

/**
 * 「我的」：3 个阅读快捷入口 + 一屏放完的设置清单。
 * 分组靠卡片间距表达，不再有分组标题、副标题与页脚；状态小字只在行右侧。
 */
export function MeScreen({
  favoriteCount,
  later,
  historyCount,
  customSourcesSummary,
  watchSummary,
  categoriesSummary,
  appearanceSummary,
  translationSummary,
  readAloudSummary,
  aiSummary,
  proxySummary,
  storageSummary,
  hasUpdate,
  availableVersion,
  onOpenFavorites,
  onOpenLater,
  onOpenHistory,
  onOpenLocalSearch,
  onOpenSourceWatch,
  onOpenCustomSources,
  onOpenCategories,
  onOpenReadingAppearance,
  onOpenTranslationWiki,
  onOpenReadAloud,
  onOpenAi,
  onOpenProxy,
  onOpenDataSync,
  onOpenAbout,
  onBackToReading,
}: Props) {
  const reduced = useReducedMotion()
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => { revealItems(rootRef.current, reduced) }, [historyCount, later.length, favoriteCount, reduced])

  return <section className="paper-settings-root flex min-h-0 flex-1 flex-col">
    <header className="flex-none">
      <div className="paper-settings-container flex min-h-[52px] items-center gap-1 md:pl-9!">
        {onBackToReading && (
          <button type="button" onClick={onBackToReading} aria-label="返回阅读" className="titlebar-back-button">
            <ArrowLeft size={20} aria-hidden />
          </button>
        )}
        <h1 className="titlebar-title">我的</h1>
        <div className="ml-auto">
          <Button variant="icon" aria-label="本地搜索" onClick={onOpenLocalSearch}>
            <Search size={20} strokeWidth={1.7} aria-hidden />
          </Button>
        </div>
      </div>
    </header>

    <div ref={rootRef} className="paper-settings-scroller scroll-hidden">
      <div className="paper-settings-container paper-settings-grid">
        <div data-tour="me-reading">
        <Card className="me-shortcuts">
          <div className="grid grid-cols-3 gap-2">
            <Shortcut
              icon={BookmarkCheck}
              title="收藏"
              caption={favoriteCount ? `${favoriteCount} 篇` : '暂无收藏'}
              onClick={onOpenFavorites}
            />
            <Shortcut
              icon={Bookmark}
              title="稍后读"
              caption={later.length ? `${later.length} 篇` : '暂无内容'}
              onClick={onOpenLater}
            />
            <Shortcut
              icon={History}
              title="历史"
              caption={historyCount ? `${historyCount} 篇` : '暂无记录'}
              onClick={onOpenHistory}
            />
          </div>
        </Card>
        </div>

        <Card>
          <ListRow
            dataTour="me-custom-sources"
            icon={<Rss size={20} strokeWidth={1.7} />}
            title="订阅源"
            value={customSourcesSummary}
            onClick={onOpenCustomSources}
          />
          <ListRow
            icon={<LayoutGrid size={20} strokeWidth={1.7} />}
            title="分组管理"
            value={categoriesSummary}
            onClick={onOpenCategories}
          />
          <ListRow
            icon={<Bell size={20} strokeWidth={1.7} />}
            title="关注动态"
            value={watchSummary}
            onClick={onOpenSourceWatch}
          />
        </Card>

        <Card>
          <ListRow
            icon={<SunMoon size={20} strokeWidth={1.7} />}
            title="阅读与外观"
            value={appearanceSummary}
            onClick={onOpenReadingAppearance}
          />
          <ListRow
            dataTour="me-translation"
            icon={<Languages size={20} strokeWidth={1.7} />}
            title="翻译与百科"
            value={translationSummary}
            onClick={onOpenTranslationWiki}
          />
          <ListRow
            icon={<Volume2 size={20} strokeWidth={1.7} />}
            title="朗读"
            value={readAloudSummary}
            onClick={onOpenReadAloud}
          />
          <ListRow
            icon={<Bot size={20} strokeWidth={1.7} />}
            title="AI 服务"
            value={aiSummary}
            onClick={onOpenAi}
          />
          <ListRow
            icon={<Globe size={20} strokeWidth={1.7} />}
            title="网络与代理"
            value={proxySummary}
            onClick={onOpenProxy}
          />
        </Card>

        <Card>
          <ListRow
            dataTour="me-data-sync"
            icon={<Database size={20} strokeWidth={1.7} />}
            title="数据与同步"
            value={storageSummary}
            onClick={onOpenDataSync}
          />
          <ListRow
            dataTour="me-about"
            icon={<Info size={20} strokeWidth={1.7} />}
            title="关于"
            value={hasUpdate && availableVersion
              ? `可更新 v${formatVersionString(availableVersion)}`
              : `v${formatVersionString(__APP_VERSION__)}`}
            onClick={onOpenAbout}
          />
        </Card>
      </div>
    </div>
  </section>
}
