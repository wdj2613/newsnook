import { memo, useEffect } from 'react'
import { Check, Columns2, FileText, Languages, RefreshCw, Settings, Undo2, X } from 'lucide-react'

import { haptics } from '../lib/haptics'
import {
  translationLanguageLabel,
  translationProviderLabel,
} from '../features/translation/config'
import type { TranslationPrefs } from '../features/translation/types'

export type ReaderTranslationMode = 'original' | 'compare' | 'replace'

interface Props {
  open: boolean
  onClose: () => void
  currentMode: ReaderTranslationMode
  onSelectMode: (mode: ReaderTranslationMode) => void
  translationPrefs: TranslationPrefs
  resolvedSourceLanguage?: string
  hasError?: boolean
  errorMessage?: string
  onRetry?: () => void
  onOpenSettings?: () => void
}

/**
 * 译文呈现方式：居中对话框。
 * 弹层统一从屏幕中间出现（不再从下方升起），内容自身滚动，
 * 最大高度扣掉顶部/底部安全区，长文案不会溢出到状态栏或手势条。
 */
export const ReaderTranslationMenu = memo(function ReaderTranslationMenu({
  open,
  onClose,
  currentMode,
  onSelectMode,
  translationPrefs,
  resolvedSourceLanguage,
  hasError,
  errorMessage,
  onRetry,
  onOpenSettings,
}: Props) {
  useEffect(() => {
    if (!open) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  const handleModeChange = (mode: ReaderTranslationMode) => {
    if (mode !== currentMode) {
      void haptics.selection()
      onSelectMode(mode)
    }
    onClose()
  }

  const sourceLang =
    resolvedSourceLanguage ||
    (translationPrefs.sourceLanguage === 'auto'
      ? '自动识别'
      : translationLanguageLabel(translationPrefs.sourceLanguage))
  const targetLang = translationLanguageLabel(translationPrefs.targetLanguage)
  const providerName = translationProviderLabel(translationPrefs.provider)

  const MODES: Array<{
    id: ReaderTranslationMode
    title: string
    caption: string
    Icon: typeof Columns2
  }> = [
    {
      id: 'compare',
      title: '双语对照',
      caption: '原文与译文逐段并列，对照研读',
      Icon: Columns2,
    },
    {
      id: 'replace',
      title: '仅显示译文',
      caption: '全文纯译文，沉浸流畅阅读',
      Icon: FileText,
    },
    {
      id: 'original',
      title: '查看原文',
      caption: '保留原始外文完整排版',
      Icon: Undo2,
    },
  ]

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ paddingTop: 'max(var(--sat) + 12px, 16px)', paddingBottom: 'max(var(--sab) + 12px, 16px)' }}
      data-no-page-tap
      role="dialog"
      aria-modal="true"
      aria-label="译文显示方式"
    >
      {/* 遮罩背景：半透明，点击任意空白区域关闭菜单 */}
      <button
        type="button"
        aria-label="关闭翻译菜单"
        className="absolute inset-0 bg-canvas/60 backdrop-blur-xs"
        onClick={onClose}
      />

      {/* 居中对话框：实体不透明背景，杜绝正文文字穿透；内容自身滚动 */}
      <div className="relative z-10 flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-haze bg-ink-raised shadow-[var(--shadow-lift)]">
        <div className="page-x scroll-hidden min-h-0 w-full space-y-3 overflow-y-auto overscroll-contain pt-4 pb-4">
          {/* 顶栏：标题与关闭按钮 */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-paper">
              <span className="flex size-7 items-center justify-center rounded-lg bg-cinnabar/15 text-cinnabar">
                <Languages size={16} strokeWidth={2} />
              </span>
              <div>
                <h3 className="font-display text-body font-semibold text-paper">
                  译文呈现方式
                </h3>
                <p className="font-mono text-label text-paper-faint">
                  {sourceLang} → {targetLang} · {providerName}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭菜单"
              className="flex size-8 items-center justify-center rounded-full text-paper-muted hover:bg-paper/10 hover:text-paper transition"
            >
              <X size={18} strokeWidth={1.8} />
            </button>
          </div>

          {/* 模式选择列表 */}
          <div className="space-y-2" role="radiogroup" aria-label="阅读呈现模式">
            {MODES.map(({ id, title, caption, Icon }) => {
              const selected = currentMode === id
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => handleModeChange(id)}
                  className={`flex w-full items-center justify-between rounded-2xl border p-3.5 text-left transition-all active:scale-[0.99] ${
                    selected
                      ? 'border-cinnabar bg-cinnabar/10 shadow-xs ring-1 ring-cinnabar/40'
                      : 'border-haze bg-paper/5 hover:border-paper/20 hover:bg-paper/10'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                        selected
                          ? 'bg-cinnabar text-white shadow-xs'
                          : 'bg-haze text-paper-muted'
                      }`}
                    >
                      <Icon size={17} strokeWidth={selected ? 2.2 : 1.7} />
                    </div>
                    <div className="min-w-0">
                      <div
                        className={`font-display text-ui leading-tight ${
                          selected ? 'font-semibold text-paper' : 'font-medium text-paper'
                        }`}
                      >
                        {title}
                      </div>
                      <div className="mt-1 font-mono text-meta text-paper-faint">
                        {caption}
                      </div>
                    </div>
                  </div>
                  {selected && (
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-cinnabar/15 text-cinnabar">
                      <Check size={14} strokeWidth={2.4} />
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          {/* 报错重试条 */}
          {hasError && onRetry && (
            <div className="rounded-xl border border-cinnabar/40 bg-cinnabar/10 p-3 text-meta text-cinnabar-soft flex items-center justify-between gap-2">
              <span className="truncate">{errorMessage || '部分内容翻译失败'}</span>
              <button
                type="button"
                onClick={onRetry}
                className="shrink-0 font-medium underline hover:text-cinnabar flex items-center gap-1.5"
              >
                <RefreshCw size={12} strokeWidth={2} /> 重试
              </button>
            </div>
          )}

          {/* 底部设置入口 */}
          {onOpenSettings && (
            <div className="pt-1 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  onClose()
                  onOpenSettings()
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-haze text-paper-muted hover:text-paper hover:border-paper/30 font-body text-meta transition"
              >
                <Settings size={13} strokeWidth={1.8} />
                <span>翻译引擎与偏好设置</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
})
