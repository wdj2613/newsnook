/**
 * 阅读器退出的决策。
 *
 * 抽成纯函数是为了能真的跑一遍：退出动效牵涉「动画结束」「系统返回」
 * 「右滑已提交」「关闭动效」四条路径，任何一条判断错都会让页面卡在中途，
 * 而这类问题在静态源码检查里看不出来。
 */
export interface ReaderCloseState {
  /** 已经收尾：阅读器不在 DOM 上，再来一次返回不该再卸载任何东西。 */
  finalized: boolean
  /** 退出动效进行中：页面还在 DOM 上等动画结束。 */
  closing: boolean
  /** 此刻是否允许播放动效（系统减少动效 / 墨水屏 / 调试关闭时为 false）。 */
  motionActive: boolean
}

export type ReaderCloseAction =
  /** 已经收过尾，什么都不做。 */
  | 'ignore'
  /** 立刻收尾：同步路径，零延迟。 */
  | 'finalize'
  /** 先播退出动效，结束后再收尾。 */
  | 'animate'

/**
 * @param animate 调用方是否要求动效；边缘右滑已把这页滑出并置为 hidden，传 false。
 */
export function readerCloseAction(
  state: ReaderCloseState,
  options?: { animate?: boolean },
): ReaderCloseAction {
  if (state.finalized) return 'ignore'
  // 手势返回与关闭动效时不能等一帧动画：前者已经滑出，后者根本没有动画事件。
  if (options?.animate === false) return 'finalize'
  if (!state.motionActive) return 'finalize'
  // 退出途中再次返回：立即收尾，不排第二次动画。
  if (state.closing) return 'finalize'
  return 'animate'
}
