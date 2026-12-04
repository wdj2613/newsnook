/**
 * 嗅探资源浮层：内嵌播放时的悬浮胶囊 + 底部资源选择抽屉。
 * 在支持独立媒体页的宿主里，抽屉项目会进入媒体页，而不是直接替换内嵌播放器。
 */

import { createContext, useContext, useEffect, type ReactNode, type Ref } from 'react'
import { ChevronLeft, ListVideo } from 'lucide-react'

import type { MediaResourceDescriptor } from '../../features/mediaSniffer/types'
import { mediaResourceDetails, mediaResourceFormatLabel, mediaResourceTitle, mediaResourceTracks } from '../../features/mediaSniffer/presentation'
import { lockBodyScroll } from '../../lib/bodyScrollLock'
import { useHardwareBackLayer } from '../../hooks/useHardwareBackLayer'
import { playbackIdentity } from './lifecycle'

type MediaResourcePageContextValue = {
  open?: (resource: MediaResourceDescriptor, resources: MediaResourceDescriptor[]) => void
  suppressOverlay?: boolean
}

const MediaResourcePageContext = createContext<MediaResourcePageContextValue | null>(null)

export function MediaResourcePageProvider({
  open,
  suppressOverlay,
  children,
}: MediaResourcePageContextValue & { children: ReactNode }) {
  return (
    <MediaResourcePageContext.Provider value={{ open, suppressOverlay }}>
      {children}
    </MediaResourcePageContext.Provider>
  )
}

function isSameResource(
  left: MediaResourceDescriptor,
  right: MediaResourceDescriptor,
): boolean {
  return playbackIdentity(left.url, left.type) === playbackIdentity(right.url, right.type)
}

function MediaResourceRow({
  resource,
  index,
  active = false,
  fallbackTitle,
  onSelect,
}: {
  resource: MediaResourceDescriptor
  index: number
  active?: boolean
  fallbackTitle?: string
  onSelect: () => void
}) {
  const title = mediaResourceTitle(resource, index + 1, fallbackTitle)
  const details = mediaResourceDetails(resource, fallbackTitle)
  const tracks = mediaResourceTracks(resource)
  return (
    <button
      type="button"
      aria-label={`选择视频资源：${title}`}
      aria-current={active ? 'true' : undefined}
      onClick={onSelect}
      className={`ink-player-source-list-row flex w-full items-center gap-2.5 px-5 py-3.5 text-left text-primary transition-colors ${
        active ? 'bg-primary/10' : 'hover:bg-primary/5 active:bg-primary/10'
      }`}
    >
      <span
        className={`flex h-7 min-w-7 items-center justify-center rounded-full font-mono text-label ${
          active ? 'bg-primary/15 text-primary' : 'bg-primary/10'
        }`}
      >
        {index + 1}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-ui">
          <span className="min-w-0 break-words font-normal text-primary">{title}</span>
          <span className="rounded border border-primary/15 px-1.5 py-0.5 text-label font-semibold tracking-wide text-primary/65">{mediaResourceFormatLabel(resource)}</span>
          {resource.isAd && (
            <span className="rounded bg-accent-wash px-1.5 py-0.5 text-label text-primary">疑似广告</span>
          )}
          {active && (
            <span className="rounded-full border border-primary/25 px-1.5 py-0.5 text-label leading-none text-primary/85">
              当前播放
            </span>
          )}
        </span>
        <span className="mt-1 block break-words text-label leading-relaxed text-primary/50">{details.join(' · ')}</span>
        {tracks.length > 0 && (
          <span className="mt-1.5 flex flex-wrap gap-x-2 gap-y-1 text-label leading-relaxed text-primary/70">
            {tracks.map((track, trackIndex) => <span key={trackIndex}>{track}</span>)}
          </span>
        )}
      </span>
    </button>
  )
}

