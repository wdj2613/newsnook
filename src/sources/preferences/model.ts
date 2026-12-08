/**
 * 偏好模型：类型、默认值、选项表与共享校验函数。
 * 叶子模块（不依赖 preferences/ 内其它文件）。
 */

import {
  DEFAULT_ACCENT,
  DEFAULT_THEME_MODE,
  type AccentId,
  type ThemeMode,
} from '../../lib/theme'
import { DEFAULT_TRANSLATION_PREFS } from '../../features/translation/config'
import type { TranslationPrefs } from '../../features/translation/types'
import { DEFAULT_READ_ALOUD_PREFS } from '../../features/readAloud/config'
import type { ReadAloudPrefs } from '../../features/readAloud/types'
import { DEFAULT_PROXY_PREFS } from '../../features/proxy/config'
import type { ProxyPrefs } from '../../features/proxy/types'
import { DEFAULT_RSSHUB_INSTANCES, type RssHubInstance } from '../../features/rsshub/instances'
import {
  CATEGORY_TAXONOMY_VERSION,
  DEFAULT_PRESET_CATEGORY_IDS,
  DEFAULT_PRESET_CATEGORY_SOURCES,
  FAVORITES_CATEGORY_ID,
  IGNORED_CATEGORY_ID,
  type CategoryId,
  type NewsCategory,
} from '../categories'
import type { NewsSource } from '../registry'

export type FontFamilyId = 'sans' | 'serif' | 'system'

/** 首页信息流版式：经典单栏保持旧版阅读节奏，cards 为新版双栏编辑卡片。 */
export type HomeFeedLayout = 'classic' | 'cards'

export interface TypographyPrefs {
  /** 正文字号倍率，基准 15.5px */
  fontScale: number
  lineHeight: number
  /** 段落间距，单位 em */
  paragraphGap: number
  fontFamily: FontFamilyId
  /** 正文段落首行缩进两字符（2em） */
  firstLineIndent: boolean
}

export const PRESTORE_PER_SOURCE_OPTIONS = [5, 10, 20, 50, 100] as const

export interface PrestorePrefs {
  enabled: boolean
  perSourceLimit: number
}

export interface CategoryNameOverride {
  label: string
  short: string
}

export const DEFAULT_PRESTORE_PREFS: PrestorePrefs = {
  enabled: false,
  perSourceLimit: 10,
}

export function normalizePrestoreLimit(value: unknown): number {
  return typeof value === 'number' && PRESTORE_PER_SOURCE_OPTIONS.some((option) => option === value)
    ? value
    : DEFAULT_PRESTORE_PREFS.perSourceLimit
}

export function normalizePrestorePrefs(raw: unknown): PrestorePrefs {
  const input = (raw ?? {}) as Partial<PrestorePrefs>
  return {
    enabled: input.enabled === true,
    perSourceLimit: normalizePrestoreLimit(input.perSourceLimit),
  }
}

export interface Preferences {
  /** 内置分类体系版本；用于把旧内置布局一次性物化为用户自定义布局。 */
  categoryTaxonomyVersion: number
  /** 分类展示顺序；未列出的分类按注册表顺序排在后面 */
  categoryOrder: CategoryId[]
  hiddenCategoryIds: CategoryId[]
  /** 分类 → 自定义信源；缺省表示沿用注册表默认 */
  categorySources: Record<CategoryId, string[]>
  /** 内置分类在当前预设内的显示名称覆盖；分类 id 与信源契约保持不变 */
  categoryNames: Record<CategoryId, CategoryNameOverride>
  /** 当前场景预设收藏的信源；由动态「收藏」分类统一展示 */
  favoriteSourceIds: string[]
  /**
   * 首页频道轨上「未归入任何分组」的订阅源顺序；缺省按注册顺序。
   * 归入分组的源由分组代表，不单独出现在轨道上，因此也不进这张表。
   */
  railSourceOrder: string[]
  /**
   * 首页频道轨上被隐藏的未分组订阅源；只影响轨道显示与单源入口，
   * 不改订阅归属、不影响「全部」聚合与抓取。
   */
  railHiddenSourceIds: string[]
  /** 用户自建的自定义分类列表 */
  customCategories?: NewsCategory[]
  /** 用户自建或导入的自定义订阅源 */
  customSources?: NewsSource[]
  /** 内置信源的本地显示名称覆盖；不改变注册表、URL 或信源 id。 */
  sourceNames?: Record<string, string>
  typography: TypographyPrefs
  theme: ThemeMode
  /** 强调色：只影响图形、实底与选中态，见 lib/theme.ts */
  accent: AccentId
  /** 首页信息流版式。新安装默认 cards；历史偏好缺字段时迁移为 classic。 */
  homeFeedLayout: HomeFeedLayout
  translation: TranslationPrefs
  readAloud: ReadAloudPrefs
  proxy: ProxyPrefs
  /** RSSHub 公共/自定义实例，随偏好、备份与云同步保存。 */
  rsshubInstances: RssHubInstance[]
  /** Android：仅 Wi-Fi 下自动加载阅读页图片和视频；默认 false */
  wifiOnlyAutoLoadMedia: boolean
  /** 底栏是否显示「动态」（关注动态）入口；默认 false，旧数据缺该键按 false */
  showWatchTab: boolean
  /**
   * 首页信息流：整条滑出屏幕上方并停留超过 1 秒后自动归入「历史」。
   * 默认 true（与旧版本行为一致）；旧偏好、旧备份缺该键时按 true 处理，不做迁移。
   * 关闭只停用自动归档，手动「忽略全部」不受影响。
   */
  autoArchiveOnScroll: boolean
  /** 当前预设的正文预存策略；关闭仅停止更新，不主动删除已预存正文 */
  prestore: PrestorePrefs
}

