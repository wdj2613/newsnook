import type { ReactNode } from 'react'

interface Props {
  children: ReactNode
}

/**
 * 移动端优先应用壳：始终占满视口宽度。
 * 顶部 fixed 条涂满 safe-area，补回 Android 边到边后消失的状态栏底色。
 *
 * 状态栏与标题栏、卡片同为 --surface-raised：浅色白、深色深灰。
 * 页面画布仍是 --surface-canvas（浅色灰、深色黑）。状态栏不随页面切换而变色。
 */
export function AppShell({ children }: Props) {
  return (
    <div
      className="editorial-app-shell ink-grain relative flex h-full h-dvh w-full flex-col overflow-hidden bg-canvas"
      // 使用 CSS 变量控制 paddingTop，全屏时设为 0
      style={{ paddingTop: 'var(--app-pt, var(--sat))' }}
    >
      <style>{`.is-video-fullscreen { --app-pt: 0px; }`}</style>
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 z-[60] [.is-video-fullscreen_&]:hidden"
        style={{ height: 'var(--sat)', backgroundColor: 'var(--surface-raised)' }}
      />
      {children}
    </div>
  )
}
