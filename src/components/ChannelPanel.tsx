import { useEffect, useRef, useState } from 'react'
import { ChevronUp, Menu, Plus, Search, X } from 'lucide-react'

import { reorderIds } from '../lib/gridReorder'
import { haptics } from '../lib/haptics'
import type { FeedChannel, FeedChannelKind } from '../sources/feedChannels'

/** 静止持按多久进入拖拽；移动超过阈值视为滚动/误触，取消长按。 */
const LONG_PRESS_MS = 380
const CANCEL_MOVE_PX = 16

interface ChipRect {
  left: number
  top: number
  width: number
  height: number
}

interface DragState {
  key: string
  /** 业务 id（分组 / 订阅源），回调父组件时用它，不用带前缀的 key */
  id: string
  kind: FeedChannelKind
  pointerId: number
  startX: number
  startY: number
  /** 起手时被拖 chip 的屏幕矩形：浮层从原位上浮 */
  origin: ChipRect
  /**
   * 起手时全部候选 chip 的矩形快照（key → 屏幕盒）。
   * 落点必须按**快照**几何判定：网格在拖动中会实时换位，若按当前布局判定，
   * 换位后指针下方会变成被拖项自己，落点随即丢失，松手就提交不了。
   */
  rects: Map<string, { left: number; right: number; top: number; bottom: number }>
  /**
   * 起手时的频道顺序（拖动期间不变）。草稿顺序始终由「基准顺序 + 一次插入」推导，
   * 绝不基于上一帧的草稿再挪一次：否则指针停在同一个目标上会来回互换、画面抖动。
   */
  baseOrder: string[]
  /** 长按已经触发，进入拖拽态 */
  active: boolean
  currentX: number
  currentY: number
}

interface DragRender {
  key: string | null
  dx: number
  dy: number
  over: string | null
}

const IDLE_RENDER: DragRender = { key: null, dx: 0, dy: 0, over: null }

interface Props {
  /** 全部频道（含已隐藏），按轨道顺序 */
  channels: FeedChannel[]
  /** 当前落在轨道上的频道 key */
  activeKey: string | null
  onSelect: (channel: FeedChannel) => void
  onToggleHidden: (channel: FeedChannel) => void
  onReorder: (kind: FeedChannelKind, fromId: string, toId: string) => void
  onOpenLocalSearch?: () => void
  onCollapse: () => void
}

/**
 * 「我的频道」面板：点 ≡ 展开的频道管理面。
 *
 * 浏览态只列轨道上真正显示的频道，点一下即进入该频道；
 * 编辑态（「编辑 / 完成」）把已隐藏的频道也列出来，非固定频道显示 ×/＋ 徽标，
 * 长按可在「分组段」「订阅源段」内部换位。固定频道（历史 / 全部 / 收藏）置灰只读。
 *
 * 拖拽用「浮层克隆 + 几何落点判定」：被拖 chip 留在网格里当占位（不跟手位移），
 * 另有一个 fixed 浮层跟随手指。这样既不会把位移叠加成两倍，也不会因为
 * 网格重排而让 elementFromPoint 命中错位（同一元素既跟手又被重排时会两边都算错）。
 */
