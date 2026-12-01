/**
 * 冷启动后第一次打开设置时的占位面。
 *
 * 设置页是懒加载模块：首个点击若落在尚未加载的页面上，React 会用 Suspense
 * fallback 替换内容。这里必须是覆盖内容区的独立表面（与 SettingsShell 的
 * absolute inset-0 z-30 一致），而不是文档流里的一行文字——否则首页会被
 * 挤成一条，提示语掉到屏幕最下方、贴着底栏，看起来像一句残留文案。
 */
export function SettingsEntranceShell() {
  return (
    <div
      role="status"
      aria-label="正在打开设置"
      className="absolute inset-0 z-30 flex items-center justify-center bg-ink"
    >
      <span className="font-mono text-[11px] tracking-[0.14em] text-paper-faint">正在打开设置…</span>
    </div>
  )
}
