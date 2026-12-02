/**
 * 滚动归档判定（纯逻辑，不碰 DOM，便于单元测试）。
 *
 * 产品规则：
 * - 只有**整条完整离开**阅读视口上方的条目才可能归档；露一点的都不算。
 * - 完整离开要**持续超过 1 秒**才提交：慢速滚动、回弹、来回滑动都不会提前归档。
 * - 按「视觉行」整行成组：卡片网格一行两条（手机）或更多（桌面），
 *   组内只要有一条还在屏幕里，整行都不归档，避免把并列卡片拆成残行。
 * - 从列表头部连续归档：遇到第一条还没到点的行就停，后面的行等下一轮。
 */

/** 完整离开屏幕后需要保持的时长（毫秒）。判据是「超过」，即严格大于该值。 */
export const ARCHIVE_DWELL_MS = 1000

/** 复查间隔：只在有候选条目时开表，250ms 一次既够精度又不打扰渲染。 */
export const ARCHIVE_RECHECK_MS = 250

/** 一条列表项的测量结果；坐标相对滚动容器可视区顶部。 */
export interface ArchiveMeasurement {
  id: string
  /** 行顶边；被窗口化成占位、没有 DOM 时是 null */
  top: number | null
  /** 行底边；与 top 同时为 null */
  bottom: number | null
  /**
   * 位置未知的占位用它后面最近的已测量条目来推断：后面的条目都已经在上方，
   * 那么排在它前面的占位也在上方。推断不出来时保持 undefined（按「未离开」处理）。
   */
  assumedAbove?: boolean
}

/** 是否已彻底移出视口上方：底边不再露在屏幕里。 */
export function isFullyAbove(m: ArchiveMeasurement): boolean {
  if (m.assumedAbove !== undefined) return m.assumedAbove
  return m.bottom !== null && m.bottom <= 0
}

/**
 * 刷新「完整离开屏幕」的起始时间。
 *
 * - 仍在屏幕内（或无法判断位置）→ 不写入，计时清零，重新露出后要重新等满 1 秒。
 * - 已完整离开 → 首次记录 `now`，之后保持最早的时间。
 *
 * 返回新 Map，不修改入参。
 */
export function updateOutSince(
  previous: ReadonlyMap<string, number>,
  measurements: readonly ArchiveMeasurement[],
  now: number,
): Map<string, number> {
  const next = new Map<string, number>()
  for (const m of measurements) {
    if (isFullyAbove(m)) next.set(m.id, previous.get(m.id) ?? now)
  }
  return next
}

/**
 * 按视觉行分组：`top` 相同的连续条目视作同一行。
 * 位置未知的占位沿用前一行的 `top`（它就是那一行里的成员），
 * 这样占位不会把一行拆成两行，也不会自成一行挡住后面的归档。
 */
export function groupByVisualRow(
  measurements: readonly ArchiveMeasurement[],
): string[][] {
  const groups: string[][] = []
  let rowTop: number | null = null
  let current: string[] | null = null

  for (const m of measurements) {
    if (m.top !== null) {
      if (current !== null && rowTop !== null && Math.abs(m.top - rowTop) <= 1) {
        current.push(m.id)
        continue
      }
      rowTop = m.top
      current = [m.id]
      groups.push(current)
      continue
    }
    // 占位：跟随上一条已测量条目的行；列表最前面就是占位时自成一组
    if (current === null) {
      current = [m.id]
      groups.push(current)
      continue
    }
    current.push(m.id)
  }

  return groups
}

/**
 * 从列表头部挑出本轮可归档的 id。
 *
 * @param order     渲染顺序（即 DOM 顺序）的全部条目 id
 * @param groups    视觉行分组，来自 {@link groupByVisualRow}
 * @param outSince  每条开始完整离开的时间戳，来自 {@link updateOutSince}
 * @param skip      已读、已忽略、已在归档中的 id
 * @param now       当前时间戳
 * @param dwellMs   完整离开需要保持的时长
 */
export function pickArchivable(
  order: readonly string[],
  groups: readonly (readonly string[])[],
  outSince: ReadonlyMap<string, number>,
  skip: ReadonlySet<string>,
  now: number,
  dwellMs: number = ARCHIVE_DWELL_MS,
): string[] {
  const groupOf = new Map<string, readonly string[]>()
  for (const group of groups) {
    for (const id of group) groupOf.set(id, group)
  }

  const accepted: string[] = []
  const visited = new Set<readonly string[]>()

  for (const id of order) {
    const group = groupOf.get(id) ?? [id]
    if (visited.has(group)) continue
    visited.add(group)

    // 整行都要到点：组内任何一条仍在屏幕内、位置未知或还没等满，就到此为止
    const ready = group.every((member) => {
      if (skip.has(member)) return true
      const since = outSince.get(member)
      return since !== undefined && now - since > dwellMs
    })
    if (!ready) break

    for (const member of group) {
      if (!skip.has(member)) accepted.push(member)
    }
  }

  return accepted
}
