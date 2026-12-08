/**
 * 主题与强调色。
 *
 * 明暗只有两态（跟随系统在 applyTheme 里解析成 light/dark），写入 <html data-theme>。
 * 强调色是唯一可选的视觉偏好，写入 <html data-accent>；具体色值全部在
 * src/styles/theme.css 的 [data-accent] 块里，这里只维护注册表与对比度校验基线。
 */

export type ThemeMode = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_MODES: { id: ThemeMode; label: string; caption: string }[] = [
  { id: 'system', label: '跟随系统', caption: '随系统切换' },
  { id: 'light', label: '浅色', caption: '灰底白卡' },
  { id: 'dark', label: '深色', caption: '黑底深灰卡' },
]

/** 改动这里时，index.html 里首屏防闪脚本的兜底值也要一起改 */
export const DEFAULT_THEME_MODE: ThemeMode = 'system'

export type AccentId = 'green' | 'blue' | 'vermilion' | 'purple' | 'orange'

/** 只影响图形、实底与选中态，不改变背景、卡片与正文文字 */
export interface AccentMeta {
  id: AccentId
  label: string
  /** 浅色：图形/开关用 accent，实底与正文链接用 strong */
  light: { accent: string; strong: string }
  /** 深色：两者取同一个更亮的同色 */
  dark: { accent: string; strong: string }
}

export const ACCENTS: AccentMeta[] = [
  {
    id: 'green',
    label: '绿',
    light: { accent: '#0B9E58', strong: '#08804A' },
    dark: { accent: '#2DBE75', strong: '#2DBE75' },
  },
  {
    id: 'blue',
    label: '蓝',
    light: { accent: '#1856F3', strong: '#1856F3' },
    dark: { accent: '#4C8DFF', strong: '#4C8DFF' },
  },
  {
    id: 'vermilion',
    label: '朱红',
    light: { accent: '#8D314D', strong: '#8D314D' },
    dark: { accent: '#D9899C', strong: '#D9899C' },
  },
  {
    id: 'purple',
    label: '紫',
    light: { accent: '#7E3BA8', strong: '#7E3BA8' },
    dark: { accent: '#B97AE6', strong: '#B97AE6' },
  },
  {
    id: 'orange',
    label: '橙',
    light: { accent: '#9D5815', strong: '#9D5815' },
    dark: { accent: '#E7A66E', strong: '#E7A66E' },
  },
]


export const DEFAULT_ACCENT: AccentId = 'green'

