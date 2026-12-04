import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Copy, FileDown, Globe, Languages, MessageSquare, RefreshCw, Share2, type LucideIcon } from 'lucide-react'

import { useHardwareBackLayer } from '../hooks/useHardwareBackLayer'
import { resolveContextMenuPosition } from '../lib/contextActions'

/** 翻译这一行的状态：正文是否就绪、当前是否在翻、有没有译文以及用哪种显示方式。 */
export interface ReaderMoreMenuTranslation {
  ready: boolean
  state: 'idle' | 'loading' | 'error'
  /** null 表示还没有译文；否则是当前的显示方式。 */
  mode: 'original' | 'compare' | 'replace' | null
}

/**
 * 卡片宽度：契约要求右上角二级菜单 240–300px。
 * 取 280 是为了「在浏览器核对原文」这类长文案单行放得下，同时窄屏 320px 也不出界。
 */
const MENU_WIDTH_PX = 280
/**
 * 与 lib/contextActions 的口径一致：离屏幕边缘至少 12px；
 * 与三点按钮之间留 8px（CONTEXT_MENU_GAP_PX 同一数值，仅用于推算下方剩余高度）。
 */
const ANCHOR_GAP_PX = 8
const VIEWPORT_EDGE_PX = 12

interface Props {
  open: boolean
  /** 打开菜单的三点按钮：卡片锚在它的右下方，右边缘与它对齐。 */
  anchorRef?: RefObject<HTMLElement | null>
  /** 有原文地址时才允许浏览器核对与复制链接 */
  hasOriginUrl: boolean
  canExportMarkdown: boolean
  exportingMarkdown: boolean
  translation: ReaderMoreMenuTranslation
  canComment: boolean
  commentCount?: number
  /** 速读、朗读这类依赖阅读器状态的动作用同一种单行行样式接在列表末尾。 */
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

export interface ReaderMoreMenuItemProps {
  icon: LucideIcon
  title: string
  /** 单行菜单不排第二行：补充说明只进 title 属性，指到或长按可读。 */
  hint?: string
  /** 右侧计数徽标（跟贴数这类）；没有就不占位。 */
  badge?: string | number
  disabled?: boolean
  onClick: () => void
}

/**
 * 菜单里的单行动作：图标 + 标题 +（可选）右侧徽标。
 *
 * 行的骨架（44px 高、10px 内边距、14px 字号、单行省略）由共享
 * `.titlebar-more-menu button` 提供，因此与速闻分类轨、设置页标题栏的三点菜单
 * 是同一套尺寸与配色；这里只补图标与徽标（速读/朗读由阅读器自己拼同样的行）。
 */
function ReaderMoreMenuItem({
  icon: Icon,
  title,
  hint,
  badge,
  disabled,
  onClick,
}: ReaderMoreMenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      title={hint}
      className="disabled:cursor-default disabled:opacity-40"
    >
      <Icon size={18} strokeWidth={1.65} aria-hidden className="shrink-0 text-secondary" />
      <span className="min-w-0 flex-1 truncate">{title}</span>
      {badge != null && badge !== '' ? (
        <span className="shrink-0 font-mono text-meta text-secondary">{badge}</span>
      ) : null}
    </button>
  )
}

const TRANSLATION_MODE_LABEL: Record<'original' | 'compare' | 'replace', string> = {
  original: '查看原文',
  compare: '双语对照',
  replace: '仅显示译文',
}

/** 分段里只放「原文 / 双语 / 译文」两个字的短标签，完整说法留给 aria-label。 */
const TRANSLATION_MODE_SHORT: Record<'original' | 'compare' | 'replace', string> = {
  original: '原文',
  compare: '双语',
  replace: '译文',
}

const TRANSLATION_MODES = ['original', 'compare', 'replace'] as const

/**
 * 阅读器「更多操作」：普通的右上角二级菜单，锚在三点按钮右下方——
 * 不是从屏幕底部升起的抽屉，不是居中对话框，也没有整屏蒙层与滚动锁。
 *
 * 顶栏只留返回 / 大字来源 / 收藏 / 稍后读 / 三点；翻译、跟贴、分享、导出、
 * 核对原文、重新抽取、速读、朗读都收进这里，避免小屏顶栏挤到点不准。
 *
 * 关闭方式三件套：点卡片外面、Esc、Android 返回键。
 * 菜单项一律单行（说明文字进 title 属性），320px 窄屏也不换行。
 */
