import { injectSpeedReadShareFonts } from './fontMirror'

let warmupPromise: Promise<void> | null = null

/**
 * 面板打开或首次导出前预热国内镜像字体。
 *
 * 品牌标自 B-1/B-3 起改为内联 SVG（填充当前强调色），不再需要预取
 * logo-dark.svg / logo-light.svg，也不再依赖位图缓存。
 */
export function warmupSpeedReadShareAssets(): Promise<void> {
  injectSpeedReadShareFonts()
  if (!warmupPromise) {
    warmupPromise = Promise.resolve().finally(() => {
      warmupPromise = null
    })
  }
  return warmupPromise
}