/** 解析 #rgb / #rrggbb；失败返回 undefined（旧自定义配色可能带脏值） */
function parseHexColor(value: unknown): [number, number, number] | undefined {
  if (typeof value !== 'string') return undefined
  const hex = value.trim().replace(/^#/, '')
  const expanded = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex
  if (!/^[0-9a-f]{6}$/i.test(expanded)) return undefined
  return [
    parseInt(expanded.slice(0, 2), 16),
    parseInt(expanded.slice(2, 4), 16),
    parseInt(expanded.slice(4, 6), 16),
  ]
}

/** 旧自定义配色的强调色 → 最接近的 5 色之一；只在读取旧偏好时使用。 */
export function nearestAccent(value: unknown): AccentId | undefined {
  const target = parseHexColor(value)
  if (!target) return undefined
  let best: AccentId | undefined
  let bestDistance = Number.POSITIVE_INFINITY
  for (const item of ACCENTS) {
    for (const mode of ['light', 'dark'] as const) {
      for (const color of [item[mode].accent, item[mode].strong]) {
        const rgb = parseHexColor(color)
        if (!rgb) continue
        const distance =
          (rgb[0] - target[0]) ** 2 + (rgb[1] - target[1]) ** 2 + (rgb[2] - target[2]) ** 2
        if (distance < bestDistance) {
          bestDistance = distance
          best = item.id
        }
      }
    }
  }
  return best
}

export function isAccentId(value: unknown): value is AccentId {
  return value === 'green' || value === 'blue' || value === 'vermilion' || value === 'purple' || value === 'orange'
}

/**
 * 旧风格方案 → 强调色（G-4）：墨问→朱红，群青→蓝，紫宸→紫，赤霞→橙，其余→绿。
 * 只用于读取旧偏好 / 旧备份时的一次性迁移。
 */
const LEGACY_SCHEME_ACCENT: Record<string, AccentId> = {
  ink: 'vermilion',
  pearl: 'blue',
  dusk: 'purple',
  amber: 'orange',
  celadon: 'green',
  buer: 'green',
  custom: 'green',
}

export function accentFromLegacyScheme(value: unknown): AccentId | undefined {
  return typeof value === 'string' ? LEGACY_SCHEME_ACCENT[value] : undefined
}

/**
 * 各明暗形态下的「界面 chrome」色：状态栏、标题栏、底栏统一取卡片色。
 * 与 theme.css 的 --surface-raised 保持一致。
 */
export const THEME_SURFACE: Record<ResolvedTheme, string> = {
  light: '#FFFFFF',
  dark: '#1C1C1E',
}

export function themeSurface(resolved: ResolvedTheme): string {
  return THEME_SURFACE[resolved]
}

/** 品牌标志的图形路径（原始画布 1080×1080）。fill 固定取 --accent，切换强调色即时生效。 */
export const BRAND_LOGO_PATH =
  'M 226.7 237.1 C 219.4 241 217.5 247.3 220.6 257.9 C 247.8 351.1 297.8 422.1 380.5 485 C 384.5 488 389.2 491.7 391.1 493.1 C 393 494.5 401.7 501 410.5 507.6 C 456.8 541.9 479.7 576.9 490.7 630 C 494.5 648.6 494.5 686.1 490.7 705.7 C 482.1 749.5 464.4 780.4 431.4 809.1 L 421 818.1 421 823.3 C 421 829.3 422.6 832.2 427.2 834.6 C 432.2 837.2 700.1 838.1 718 835.6 C 758.5 829.9 788.5 808.5 814.7 766.8 C 825.5 749.6 830.3 738.9 844 702.5 C 845.9 697.6 848.7 688.7 853.4 672.5 C 855.6 664.8 857 659.3 862.3 636 C 868.8 607.9 877 551 877 534.8 C 877 519.8 871.7 501.7 863 487.1 C 850.1 465.5 784.6 398.4 733.4 354.5 C 700.9 326.6 667.9 315.5 604 310.9 C 596 310.4 578.9 309.1 566 308 C 553.1 306.9 538.9 305.8 534.5 305.6 C 525.8 305 496.5 302.2 466.5 299 C 448 297 426.5 294 403 290 C 396.7 289 389.7 287.8 387.5 287.5 C 385.3 287.2 379.7 286.1 375 285 C 370.3 284 362 282.1 356.5 281 C 321.6 273.4 283.2 260 250.8 243.8 C 231.3 234.1 232 234.3 226.7 237.1 M 303.5 579 L 283.5 579.5 282.7 585.5 C 281.8 592.5 279.5 606.2 277.9 613.8 C 276.2 622.7 270.2 622 348.3 622 L 417.3 622 421.9 619 C 437.7 608.8 435.6 586.5 418.3 580 C 413.2 578.1 410.8 578 368.2 578.2 C 343.6 578.3 314.5 578.7 303.5 579 M 582 660.3 C 576.8 662.9 575 665.8 575 671.8 C 575 676.8 577.1 681.5 580.2 683.1 C 583.2 684.7 755.1 684.6 758.1 683 C 764.1 679.7 765.9 669.4 761.3 663.9 C 756.1 657.8 759.9 658 669.2 658 L 586.4 658 582 660.3 M 333.6 683 L 319.6 683.5 318.4 689.5 C 315 706.8 314.2 712.8 314.9 718.5 L 315.5 724.5 325 725.1 C 330.2 725.5 356.9 725.8 384.2 725.9 C 431.2 726 434.3 725.9 439.1 724.1 C 444.3 722.1 450.3 716.4 452.7 711.1 C 457.4 701 449.3 686.1 437.5 683.1 C 433 682 361.6 681.9 333.6 683'

/** 品牌标志统一取强调色；深色下也是同一强调色，不再固定蓝色 / 白色。 */
export function brandLogo(): { path: string; fill: string } {
  return { path: BRAND_LOGO_PATH, fill: 'var(--accent)' }
}


const DARK_QUERY = '(prefers-color-scheme: dark)'
const TRANSITION_CLASS = 'theme-switching'
const TRANSITION_MS = 260
/** 原生侧（Android uiMode）发现系统深浅色变化时派发的 DOM 事件 */
const NATIVE_THEME_EVENT = 'newsnook:system-theme'

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark'
}