export function MediaResourceOverlay({
  resources,
  fallbackTitle,
  open,
  immersive,
  suppressFab = false,
  dialogRef,
  layer,
  onToggle,
  onSelect,
}: {
  resources: MediaResourceDescriptor[]
  fallbackTitle?: string
  open: boolean
  immersive: boolean
  suppressFab?: boolean
  dialogRef?: Ref<HTMLDivElement>
  layer?: number
  onToggle: () => void
  onSelect: (resource: MediaResourceDescriptor) => void
}) {
  const pageContext = useContext(MediaResourcePageContext)
  useHardwareBackLayer(open && !immersive && !suppressFab && !pageContext?.suppressOverlay, () => {
    onToggle()
    return true
  })

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onToggle()
    }
    const unlock = lockBodyScroll()
    window.addEventListener('keydown', onKey)
    return () => {
      unlock()
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onToggle])

  if (!resources.length || immersive || suppressFab || pageContext?.suppressOverlay) return null

  const selectResource = (resource: MediaResourceDescriptor) => {
    if (pageContext?.open) {
      onToggle()
      pageContext.open(resource, resources)
      return
    }
    onSelect(resource)
  }

  return (
    <>
      {!open && (
        <button
          type="button"
          data-no-page-tap=""
          aria-label={`选择视频资源，共 ${resources.length} 个`}
          aria-expanded={false}
          title={`视频资源（${resources.length}）`}
          onClick={onToggle}
          data-theme="dark"
          className="ink-player-resource-fab fixed z-[100] flex items-center gap-2 rounded-full border border-rule bg-canvas/95 px-3.5 py-2 text-primary shadow-xl shadow-black/35 backdrop-blur-md transition-transform hover:scale-105 active:scale-95"
          style={{
            zIndex: layer,
            bottom: 'calc(var(--sab, 0px) + 76px)',
            right: 'calc(var(--sar, 0px) + 1rem)',
          }}
        >
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
            <ListVideo size={13} strokeWidth={2} />
          </span>
          <span className="font-mono text-meta font-normal tracking-[0.03em]">嗅探 {resources.length}</span>
        </button>
      )}

      {open && (
        <div
          data-theme="dark"
          className="ink-player-resource-dialog fixed inset-0 z-[100] flex items-center justify-center bg-canvas/40 p-4"
          role="presentation"
          style={{
            zIndex: layer,
            paddingTop: 'max(var(--sat, 0px) + 12px, 16px)',
            paddingBottom: 'max(var(--sab, 0px) + 12px, 16px)',
          }}
          data-no-page-tap=""
          onClick={onToggle}
        >
          <div
            ref={dialogRef}
            tabIndex={dialogRef ? -1 : undefined}
            onKeyDown={event => {
              if (dialogRef && event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                onToggle()
              }
            }}
            role="dialog"
            aria-modal="true"
            aria-label={`已嗅探到 ${resources.length} 个资源`}
            className="ink-player-resource-panel flex max-h-full w-full max-w-sm flex-col overflow-hidden rounded-card border border-rule bg-raised shadow-[var(--shadow-lift)]"
            style={{ outline: dialogRef ? 'none' : undefined }}
            onClick={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {/* 标题行按基线对齐：标题与右侧计数同一条基线 */}
            <div className="flex shrink-0 items-end justify-between gap-2 border-b border-rule/50 px-5 pt-3 pb-3">
              <h3 className="min-w-0 font-display text-heading font-normal text-primary">
                已嗅探到资源
              </h3>
              <span className="shrink-0 font-mono text-label text-primary/55">{resources.length} 个</span>
            </div>
            <ul className="scroll-hidden min-h-0 flex-1 divide-y divide-rule overflow-y-auto overscroll-contain">
              {resources.map((resource, index) => (
                <li key={`${resource.id || resource.url}:${index}`}>
                  <MediaResourceRow
                    resource={resource}
                    index={index}
                    fallbackTitle={resources.length === 1 ? fallbackTitle : undefined}
                    onSelect={() => selectResource(resource)}
                  />
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </>
  )
}

export function MediaResourceScreen({
  title,
  resources,
  activeResource,
  onClose,
  onSelect,
  children,
}: {
  title?: string
  resources: MediaResourceDescriptor[]
  activeResource: MediaResourceDescriptor
  onClose: () => void
  onSelect: (resource: MediaResourceDescriptor) => void
  children: ReactNode
}) {
  useHardwareBackLayer(true, () => {
    onClose()
    return true
  })
  useEffect(() => lockBodyScroll(), [])

  return (
    <div
      data-media-resource-screen=""
      data-no-page-tap=""
      data-theme="dark"
      role="dialog"
      aria-modal="true"
      aria-label="媒体资源"
      className="fixed inset-0 z-[110] bg-canvas text-primary"
    >
      <div className="mx-auto flex h-full w-full max-w-3xl flex-col bg-canvas">
        <header
          className="flex shrink-0 items-center gap-2 border-b border-rule/70 bg-raised px-2.5 pb-2"
          style={{ paddingTop: 'calc(var(--sat, 0px) + 8px)' }}
        >
          <button
            type="button"
            aria-label="返回文章"
            title="返回文章"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-primary transition-colors hover:bg-primary/5 active:bg-primary/10"
          >
            <ChevronLeft size={24} strokeWidth={2} />
          </button>
          <div className="min-w-0 flex-1">
            <div className="font-display text-heading font-normal leading-tight text-primary">媒体资源</div>
            {title && <div className="mt-0.5 truncate text-meta text-primary/50">{title}</div>}
          </div>
          <span className="shrink-0 rounded-full border border-rule px-2.5 py-1 font-mono text-label text-secondary">
            {resources.length} 个资源
          </span>
        </header>

        <div className="shrink-0 bg-[var(--media-letterbox)]">
          <MediaResourcePageProvider suppressOverlay>
            {children}
          </MediaResourcePageProvider>
        </div>

        <section className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-raised">
          <div className="sticky top-0 z-[1] flex items-end justify-between gap-3 border-b border-rule/60 bg-raised/95 px-5 py-3 backdrop-blur-md">
            <div>
              <h2 className="font-display text-body font-normal text-primary">嗅探资源</h2>
              <p className="mt-0.5 text-label text-primary/45">优先显示已确认画质；候选线路会标明待确认</p>
            </div>
            <span className="font-mono text-label text-primary/45">{resources.length}</span>
          </div>
          <ul
            className="divide-y divide-rule/70"
            style={{ paddingBottom: 'calc(var(--sab, 0px) + 20px)' }}
          >
            {resources.map((resource, index) => (
              <li key={`${resource.id || resource.url}:${index}`}>
                <MediaResourceRow
                  resource={resource}
                  index={index}
                  fallbackTitle={resources.length === 1 ? title : undefined}
                  active={isSameResource(resource, activeResource)}
                  onSelect={() => onSelect(resource)}
                />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