export function ChannelPanel({
  channels,
  activeKey,
  onSelect,
  onToggleHidden,
  onReorder,
  onOpenLocalSearch,
  onCollapse,
}: Props) {
  const gridRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const pressTimer = useRef<number | null>(null)
  const teardownRef = useRef<(() => void) | null>(null)
  const suppressClick = useRef(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<string[] | null>(null)
  const [render, setRender] = useState<DragRender>(IDLE_RENDER)

  const clearPress = () => {
    if (pressTimer.current !== null) {
      window.clearTimeout(pressTimer.current)
      pressTimer.current = null
    }
  }
  const teardown = () => {
    teardownRef.current?.()
    teardownRef.current = null
    clearPress()
    dragRef.current = null
    setDraft(null)
    setRender(IDLE_RENDER)
  }

  useEffect(() => () => teardownRef.current?.(), [])

  // 退出编辑态时丢掉草稿顺序：面板显示的永远是偏好的真实顺序。
  const stopEditing = () => {
    setEditing(false)
    teardown()
  }

  const displayed = editing
    ? channels
    : channels.filter((channel) => !channel.hidden)
  const order = draft ?? displayed.map((channel) => channel.key)
  const byKey = new Map(displayed.map((channel) => [channel.key, channel]))
  const ordered = order
    .map((key) => byKey.get(key))
    .filter((channel): channel is FeedChannel => Boolean(channel))

  // 供 window 事件回调读取最新渲染状态，避免闭包拿到旧值
  const byKeyRef = useRef(byKey)
  byKeyRef.current = byKey
  const orderRef = useRef(order)
  orderRef.current = order
  const renderRef = useRef(render)
  renderRef.current = render

  /** 几何落点：指针命中哪个同段、非固定的 chip（被拖项自身不算），按起手快照判定。 */
  const hitTest = (state: DragState): string | null => {
    let hit: string | null = null
    state.rects.forEach((rect, key) => {
      if (key === state.key) return
      const channel = byKeyRef.current.get(key)
      if (!channel || channel.fixed || channel.kind !== state.kind) return
      const inside =
        state.currentX >= rect.left &&
        state.currentX <= rect.right &&
        state.currentY >= rect.top &&
        state.currentY <= rect.bottom
      if (inside) hit = key
    })
    return hit
  }

  /** 起手时把候选 chip 的矩形拍成快照，拖动期间只读它。 */
  const snapshotRects = (): DragState['rects'] => {
    const rects: DragState['rects'] = new Map()
    gridRef.current?.querySelectorAll<HTMLElement>('[data-channel-key]').forEach((element) => {
      const key = element.dataset.channelKey
      if (!key) return
      const rect = element.getBoundingClientRect()
      rects.set(key, { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom })
    })
    return rects
  }

  const commitDrag = (state: DragState, targetKey: string | null) => {
    if (!targetKey || targetKey === state.key) return
    const target = byKeyRef.current.get(targetKey)
    if (!target) return
    onReorder(state.kind, state.id, target.id)
  }

  const startTracking = () => {
    const onMove = (event: PointerEvent) => {
      const current = dragRef.current
      if (!current || event.pointerId !== current.pointerId) return
      current.currentX = event.clientX
      current.currentY = event.clientY

      if (!current.active) {
        const moved = Math.hypot(current.currentX - current.startX, current.currentY - current.startY)
        if (moved > CANCEL_MOVE_PX) teardown()
        return
      }

      event.preventDefault()
      const targetKey = hitTest(current)
      const over = targetKey ?? renderRef.current.over
      // 落点变化时才重排草稿；同一落点重复计算会把顺序来回互换。
      if (targetKey && targetKey !== renderRef.current.over) {
        setDraft(reorderIds(current.baseOrder, current.key, targetKey))
      }
      setRender({
        key: current.key,
        dx: current.currentX - current.startX,
        dy: current.currentY - current.startY,
        over,
      })
    }

    const onUp = (event: PointerEvent) => {
      const current = dragRef.current
      if (!current || event.pointerId !== current.pointerId) return
      const active = current.active
      const targetKey = renderRef.current.over
      suppressClick.current = active
      teardown()
      // 阻止长按释放后浏览器补发的 click，避免顺带触发隐藏切换。
      window.setTimeout(() => {
        suppressClick.current = false
      }, 0)
      if (active) commitDrag(current, targetKey)
    }

    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    teardownRef.current = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }

  const onChipPointerDown = (channel: FeedChannel, event: React.PointerEvent<HTMLButtonElement>) => {
    if (!editing || channel.fixed) return
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return
    const rect = event.currentTarget.getBoundingClientRect()
    const state: DragState = {
      key: channel.key,
      id: channel.id,
      kind: channel.kind,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      rects: snapshotRects(),
      baseOrder: orderRef.current,
      active: false,
      currentX: event.clientX,
      currentY: event.clientY,
    }
    dragRef.current = state
    startTracking()
    pressTimer.current = window.setTimeout(() => {
      pressTimer.current = null
      const current = dragRef.current
      if (!current || current !== state) return
      current.active = true
      void haptics.snap()
      setRender({ key: channel.key, dx: 0, dy: 0, over: null })
    }, LONG_PRESS_MS)
  }

  const onChipClick = (channel: FeedChannel) => {
    if (suppressClick.current) return
    if (!editing) {
      onSelect(channel)
      return
    }
    if (channel.fixed) return
    onToggleHidden(channel)
  }

  const draggingChannel = render.key ? byKey.get(render.key) : undefined
  const dragState = dragRef.current

  return (
    <div className="editorial-channel-panel page-x lg:px-6 xl:px-8 2xl:px-10 pt-1 pb-3.5">
      <div className="flex items-center gap-2.5">
        <h2 className="shrink-0 font-display text-title font-medium tracking-[-0.024em] text-paper">
          我的频道
        </h2>
        <span className="min-w-0 flex-1 truncate font-body text-meta text-paper-faint">
          {editing ? '长按调整顺序' : '点击进入频道'}
        </span>
        {onOpenLocalSearch && (
          <button
            type="button"
            aria-label="本地搜索"
            onClick={onOpenLocalSearch}
            className="flex h-8 w-8 items-center justify-center rounded-full text-paper-muted transition-colors hover:bg-paper/10 hover:text-paper"
          >
            <Search size={16} strokeWidth={1.7} aria-hidden />
          </button>
        )}
        <button
          type="button"
          aria-pressed={editing}
          onClick={() => (editing ? stopEditing() : setEditing(true))}
          className="rounded-full bg-paper/10 px-3 py-1 font-body text-meta text-paper transition-colors hover:bg-paper/20"
        >
          {editing ? '完成' : '编辑'}
        </button>
        <button
          type="button"
          aria-label="收起我的频道"
          onClick={onCollapse}
          className="flex h-8 w-8 items-center justify-center rounded-full text-paper-muted transition-colors hover:bg-paper/10 hover:text-paper"
        >
          <ChevronUp size={16} strokeWidth={1.7} aria-hidden />
        </button>
      </div>

      <div
        ref={gridRef}
        className={`mt-3 grid grid-cols-2 gap-2.5 min-[430px]:grid-cols-4 ${editing ? 'select-none' : ''}`}
      >
        {ordered.map((channel) => {
          const isDragging = render.key === channel.key
          const isOver = render.over === channel.key && !isDragging
          const dimmed = editing && channel.hidden
          const interactive = !editing || !channel.fixed
          return (
            <button
              key={channel.key}
              type="button"
              data-channel-key={channel.key}
              aria-pressed={editing && !channel.fixed ? !channel.hidden : undefined}
              aria-label={
                editing
                  ? `${channel.label}${channel.fixed ? '，固定频道' : channel.hidden ? '，已隐藏，点击恢复' : '，点击隐藏'}`
                  : channel.label
              }
              disabled={editing && channel.fixed}
              onPointerDown={(event) => onChipPointerDown(channel, event)}
              onClick={() => onChipClick(channel)}
              className={`relative flex h-12 items-center justify-center rounded-2xl border px-3 transition-[border-color,background-color,opacity] duration-200 ${
                channel.key === activeKey && !editing
                  ? 'border-cinnabar/60 bg-cinnabar/10 text-paper'
                  : 'border-haze/80 bg-ink-raised/40 text-paper-muted'
              } ${dimmed ? 'opacity-45' : ''} ${
                isDragging ? 'opacity-20' : ''
              } ${isOver ? 'border-cinnabar/45 bg-cinnabar/10' : ''}`}
              style={{
                touchAction: editing && interactive ? 'none' : 'pan-y',
                WebkitUserSelect: 'none',
                userSelect: 'none',
                WebkitTouchCallout: 'none',
              }}
            >
              <span className="truncate font-display text-body font-medium">{channel.label}</span>
              {editing && !channel.fixed && (
                <span
                  className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-paper-muted text-ink shadow-[0_1px_3px_rgba(0,0,0,0.18)]"
                  aria-hidden
                >
                  {channel.hidden ? (
                    <Plus size={11} strokeWidth={2.4} />
                  ) : (
                    <X size={11} strokeWidth={2.4} />
                  )}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* 跟手浮层：与原 chip 同尺寸，从原位平移到手指位置；网格里的原 chip 只留一个淡化占位。 */}
      {draggingChannel && dragState && (
        <span
          className="pointer-events-none fixed z-50 flex items-center justify-center rounded-2xl border border-cinnabar/70 bg-ink-raised px-3 font-display text-body font-medium text-paper shadow-[var(--shadow-lift)]"
          style={{
            left: dragState.origin.left + render.dx,
            top: dragState.origin.top + render.dy,
            width: dragState.origin.width,
            height: dragState.origin.height,
            transform: 'scale(1.04)',
          }}
          aria-hidden
        >
          <span className="truncate">{draggingChannel.label}</span>
        </span>
      )}
    </div>
  )
}

/** ≡ 触发器：三条横向细线，与面板开合状态联动。 */
export function ChannelPanelTrigger({
  open,
  onClick,
}: {
  open: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className="titlebar-more-trigger"
      aria-label="我的频道"
      aria-haspopup="true"
      aria-expanded={open}
      onClick={onClick}
    >
      <Menu size={20} strokeWidth={1.4} aria-hidden />
    </button>
  )
}
