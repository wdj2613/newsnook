import { useState, type ReactNode, type Ref } from 'react'
import { AlertCircle, ArrowLeft, Globe2, ShieldCheck, X, type LucideIcon } from 'lucide-react'
import { shortcutFaviconUrl } from './browserHistory'
import { useBrowserDialogFocus } from './useBrowserDialogFocus'
import { getBrowserBrandIcon } from './browserBrandIcons'
import { TitleBar } from '../../components/TitleBar'
import { EmptyState } from '../../components/EmptyState'

export function BrowserIconButton({label, children, onClick, disabled = false, pressed, className = '', buttonRef}: {
  label: string; children: ReactNode; onClick: () => void; disabled?: boolean
  pressed?: boolean; className?: string; buttonRef?: Ref<HTMLButtonElement | null>
}) {
  return <button ref={buttonRef} type="button" aria-label={label} title={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}
    className={'browser-icon-button ' + className}>
    {children}
  </button>
}

export function BrowserSiteIcon({url, name, size = 'normal', allowRemote = true}: {
  url: string; name?: string; size?: 'small' | 'normal'; allowRemote?: boolean
}) {
  const [failedSource, setFailedSource] = useState<string | null>(null)
  const brandIcon = getBrowserBrandIcon(url, name, size)
  if (brandIcon) {
    return <span className={'browser-site-icon' + (size === 'small' ? ' browser-site-icon-small' : '')} aria-hidden="true">
      {brandIcon}
    </span>
  }
  const source = allowRemote ? shortcutFaviconUrl(url) : null
  const failed = source !== null && failedSource === source
  return <span className={'browser-site-icon' + (size === 'small' ? ' browser-site-icon-small' : '')} aria-hidden="true">
    {source && !failed
      ? <img src={source} alt="" referrerPolicy="no-referrer" onError={() => setFailedSource(source)}/>
      : name ? <span>{Array.from(name)[0]?.toUpperCase()}</span> : <Globe2 size={20} strokeWidth={1.8}/>}
  </span>
}

export function BrowserSheet({title, children, onClose}: {title: string; children: ReactNode; onClose: () => void}) {
  const section = useBrowserDialogFocus<HTMLElement>()
  return <div className="browser-overlay absolute inset-0 z-50 flex items-center justify-center bg-canvas/50 p-4" role="presentation" onClick={onClose}>
    <section ref={section} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
      className="browser-sheet" onClick={event => event.stopPropagation()}>
      <header className="browser-sheet-header">
        <h2>{title}</h2>
        <BrowserIconButton label={'关闭' + title} onClick={onClose}><X size={20} strokeWidth={1.8}/></BrowserIconButton>
      </header>
      <div className="browser-sheet-content">{children}</div>
    </section>
  </div>
}

/**
 * 内置浏览器页头：并入全 App 唯一标题栏（需求 A-8）。
 * 返回 44×44 + 20px 大字标题 + 同行小字 + 至多一个右侧元素；面板内的动作按钮
 * 一律走 BrowserIconButton（图标）或 .browser-action-button（灰底/强调色两档）。
 */
export function BrowserPageHeader({title, onBack, children, subtitle, onTitleActivate}: {
  title: string; onBack: () => void; children?: ReactNode; subtitle?: string
  onTitleActivate?: () => void
}) {
  return <TitleBar
    className="browser-page-header"
    rowClassName="browser-page-header-row"
    mainClassName="browser-page-heading"
    back={<button type="button" className="titlebar-back-button" aria-label="返回浏览器" onClick={onBack}>
      <ArrowLeft size={20} strokeWidth={1.6} aria-hidden="true"/>
    </button>}
    title={onTitleActivate
      ? <button type="button" className="browser-page-title-tap" aria-label={title} onClick={onTitleActivate}>{title}</button>
      : title}
    meta={subtitle}
    action={children ? <div className="browser-page-actions">{children}</div> : undefined}
  />
}

/** 空状态：图标 + 一句话 + 至多 1 个主按钮（需求 G-6）。 */
export function BrowserEmptyState({icon: Icon, title, description, children}: {
  icon: LucideIcon; title: string; description?: string; children?: ReactNode
}) {
  return <EmptyState
    className="browser-empty-state"
    icon={Icon}
    title={description ? `${title}，${description}` : title}
    action={children}
  />
}

export function BrowserStatusBanner({children, error = false}: {children: ReactNode; error?: boolean}) {
  return <div className={'browser-status-banner' + (error ? ' browser-status-error' : '')}
    role={error ? 'alert' : 'status'}>
    <AlertCircle size={18} strokeWidth={1.8} aria-hidden="true"/>
    <div>{children}</div>
  </div>
}

export function BrowserPrivateNotice({compact = false}: {compact?: boolean}) {
  return <div className={'browser-private-notice' + (compact ? ' browser-private-notice-compact' : '')}>
    <ShieldCheck size={compact ? 18 : 22} strokeWidth={1.8} aria-hidden="true"/>
    <div>
      <p>隐私模式</p>
      {!compact && <span>不保存搜索和浏览记录。</span>}
    </div>
  </div>
}

/** 网页刷新/加载时的终止图标：外围沿边框循环流动加载光标，中心保留终止方块 */
export function BrowserLoadingStopIcon({size = 22, className = ''}: {size?: number; className?: string}) {
  return (
    <span
      className={'browser-loading-stop-icon ' + className}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="size-full overflow-visible"
      >
        <rect
          x="1.5"
          y="1.5"
          width="21"
          height="21"
          rx="5.5"
          strokeWidth="1.5"
          className="browser-loading-stop-track"
        />
        <rect
          x="1.5"
          y="1.5"
          width="21"
          height="21"
          rx="5.5"
          strokeWidth="2.5"
          strokeDasharray="28 46.5"
          className="browser-loading-stop-border"
        />
        <rect
          x="7.75"
          y="7.75"
          width="8.5"
          height="8.5"
          rx="1.5"
          fill="currentColor"
          className="browser-loading-stop-square"
        />
      </svg>
    </span>
  )
}
