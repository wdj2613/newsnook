/**
 * 长文阅读位置记忆：按文章 id 记住上次读到哪里，跨会话恢复。
 *
 * - 滚动阅读记 `scrollTop` 与当时的内容高度，换字号/换设备后按比例回落；
 * - 同时记一个段落锚点（`anchor`）：正文顶层块的序号 + 块内偏移 + 文本指纹。
 *   比例换算在图片延迟撑开、换字号、换屏宽时都会漂，锚点才能落回同一段文字。
 * - 单键 `newsnook:reading-pos` 存整张表，按最近更新时间截断，避免无限增长。
 */

import { log } from './logger'
import { loadReadingPositions, saveReadingPositions } from './storage'

/** 表容量上限：单条约 80 字节，满表仍在 30KB 量级，远低于正文缓存预算 */
export const READING_POSITION_LIMIT = 240

/** 顶部这点距离视作「还没开始读」，不值得下次弹回 */
const MIN_TRACKED_SCROLL_TOP = 120

/** 已经读到结尾就别把人再送回末尾，下次从头开始更符合预期 */
const NEAR_END_RATIO = 0.97

export interface ReadingAnchor {
  /** 正文顶层块（段落/图片/标题块）的序号，从 0 起 */
  block: number
  /** 落点在视口顶部时，该块已被卷过的高度占自身高度的比例 0–1 */
  offset: number
  /** 块文本指纹：块顺序因摘要/全文切换而变化时，用它把落点找回来 */
  key?: number
}

export interface ReadingPosition {
  /** 滚动阅读的像素位置 */
  scrollTop: number
  /** 记录时的可滚动高度（scrollHeight - clientHeight），用于按比例还原 */
  scrollRange?: number
  /** 段落锚点；老记录没有这个字段，恢复时退回比例换算 */
  anchor?: ReadingAnchor
  updatedAt: number
}

export type ReadingPositionMap = Record<string, ReadingPosition>

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

/** 读入持久化数据时丢掉脏锚点，但脏锚点不影响这条记录本身的像素位置 */
function normalizeAnchor(raw: unknown): ReadingAnchor | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const entry = raw as Partial<ReadingAnchor>
  if (!isFiniteNumber(entry.block) || entry.block < 0) return undefined

  return {
    block: Math.floor(entry.block),
    offset: isFiniteNumber(entry.offset) ? clamp01(entry.offset) : 0,
    ...(isFiniteNumber(entry.key) ? { key: Math.trunc(entry.key) } : {}),
  }
}

/**
 * 正文块文本指纹（32 位 FNV-1a）。
 * 只用来判断「是不是同一段」，不做安全用途；空块返回 undefined 以免互相误配。
 */
export function hashBlockText(text: string): number | undefined {
  const trimmed = text.replace(/\s+/g, ' ').trim()
  if (!trimmed) return undefined
  let hash = 0x811c9dc5
  for (let i = 0; i < trimmed.length; i += 1) {
    hash ^= trimmed.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash >>> 0
}

/** 读入持久化数据时丢掉脏条目，脏表不应该让整个阅读器失效 */
export function normalizeReadingPositions(raw: unknown): ReadingPositionMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const map: ReadingPositionMap = {}

  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!id || !value || typeof value !== 'object') continue
    const entry = value as Partial<ReadingPosition>
    const scrollTop = isFiniteNumber(entry.scrollTop) ? Math.max(0, Math.round(entry.scrollTop)) : 0
    if (!scrollTop) continue

    map[id] = {
      scrollTop,
      ...(isFiniteNumber(entry.scrollRange) && entry.scrollRange > 0
        ? { scrollRange: Math.round(entry.scrollRange) }
        : {}),
      ...(() => {
        const anchor = normalizeAnchor(entry.anchor)
        return anchor ? { anchor } : {}
      })(),
      updatedAt: isFiniteNumber(entry.updatedAt) ? entry.updatedAt : 0,
    }
  }

  return prune(map)
}

/** 超出容量时按最近更新时间淘汰，保证常读的文章不会被冷门条目挤掉 */
export function prune(map: ReadingPositionMap, limit = READING_POSITION_LIMIT): ReadingPositionMap {
  const ids = Object.keys(map)
  if (ids.length <= limit) return map

  const kept = ids
    .sort((a, b) => (map[b]?.updatedAt ?? 0) - (map[a]?.updatedAt ?? 0))
    .slice(0, limit)

  const next: ReadingPositionMap = {}
  kept.forEach((id) => {
    next[id] = map[id]!
  })
  return next
}

