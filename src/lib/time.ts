const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

function pad(value: number): string {
  return value.toString().padStart(2, '0')
}

/**
 * 相对时间文案的最小刷新粒度是「分钟」，把时间戳向下取整到整分钟。
 * 页面切换、重渲染都读同一个整分钟值，文案才不会在切换那一刻「先旧后新」。
 */
export function minuteStamp(timestamp = Date.now()): number {
  const remainder = ((timestamp % MINUTE) + MINUTE) % MINUTE
  return timestamp - remainder
}

/** 距下一个整分钟还有多少毫秒：共享时钟据此对齐续排，长驻也不会累积漂移。 */
export function nextMinuteDelay(timestamp = Date.now()): number {
  const delay = MINUTE - (((timestamp % MINUTE) + MINUTE) % MINUTE)
  return delay > 0 ? delay : MINUTE
}

export function relativeTime(timestamp: number, now = Date.now()): string {
  const delta = now - timestamp
  const date = new Date(timestamp)
  // 预告稿 / 「月日」无年份解析偶尔落到未来：展示绝对日期，勿伪装成「刚刚」
  if (delta < 0) return `${date.getMonth() + 1} 月 ${date.getDate()} 日`
  if (delta < MINUTE) return '刚刚'
  if (delta < HOUR) return `${Math.floor(delta / MINUTE)} 分钟前`
  if (delta < DAY) return `${Math.floor(delta / HOUR)} 小时前`
  if (delta < 2 * DAY) return `昨天 ${pad(date.getHours())}:${pad(date.getMinutes())}`
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日`
}

/** 列表/详情用：只展示上游发布时间；缺失时不用抓取时间冒充「刚刚」 */
export function articleRelativeTime(
  article: { publishedAt: number; hasRealDate: boolean },
  now = Date.now(),
): string {
  if (!article.hasRealDate) return '时间以原文为准'
  return relativeTime(article.publishedAt, now)
}

/**
 * 历史分组的日期分桶：有归档时间就用它（「今天 / 昨天 / 更早」按加入时间算），
 * 没有则回落到发布时间。历史分组按归档时间倒序，分桶必须用同一把尺子，
 * 否则会出现「今天」组里躺着一条上月发布的条目。
 */
export function articleGroupBucket(
  article: { publishedAt: number },
  archivedAt?: number,
  now = Date.now(),
): string {
  return dayBucket(archivedAt ?? article.publishedAt, now)
}

/**
 * 历史分组行内的时间标注。
 * 归档时间优先：用户在这个分组里关心的是「什么时候加进来的」；
 * 缺归档时间的老数据仍显示原文时间，不臆造时间。
 */
export function articleArchivedLabel(
  article: { publishedAt: number; hasRealDate: boolean },
  archivedAt: number | undefined,
  now = Date.now(),
): string {
  return archivedAt ? relativeTime(archivedAt, now) : articleRelativeTime(article, now)
}

export function clockTime(timestamp: number): string {
  const date = new Date(timestamp)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function dayBucket(timestamp: number, now = Date.now()): string {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const todayStart = start.getTime()
  // 必须限制在 [今天 0 点, 明天 0 点)，否则未来时间戳会被误标成「今天」
  if (timestamp >= todayStart && timestamp < todayStart + DAY) return '今天'
  if (timestamp >= todayStart - DAY && timestamp < todayStart) return '昨天'
  return '更早'
}

export function chineseDate(timestamp = Date.now()): string {
  const date = new Date(timestamp)
  const digits = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
  const month = date.getMonth() + 1
  const day = date.getDate()

  const monthText = month <= 10 ? digits[month] : `十${digits[month - 10]}`
  const dayText =
    day <= 10
      ? digits[day]
      : day < 20
        ? `十${digits[day - 10]}`
        : day % 10 === 0
          ? `${digits[day / 10]}十`
          : `${digits[Math.floor(day / 10)]}十${digits[day % 10]}`

  return `${monthText}月${dayText}日`
}
