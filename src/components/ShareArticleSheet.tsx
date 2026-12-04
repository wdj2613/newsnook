import { useEffect } from 'react'
import { Copy, Share2, X } from 'lucide-react'

import { openContentLink } from '../features/browser/browserOpen'
import { shareUrlDisplay } from '../lib/shareLink'
import { articleRelativeTime } from '../lib/time'

interface Props {
  open: boolean
  title: string
  sourceName: string
  summary?: string
  publishedAt: number
  hasRealDate: boolean
  /** 站内短链，卡片与系统面板用的是同一个地址 */
  shareUrl: string
  /** 出版社域名，只作说明文字，不是分享出去的主链接 */
  originHost?: string
  onClose: () => void
  onShare: () => void
  onCopy: () => void
}

const SHEET_SECONDARY_CLASS =
  'flex flex-1 items-center justify-center gap-1.5 rounded-full border border-rule px-4 py-2.5 font-mono text-meta text-secondary transition-colors hover:text-primary'

const SHEET_PRIMARY_CLASS =
  'flex flex-1 items-center justify-center gap-1.5 rounded-full border border-accent-strong bg-accent-strong px-4 py-2.5 font-mono text-meta font-semibold text-accent-on transition-opacity hover:opacity-90'

/**
 * 分享预览：先在应用内按现有 paper 主题排一张卡片，确认后再调系统面板。
 * 卡片只用主题变量着色，明暗与强调色都跟着 data-theme / data-accent 走。
 * 呈现为居中对话框：不再从屏幕底部升起，Esc / 点遮罩 / 系统返回都能关。
 */
export function ShareArticleSheet({
  open,
  title,
  sourceName,
  summary,
  publishedAt,
  hasRealDate,
  shareUrl,
  originHost,
  onClose,
  onShare,
  onCopy,
}: Props) {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, open])

  if (!open) return null

  const time = articleRelativeTime({ publishedAt, hasRealDate })

  return (
    <div
      className="absolute inset-0 z-50 flex items-center justify-center p-4"
      style={{ paddingTop: 'max(var(--sat) + 12px, 16px)', paddingBottom: 'max(var(--sab) + 12px, 16px)' }}
      data-no-page-tap
    >
      <button
        type="button"
        aria-label="关闭分享卡片"
        className="absolute inset-0 bg-canvas/40"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="分享文章"
        className="relative z-10 flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-card border border-rule bg-raised shadow-[var(--shadow-lift)]"
      >
        <div className="page-x scroll-hidden min-h-0 w-full space-y-3 overflow-y-auto overscroll-contain pt-3 pb-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-body text-label tracking-[0.16em] text-secondary">
              分享这篇
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="flex h-8 w-8 items-center justify-center text-secondary"
            >
              <X size={16} strokeWidth={1.7} />
            </button>
          </div>

          <article className="overflow-hidden rounded-card border border-rule bg-raised">
            <span className="block h-px bg-accent/35" aria-hidden />
            <div className="space-y-2.5 px-4 py-4">
              <div className="flex items-center gap-2 font-mono text-label tracking-[0.14em] text-secondary">
                {sourceName && <span className="truncate font-semibold text-primary">{sourceName}</span>}
                {sourceName && <span aria-hidden>·</span>}
                <span className="truncate">{time}</span>
              </div>

              <h3 className="line-clamp-3 font-display text-heading leading-[1.5] text-primary">
                {title}
              </h3>

              {summary && (
                <p className="line-clamp-2 text-meta leading-relaxed text-secondary">
                  {summary}
                </p>
              )}

              <div className="flex items-center gap-2.5 border-t border-rule/60 pt-3">
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control bg-accent-wash font-display text-ui leading-none text-primary"
                  aria-hidden
                >
                  闻
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-meta text-primary">有所闻X · NewsNook</span>
                  {/* 卡片里的链接可直接点开，方便自己确认这条分享是通的 */}
                  <a
                    href={shareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(event) => {
                      if (openContentLink(shareUrl)) event.preventDefault()
                    }}
                    title={shareUrl}
                    className="mt-0.5 block truncate font-mono text-label text-secondary underline-offset-2 hover:font-semibold hover:text-primary hover:underline"
                  >
                    {shareUrlDisplay(shareUrl)}
                  </a>
                </span>
              </div>
            </div>
          </article>

          <p className="font-body text-label leading-relaxed text-secondary">
            链接打开后在「有所闻X」网页版站内读全文
            {originHost ? ` · 原文来自 ${originHost}` : ''}
            <br />
            每次分享都是一条新链接，聊天里已发出的旧消息预览不会更新
          </p>

          <div className="flex items-center gap-2.5">
            <button type="button" onClick={onCopy} className={SHEET_SECONDARY_CLASS}>
              <Copy size={14} strokeWidth={1.7} />
              复制链接
            </button>
            <button type="button" onClick={onShare} className={SHEET_PRIMARY_CLASS}>
              <Share2 size={14} strokeWidth={1.8} />
              分享
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