export function ReaderMoreMenu({
  open,
  anchorRef,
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
  const cardRef = useRef<HTMLDivElement | null>(null)
  const [cardBox, setCardBox] = useState<{
    left: number
    top: number
    width: number
    maxHeight: number
  } | null>(null)

  // Android 返回键先于 App 的导航链拿到返回动作（registerHardwareBackLayer 是 LIFO）。
  useHardwareBackLayer(open, () => {
    onClose()
    return true
  })

  useLayoutEffect(() => {
    if (!open) return
    const card = cardRef.current
    const trigger = anchorRef?.current
    if (!card || !trigger) return

    const place = () => {
      const viewportWidth = window.innerWidth
      const viewportHeight = window.innerHeight
      // 测试 DOM（linkedom）没有视口尺寸：直接交给样式里的默认位置，不做计算。
      if (!viewportWidth || !viewportHeight) return
      const rect = trigger.getBoundingClientRect()
      if (!rect.width && !rect.height) return
      // 320px 这类窄屏放不下 280px 时收窄到「视口减去两侧贴边」，单行文案再靠省略号截断，
      // 保证不横向出界，也不会把菜单挤成多行。
      const width = Math.min(MENU_WIDTH_PX, viewportWidth - VIEWPORT_EDGE_PX * 2)
      if (width <= 0) return
      // 量一次内容自然高度（临时松开限高），好让共享定位函数判断放下放不下。
      const previousMaxHeight = card.style.maxHeight
      card.style.maxHeight = 'none'
      const naturalHeight = card.getBoundingClientRect().height
      card.style.maxHeight = previousMaxHeight
      // 顶栏三点菜单永远从按钮下方展开：把「按钮下方还剩多少」当作上报高度，
      // 共享函数就会判定为 below 并把 top 贴在按钮下沿，放不下时由卡片内部滚动。
      const roomBelow = Math.max(1, viewportHeight - rect.bottom - ANCHOR_GAP_PX - VIEWPORT_EDGE_PX)
      const next = resolveContextMenuPosition(
        { x: rect.right, y: rect.bottom },
        { width, height: Math.min(Math.max(naturalHeight, 1), roomBelow) },
        { width: viewportWidth, height: viewportHeight },
      )
      // 共享函数的横向判定是「锚点外侧展开」（长按菜单的用法）；顶栏三点菜单要求右边缘
      // 与按钮右边缘对齐，所以只取它的纵向判定，横向在贴边约束内自己贴右。
      const left = Math.max(
        VIEWPORT_EDGE_PX,
        Math.min(viewportWidth - width - VIEWPORT_EDGE_PX, rect.right - width),
      )
      // 从纵向定位结果反推可用高度：菜单本身超出就打内部滚动，绝不把页面顶出可视区。
      const maxHeight = Math.max(0, viewportHeight - next.top - VIEWPORT_EDGE_PX)
      setCardBox({ left, top: next.top, width, maxHeight })
    }

    place()
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('resize', place)
      setCardBox(null)
    }
  }, [anchorRef, open])

  useEffect(() => {
    if (!open) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    // 打开即落到第一项：键盘与读屏用户不必先摸过整条顶栏；关闭时把焦点还给三点按钮。
    cardRef.current?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus?.({ preventScroll: true })
    // 点卡片外面收起。与 TitleBar 的三点菜单同一套做法：文档级 pointerdown，
    // 不加可见蒙层、不锁页面滚动；点回三点按钮本身交给它的 onClick 切换。
    const closeOnOutside = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (cardRef.current?.contains(target)) return
      if (anchorRef?.current?.contains(target)) return
      onClose()
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onClose()
    }
    document.addEventListener('pointerdown', closeOnOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside)
      document.removeEventListener('keydown', closeOnEscape)
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus({ preventScroll: true })
      }
    }
  }, [anchorRef, onClose, open])

  if (!open) return null

  /** 点中任一项都先收起菜单再执行（ReaderScreen 侧重复的 onClose 无副作用）。 */
  const run = (action: () => void) => () => {
    onClose()
    action()
  }

  const translationHint =
    translation.state === 'loading'
      ? '正在生成译文，再点一次可取消'
      : translation.state === 'error'
        ? '上次翻译没成功，可重试或换引擎'
        : translation.mode
          ? `${TRANSLATION_MODE_LABEL[translation.mode]} · 原文 / 双语 / 译文随时切换`
          : translation.ready
            ? '生成译文，支持双语对照与仅看译文'
            : '正文加载完成后可翻译'

  /**
   * 方向键在菜单项之间循环、Home/End 跳到首尾——与 ContextActionMenu 的 moveFocus 同一套行为。
   *
   * 选择器用前缀 `[role^="menuitem"]`：翻译这类普通项是 menuitem，译文显示方式三档是
   * menuitemradio，朗读是 menuitemcheckbox。写死列举会漏角色（朗读曾因此只能靠 Tab 到达），
   * 前缀匹配则是「以后再加 menuitem* 子类也自动进入方向键链路」。
   *
   * 与 ContextActionMenu 唯一的差别：焦点落在卡片本身（点开菜单但还没落到任何项）时按 ArrowUp，
   * 这里落到末项，ContextActionMenu 的取模算式则落到倒数第二。这是有意为之——末项就是列表中
   * 视觉上最后一个动作，从「没有焦点」向上找最近的一项自然是最后一项；anchor test 里用
   * 「焦点在卡片上按 ArrowUp 落末项」的断言固定这条语义，避免被当成 bug 顺手改掉。
   */
  const moveFocus = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]'),
    ).filter((item) => !item.disabled)
    if (!items.length) return
    event.preventDefault()
    const current = items.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : event.key === 'ArrowUp'
            ? (current <= 0 ? items.length : current) - 1
            : (current + 1) % items.length
    items[next]?.focus()
  }

  return createPortal(
    // 直接挂在 body 上按视口定位：没有全屏包装层，也就没有看不见的点击拦截层。
    <div
      ref={cardRef}
      role="menu"
      aria-label="更多操作"
      data-no-page-tap
      onKeyDown={moveFocus}
      // 卡片挂在 body 上，超出 .editorial-app-shell 的作用域，共享的 :focus-visible
      // 描边够不到它，所以在卡片上自带一份：键盘与读屏用户始终能看见焦点落在哪一项。
      className="titlebar-more-menu overflow-y-auto overscroll-contain [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-offset-2 [&_button:focus-visible]:outline-primary"
      style={{
        // 共享 .titlebar-more-menu 给的是相对触发器定位；这里改为按视口绝对定位，
        // 只覆盖 position/top/right，其余（13px 圆角、描边、阴影、单行行骨架）保留。
        position: 'fixed',
        right: 'auto',
        // 卡片挂在 body 上，脱离顶栏的层叠上下文：给足层级，别被阅读器壳或浮层压住。
        zIndex: 80,
        left: cardBox ? cardBox.left : undefined,
        top: cardBox ? cardBox.top : undefined,
        width: cardBox ? cardBox.width : MENU_WIDTH_PX,
        maxWidth: `calc(100vw - ${VIEWPORT_EDGE_PX * 2}px)`,
        maxHeight: cardBox ? cardBox.maxHeight : undefined,
        // 位置算出来之前先别让卡片在默认位置闪一下。
        visibility: cardBox ? 'visible' : 'hidden',
      }}
    >
      <ReaderMoreMenuItem
        icon={Languages}
        title={translation.mode ? '译文显示方式' : '翻译正文'}
        hint={translationHint}
        disabled={!translation.ready}
        onClick={run(onTranslation)}
      />
      {translation.mode && (
        <div className="flex items-center gap-1 px-1 pb-1" role="group" aria-label="译文显示方式">
          {TRANSLATION_MODES.map((mode) => {
            const selected = translation.mode === mode
            return (
              <button
                key={mode}
                type="button"
                role="menuitemradio"
                aria-label={TRANSLATION_MODE_LABEL[mode]}
                aria-checked={selected}
                onClick={run(() => onSelectTranslationMode(mode))}
                className="flex-1 justify-center"
              >
                {selected ? (
                  <span className="size-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
                ) : null}
                <span className={selected ? 'font-semibold text-primary' : ''}>{TRANSLATION_MODE_SHORT[mode]}</span>
              </button>
            )
          })}
        </div>
      )}
      {canComment && (
        <ReaderMoreMenuItem
          icon={MessageSquare}
          title="跟贴"
          hint={commentCount != null && commentCount > 0 ? `${commentCount} 条跟贴` : '查看这篇的跟贴与讨论'}
          badge={commentCount != null && commentCount > 0 ? commentCount : undefined}
          onClick={run(onComments)}
        />
      )}
      <ReaderMoreMenuItem
        icon={Share2}
        title="分享文章"
        hint="先看分享卡片，再交给系统分享面板"
        onClick={run(onShare)}
      />
      <ReaderMoreMenuItem
        icon={FileDown}
        title="导出 Markdown"
        hint={
          exportingMarkdown
            ? '正在整理原文正文…'
            : canExportMarkdown
              ? '保留正文结构与原文链接，便于存档或交给 AI 分析'
              : '正文加载完成后可导出'
        }
        disabled={!canExportMarkdown || exportingMarkdown}
        onClick={run(onExportMarkdown)}
      />
      <ReaderMoreMenuItem
        icon={Copy}
        title="复制链接"
        hint={hasOriginUrl ? '复制站内分享链接到剪贴板' : '这篇没有原文地址'}
        disabled={!hasOriginUrl}
        onClick={run(onCopyLink)}
      />
      <ReaderMoreMenuItem
        icon={Globe}
        title="在浏览器核对原文"
        hint={hasOriginUrl ? '查看来源网站上的文章' : '这篇没有原文地址'}
        disabled={!hasOriginUrl}
        onClick={run(onOpenOriginal)}
      />
      <ReaderMoreMenuItem
        icon={RefreshCw}
        title="重新抽取正文"
        hint="排版异常或内容缺失时再抓一次"
        onClick={run(onReextract)}
      />
      {extraActions}
    </div>,
    document.body,
  )
}
