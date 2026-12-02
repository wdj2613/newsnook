import type { ReactNode } from 'react'
import { Copy, FileDown, Globe, Languages, MessageSquare, RefreshCw, Share2, X, type LucideIcon } from 'lucide-react'

/** 翻译这一行的状态：正文是否就绪、当前是否在翻、有没有译文以及用哪种显示方式。 */
export interface ReaderMoreMenuTranslation {
  ready: boolean
  state: 'idle' | 'loading' | 'error'
  /** null 表示还没有译文；否则是当前的显示方式。 */
  mode: 'original' | 'compare' | 'replace' | null
}

interface Props {
  open: boolean
  /** 有原文地址时才允许浏览器核对与复制链接 */
  hasOriginUrl: boolean
  canExportMarkdown: boolean
  exportingMarkdown: boolean
  translation: ReaderMoreMenuTranslation
  canComment: boolean
  commentCount?: number
  /** 朗读、速读这类仍需与顶栏同一套状态的动作，按菜单行的样子接在列表末尾。 */
  extraActions?: ReactNode
  onClose: () => void
  onShare: () => void
  onCopyLink: () => void
  onExportMarkdown: () => void
  onOpenOriginal: () => void
  onReextract: () => void
  onTranslation: () => void
  onComments: () => void
  onSelectTranslationMode: (mode: 'original' | 'compare' | 'replace') => void
}

interface ActionRowProps {
  icon: LucideIcon
  title: string
  caption: string
  disabled?: boolean
  onClick: () => void
}

function ActionRow({ icon: Icon, title, caption, disabled, onClick }: ActionRowProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="group flex min-h-[72px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-paper/5 active:bg-paper/8 disabled:cursor-default disabled:opacity-40"
    >
      <Icon size={18} strokeWidth={1.65} className="shrink-0 text-paper-muted transition-colors group-hover:text-paper" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-ui font-medium leading-[1.4] text-paper">{title}</span>
        <span className="mt-1 block text-meta leading-[1.5] text-paper-muted">{caption}</span>
      </span>
    </button>
  )
}

const TRANSLATION_MODE_LABEL: Record<'original' | 'compare' | 'replace', string> = {
  original: '查看原文',
  compare: '双语对照',
  replace: '仅显示译文',
}

/**
 * 阅读器溢出菜单：顶栏只留返回 / 大字来源 / 同行小字 / 收藏 / 稍后读 / 三点，
 * 翻译、跟贴、分享、导出、核对原文、重新抽取都收到这里，避免小屏顶栏挤到点不准。
 */
export function ReaderMoreMenu({
  open,
  hasOriginUrl,
  canExportMarkdown,
  exportingMarkdown,
  translation,
  canComment,
  commentCount,
  extraActions,
  onClose,
  onShare,
  onCopyLink,
  onExportMarkdown,
  onOpenOriginal,
  onReextract,
  onTranslation,
  onComments,
  onSelectTranslationMode,
}: Props) {
  if (!open) return null

  return (
    <div className="absolute inset-0 z-40 flex flex-col justify-end" data-no-page-tap>
      <button
        type="button"
        aria-label="关闭更多菜单"
        className="absolute inset-0 bg-canvas/35"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-label="更多操作"
        className="relative z-10 mx-auto max-h-[85vh] w-full shrink-0 overflow-y-auto rounded-t-[22px] border-t border-haze bg-ink pt-3 shadow-[0_-12px_36px_rgba(0,0,0,0.12)] sm:mb-5 sm:max-w-[620px] sm:rounded-[22px] sm:border"
        style={{ paddingBottom: 'calc(var(--sab) + 12px)' }}
      >
        <div className="page-x mx-auto w-full max-w-[620px] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-body font-semibold tracking-[-0.015em] text-paper">更多操作</span>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="flex h-9 w-9 items-center justify-center rounded-full text-paper-muted transition-colors hover:bg-paper/5 hover:text-paper"
            >
              <X size={16} strokeWidth={1.7} />
            </button>
          </div>

          <div className="divide-y divide-haze/75 overflow-hidden rounded-[16px] border border-haze bg-ink-raised/45">
            <ActionRow
              icon={Languages}
              title={translation.mode ? '译文显示方式' : '翻译正文'}
              caption={
                translation.state === 'loading'
                  ? '正在生成译文，再点一次可取消'
                  : translation.state === 'error'
                    ? '上次翻译没成功，可重试或换引擎'
                    : translation.mode
                      ? `${TRANSLATION_MODE_LABEL[translation.mode]} · 原文 / 双语 / 译文随时切换`
                      : translation.ready
                        ? '生成译文，支持双语对照与仅看译文'
                        : '正文加载完成后可翻译'
              }
              disabled={!translation.ready}
              onClick={onTranslation}
            />
            {translation.mode && (
              <div className="flex items-center gap-1 px-4 py-3" role="group" aria-label="译文显示方式">
                {(['original', 'compare', 'replace'] as const).map((mode) => {
                  const selected = translation.mode === mode
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onSelectTranslationMode(mode)}
                      className={`min-h-9 flex-1 rounded-[9px] border px-2 text-meta font-medium transition-colors ${
                        selected
                          ? 'border-cinnabar/45 bg-cinnabar/15 text-cinnabar-soft'
                          : 'border-haze text-paper-muted hover:bg-paper/5 hover:text-paper'
                      }`}
                    >
                      {TRANSLATION_MODE_LABEL[mode]}
                    </button>
                  )
                })}
              </div>
            )}
            {canComment && (
              <ActionRow
                icon={MessageSquare}
                title="跟贴"
                caption={
                  commentCount != null && commentCount > 0
                    ? `${commentCount} 条跟贴`
                    : '查看这篇的跟贴与讨论'
                }
                onClick={onComments}
              />
            )}
            <ActionRow
              icon={Share2}
              title="分享文章"
              caption="先看分享卡片，再交给系统分享面板"
              onClick={onShare}
            />
            <ActionRow
              icon={FileDown}
              title="导出 Markdown"
              caption={
                exportingMarkdown
                  ? '正在整理原文正文…'
                  : canExportMarkdown
                    ? '保留正文结构与原文链接，便于存档或交给 AI 分析'
                    : '正文加载完成后可导出'
              }
              disabled={!canExportMarkdown || exportingMarkdown}
              onClick={onExportMarkdown}
            />
            <ActionRow
              icon={Copy}
              title="复制链接"
              caption={hasOriginUrl ? '复制站内分享链接到剪贴板' : '这篇没有原文地址'}
              disabled={!hasOriginUrl}
              onClick={onCopyLink}
            />
            <ActionRow
              icon={Globe}
              title="在浏览器核对原文"
              caption={hasOriginUrl ? '查看来源网站上的文章' : '这篇没有原文地址'}
              disabled={!hasOriginUrl}
              onClick={onOpenOriginal}
            />
            <ActionRow
              icon={RefreshCw}
              title="重新抽取正文"
              caption="排版异常或内容缺失时再抓一次"
              onClick={onReextract}
            />
            {extraActions}
          </div>
        </div>
      </div>
    </div>
  )
}