/**
 * 写入一条位置。返回新表；无实际变化时原样返回，便于调用方跳过持久化。
 * 顶部附近与读到结尾都视为「无需记忆」，会清掉旧记录。
 */
export function withPosition(
  map: ReadingPositionMap,
  articleId: string,
  patch: Omit<ReadingPosition, 'updatedAt'>,
  now = Date.now(),
  limit = READING_POSITION_LIMIT,
): ReadingPositionMap {
  if (!articleId) return map

  const scrollTop = Math.max(0, Math.round(patch.scrollTop))
  const scrollRange =
    isFiniteNumber(patch.scrollRange) && patch.scrollRange > 0
      ? Math.round(patch.scrollRange)
      : undefined
  const anchor = normalizeAnchor(patch.anchor)
  const nearEnd = scrollRange ? scrollTop / scrollRange >= NEAR_END_RATIO : false
  const trivial = scrollTop < MIN_TRACKED_SCROLL_TOP

  if (trivial || nearEnd) {
    if (!(articleId in map)) return map
    const next = { ...map }
    delete next[articleId]
    return next
  }

  const previous = map[articleId]
  if (
    previous &&
    previous.scrollTop === scrollTop &&
    previous.scrollRange === scrollRange &&
    sameAnchor(previous.anchor, anchor)
  ) {
    return map
  }

  return prune(
    {
      ...map,
      [articleId]: {
        scrollTop,
        ...(scrollRange ? { scrollRange } : {}),
        ...(anchor ? { anchor } : {}),
        updatedAt: now,
      },
    },
    limit,
  )
}

function sameAnchor(a?: ReadingAnchor, b?: ReadingAnchor): boolean {
  if (!a || !b) return a === b
  return a.block === b.block && a.offset === b.offset && a.key === b.key
}

/**
 * 按当前可滚动高度换算目标位置。
 * 记录时的高度与现在不一致（改了字号、换了设备、图片加载完），按比例折算更接近原来读到的段落。
 */
export function resolveScrollTop(position: ReadingPosition, currentRange: number): number {
  if (currentRange <= 0) return 0
  const { scrollTop, scrollRange } = position
  if (!scrollRange || Math.abs(scrollRange - currentRange) <= 8) {
    return Math.min(scrollTop, currentRange)
  }
  return Math.min(Math.round((scrollTop / scrollRange) * currentRange), currentRange)
}

/**
 * 正文顶层块文本指纹，按 DOM 顺序排列。
 * 只取直接子元素里「有文字」的块，图片/视频这类空块给 undefined，
 * 于是纯视觉块的增减不会让后面的段落指纹整体错位。
 */
export function collectBlockKeys(prose: Element | null): (number | undefined)[] {
  if (!prose) return []
  return [...prose.children].map((child) => hashBlockText(child.textContent ?? ''))
}

/**
 * 视口顶部落在哪个正文块上，以及在该块内的相对偏移。
 * 取「顶边已越过视口顶部」的最后一个块；顶到文章开头时落在首块偏移 0。
 *
 * 只读一次滚动容器的位置作为基准：滚动中途逐块调 getBoundingClientRect
 * 会反复强制布局，长文里这个开销会直接变成滚动卡顿。
 */
export function anchorAt(
  scroller: HTMLElement,
  prose: HTMLElement,
  keys: (number | undefined)[],
): ReadingAnchor | undefined {
  const containers = [...prose.children] as HTMLElement[]
  if (!containers.length) return undefined

  // 视口顶边的视口坐标。块的 top 同样是视口坐标，两者直接比即可，
  // 不要再加 scrollTop：滚动位移已经在 getBoundingClientRect 的结果里了。
  const viewportTop = scroller.getBoundingClientRect().top

  let block = 0
  for (let i = 0; i < containers.length; i += 1) {
    const box = containers[i]!.getBoundingClientRect()
    // +1 容忍亚像素误差：刚好贴住视口顶部的块也算「已读到这里」
    if (box.top <= viewportTop + 1) block = i
    else break
  }

  const box = containers[block]!.getBoundingClientRect()
  const height = box.height > 0 ? box.height : 1
  const offset = clamp01((viewportTop - box.top) / height)
  const key = keys[block]

  return { block, offset, ...(key === undefined ? {} : { key }) }
}

