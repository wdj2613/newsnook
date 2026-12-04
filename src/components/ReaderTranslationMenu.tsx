import { memo, useEffect } from 'react'
import { Check, Columns2, FileText, Languages, RefreshCw, Settings, Undo2, X } from 'lucide-react'

import { Button } from './Button'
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
      <div className="relative z-10 flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-dialog bg-raised shadow-[var(--shadow-lift)]">
        <div className="scroll-hidden min-h-0 w-full space-y-3 overflow-y-auto overscroll-contain p-3">
          {/* 顶栏：标题与关闭按钮 */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-primary">
              <span className="flex size-7 items-center justify-center rounded-control bg-accent/15 text-accent">
                <Languages size={16} strokeWidth={2} />
              </span>
              <div>
                <h3 className="text-heading font-semibold text-primary">
                  译文呈现方式
                </h3>
                <p className="text-label text-secondary">
                  {sourceLang} → {targetLang} · {providerName}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭菜单"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-secondary transition-colors active:bg-pressed"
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
                  className={`flex min-h-[68px] w-full items-center justify-between rounded-control px-4 py-3 text-left transition-colors active:bg-pressed ${
                    selected ? 'bg-accent-wash' : 'bg-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`flex size-9 shrink-0 items-center justify-center rounded-control transition-colors ${
                        selected ? 'font-semibold text-primary' : 'text-secondary'
                      }`}
                    >
                      <Icon size={17} strokeWidth={selected ? 2.2 : 1.7} />
                    </div>
                    <div className="min-w-0">
                      <div
                        className={`text-heading leading-tight ${
                          selected ? 'font-semibold text-primary' : 'font-normal text-primary'
                        }`}
                      >
                        {title}
                      </div>
                      <div className="mt-0.5 text-ui text-secondary">
                        {caption}
                      </div>
                    </div>
                  </div>
                  {selected && (
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full text-accent">
                      <Check size={14} strokeWidth={2.4} />
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          {/* 报错重试条 */}
          {hasError && onRetry && (
            <div className="flex items-center justify-between gap-2 rounded-control bg-sunken p-3 text-ui text-primary">
              <span className="min-w-0 truncate text-danger">{errorMessage || '部分内容翻译失败'}</span>
              <Button
                variant="secondary"
                icon={<RefreshCw size={16} strokeWidth={2} aria-hidden />}
                onClick={onRetry}
              >
                重试
              </Button>
            </div>
          )}

          {/* 底部设置入口 */}
          {onOpenSettings && (
            <div className="flex justify-end pt-1">
              <Button
                variant="secondary"
                icon={<Settings size={16} strokeWidth={1.8} aria-hidden />}
                onClick={() => {
                  onClose()
                  onOpenSettings()
                }}
              >
                翻译引擎与偏好设置
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
})
