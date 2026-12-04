/**
 * 长按拖拽排序的共享纯函数。
 *
 * 只放与手势无关的部分：按选择器采集条目矩形、以及「抽出一项插入到目标位」。
 * 手势状态机（长按计时、浮层、自动滚动、FLIP 动画）留在各自组件里，
 * 因为设置页的整页拖拽与首页「我的频道」面板的短网格拖拽需要的边界并不相同。
 */

/** 采集容器内匹配条目矩形，供拖拽期间做位移对比；读取不到 id 的条目跳过。 */
export function captureItemRects<T extends string>(
  root: HTMLElement | null,
  selector: string,
  readId: (element: HTMLElement) => T | undefined,
): Map<T, DOMRect> {
  const rects = new Map<T, DOMRect>()
  root?.querySelectorAll<HTMLElement>(selector).forEach((element) => {
    const id = readId(element)
    if (id) rects.set(id, element.getBoundingClientRect())
  })
  return rects
}

/** 抽出 fromId 插入到 toId 的位置；任一侧不存在时原样返回。 */
export function reorderIds<T>(order: readonly T[], fromId: T, toId: T): T[] {
  if (fromId === toId) return [...order]
  const from = order.indexOf(fromId)
  const to = order.indexOf(toId)
  if (from < 0 || to < 0) return [...order]
  const next = [...order]
  next.splice(from, 1)
  next.splice(to, 0, fromId)
  return next
}
