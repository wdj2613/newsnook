import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  CircleMinus,
  FolderInput,
  Pencil,
  PencilLine,
} from 'lucide-react'

import { useHardwareBackLayer } from '../hooks/useHardwareBackLayer'
import { useLongPressAction } from '../hooks/useLongPressAction'
import type { Point } from '../lib/contextActions'
import {
  FAVORITES_CATEGORY_ID,
  isReservedCategoryLabel,
  type CategoryId,
  type NewsCategory,
} from '../sources/categories'
import { feedChannelKey, type FeedChannel, type FeedChannelKind } from '../sources/feedChannels'
import { FOLLOWS_ENABLED_SOURCES } from '../sources/preferences'
import { ChannelPanel, ChannelPanelTrigger } from './ChannelPanel'
import { PromptDialog, OptionPickerDialog } from './ConfirmDialog'
import { ContextActionMenu, type ContextActionItem } from './ContextActionMenu'

interface Props {
  /** 全部频道（含已隐藏项），按轨道顺序：历史…全部…分组…未分组订阅源 */
  channels: FeedChannel[]
  activeCategoryId: CategoryId
  onCategoryChange: (id: CategoryId) => void
  /** 当前只看某个订阅源（null 为分组全部） */
  selectedSourceId?: string | null
  onSelectSource?: (sourceId: string | null) => void
  /** 未读数：按信源 id 与「全部」合计；0 不渲染 */
  counts?: { bySource: Record<string, number>; total: number }
  favoriteSourceIds?: readonly string[]
  onToggleFavoriteSource?: (sourceId: string) => void
  onRenameSource?: (sourceId: string, name: string) => void
  moveTargetCategories?: NewsCategory[]
  onMoveSourceToCategory?: (sourceId: string, targetCategoryId: CategoryId) => void
  onRemoveCategory?: (id: CategoryId) => void
  onRenameCategory?: (id: CategoryId, name: string) => void
  onMoveCategory?: (id: CategoryId, direction: -1 | 1) => void
  /** 「我的频道」面板：隐藏 / 恢复，以及段内换位 */
  onToggleChannelHidden?: (channel: FeedChannel) => void
  onReorderChannel?: (kind: FeedChannelKind, fromId: string, toId: string) => void
  /** 本地离线搜索入口；面板头部渲染放大镜 */
  onOpenLocalSearch?: () => void
  dragX?: number
  containerWidth?: number
  transitionMs?: number
  reduced?: boolean
}

const BASE_INDICATOR_WIDTH = 16 // 16px 精致杂志书签指示条

/** 频道 tab 的公共几何：与旧分类轨逐字一致，只换频道来源。 */
const TAB_CLASS =
  'custom-long-press-target relative shrink-0 px-3.5 py-1.5 text-paper hover:opacity-90 first:pl-0'

export interface ChannelRailGestureHandle {
  followSwipe: (offset: number, width: number, transitionMs?: number) => void
}

/**
 * 墨砚频道轨：一行容纳「历史 / 全部 / 收藏 / 分组 / 未分组订阅源」。
 *
 * 分组代表其成员信源，组内信源不再单独占位；只有未归入任何分组的源才作为独立频道出现。
 * 横滑联动只作用于分组频道（选中单个订阅源时由调用方关闭横滑），右侧 ≡ 打开「我的频道」面板。
 */