export const DEFAULT_TYPOGRAPHY: TypographyPrefs = {
  fontScale: 1,
  lineHeight: 1.9,
  paragraphGap: 1.1,
  fontFamily: 'sans',
  firstLineIndent: true,
}

/**
 * 新装默认布局只显示「全部」这一栏，因此没有需要隐藏的分类。
 *
 * 这里刻意写空数组，而不是按「CATEGORIES 减去默认可见」派生：精简后 `CATEGORIES` 只剩「全部」，
 * 派生结果会等于 `['mix']`，等于把唯一可见分类藏起来、让首页轨道全空。
 */
export const DEFAULT_HIDDEN_CATEGORY_IDS: CategoryId[] = []

export const DEFAULT_PREFERENCES: Preferences = {
  categoryTaxonomyVersion: CATEGORY_TAXONOMY_VERSION,
  categoryOrder: [...DEFAULT_PRESET_CATEGORY_IDS],
  hiddenCategoryIds: [...DEFAULT_HIDDEN_CATEGORY_IDS],
  categorySources: { ...DEFAULT_PRESET_CATEGORY_SOURCES },
  categoryNames: {},
  favoriteSourceIds: [],
  railSourceOrder: [],
  railHiddenSourceIds: [],
  customCategories: [],
  customSources: [],
  typography: DEFAULT_TYPOGRAPHY,
  theme: DEFAULT_THEME_MODE,
  accent: DEFAULT_ACCENT,
  homeFeedLayout: 'cards',
  translation: DEFAULT_TRANSLATION_PREFS,
  readAloud: DEFAULT_READ_ALOUD_PREFS,
  proxy: DEFAULT_PROXY_PREFS,
  rsshubInstances: [...DEFAULT_RSSHUB_INSTANCES],
  wifiOnlyAutoLoadMedia: false,
  showWatchTab: false,
  autoArchiveOnScroll: true,
  prestore: DEFAULT_PRESTORE_PREFS,
}

/** 综合分类跟随「频道」页启用状态，不参与逐分类信源编辑 */
export const FOLLOWS_ENABLED_SOURCES: CategoryId = 'mix'

/**
 * 聚合分类：信源由布局推导而非逐分类编辑（综合=频道启用列表；推荐=预设启用信源并集）。
 * 「历史」同样不接受逐分类编辑，内容由「已读 ∪ 已忽略」集合决定。
 * 不接受 categorySources 覆盖，持久化时同样跳过。
 */
export function isAggregateCategoryId(categoryId: CategoryId): boolean {
  return (
    categoryId === FOLLOWS_ENABLED_SOURCES ||
    categoryId === FAVORITES_CATEGORY_ID ||
    categoryId === IGNORED_CATEGORY_ID
  )
}

export const FONT_FAMILY_OPTIONS: { id: FontFamilyId; label: string; cssVar: string }[] = [
  { id: 'sans', label: '黑体', cssVar: 'var(--font-reader-sans)' },
  { id: 'serif', label: '宋体', cssVar: 'var(--font-reader-serif)' },
  { id: 'system', label: '系统', cssVar: 'var(--font-reader-system)' },
]

export const FONT_SCALE_OPTIONS: { label: string; value: number }[] = [
  { label: '小', value: 0.88 },
  { label: '较小', value: 0.94 },
  { label: '标准', value: 1 },
  { label: '较大', value: 1.1 },
  { label: '大', value: 1.22 },
]

export const LINE_HEIGHT_OPTIONS: { label: string; value: number }[] = [
  { label: '紧凑', value: 1.65 },
  { label: '标准', value: 1.9 },
  { label: '舒展', value: 2.15 },
]

export const PARAGRAPH_GAP_OPTIONS: { label: string; value: number }[] = [
  { label: '紧凑', value: 0.8 },
  { label: '标准', value: 1.1 },
  { label: '宽松', value: 1.5 },
]

export function uniqueValid(ids: unknown, known: Set<string>): string[] {
  if (!Array.isArray(ids)) return []
  const valid = ids.filter((id): id is string => typeof id === 'string' && known.has(id))
  return [...new Set(valid)]
}

export function clamp(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback
}
