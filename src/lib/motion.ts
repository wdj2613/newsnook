import { animate, stagger } from 'animejs'

function clearInlineMotion(item: HTMLElement) {
  item.style.opacity = ''
  item.style.transform = ''
}

function markRevealed(item: HTMLElement) {
  item.dataset.revealed = '1'
  clearInlineMotion(item)
}

/**
 * 列表入场档位。
 *
 * - `instant`：整页内容刚换过一遍（首次挂载、切 Tab、点频道、横滑换页、
 *   切到尚未加载的频道后数据才到达），直接标为已露出。此时再播
 *   `translateY(16px) + opacity:0` 的入场，用户看到的就是「文章从下方
 *   滑上来」——横滑切换必须只有水平位移，所以这里一律直接就绪。
 * - `stagger`：同一频道内、且上一次已经有内容（刷新、分页、已读变化）才
 *   保留错落入场；空列表被第一次填满不算「同页更新」，否则切到冷门分组
 *   时又会重播纵向入场。
 *
 * 频道 key 必须由调用方按频道（分组或订阅源）给出：订阅源共用 `mix`
 * 分组，只看分类 id 会把源间横滑误判成同页更新。
 */
export type FeedEntranceMode = 'instant' | 'stagger'

export interface FeedEntranceState {
  /** 当前频道 key（分组或订阅源）。 */
  channelKey: string
  /** 当前列表条数；空列表被首次填充不播入场。 */
  count: number
}

export function feedEntranceMode(
  previous: FeedEntranceState | null,
  next: FeedEntranceState,
): FeedEntranceMode {
  if (!previous) return 'instant'
  if (previous.channelKey !== next.channelKey) return 'instant'
  if (previous.count === 0) return 'instant'
  return 'stagger'
}

/** 横滑切分类后立即标为已露出，避免重复执行入场动画 */
export function markRevealedAll(root: HTMLElement | null, selector = '[data-reveal]') {
  if (!root) return
  root.querySelectorAll<HTMLElement>(selector).forEach(markRevealed)
}

/**
 * 列表入场：自上而下的墨迹渗开感。只处理尚未露出的节点，避免重复动画把已显示项打回透明。
 *
 * `options.lift === false` 时只淡入、不做 16px 上移。速闻列表用这个模式：
 * 横滑切换必须只有水平位移，任何纵向入场（包括刷新/分页时的错落入场）都不能出现。
 */
export function revealItems(
  root: HTMLElement | null,
  reduced: boolean,
  selector = '[data-reveal]',
  options: { lift?: boolean } = {},
) {
  if (!root) return
  const items = [...root.querySelectorAll<HTMLElement>(selector)].filter(
    (item) => item.dataset.revealed !== '1',
  )
  if (!items.length) return

  // 立即标记为已处理，防止并发/连续调用重复命中
  items.forEach((item) => {
    item.dataset.revealed = '1'
  })

  if (reduced) {
    items.forEach(clearInlineMotion)
    return
  }

  // 针对首屏前 8 个条目执行精致错落入场，超出部分直接就绪，杜绝长列表并发 JS 动画挤占帧率
  const animatedItems = items.slice(0, 8)
  const instantItems = items.slice(8)
  instantItems.forEach(clearInlineMotion)

  animate(animatedItems, {
    opacity: [0, 1],
    ...(options.lift === false ? {} : { translateY: [16, 0] }),
    duration: 620,
    delay: stagger(30),
    ease: 'out(3)',
    onComplete: () => {
      animatedItems.forEach((item) => {
        if (item.isConnected) clearInlineMotion(item)
      })
    },
  })

  // 动画被打断或异常时兜底，确保清理 inline 样式
  const settleMs = 680 + animatedItems.length * 30
  window.setTimeout(() => {
    animatedItems.forEach((item) => {
      if (item.isConnected) clearInlineMotion(item)
    })
  }, settleMs)
}

/** Animate only the initial reading viewport, not hundreds of off-screen paragraphs. */
export function readerEntranceBudget<T>(items: readonly T[]): { animated: T[]; immediate: T[] } {
  return { animated: items.slice(0, 8), immediate: items.slice(8) }
}

/** 阅读页：标题先落定，首屏正文随后错落展开；长文其余段落立即可读。 */
export function revealReader(root: HTMLElement | null, reduced: boolean) {
  if (!root) return
  const head = root.querySelector<HTMLElement>('[data-reader-head]')
  const blocks = [...root.querySelectorAll<HTMLElement>('[data-reader-block]')].filter(
    (b) => b.dataset.revealed !== '1',
  )

  if (head) head.dataset.revealed = '1'
  blocks.forEach((block) => {
    block.dataset.revealed = '1'
  })

  if (reduced) {
    if (head) clearInlineMotion(head)
    blocks.forEach(clearInlineMotion)
    return
  }

  if (head) {
    animate(head, {
      opacity: [0, 1],
      translateY: [18, 0],
      duration: 620,
      ease: 'out(3)',
      onComplete: () => {
        if (head.isConnected) clearInlineMotion(head)
      },
    })
  }
  const { animated, immediate } = readerEntranceBudget(blocks)
  immediate.forEach(clearInlineMotion)
  if (animated.length) {
    animate(animated, {
      opacity: [0, 1],
      translateY: [14, 0],
      duration: 640,
      delay: stagger(60, { start: 140 }),
      ease: 'out(3)',
      onComplete: () => {
        animated.forEach((block) => {
          if (block.isConnected) clearInlineMotion(block)
        })
      },
    })
  }
}

/** 刷新完成时墨点收束 */
export function inkPulse(target: HTMLElement | null, reduced: boolean) {
  if (!target || reduced) return
  animate(target, {
    scale: [1, 1.9, 0],
    opacity: [0.9, 0.35, 0],
    duration: 720,
    ease: 'out(4)',
  })
}
