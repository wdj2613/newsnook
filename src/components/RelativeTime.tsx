import { memo, type ReactNode } from 'react'

import { useNowMinute } from '../lib/nowClock'
import { articleArchivedLabel, articleRelativeTime, relativeTime } from '../lib/time'

/**
 * 相对时间文本（列表卡、读者页、收藏、历史共用）。
 *
 * 订阅共享整分钟时钟的只有这个叶子节点：每分钟只重渲染字符串本身，
 * 文章卡 `ArticleRow`（memo）不会因此重渲染；切换页面时读到的也是同一个
 * 最新的整分钟快照，不会出现「先显示旧值、随后跳到新值」。
 */

type TimedArticle = { publishedAt: number; hasRealDate: boolean }

interface ArticleTimeProps {
  article: TimedArticle
  /** 历史分组传入归档时间，其余场景显示原文发布时间 */
  archivedAt?: number
}

export const ArticleTime = memo(function ArticleTime({
  article,
  archivedAt,
}: ArticleTimeProps): ReactNode {
  const now = useNowMinute()
  return archivedAt
    ? articleArchivedLabel(article, archivedAt, now)
    : articleRelativeTime(article, now)
})

interface TimeAgoProps {
  timestamp: number
  /** 悬停提示前缀（如「收藏于」「读于」）；文案本身由这里统一刷新，title 跟着走。 */
  titlePrefix?: string
}

export const TimeAgo = memo(function TimeAgo({ timestamp, titlePrefix }: TimeAgoProps): ReactNode {
  const label = relativeTime(timestamp, useNowMinute())
  return titlePrefix ? <span title={`${titlePrefix} ${label}`}>{label}</span> : label
})
