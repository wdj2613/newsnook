import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, CircleMinus, MoreHorizontal, PencilLine, Search } from 'lucide-react'

import { useHardwareBackLayer } from '../hooks/useHardwareBackLayer'
import { useLongPressAction } from '../hooks/useLongPressAction'
import type { Point } from '../lib/contextActions'
import {
  FAVORITES_CATEGORY_ID,
  isReservedCategoryLabel,
  type CategoryId,
  type NewsCategory,
} from '../sources/categories'
import { PromptDialog } from './ConfirmDialog'
import { ContextActionMenu, type ContextActionItem } from './ContextActionMenu'

interface Props {
  categories: NewsCategory[]
  activeId: CategoryId
  onChange: (id: CategoryId) => void
  dragX?: number
  containerWidth?: number
  transitionMs?: number
  reduced?: boolean
  onRemoveCategory?: (id: CategoryId) => void
  onRenameCategory?: (id: CategoryId, name: string) => void
  onMoveCategory?: (id: CategoryId, direction: -1 | 1) => void
  /**
   * 分类轨右侧「⋯」里的唯一一项：打开本地离线搜索。
   * 为空时不渲染三点按钮，分类轨保持原样（单源页、无分类页不受影响）。
   */
  onOpenLocalSearch?: () => void
}

const BASE_INDICATOR_WIDTH = 16 // 16px 精致杂志书签指示条

export interface CategoryRailGestureHandle {
  followSwipe: (offset: number, width: number, transitionMs?: number) => void
}

/**
 * 墨砚分类轨道：支持跟手横滑实时联动、丝滑水墨拉伸与自动居中对齐。
 */
