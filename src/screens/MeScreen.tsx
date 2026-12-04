import { useEffect, useRef, type ReactNode } from 'react'
import {
  ArrowLeft,
  Bell,
  Bookmark,
  BookmarkCheck,
  ChevronRight,
  CloudUpload,
  Contrast,
  Database,
  Globe,
  History,
  Info,
  Languages,
  LayoutGrid,
  Rss,
  ServerCog,
  Search,
  Type,
  Volume2,
  BookOpen,
} from 'lucide-react'

import { formatVersionString } from '../features/appUpdate/channel'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { revealItems } from '../lib/motion'
import type { Article } from '../lib/types'

interface Props {
  favoriteCount: number
  later: Article[]
  historyCount: number
  readCount: number
  customSourcesSummary?: string
  /** 「关注动态」行的真实状态（N 个信源 · M 篇未读），由 App 计算，本页不读存储 */
  watchSummary?: string
  categoriesSummary?: string
  typographySummary: string
  appearanceSummary: string
  translationSummary: string
  readAloudSummary: string
  aiSummary: string
  proxySummary: string
  storageSummary: string
  accountSummary: string
  hasUpdate?: boolean
  availableVersion?: string
  onOpenFavorites: () => void
  onOpenLater: () => void
  onOpenHistory: () => void
  onOpenLocalSearch: () => void
  onOpenSourceWatch: () => void
  onOpenCustomSources: () => void
  onOpenCategories: () => void
  onOpenTypographySettings: () => void
  onOpenAppearanceSettings: () => void
  onOpenTranslationSettings: () => void
  onOpenWikiSettings: () => void
  onOpenReadAloudSettings: () => void
  onOpenAiSettings: () => void
  onOpenProxySettings: () => void
  onOpenStorageSettings: () => void
  onOpenAccountSync: () => void
  onOpenAbout: () => void
  /** 从阅读中区进入时：显示返回并回到原文 */
  onBackToReading?: () => void
}

interface EntryProps {
  icon: typeof Type
  title: string
  subtitle?: string
  badge?: string | number | null
  onClick: () => void
  dataTour?: string
}

function Entry({ icon: Icon, title, subtitle, badge, onClick, dataTour }: EntryProps) {
  return <li className="paper-settings-item" data-tour={dataTour}>
    <button type="button" className="paper-settings-row" onClick={onClick}>
      <span className="paper-settings-icon"><Icon size={18} strokeWidth={1.8} aria-hidden="true" /></span>
      <span className="paper-settings-copy"><span className="paper-settings-name">{title}</span>
        {subtitle && <span className="paper-settings-subtitle">{subtitle}</span>}</span>
      {badge !== undefined && badge !== null && badge !== 0 && <span className="paper-settings-badge">{badge}</span>}
      <ChevronRight size={16} className="paper-settings-chevron" aria-hidden="true" />
    </button>
  </li>
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return <section className="paper-settings-group"><h2 className="paper-settings-group-title">{title}</h2>
    <ul className="paper-settings-panel">{children}</ul></section>
}

