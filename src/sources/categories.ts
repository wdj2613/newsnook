/**
 * Taxonomy v3
 *
 * Built-in categories are deliberately preset-local: every non-workspace built-in source belongs to
 * exactly one category, and every category belongs to exactly one built-in preset. This keeps the
 * official information architecture mutually exclusive while user-created layouts remain free-form.
 */


export type CategoryId = string

/** 「全部」聚合分类 id（与 preferences/model 的 FOLLOWS_ENABLED_SOURCES 保持一致）。 */
const ALL_CATEGORY_ID: CategoryId = 'mix'

/** Current taxonomy version stored with preferences/presets so legacy layouts can be materialized safely. */
export const CATEGORY_TAXONOMY_VERSION = 4

/** Dynamic categories are not part of the static taxonomy. */
export const FAVORITES_CATEGORY_ID: CategoryId = 'favorites'
export const RECOMMEND_CATEGORY_ID: CategoryId = 'recommend'
/**
 * 「历史」是固定系统分组，永远排在轨道最左（「全部」左边）。
 * 它是离开信息流条目的统一归档：滚动离开屏幕且未读的条目（`newsnook:ignored`）
 * 与已读过（打开过）的条目（`newsnook:read`）都归到这里，普通分组只留未读。
 * 集合 id 与存储键沿用 `ignored`，老数据无需迁移。
 */
export const IGNORED_CATEGORY_ID: CategoryId = 'ignored'

export interface NewsCategory {
  id: CategoryId
  label: string
  short: string
  caption: string
  sourceIds?: string[]
  isCustom?: boolean
}

export const FAVORITES_CATEGORY: NewsCategory = {
  id: FAVORITES_CATEGORY_ID,
  label: '收藏',
  short: '收藏',
  caption: '当前预设收藏的信源',
}

export const RECOMMEND_CATEGORY: NewsCategory = {
  id: RECOMMEND_CATEGORY_ID,
  label: '推荐',
  short: '推荐',
  caption: '基于本机已读记录对预设内信源做个性化排序 · 数据不出本机',
}

export const IGNORED_CATEGORY: NewsCategory = {
  id: IGNORED_CATEGORY_ID,
  label: '历史',
  short: '历史',
  caption: '已读过与划出屏幕未读的条目自动归到这里 · 仅存本机',
}

export function isReservedCategoryLabel(label: string): boolean {
  const normalized = label.trim()
  return (
    normalized === RECOMMEND_CATEGORY.label ||
    normalized === FAVORITES_CATEGORY.label ||
    normalized === IGNORED_CATEGORY.label
  )
}

/**
 * Static category registry.
 *
 * Invariant:
 * - sourceIds are globally unique across these categories.
 * - every non-workspace built-in source is covered exactly once.
 * - category labels are unique.
 * - "mix" is the only aggregate category and is used only by blank custom layouts.
 */
export const CATEGORIES: NewsCategory[] = [
  {
    id: ALL_CATEGORY_ID,
    label: '全部',
    short: '全部',
    caption: '全部手动添加的 RSS 订阅源',
  },
]

const CATEGORY_MAP = new Map(CATEGORIES.map((item) => [item.id, item]))

export function findCategory(id: CategoryId): NewsCategory {
  return CATEGORY_MAP.get(id) ?? CATEGORIES[0]
}

/**
 * Fresh installs show the single aggregate rail「全部」. 本分支没有内置源，
 * 因此也没有内置主题分类：「全部」聚合用户手动添加的 RSS 订阅源，
 * 其余分类一律由用户自建。改这里等于改新装默认布局与「恢复默认」的落点。
 */
export const DEFAULT_PRESET_CATEGORY_IDS: readonly CategoryId[] = [ALL_CATEGORY_ID]

export const DEFAULT_PRESET_CATEGORY_SOURCES: Record<CategoryId, string[]> = Object.fromEntries(
  DEFAULT_PRESET_CATEGORY_IDS.map((id) => [id, [...(findCategory(id).sourceIds ?? [])]]),
)

export function sourceIdsForCategory(
  categoryId: CategoryId,
  enabledIds: string[],
): string[] {
  const found = findCategory(categoryId)
  if (!found.sourceIds?.length) return enabledIds
  return found.sourceIds
}

/** 内置源已移除，不再有未分类的内置源。 */
export function uncoveredSourceIds(): string[] {
  return []
}

export function duplicateCategorizedSourceIds(): string[] {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  CATEGORIES.forEach((item) => {
    item.sourceIds?.forEach((id) => {
      if (seen.has(id)) duplicates.add(id)
      else seen.add(id)
    })
  })
  return [...duplicates].sort()
}

export function duplicateCategoryLabels(): string[] {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  CATEGORIES.forEach((item) => {
    if (seen.has(item.label)) duplicates.add(item.label)
    else seen.add(item.label)
  })
  return [...duplicates].sort()
}