export const CategoryRail = forwardRef<CategoryRailGestureHandle, Props>(function CategoryRail({
  categories,
  activeId,
  onChange,
  dragX = 0,
  containerWidth = 0,
  transitionMs = 0,
  reduced = false,
  onRemoveCategory,
  onRenameCategory,
  onMoveCategory,
  onOpenLocalSearch,
}, gestureRef) {
  const indicatorRef = useRef<HTMLSpanElement>(null)
  const lastSwipeTargetRef = useRef<CategoryId | null>(null)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const tabRefs = useRef<Map<CategoryId, HTMLButtonElement>>(new Map())
  const lastActiveIdRef = useRef(activeId)
  const tabMetricsRef = useRef<Map<CategoryId, number>>(new Map())
  const scrollerMetricsRef = useRef<{ scrollWidth: number; clientWidth: number }>({
    scrollWidth: 0,
    clientWidth: 0,
  })
  const [, setTick] = useState(0)
  const [actionMenu, setActionMenu] = useState<{ categoryId: CategoryId; anchor: Point } | null>(
    null,
  )
  const [renameCategoryId, setRenameCategoryId] = useState<CategoryId | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const moreRef = useRef<HTMLDivElement>(null)
  const longPress = useLongPressAction<CategoryId>((categoryId, anchor) => {
    setActionMenu({ categoryId, anchor })
  })

  // 分类轨右侧「⋯」= 普通右上角二级菜单：点外部 / Esc / Android 返回都能收起。
  useEffect(() => {
    if (!moreOpen) return
    const closeOnOutside = (event: PointerEvent) => {
      if (!moreRef.current?.contains(event.target as Node)) setMoreOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [moreOpen])
  useHardwareBackLayer(moreOpen, () => {
    setMoreOpen(false)
    return true
  })

  const isDragging = dragX !== 0
  const activeIndex = categories.findIndex((category) => category.id === activeId)
  const actionCategory = actionMenu
    ? categories.find((category) => category.id === actionMenu.categoryId)
    : undefined
  const renameCategory = renameCategoryId
    ? categories.find((category) => category.id === renameCategoryId)
    : undefined
  const isDynamicCategory = (id: CategoryId) => id === FAVORITES_CATEGORY_ID
  // 收藏是系统固定入口；与隐藏分类都不应参与快捷排序的相邻索引。
  const movableCategories = categories.filter((category) => !isDynamicCategory(category.id))
  const actionIndex = actionCategory && !isDynamicCategory(actionCategory.id)
    ? movableCategories.findIndex((category) => category.id === actionCategory.id)
    : -1
  const actionItems: ContextActionItem[] = actionCategory
    ? [
        ...(onMoveCategory && actionIndex > 0 ? [{
          id: 'move-left', label: '向前移动', icon: ArrowLeft,
          onSelect: () => onMoveCategory(actionCategory.id, -1),
        }] : []),
        ...(onMoveCategory && actionIndex >= 0 && actionIndex < movableCategories.length - 1 ? [{
          id: 'move-right', label: '向后移动', icon: ArrowRight,
          onSelect: () => onMoveCategory(actionCategory.id, 1),
        }] : []),
        ...(!isDynamicCategory(actionCategory.id) && onRenameCategory
          ? [
              {
                id: 'rename',
                label: '重命名分类',
                icon: PencilLine,
                tone: 'accent' as const,
                onSelect: () => setRenameCategoryId(actionCategory.id),
              },
            ]
          : []),
        ...(!isDynamicCategory(actionCategory.id) && onRemoveCategory
          ? [
              {
                id: 'remove',
                label: '从当前预设移除',
                icon: CircleMinus,
                tone: 'danger' as const,
                onSelect: () => onRemoveCategory(actionCategory.id),
              },
            ]
          : []),
      ]
    : []

  // 尺寸或分类变化时统一测量各 Tab 几何位置并缓存，避免拖拽渲染时高频访问 DOM 引发布局回流
  const measureMetrics = () => {
    const scroller = scrollerRef.current
    if (scroller) {
      scrollerMetricsRef.current = {
        scrollWidth: scroller.scrollWidth,
        clientWidth: scroller.clientWidth,
      }
    }
    const map = new Map<CategoryId, number>()
    tabRefs.current.forEach((el, id) => {
      map.set(id, el.offsetLeft + el.offsetWidth / 2)
    })
    tabMetricsRef.current = map
  }

  useLayoutEffect(() => {
    measureMetrics()
    setTick((t) => t + 1)
  }, [categories])

  useEffect(() => {
    const handleResize = () => {
      measureMetrics()
      setTick((t) => t + 1)
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  // 获取某个 tab 的几何中心（优先读缓存，0 DOM Read）
  const getTabCenter = (id: CategoryId) => {
    const cached = tabMetricsRef.current.get(id)
    if (typeof cached === 'number' && cached > 0) return cached
    const el = tabRefs.current.get(id)
    if (!el) return 0
    const center = el.offsetLeft + el.offsetWidth / 2
    tabMetricsRef.current.set(id, center)
    return center
  }

  useImperativeHandle(gestureRef, () => ({
    followSwipe: (offset, viewportWidth, animationMs = 0) => {
      const indicator = indicatorRef.current
      const scroller = scrollerRef.current
      if (!indicator || !scroller || activeIndex < 0 || viewportWidth <= 0) return
      const base = getTabCenter(activeId)
      const targetIndex = offset < 0
        ? Math.min(activeIndex + 1, categories.length - 1)
        : Math.max(activeIndex - 1, 0)
      const progress = Math.min(1, Math.abs(offset) / viewportWidth)
      const target = getTabCenter(categories[targetIndex].id)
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
      const setOpacity = (id: CategoryId, opacity: number) => {
        const el = tabRefs.current.get(id)
        if (!el) return
        if (el.style.transition !== tabTransition) el.style.transition = tabTransition
        el.style.opacity = String(opacity)
      }
      const targetId = categories[targetIndex].id
      const lastTargetId = lastSwipeTargetRef.current
      if (lastTargetId && lastTargetId !== targetId && lastTargetId !== activeId) {
        setOpacity(lastTargetId, 0.68)
      }
      setOpacity(activeId, 1 - 0.32 * progress)
      if (targetIndex !== activeIndex) setOpacity(targetId, 0.68 + 0.32 * progress)
      lastSwipeTargetRef.current = targetId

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
  }), [activeId, activeIndex, categories])

  // 算出滑动进度与指示器位置
  const width =
    containerWidth > 0
      ? containerWidth
      : scrollerMetricsRef.current.clientWidth ||
        scrollerRef.current?.clientWidth ||
        (typeof window !== 'undefined' ? window.innerWidth : 360)

  const progress = width > 0 ? -dragX / width : 0

  let currentCenter = 0
  let stretch = 0
  let targetIndex = activeIndex
  let ratio = 0 // 0..1 目标进度

  if (activeIndex >= 0) {
    const baseCenter = getTabCenter(activeId)
    currentCenter = baseCenter

    if (progress > 0) {
      // 往左滑列表 -> 看下一个分类
      targetIndex = Math.min(activeIndex + 1, categories.length - 1)
      ratio = Math.min(1, Math.max(0, progress))
      if (targetIndex !== activeIndex) {
        const nextCenter = getTabCenter(categories[targetIndex].id)
        if (nextCenter > 0 && baseCenter > 0) {
          currentCenter = baseCenter + (nextCenter - baseCenter) * ratio
          stretch = Math.sin(ratio * Math.PI) * 5
        }
      } else if (baseCenter > 0) {
        // 右端橡皮筋阻尼轻推
        currentCenter = baseCenter - progress * 10
      }
    } else if (progress < 0) {
      // 往右滑列表 -> 看上一个分类
      targetIndex = Math.max(activeIndex - 1, 0)
      ratio = Math.min(1, Math.max(0, -progress))
      if (targetIndex !== activeIndex) {
        const prevCenter = getTabCenter(categories[targetIndex].id)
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

    if (isDragging) {
      scroller.scrollLeft = targetScroll
    } else if (transitionMs > 0) {
      scroller.scrollTo({ left: targetScroll, behavior: 'smooth' })
    } else if (lastActiveIdRef.current !== activeId) {
      // 点击切换分类时平滑居中
      lastActiveIdRef.current = activeId
      scroller.scrollTo({ left: targetScroll, behavior: 'smooth' })
    }
  }, [activeId, currentCenter, isDragging, transitionMs])

  return (
    <div className="editorial-category-rail relative flex items-center">
      {/* 滚动区自己带 .page-x：mask-fade-x 的两端渐隐才落在标签之外，
          否则首个分类会被左侧渐隐吃掉。行容器的右内缩只负责「⋯」的右基线。 */}
      <div
        ref={scrollerRef}
        className="page-x horizontal-scroll-rail scroll-hidden mask-fade-x relative flex min-w-0 flex-1 gap-0.5 overflow-x-auto"
        role="tablist"
        aria-label="新闻分类"
      >
        {categories.map((category, index) => {
          const isActiveTab = category.id === activeId
          const canManage = !isDynamicCategory(category.id) && (
            Boolean(onRenameCategory) ||
            Boolean(onRemoveCategory) ||
            (Boolean(onMoveCategory) && movableCategories.length > 1)
          )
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

          return (
            <button
              key={category.id}
              ref={(el) => {
                if (el) tabRefs.current.set(category.id, el)
                else tabRefs.current.delete(category.id)
              }}
              type="button"
              role="tab"
              aria-selected={weight >= 0.5}
              aria-haspopup={canManage ? 'menu' : undefined}
              aria-label={`${category.label}${canManage ? '，长按管理' : ''}`}
              onClick={() => {
                if (longPress.consumeClick(category.id)) return
                onChange(category.id)
              }}
              onPointerDown={canManage ? (event) => longPress.start(category.id, event) : undefined}
              onPointerMove={canManage ? longPress.move : undefined}
              onPointerUp={canManage ? longPress.cancel : undefined}
              onPointerCancel={canManage ? longPress.cancel : undefined}
              onPointerLeave={canManage ? longPress.cancel : undefined}
              onContextMenu={
                canManage
                  ? (event) => {
                      event.preventDefault()
                      setActionMenu({
                        categoryId: category.id,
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
              className="custom-long-press-target relative shrink-0 px-3.5 py-1.5 text-paper hover:opacity-90 first:pl-0"
            >
              {/* 字号只取共享档位 text-title（22px），与设置页、阅读页的 .titlebar-title 同一档。
                  行高由 editorial-system.css 的 .editorial-category-rail [role='tab'] 统一给 1.3。 */}
              <span className={`block whitespace-nowrap font-display text-title tracking-[0.012em] ${weight >= 0.5 ? 'font-medium text-paper' : 'font-normal text-paper/80'}`}>
                {category.label}
              </span>
              {/* 占位间距，保持高度与垂直居中一致 */}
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

      <ContextActionMenu
        open={Boolean(actionCategory && actionMenu && actionItems.length)}
        anchor={actionMenu?.anchor ?? { x: 0, y: 0 }}
        title={actionCategory?.label ?? ''}
        caption={actionCategory?.isCustom ? '当前预设 · 自建分类' : '当前预设 · 分类管理'}
        actions={actionItems}
        onClose={() => setActionMenu(null)}
      />

      <PromptDialog
        open={Boolean(renameCategory && onRenameCategory)}
        title="重命名分类"
        message="名称会同步显示在首页分类栏；“收藏”和“推荐”为系统保留名称。"
        label="分类名称"
        defaultValue={renameCategory?.label ?? ''}
        confirmLabel="保存名称"
        onConfirm={(value) => {
          const name = value.trim()
          if (!renameCategory || !onRenameCategory || isReservedCategoryLabel(name)) return
          onRenameCategory(renameCategory.id, name)
          setRenameCategoryId(null)
        }}
        onCancel={() => setRenameCategoryId(null)}
      />
      {/*
        右侧「⋯」：与设置页标题栏同一个触发器与同一个菜单卡片（逐字复用
        .titlebar-more / .titlebar-more-trigger / .titlebar-more-menu），
        所以两处永远是同一套宽 180–260px、13px 圆角、右上角锚定的二级菜单，
        不是居中对话框、也不是底部 sheet。按钮在滚动容器之外，不跟着标签滚走。
      */}
      {onOpenLocalSearch ? (
        <div ref={moreRef} className="titlebar-more flex-none">
          <button
            type="button"
            className="titlebar-more-trigger"
            aria-label="更多操作"
            aria-haspopup="menu"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((open) => !open)}
          >
            <MoreHorizontal size={20} strokeWidth={1.7} aria-hidden />
          </button>
          {moreOpen && (
            <div
              className="titlebar-more-menu"
              role="menu"
              onClick={(event) => {
                // 点中菜单项后收起；点卡片空白处不改变菜单状态。
                if ((event.target as HTMLElement).closest('button')) setMoreOpen(false)
              }}
            >
              <button type="button" role="menuitem" onClick={onOpenLocalSearch}>
                <Search size={15} strokeWidth={1.7} aria-hidden />
                搜索
              </button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
})