export const ChannelRail = forwardRef<ChannelRailGestureHandle, Props>(function ChannelRail({
  channels,
  activeCategoryId,
  onCategoryChange,
  selectedSourceId = null,
  onSelectSource,
  counts,
  favoriteSourceIds = [],
  onToggleFavoriteSource,
  onRenameSource,
  moveTargetCategories = [],
  onMoveSourceToCategory,
  onRemoveCategory,
  onRenameCategory,
  onMoveCategory,
  onToggleChannelHidden,
  onReorderChannel,
  onOpenLocalSearch,
  dragX = 0,
  containerWidth = 0,
  transitionMs = 0,
  reduced = false,
}, gestureRef) {
  const indicatorRef = useRef<HTMLSpanElement>(null)
  const lastSwipeTargetRef = useRef<string | null>(null)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const tabRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const lastActiveKeyRef = useRef('')
  const tabMetricsRef = useRef<Map<string, number>>(new Map())
  const scrollerMetricsRef = useRef<{ scrollWidth: number; clientWidth: number }>({
    scrollWidth: 0,
    clientWidth: 0,
  })
  const [, setTick] = useState(0)
  const [panelOpen, setPanelOpen] = useState(false)
  const [actionMenu, setActionMenu] = useState<{ key: string; anchor: Point } | null>(null)
  const [renameCategoryId, setRenameCategoryId] = useState<CategoryId | null>(null)
  const [renameSourceId, setRenameSourceId] = useState<string | null>(null)
  const [moveSourceId, setMoveSourceId] = useState<string | null>(null)
  const [moveTargetCategoryId, setMoveTargetCategoryId] = useState('')
  const longPress = useLongPressAction<string>((key, anchor) => {
    setActionMenu({ key, anchor })
  })

  useHardwareBackLayer(panelOpen, () => {
    setPanelOpen(false)
    return true
  })

  // 轨道只渲染未隐藏的频道；面板拿到的是完整表，隐藏项在编辑态置灰可恢复。
  const trackChannels = channels.filter((channel) => !channel.hidden)
  const categoryChannels = trackChannels.filter((channel) => channel.kind === 'category')
  const sourceChannels = trackChannels.filter((channel) => channel.kind === 'source')
  const activeKey = selectedSourceId
    ? feedChannelKey('source', selectedSourceId)
    : feedChannelKey('category', activeCategoryId)
  const activeIndex = categoryChannels.findIndex((channel) => channel.id === activeCategoryId)
  const actionChannel = actionMenu
    ? channels.find((channel) => channel.key === actionMenu.key)
    : undefined
  const renameSource = sourceChannels.find((channel) => channel.id === renameSourceId)

  const isFixedCategory = (channel: FeedChannel) =>
    channel.fixed || channel.id === FAVORITES_CATEGORY_ID

  const actionItems: ContextActionItem[] = []
  if (actionChannel?.kind === 'category' && !actionChannel.fixed) {
    const movable = categoryChannels.filter((channel) => !channel.fixed)
    const index = movable.findIndex((channel) => channel.key === actionChannel.key)
    if (onMoveCategory && index > 0) {
      actionItems.push({
        id: 'move-left',
        label: '向前移动',
        icon: ArrowLeft,
        onSelect: () => onMoveCategory(actionChannel.id, -1),
      })
    }
    if (onMoveCategory && index >= 0 && index < movable.length - 1) {
      actionItems.push({
        id: 'move-right',
        label: '向后移动',
        icon: ArrowRight,
        onSelect: () => onMoveCategory(actionChannel.id, 1),
      })
    }
    if (onRenameCategory) {
      actionItems.push({
        id: 'rename',
        label: '重命名分类',
        icon: PencilLine,
        tone: 'accent' as const,
        onSelect: () => setRenameCategoryId(actionChannel.id),
      })
    }
    if (onRemoveCategory) {
      actionItems.push({
        id: 'remove',
        label: '从当前预设移除',
        icon: CircleMinus,
        tone: 'danger' as const,
        onSelect: () => onRemoveCategory(actionChannel.id),
      })
    }
  }
  if (actionChannel?.kind === 'source') {
    const isFavorite = favoriteSourceIds.includes(actionChannel.id)
    if (onRenameSource) {
      actionItems.push({
        id: 'rename',
        label: '重命名信源',
        icon: Pencil,
        onSelect: () => setRenameSourceId(actionChannel.id),
      })
    }
    if (onToggleFavoriteSource) {
      actionItems.push({
        id: 'favorite',
        label: isFavorite ? '取消收藏' : '收藏到当前预设',
        icon: isFavorite ? BookmarkCheck : Bookmark,
        tone: 'accent' as const,
        onSelect: () => onToggleFavoriteSource(actionChannel.id),
      })
    }
    if (onMoveSourceToCategory && moveTargetCategories.length) {
      actionItems.push({
        id: 'move',
        label: '移动到分类',
        icon: FolderInput,
        onSelect: () => {
          setMoveSourceId(actionChannel.id)
          setMoveTargetCategoryId(moveTargetCategories[0]?.id ?? '')
        },
      })
    }
  }

  // 尺寸或频道变化时统一测量各 Tab 几何位置并缓存，避免拖拽渲染时高频访问 DOM 引发布局回流
  const measureMetrics = () => {
    const scroller = scrollerRef.current
    if (scroller) {
      scrollerMetricsRef.current = {
        scrollWidth: scroller.scrollWidth,
        clientWidth: scroller.clientWidth,
      }
    }
    const map = new Map<string, number>()
    tabRefs.current.forEach((el, key) => {
      map.set(key, el.offsetLeft + el.offsetWidth / 2)
    })
    tabMetricsRef.current = map
  }

  useLayoutEffect(() => {
    measureMetrics()
    setTick((t) => t + 1)
  }, [channels, trackChannels.length])

  useEffect(() => {
    const handleResize = () => {
      measureMetrics()
      setTick((t) => t + 1)
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  // 获取某个 tab 的几何中心（优先读缓存，0 DOM Read）
  const getTabCenter = (key: string) => {
    const cached = tabMetricsRef.current.get(key)
    if (typeof cached === 'number' && cached > 0) return cached
    const el = tabRefs.current.get(key)
    if (!el) return 0
    const center = el.offsetLeft + el.offsetWidth / 2
    tabMetricsRef.current.set(key, center)
    return center
  }

  useImperativeHandle(gestureRef, () => ({
    followSwipe: (offset, viewportWidth, animationMs = 0) => {
      const indicator = indicatorRef.current
      const scroller = scrollerRef.current
      if (!indicator || !scroller || activeIndex < 0 || viewportWidth <= 0) return
      const activeTabKey = feedChannelKey('category', activeCategoryId)
      const base = getTabCenter(activeTabKey)
      const targetIndex = offset < 0
        ? Math.min(activeIndex + 1, categoryChannels.length - 1)
        : Math.max(activeIndex - 1, 0)
      const progress = Math.min(1, Math.abs(offset) / viewportWidth)
      const target = getTabCenter(categoryChannels[targetIndex].key)
      const center = base + (target - base) * progress
      const stretch = targetIndex === activeIndex ? 0 : Math.sin(progress * Math.PI) * 5
      const width = BASE_INDICATOR_WIDTH + stretch
      // Keep the indicator's layout width constant: changing width every
      // pointer frame invalidates the entire old WebView 69 category rail.
      // translate3d + scaleX preserves the original liquid-stretch animation.
      indicator.style.transition = animationMs > 0
        ? `transform ${animationMs}ms var(--ease-ink)` : 'none'
      indicator.style.transform = `translate3d(${center - BASE_INDICATOR_WIDTH / 2}px, 0, 0) scaleX(${width / BASE_INDICATOR_WIDTH})`
      // Only two labels change during a gesture; writing styles for every
      // category used to invalidate the entire masked scrolling rail per frame.
      const tabTransition = animationMs > 0 ? `opacity ${animationMs}ms var(--ease-ink)` : 'none'
      const setOpacity = (key: string, opacity: number) => {
        const el = tabRefs.current.get(key)
        if (!el) return
        if (el.style.transition !== tabTransition) el.style.transition = tabTransition
        el.style.opacity = String(opacity)
      }
      const targetKey = categoryChannels[targetIndex].key
      const lastTargetKey = lastSwipeTargetRef.current
      if (lastTargetKey && lastTargetKey !== targetKey && lastTargetKey !== activeTabKey) {
        setOpacity(lastTargetKey, 0.68)
      }
      setOpacity(activeTabKey, 1 - 0.32 * progress)
      if (targetIndex !== activeIndex) setOpacity(targetKey, 0.68 + 0.32 * progress)
      lastSwipeTargetRef.current = targetKey

      const { scrollWidth, clientWidth } = scrollerMetricsRef.current
      const maxScroll = Math.max(0, scrollWidth - clientWidth)
      if (maxScroll <= 0) return
      const visibleX = center - scroller.scrollLeft
      const edge = 24
      // Keep the indicator within the visible rail. Avoid native scrollLeft
      // writes on ordinary drag frames: they trigger a full scroll-layer commit
      // in WebView 69 even if the destination barely moved.
      const neededScroll = visibleX < edge
        ? center - edge
        : visibleX > clientWidth - edge
          ? center - clientWidth + edge
          : scroller.scrollLeft
      const targetScroll = Math.max(0, Math.min(maxScroll, neededScroll))
      if (animationMs > 0 && typeof scroller.scrollTo === 'function') {
        scroller.scrollTo({ left: Math.max(0, Math.min(maxScroll, center - clientWidth / 2)), behavior: 'smooth' })
      } else if (Math.abs(targetScroll - scroller.scrollLeft) >= 4) {
        scroller.scrollLeft = targetScroll
      }
    },
  }), [activeCategoryId, activeIndex, categoryChannels])

  // 算出滑动进度与指示器位置
  const width =
    containerWidth > 0
      ? containerWidth
      : scrollerMetricsRef.current.clientWidth ||
        scrollerRef.current?.clientWidth ||
        (typeof window !== 'undefined' ? window.innerWidth : 360)

  const progress = width > 0 ? -dragX / width : 0

  let currentCenter = activeKey ? getTabCenter(activeKey) : 0
  let stretch = 0
  let targetIndex = activeIndex
  let ratio = 0 // 0..1 目标进度

  // 横滑只在分组频道之间联动；选中单个订阅源时调用方会关闭横滑，此时指示器停在源上。
  if (activeIndex >= 0 && progress !== 0) {
    const baseCenter = getTabCenter(feedChannelKey('category', activeCategoryId))
    currentCenter = baseCenter

    if (progress > 0) {
      // 往左滑列表 -> 看下一个分组
      targetIndex = Math.min(activeIndex + 1, categoryChannels.length - 1)
      ratio = Math.min(1, Math.max(0, progress))
      if (targetIndex !== activeIndex) {
        const nextCenter = getTabCenter(categoryChannels[targetIndex].key)
        if (nextCenter > 0 && baseCenter > 0) {
          currentCenter = baseCenter + (nextCenter - baseCenter) * ratio
          stretch = Math.sin(ratio * Math.PI) * 5
        }
      } else if (baseCenter > 0) {
        // 右端橡皮筋阻尼轻推
        currentCenter = baseCenter - progress * 10
      }
    } else {
      // 往右滑列表 -> 看上一个分组
      targetIndex = Math.max(activeIndex - 1, 0)
      ratio = Math.min(1, Math.max(0, -progress))
      if (targetIndex !== activeIndex) {
        const prevCenter = getTabCenter(categoryChannels[targetIndex].key)
        if (prevCenter > 0 && baseCenter > 0) {
          currentCenter = baseCenter + (prevCenter - baseCenter) * ratio
          stretch = Math.sin(ratio * Math.PI) * 5
        }
      } else if (baseCenter > 0) {
        // 左端橡皮筋阻尼轻推
        currentCenter = baseCenter - progress * 10
      }
    }
  }

  const indicatorWidth = BASE_INDICATOR_WIDTH + stretch
  const indicatorLeft = currentCenter > 0 ? currentCenter - BASE_INDICATOR_WIDTH / 2 : 0

  // 指示器过渡动画规则：
  // 1. 无障碍减弱动画：none
  // 2. 惯性/提交动画阶段 (transitionMs > 0)：与列表切换时长、曲线严格一致
  // 3. 手指拖拽中 (isDragging)：即时跟手，无延迟 (none)
  // 4. 用户直接点击 Tab：平滑平移过渡
  const isDragging = dragX !== 0
  const indicatorTransition = reduced
    ? 'none'
    : transitionMs > 0
      ? `transform ${transitionMs}ms var(--ease-ink)`
      : isDragging
        ? 'none'
        : 'transform 260ms var(--ease-ink)'

  // 轨道滚动居中：滑动中同步跟手平移轨道，松手或点击时平滑对齐
  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller || currentCenter <= 0) return

    const { scrollWidth, clientWidth } = scrollerMetricsRef.current.clientWidth > 0
      ? scrollerMetricsRef.current
      : { scrollWidth: scroller.scrollWidth, clientWidth: scroller.clientWidth }

    const maxScroll = Math.max(0, scrollWidth - clientWidth)
    const targetScroll = Math.max(0, Math.min(maxScroll, currentCenter - clientWidth / 2))

    const smoothScroll = () => {
      if (typeof scroller.scrollTo === 'function') {
        scroller.scrollTo({ left: targetScroll, behavior: 'smooth' })
      } else {
        scroller.scrollLeft = targetScroll
      }
    }
    if (isDragging) {
      scroller.scrollLeft = targetScroll
    } else if (transitionMs > 0) {
      smoothScroll()
    } else if (lastActiveKeyRef.current !== activeKey) {
      // 点击频道（分组或单个订阅源）时平滑居中，避免选中的频道留在屏幕外
      lastActiveKeyRef.current = activeKey
      smoothScroll()
    }
  }, [activeKey, currentCenter, isDragging, transitionMs])

  const selectChannel = (channel: FeedChannel) => {
    if (channel.kind === 'source') {
      onSelectSource?.(channel.id === selectedSourceId ? null : channel.id)
      return
    }
    onCategoryChange(channel.id)
  }

  const renderLabel = (channel: FeedChannel, weight: number) => (
    <span
      className={`block whitespace-nowrap font-display text-title tracking-[0.012em] ${
        weight >= 0.5 ? 'font-medium text-paper' : 'font-normal text-paper/80'
      }`}
    >
      {channel.label}
      {channel.kind === 'category' && channel.id === FOLLOWS_ENABLED_SOURCES && (counts?.total ?? 0) > 0 && (
        <span className="ml-1 align-super font-mono text-label tabular-nums text-paper-faint">
          {counts?.total}
        </span>
      )}
      {channel.kind === 'source' && (counts?.bySource[channel.id] ?? 0) > 0 && (
        <span className="ml-1 align-super font-mono text-label tabular-nums text-paper-faint">
          {counts?.bySource[channel.id]}
        </span>
      )}
    </span>
  )

  return (
    <div className="editorial-channel-rail relative">
      <div className="flex items-center">
        {/* 滚动区自己带 .page-x：mask-fade-x 的两端渐隐才落在标签之外，
            否则首个频道会被左侧渐隐吃掉。行容器的右内缩只负责 ≡ 的右基线。 */}
        <div
          ref={scrollerRef}
          className="page-x horizontal-scroll-rail scroll-hidden mask-fade-x relative flex min-w-0 flex-1 gap-0.5 overflow-x-auto"
          role="tablist"
          aria-label="新闻频道"
        >
          {categoryChannels.map((channel, index) => {
            const isActiveTab = channel.key === activeKey
            // 计算字体的渐变权重 (0 ~ 1)
            let weight = 0
            if (isDragging || transitionMs > 0) {
              if (index === activeIndex) weight = 1 - ratio
              else if (index === targetIndex) weight = ratio
            } else if (isActiveTab) {
              weight = 1
            }
            const opacity = 0.68 + 0.32 * weight
            const fontTransition = reduced
              ? 'none'
              : isDragging
                ? 'none'
                : transitionMs > 0
                  ? `opacity ${transitionMs}ms var(--ease-ink)`
                  : 'opacity 260ms var(--ease-ink)'
            const canManage = !isFixedCategory(channel)
            return (
              <button
                key={channel.key}
                ref={(el) => {
                  if (el) tabRefs.current.set(channel.key, el)
                  else tabRefs.current.delete(channel.key)
                }}
                type="button"
                role="tab"
                aria-selected={weight >= 0.5}
                aria-haspopup={canManage ? 'menu' : undefined}
                aria-label={`${channel.label}${canManage ? '，长按管理' : ''}`}
                onClick={() => {
                  if (longPress.consumeClick(channel.key)) return
                  selectChannel(channel)
                }}
                onPointerDown={canManage ? (event) => longPress.start(channel.key, event) : undefined}
                onPointerMove={canManage ? longPress.move : undefined}
                onPointerUp={canManage ? longPress.cancel : undefined}
                onPointerCancel={canManage ? longPress.cancel : undefined}
                onPointerLeave={canManage ? longPress.cancel : undefined}
                onContextMenu={
                  canManage
                    ? (event) => {
                        event.preventDefault()
                        setActionMenu({
                          key: channel.key,
                          anchor: { x: event.clientX, y: event.clientY },
                        })
                      }
                    : undefined
                }
                style={{
                  opacity,
                  transition: fontTransition,
                  WebkitTouchCallout: 'none',
                  touchAction: 'pan-x',
                }}
                className={TAB_CLASS}
              >
                {/* 字号只取共享档位 text-title（22px），与设置页、阅读页的 .titlebar-title 同一档。 */}
                {renderLabel(channel, weight)}
                {/* 占位间距，保持高度与垂直居中一致 */}
                <span className="mx-auto mt-1.5 block h-px w-4 opacity-0" aria-hidden />
              </button>
            )
          })}

          {sourceChannels.length > 0 && (
            <span className="editorial-channel-divider" aria-hidden />
          )}

          {sourceChannels.map((channel) => {
            const isActiveTab = channel.key === activeKey
            const weight = isActiveTab ? 1 : 0
            const fontTransition = reduced ? 'none' : 'opacity 260ms var(--ease-ink)'
            return (
              <button
                key={channel.key}
                ref={(el) => {
                  if (el) tabRefs.current.set(channel.key, el)
                  else tabRefs.current.delete(channel.key)
                }}
                type="button"
                role="tab"
                aria-selected={isActiveTab}
                aria-haspopup="menu"
                aria-label={`${channel.label}，长按管理`}
                onClick={() => {
                  if (longPress.consumeClick(channel.key)) return
                  selectChannel(channel)
                }}
                onPointerDown={(event) => longPress.start(channel.key, event)}
                onPointerMove={longPress.move}
                onPointerUp={longPress.cancel}
                onPointerCancel={longPress.cancel}
                onPointerLeave={longPress.cancel}
                onContextMenu={(event) => {
                  event.preventDefault()
                  setActionMenu({
                    key: channel.key,
                    anchor: { x: event.clientX, y: event.clientY },
                  })
                }}
                style={{
                  opacity: 0.68 + 0.32 * weight,
                  transition: fontTransition,
                  WebkitTouchCallout: 'none',
                  touchAction: 'pan-x',
                }}
                className={TAB_CLASS}
              >
                {renderLabel(channel, weight)}
                <span className="mx-auto mt-1.5 block h-px w-4 opacity-0" aria-hidden />
              </button>
            )
          })}

          {/* 唯一动态浮动指示器 */}
          {currentCenter > 0 && (
            <span
              ref={indicatorRef}
              className="pointer-events-none absolute bottom-1 left-0 h-[2.5px] rounded-full bg-cinnabar shadow-[0_1px_5px_rgba(196,92,74,0.4)] will-change-transform"
              style={{
                width: `${BASE_INDICATOR_WIDTH}px`,
                transform: `translate3d(${indicatorLeft}px, 0, 0) scaleX(${indicatorWidth / BASE_INDICATOR_WIDTH})`,
                transition: indicatorTransition,
              }}
              aria-hidden
            />
          )}
        </div>

        <ChannelPanelTrigger open={panelOpen} onClick={() => setPanelOpen((open) => !open)} />
      </div>

      {panelOpen && onToggleChannelHidden && onReorderChannel && (
        <ChannelPanel
          channels={channels}
          activeKey={activeKey}
          onSelect={(channel) => {
            // 面板里点频道 = 进入该频道：先收起面板，再切换，避免列表在面板后面跳动。
            setPanelOpen(false)
            selectChannel(channel)
          }}
          onToggleHidden={onToggleChannelHidden}
          onReorder={onReorderChannel}
          onOpenLocalSearch={onOpenLocalSearch}
          onCollapse={() => setPanelOpen(false)}
        />
      )}

      <ContextActionMenu
        open={Boolean(actionChannel && actionMenu && actionItems.length)}
        anchor={actionMenu?.anchor ?? { x: 0, y: 0 }}
        title={actionChannel?.label ?? ''}
        caption={
          actionChannel?.kind === 'source'
            ? '当前预设 · 信源管理'
            : actionChannel?.fixed
              ? '固定频道'
              : '当前预设 · 分类管理'
        }
        actions={actionItems}
        onClose={() => setActionMenu(null)}
      />

      <PromptDialog
        open={Boolean(renameCategoryId && onRenameCategory)}
        title="重命名分类"
        message="名称会同步显示在首页频道栏；“收藏”和“历史”为系统保留名称。"
        label="分类名称"
        defaultValue={
          categoryChannels.find((channel) => channel.id === renameCategoryId)?.label ?? ''
        }
        confirmLabel="保存名称"
        onConfirm={(value) => {
          const name = value.trim()
          if (!renameCategoryId || !onRenameCategory || isReservedCategoryLabel(name)) return
          onRenameCategory(renameCategoryId, name)
          setRenameCategoryId(null)
        }}
        onCancel={() => setRenameCategoryId(null)}
      />

      <PromptDialog
        open={Boolean(renameSource && onRenameSource)}
        title="重命名信源"
        message="修改显示名称，不影响订阅地址和内容。"
        label="信源名称"
        defaultValue={renameSource?.label ?? ''}
        confirmLabel="保存名称"
        onConfirm={(value) => {
          const name = value.trim()
          if (!renameSourceId || !onRenameSource || !name) return
          onRenameSource(renameSourceId, name)
          setRenameSourceId(null)
        }}
        onCancel={() => setRenameSourceId(null)}
      />

      <OptionPickerDialog
        open={Boolean(moveSourceId && onMoveSourceToCategory && moveTargetCategories.length)}
        title="移动到分类"
        value={
          moveTargetCategories.some((category) => category.id === moveTargetCategoryId)
            ? moveTargetCategoryId
            : moveTargetCategories[0]?.id ?? ''
        }
        options={moveTargetCategories.map((category) => ({ id: category.id, label: category.label }))}
        onCancel={() => setMoveSourceId(null)}
        onChange={(targetCategoryId) => {
          if (moveSourceId && onMoveSourceToCategory) {
            onMoveSourceToCategory(moveSourceId, targetCategoryId)
          }
          setMoveSourceId(null)
        }}
      />
    </div>
  )
})