/**
 * 采集当前位置（含段落锚点），滚动记录与退出时同步落盘共用。
 * 找不到正文节点时返回 null，调用方保持原记录即可。
 */
export function captureReadingPosition(
  scroller: HTMLElement | null,
  prose: HTMLElement | null,
): Omit<ReadingPosition, 'updatedAt'> | null {
  if (!scroller) return null
  const scrollTop = Math.max(0, Math.round(scroller.scrollTop))
  const scrollRange = Math.max(scroller.scrollHeight - scroller.clientHeight, 0)
  const anchor = prose ? anchorAt(scroller, prose, collectBlockKeys(prose)) : undefined

  return {
    scrollTop,
    ...(scrollRange > 0 ? { scrollRange: Math.round(scrollRange) } : {}),
    ...(anchor ? { anchor } : {}),
  }
}

/**
 * 把记录换算成可赋给 `scrollTop` 的像素目标。
 *
 * 优先用段落锚点：图片延迟撑开、换字号、换屏宽时块的位置会变，但「哪一段」不变。
 * 指纹能对上就按指纹找块（同指纹多块时取离原序号最近的），对不上按序号，
 * 序号也越界就退回比例换算，保证任何脏记录都能给出合理落点。
 */
export function resolveScrollTarget(
  position: ReadingPosition,
  prose: HTMLElement | null,
  scroller: HTMLElement | null,
): number {
  if (!scroller) return 0
  const range = Math.max(scroller.scrollHeight - scroller.clientHeight, 0)
  if (range <= 0) return 0

  const { anchor } = position
  if (!anchor || !prose) return resolveScrollTop(position, range)

  const containers = [...prose.children] as HTMLElement[]
  if (!containers.length) return resolveScrollTop(position, range)

  const target = resolveAnchorElement(anchor, containers, collectBlockKeys(prose))
  if (!target) return resolveScrollTop(position, range)

  const targetTop = target.getBoundingClientRect()
  const within = targetTop.height > 0 ? clamp01(anchor.offset) * targetTop.height : 0
  const next =
    targetTop.top - scroller.getBoundingClientRect().top + scroller.scrollTop + within

  return Math.min(Math.max(Math.round(next), 0), range)
}

/** 找锚点对应的块：先认指纹，再认序号；都不可用时返回 null 让调用方兜底 */
function resolveAnchorElement(
  anchor: ReadingAnchor,
  containers: HTMLElement[],
  keys: (number | undefined)[],
): HTMLElement | null {
  if (anchor.key !== undefined) {
    let best = -1
    let bestDistance = Number.POSITIVE_INFINITY
    for (let i = 0; i < keys.length; i += 1) {
      if (keys[i] !== anchor.key) continue
      const distance = Math.abs(i - anchor.block)
      if (distance < bestDistance) {
        best = i
        bestDistance = distance
      }
    }
    if (best >= 0) return containers[best]!
  }

  return containers[anchor.block] ?? null
}

let cache: ReadingPositionMap | null = null
let flushTimer: ReturnType<typeof setTimeout> | null = null

function currentMap(): ReadingPositionMap {
  if (!cache) cache = normalizeReadingPositions(loadReadingPositions())
  return cache
}

function scheduleFlush(): void {
  if (flushTimer) return
  flushTimer = setTimeout(() => {
    flushTimer = null
    flushReadingPositions()
  }, 800)
}

export function flushReadingPositions(): void {
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  if (!cache) return
  try {
    saveReadingPositions(cache)
  } catch (error) {
    log.reader.warn('reading position flush failed', error)
  }
}

export function readingPositionOf(articleId: string): ReadingPosition | null {
  return currentMap()[articleId] ?? null
}

/** 滚动过程中高频调用：只更新内存表，节流后统一落盘 */
export function rememberReadingPosition(
  articleId: string,
  patch: Omit<ReadingPosition, 'updatedAt'>,
): void {
  const next = withPosition(currentMap(), articleId, patch)
  if (next === cache) return
  cache = next
  scheduleFlush()
}

export function forgetReadingPosition(articleId: string): void {
  const map = currentMap()
  if (!(articleId in map)) return
  const next = { ...map }
  delete next[articleId]
  cache = next
  scheduleFlush()
}

/** 备份恢复 / 清空存储后需要丢掉内存副本，下次读取重新从 localStorage 加载 */
export function resetReadingPositionCache(): void {
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  cache = null
}
