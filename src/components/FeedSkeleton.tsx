import { useIsDesktop } from '../hooks/useMediaQuery'
import type { HomeFeedLayout } from '../sources/preferences'

interface Props {
  rows?: number
  /** 主首页布局；其它调用不传时继续使用经典单栏骨架。 */
  layout?: HomeFeedLayout
}

/** 首屏取回期间的占位版式，行高与真实条目一致，取回后不会跳版 */
export function FeedSkeleton({ rows = 6, layout = 'classic' }: Props) {
  const isDesktop = useIsDesktop()

  return (
    <div aria-hidden>
      {/* 分组日期条 */}
      <div className="page-x flex items-center gap-2 pb-1 pt-3 lg:px-6 xl:px-8 2xl:px-10">
        <div className="ink-shimmer h-2 w-16 rounded-full" />
        <span className="h-px w-8 bg-rule" />
      </div>

      {/* 手机骨架严格跟随所选布局，切换时不出现结构跳变。 */}
      {!isDesktop ? (
        layout === 'cards' ? (
          <ul className="editorial-mobile-card-grid grid grid-cols-1 items-start gap-x-2 gap-y-3 px-2 pb-2 min-[360px]:grid-cols-2">
            {Array.from({ length: rows }, (_, index) => (
              <li
                key={index}
                className="overflow-hidden rounded-card bg-raised"
                style={{ opacity: Math.max(0.45, 1 - index * 0.08) }}
              >
                <div className="ink-shimmer aspect-[4/3] w-full" />
                <div className="p-3">
                  <div className="ink-shimmer h-3.5 w-[92%] rounded-full" />
                  <div className="ink-shimmer mt-2 h-3.5 w-[68%] rounded-full" />
                  <div className="ink-shimmer mt-2.5 h-2.5 w-[82%] rounded-full" />
                  <div className="mt-2.5 flex items-center justify-between border-t border-rule pt-2">
                    <div className="ink-shimmer h-2 w-14 rounded-full" />
                    <div className="ink-shimmer h-2 w-9 rounded-full" />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="page-x space-y-3 pb-2">
            {Array.from({ length: rows }, (_, index) => (
              <li
                key={index}
                className="flex items-start gap-3 rounded-card bg-raised px-4 py-3"
                style={{ opacity: 1 - index * 0.11 }}
              >
                <span className="min-w-0 flex-1">
                  <span className="ink-shimmer block h-2 w-24 rounded-full" />
                  <span className="ink-shimmer mt-2 block h-3.5 w-[92%] rounded-full" />
                  <span className="ink-shimmer mt-1.5 block h-3.5 w-[64%] rounded-full" />
                  <span className="ink-shimmer mt-2 block h-2.5 w-[80%] rounded-full" />
                </span>
                <span className="ink-shimmer h-[72px] w-[88px] shrink-0 rounded-card" />
              </li>
            ))}
          </ul>
        )
      ) : (
        <div className="editorial-desktop-card-grid grid grid-cols-2 gap-x-2 gap-y-3 px-2 py-3 xl:grid-cols-3 2xl:grid-cols-4 min-[2100px]:grid-cols-5">
          {Array.from({ length: rows }, (_, index) => (
            <div
              key={index}
              className="flex flex-col justify-between space-y-4 rounded-card bg-raised p-4"
              style={{ opacity: 1 - index * 0.1 }}
            >
              <div className="w-full space-y-3">
                <div className="ink-shimmer h-38 w-full rounded-control" />
                <div className="flex justify-between items-center">
                  <div className="ink-shimmer h-2 w-20 rounded-full" />
                  <div className="ink-shimmer h-2 w-16 rounded-full" />
                </div>
                <div className="ink-shimmer h-4 w-full rounded-full" />
                <div className="ink-shimmer h-4 w-[75%] rounded-full" />
                <div className="ink-shimmer h-3 w-[85%] rounded-full" />
              </div>
              <div className="flex justify-between border-t border-rule pt-3">
                <div className="ink-shimmer h-2 w-20 rounded-full" />
                <div className="ink-shimmer h-2 w-6 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
