/**
 * B-4：网页标签图标跟随强调色。
 *
 * 静态 `public/favicon.svg` 只作首屏兜底（默认绿），运行时把 `<link rel="icon">`
 * 换成同构的 data URI，切换强调色立即生效；不重新打包、不请求新文件。
 * 已经「添加到主屏幕 / 桌面」的图标是启动器自己保存的副本，本模块不承诺跟着变
 * （Android 桌面图标由 activity-alias 负责，见 B-5）。
 */
import { ACCENTS, BRAND_LOGO_PATH, DEFAULT_ACCENT, isAccentId, type AccentId } from './theme'

const VIEW_BOX = 1080
const CORNER_RADIUS = 200
/** 与 public/favicon.svg 一致：白标放大 1.18 倍后居中，缩小到 16px 仍可辨认 */
const MARK_SCALE = 1.18
const MARK_FILL = '#FFFFFF'

function accentColor(accent: AccentId): string {
  return (ACCENTS.find((item) => item.id === accent) ?? ACCENTS[0]).light.accent
}

/** 当前文档上的强调色；Node（分享图导出测试）里没有 document 时回落默认绿 */
export function currentAccentId(): AccentId {
  if (typeof document === 'undefined') return DEFAULT_ACCENT
  const value = document.documentElement.dataset.accent
  return isAccentId(value) ? value : DEFAULT_ACCENT
}

/** 与 public/favicon.svg 同构的矢量图标：圆角实底 + 白色品牌标 */
export function accentFaviconSvg(accent: AccentId): string {
  const background = accentColor(accent)
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 ${VIEW_BOX} ${VIEW_BOX}" fill="none">
  <title>Suwen favicon</title>
  <desc>Rounded app icon: solid ${background} background with enlarged white mark for tab readability.</desc>
  <defs>
    <clipPath id="clip">
      <rect width="${VIEW_BOX}" height="${VIEW_BOX}" rx="${CORNER_RADIUS}" ry="${CORNER_RADIUS}"/>
    </clipPath>
  </defs>
  <g clip-path="url(#clip)">
    <rect width="${VIEW_BOX}" height="${VIEW_BOX}" fill="${background}"/>
    <g transform="translate(540 540) scale(${MARK_SCALE}) translate(-540 -540)">
      <path fill-rule="evenodd" clip-rule="evenodd" fill="${MARK_FILL}" d="${BRAND_LOGO_PATH}"/>
    </g>
  </g>
</svg>
`
}

export function accentFaviconDataUrl(accent: AccentId): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(accentFaviconSvg(accent))}`
}

function faviconLink(): HTMLLinkElement | null {
  if (typeof document === 'undefined') return null
  const selector = 'link[rel~="icon"][type="image/svg+xml"]'
  const existing = document.querySelector<HTMLLinkElement>(selector)
  if (existing) return existing
  const link = document.createElement('link')
  link.rel = 'icon'
  link.type = 'image/svg+xml'
  document.head.appendChild(link)
  return link
}

/** 把标签图标换成指定强调色（不传则取当前 <html data-accent>） */
export function applyAccentFavicon(accent: AccentId = currentAccentId()): void {
  const link = faviconLink()
  if (!link) return
  const href = accentFaviconDataUrl(accent)
  if (link.getAttribute('href') === href) return
  link.setAttribute('href', href)
}

let sharedObserver: MutationObserver | undefined
let sharedRefs = 0

/**
 * 常驻监听：首屏应用一次，之后 `applyAccent()` 改动 `data-accent` 就同步替换。
 * 幂等：所有调用者共享一个观察器，最后一个取消函数执行时才断开。
 */
export function installAccentFavicon(): () => void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return () => {}
  applyAccentFavicon()
  sharedRefs += 1
  if (!sharedObserver) {
    sharedObserver = new MutationObserver(() => applyAccentFavicon())
    sharedObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-accent'],
    })
  }
  let released = false
  return () => {
    if (released) return
    released = true
    sharedRefs = Math.max(0, sharedRefs - 1)
    if (sharedRefs === 0 && sharedObserver) {
      sharedObserver.disconnect()
      sharedObserver = undefined
    }
  }
}
