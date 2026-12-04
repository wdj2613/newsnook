/**
 * 首页频道轨的频道模型。
 *
 * 顶栏收敛成一行后，轨道上的每一项都是一个「频道」：
 *   历史 → 全部 →（收藏）→ 各分组 → 未归入任何分组的订阅源
 * 分组代表其成员信源（组内信源不再单独占位），只有未分组源才作为独立频道出现。
 *
 * 「固定频道」（历史 / 全部 / 收藏）不可拖动、不可隐藏；其余频道可在
 * 「我的频道」面板里排序与隐藏。隐藏只作用于轨道显示，不改订阅归属。
 */

import {
  FAVORITES_CATEGORY,
  IGNORED_CATEGORY,
  IGNORED_CATEGORY_ID,
  FAVORITES_CATEGORY_ID,
  type CategoryId,
} from './categories'
import {
  FOLLOWS_ENABLED_SOURCES,
  isAggregateCategoryId,
  type Preferences,
} from './preferences/model'
import { orderedCategories, railSourceEntries } from './preferences/categoryPrefs'

export type FeedChannelKind = 'category' | 'source'

export interface FeedChannel {
  /** 唯一 key（同时用作拖拽 id）：`category:mix` / `source:custom_x` */
  key: string
  kind: FeedChannelKind
  /** 分组为 CategoryId，订阅源为 sourceId */
  id: string
  label: string
  /** 固定频道：不可拖动、不可隐藏（历史 / 全部 / 收藏） */
  fixed: boolean
  /** 当前是否已从轨道隐藏 */
  hidden: boolean
}

export function feedChannelKey(kind: FeedChannelKind, id: string): string {
  return `${kind}:${id}`
}

/**
 * 全部频道（含已隐藏项），按轨道顺序。
 * 轨道渲染时自己过滤 `hidden`（隐藏项不上轨道），「我的频道」面板则把隐藏项
 * 显示成可恢复的置灰态——一份数据两处用，避免两套过滤口径。
 */
export function feedChannels(prefs: Preferences): FeedChannel[] {
  const channels: FeedChannel[] = [
    {
      key: feedChannelKey('category', IGNORED_CATEGORY_ID),
      kind: 'category',
      id: IGNORED_CATEGORY_ID,
      label: IGNORED_CATEGORY.label,
      fixed: true,
      hidden: false,
    },
    {
      key: feedChannelKey('category', FOLLOWS_ENABLED_SOURCES),
      kind: 'category',
      id: FOLLOWS_ENABLED_SOURCES,
      label: '全部',
      fixed: true,
      hidden: false,
    },
  ]

  if (prefs.favoriteSourceIds?.length) {
    channels.push({
      key: feedChannelKey('category', FAVORITES_CATEGORY_ID),
      kind: 'category',
      id: FAVORITES_CATEGORY_ID,
      label: FAVORITES_CATEGORY.label,
      fixed: true,
      hidden: false,
    })
  }

  orderedCategories(prefs).forEach((category) => {
    if (isAggregateCategoryId(category.id)) return
    channels.push({
      key: feedChannelKey('category', category.id),
      kind: 'category',
      id: category.id,
      label: category.label,
      fixed: false,
      hidden: prefs.hiddenCategoryIds.includes(category.id),
    })
  })

  railSourceEntries(prefs).forEach((entry) => {
    channels.push({
      key: feedChannelKey('source', entry.source.id),
      kind: 'source',
      id: entry.source.id,
      label: entry.source.name,
      fixed: false,
      hidden: entry.hidden,
    })
  })

  return channels
}

export interface ChannelViewState {
  categoryId: CategoryId
  sourceId: string | null
}

/**
 * 频道的视图作用域（点击与横滑共用同一套口径）：
 *
 * - 分组频道 = 该分组的全部条目；
 * - 订阅源频道 = 全局单源视图，作用域落在「全部」上。
 *   轨道上的源都是**未分组源**，不属于任何分组；若沿用「当前分组 + 该源」的旧口径，
 *   从分组滑到源会落在空列表上（源不在该分组里，现有守卫还会把筛选直接清掉）。
 *   落到「全部」之上才能保证「滑到哪都有内容」。
 */
export function channelViewState(
  channel: Pick<FeedChannel, 'kind' | 'id'>,
): ChannelViewState {
  return channel.kind === 'source'
    ? { categoryId: FOLLOWS_ENABLED_SOURCES, sourceId: channel.id }
    : { categoryId: channel.id, sourceId: null }
}
