/**
 * 「历史」分组的归档时间表：记住每个条目是哪一刻被归进来的。
 *
 * 首页历史分组原本沿用信息流的发布时间排序，老文章即使刚刚归档也会沉到底部，
 * 想找回来得一直往下翻。这里单独记一份「加入时间」，让分组按它倒序。
 *
 * 约定：
 * - **只在首次归档时写时间**。重读、重复忽略都不刷新，列表不会因为再点一次就跳动；
 * - 与 read / ignored id 集合分开存（`newsnook:history-at:v1`），既有键形状不变，
 *   也不进 WebDAV 同步与备份，符合「历史只存本机」；
 * - 内存表 + 节流落盘，与 `lib/readingPosition`、`storage.saveIdSet` 的写法一致；
 * - 放在 `lib/` 而非 `features/`，因为 `lib/backup.ts` 恢复已读标记时要重置它（lib 不得依赖 features）。
 */

import { loadHistoryStamps, saveHistoryStamps } from './storage'
import { log } from './logger'

export type HistoryStamps = Record<string, number>

let cache: HistoryStamps | null = null
let flushTimer: ReturnType<typeof setTimeout> | null = null

function current(): HistoryStamps {
  if (!cache) cache = loadHistoryStamps()
  return cache
}

export function flushHistoryStamps(): void {
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  if (!cache) return
  try {
    saveHistoryStamps(cache)
  } catch (error) {
    log.storage.warn('History stamp flush failed', error)
  }
}

function scheduleFlush(): void {
  if (flushTimer) return
  flushTimer = setTimeout(flushHistoryStamps, 400)
}

/** 当前全部归档时间（只读快照，供排序与分组使用） */
export function listHistoryStamps(): Readonly<HistoryStamps> {
  return current()
}

/**
 * 给刚归档的条目打时间戳。已存在时间的条目保持原值不变。
 * 返回是否有实际新增，调用方可据此跳过重渲染。
 */
export function stampHistoryEntries(
  ids: Iterable<string>,
  at = Date.now(),
): HistoryStamps | null {
  const stamps = current()
  let next: HistoryStamps | null = null
  for (const id of ids) {
    if (!id || stamps[id]) continue
    if (!next) next = { ...stamps }
    next[id] = at
  }
  if (!next) return null
  cache = next
  scheduleFlush()
  return next
}

/**
 * 一次性回填：用本机已有的阅读历史（带真实 `readAt`）给已读条目补时间。
 * 只补缺失项，不覆盖已有时间；老数据因此不会全部挤在同一时刻。
 */
export function backfillHistoryStamps(
  entries: Iterable<{ id: string; readAt: number }>,
): HistoryStamps | null {
  const stamps = current()
  let next: HistoryStamps | null = null
  for (const entry of entries) {
    const { id, readAt } = entry
    if (!id || !Number.isFinite(readAt) || readAt <= 0 || stamps[id]) continue
    if (!next) next = { ...stamps }
    next[id] = readAt
  }
  if (!next) return null
  cache = next
  scheduleFlush()
  return next
}

/** 备份恢复 / 清空存储后丢掉内存副本，下次读取重新从 localStorage 加载 */
export function resetHistoryStampsCache(): void {
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  cache = null
}
