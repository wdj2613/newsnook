/**
 * Taxonomy v3
 *
 * Built-in categories are deliberately preset-local: every non-workspace built-in source belongs to
 * exactly one category, and every category belongs to exactly one built-in preset. This keeps the
 * official information architecture mutually exclusive while user-created layouts remain free-form.
 *
 * Zhihu community is workspaceOnly and therefore intentionally excluded from the preset taxonomy.
 */


export type CategoryId = string

/** 「全部」聚合分类 id（与 preferences/model 的 FOLLOWS_ENABLED_SOURCES 保持一致）。 */
const ALL_CATEGORY_ID: CategoryId = 'mix'

/** Current taxonomy version stored with preferences/presets so legacy layouts can be materialized safely. */
export const CATEGORY_TAXONOMY_VERSION = 4

/** Dynamic categories are not part of the static taxonomy. */
export const FAVORITES_CATEGORY_ID: CategoryId = 'favorites'
export const RECOMMEND_CATEGORY_ID: CategoryId = 'recommend'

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

export function isReservedCategoryLabel(label: string): boolean {
  const normalized = label.trim()
  return normalized === RECOMMEND_CATEGORY.label || normalized === FAVORITES_CATEGORY.label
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

/** Fresh installs use 中国资讯. Presets own the rest of the taxonomy. */
export const DEFAULT_PRESET_CATEGORY_IDS: readonly CategoryId[] = [
  'cn-headlines',
  'cn-select',
  'cn-public',
  'cn-dialogue',
  'cn-opinion',
  'cn-external',
]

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

/** Every non-workspace source must be assigned exactly once. */
export function uncoveredSourceIds(): string[] {
  const covered = new Set<string>()
  CATEGORIES.forEach((item) => item.sourceIds?.forEach((id) => covered.add(id)))
  // 内置源已移除，不再有未分类的内置源。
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