export function MeScreen({
  favoriteCount,
  later,
  historyCount,
  customSourcesSummary,
  watchSummary,
  categoriesSummary,
  typographySummary,
  appearanceSummary,
  translationSummary,
  readAloudSummary,
  aiSummary,
  proxySummary,
  storageSummary,
  accountSummary,
  hasUpdate,
  availableVersion,
  onOpenFavorites,
  onOpenLater,
  onOpenHistory,
  onOpenLocalSearch,
  onOpenSourceWatch,
  onOpenCustomSources,
  onOpenCategories,
  onOpenTypographySettings,
  onOpenAppearanceSettings,
  onOpenTranslationSettings,
  onOpenWikiSettings,
  onOpenReadAloudSettings,
  onOpenAiSettings,
  onOpenProxySettings,
  onOpenStorageSettings,
  onOpenAccountSync,
  onOpenAbout,
  onBackToReading,
}: Props) {
  const reduced = useReducedMotion()
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => { revealItems(rootRef.current, reduced) }, [historyCount, later.length, favoriteCount, reduced])
  return <section className="paper-settings-root flex min-h-0 flex-1 flex-col">
    {/*
      「我的」一级页标题栏：全 App 唯一结构「返回（有则最左）+ 大字标题」。
      品牌行、「已读 N 篇」与解释性副标题都已移除，标题只留「设置」。
       字号/字重/字距/行高全部来自共享 .titlebar-title 与 .titlebar-back-button
      （22px/650/-0.024em），这里不写第二套取值，也不再挂 .paper-settings-header
      （那套 CSS 还给 h1 带 margin 与方案级字重覆盖）。
      列宽沿用 .paper-settings-container，标题与下方网格同列，桌面端不错开。
    */}
    {/* 高度与共享 .titlebar 同值：上 8 + 行 40 + 下 9 = 57px。
        这里不走 TitleBar 组件（「我的」列表自带网格列宽），但数字必须与它一致，
        改动前请先改 editorial-system.css 的 .titlebar，勿在此自创第二套高度。 */}
    <header className="flex-none pt-2 pb-[9px]">
      {/* 桌面端网格自带 36px 内缩，标题行跟上同一基线，避免标题比列表左移一截。 */}
      <div className="paper-settings-container flex min-h-10 items-center gap-2 md:pl-9!">
        {onBackToReading && <button type="button" onClick={onBackToReading} aria-label="返回阅读" className="titlebar-back-button"><ArrowLeft size={20} aria-hidden/></button>}
        <h1 className="titlebar-title">设置</h1>
      </div>
    </header>
    <div ref={rootRef} className="paper-settings-scroller scroll-hidden">
      <div className="paper-settings-container paper-settings-grid">
        <section className="paper-settings-group" data-tour="me-reading">
          <h2 className="paper-settings-group-title">阅读与收藏</h2>
          <div className="paper-settings-shortcuts">
            <button type="button" className="paper-settings-shortcut" onClick={onOpenFavorites}><span className="paper-settings-icon paper-settings-shortcut-icon"><BookmarkCheck size={19}/></span><span><strong>收藏</strong><small>{favoriteCount ? `${favoriteCount} 篇` : '暂无收藏'}</small></span></button>
            <button type="button" className="paper-settings-shortcut" onClick={onOpenLater}><span className="paper-settings-icon paper-settings-shortcut-icon"><Bookmark size={19}/></span><span><strong>稍后读</strong><small>{later.length ? `${later.length} 篇` : '暂无内容'}</small></span></button>
          </div>
          <ul className="paper-settings-panel paper-settings-search-panel"><Entry icon={Search} title="本地搜索" onClick={onOpenLocalSearch}/></ul>
        </section>
        <Group title="订阅与内容">
          <Entry icon={Rss} title="RSS 订阅源" subtitle={customSourcesSummary} onClick={onOpenCustomSources} dataTour="me-custom-sources"/>
          <Entry icon={LayoutGrid} title="分组管理" subtitle={categoriesSummary ?? '订阅源分组与展示顺序'} onClick={onOpenCategories}/>
          <Entry icon={Bell} title="关注动态" subtitle={watchSummary ?? '未关注信源'} onClick={onOpenSourceWatch}/>
          <Entry icon={History} title="阅读历史" subtitle={historyCount ? `${historyCount} 篇 · 本机保存最近打开的文章` : '打开过的文章会出现在这里'} onClick={onOpenHistory}/>
        </Group>
        <Group title="阅读体验">
          <Entry icon={Type} title="阅读字体" subtitle={typographySummary} onClick={onOpenTypographySettings}/>
          <Entry icon={Contrast} title="外观" subtitle={appearanceSummary} onClick={onOpenAppearanceSettings}/>
          <Entry icon={Languages} title="翻译" subtitle={translationSummary} onClick={onOpenTranslationSettings} dataTour="me-translation"/>
          <Entry icon={BookOpen} title="划词百科" subtitle="划词查询与百科源" onClick={onOpenWikiSettings}/>
          <Entry icon={Volume2} title="朗读" subtitle={readAloudSummary} onClick={onOpenReadAloudSettings}/>
        </Group>
        <Group title="应用与数据">
          <Entry icon={ServerCog} title="AI" subtitle={aiSummary} onClick={onOpenAiSettings}/>
          <Entry icon={Globe} title="网络与代理" subtitle={proxySummary} onClick={onOpenProxySettings}/>
          <Entry icon={Database} title="离线存储与备份" subtitle={storageSummary} onClick={onOpenStorageSettings}/>
          <Entry icon={CloudUpload} title="WebDAV 同步" subtitle={accountSummary} onClick={onOpenAccountSync} />
          <Entry icon={Info} title="关于有所闻X" subtitle={hasUpdate && availableVersion ? `发现新版本 v${formatVersionString(availableVersion)}` : `v${formatVersionString(__APP_VERSION__)}`} badge={hasUpdate ? 'NEW' : null} onClick={onOpenAbout} dataTour="me-about"/>
        </Group>
        <footer className="paper-settings-footer">
          <p>有所闻X · NewsNook</p>
          <p>内容版权归原发布方。本应用只做本地阅读，不托管内容库；列表与正文由本机直连来源站点，阅读痕迹默认只存本机，可在 WebDAV 同步中按需开启。</p>
        </footer>
      </div>
    </div>
  </section>
}