/**
 * 原生侧的系统明暗（Android uiMode）。
 *
 * WebView 的 prefers-color-scheme 要 WebView 76+，且系统在后台/未收到 config change 时
 * 可能漏掉 change 事件；App 内以原生值为准，Web 上没有该桥时回退媒体查询。
 */
function nativeSystemTheme(): ResolvedTheme | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    const bridge = (window as unknown as {
      NewsNookNative?: { getSystemTheme?: () => unknown }
    }).NewsNookNative
    const value = bridge?.getSystemTheme?.()
    return value === 'light' || value === 'dark' ? value : undefined
  } catch {
    return undefined
  }
}

export function systemTheme(): ResolvedTheme {
  const native = nativeSystemTheme()
  if (native) return native
  return typeof window !== 'undefined' && window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light'
}

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  return mode === 'system' ? systemTheme() : mode
}

let transitionTimer: ReturnType<typeof setTimeout> | undefined

function scheduleTransitionEnd(root: HTMLElement): void {
  root.classList.add(TRANSITION_CLASS)
  clearTimeout(transitionTimer)
  transitionTimer = setTimeout(() => root.classList.remove(TRANSITION_CLASS), TRANSITION_MS)
}

/** theme-color 跟随明暗；标题栏、状态栏、底栏与卡片同色。 */
function syncThemeColorMeta(resolved: ResolvedTheme): void {
  document
    .querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    ?.setAttribute('content', themeSurface(resolved))
}

/** 首次应用（首屏）不做过渡，避免启动时闪一层颜色动画 */
export function applyTheme(mode: ThemeMode, options?: { animate?: boolean }): ResolvedTheme {
  const resolved = resolveTheme(mode)
  const root = document.documentElement
  if (root.dataset.theme === resolved) return resolved

  if (options?.animate) scheduleTransitionEnd(root)

  root.dataset.theme = resolved
  syncThemeColorMeta(resolved)

  return resolved
}

/**
 * 强调色与明暗正交；明暗未变时也要重算（切换后图形、实底与选中态立即生效）。
 * 色值全在 CSS 的 [data-accent] 块，这里只切换属性，不做内联 token 注入。
 */
export function applyAccent(accent: AccentId, options?: { animate?: boolean }): void {
  const root = document.documentElement
  if (root.dataset.accent === accent) return
  if (options?.animate) scheduleTransitionEnd(root)
  root.dataset.accent = accent
}

/**
 * 仅在「跟随系统」时需要订阅；返回取消函数。
 *
 * 三个来源：Web 的媒体查询、原生 uiMode 变化事件（Android）、以及页面重新可见时补一次
 * 同步（覆盖 App 在后台期间系统切换、WebView 漏掉 change 的情况）。
 */
export function watchSystemTheme(onChange: () => void): () => void {
  const media = window.matchMedia(DARK_QUERY)
  const syncIfVisible = () => {
    if (document.visibilityState === 'visible') onChange()
  }
  media.addEventListener('change', onChange)
  window.addEventListener(NATIVE_THEME_EVENT, onChange)
  document.addEventListener('visibilitychange', syncIfVisible)
  return () => {
    media.removeEventListener('change', onChange)
    window.removeEventListener(NATIVE_THEME_EVENT, onChange)
    document.removeEventListener('visibilitychange', syncIfVisible)
  }
}
