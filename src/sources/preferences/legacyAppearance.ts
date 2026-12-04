/**
 * 旧外观字段的一次性迁移（只读）。
 *
 * 改版前偏好里存的是 `scheme`（六套风格方案）与 `customScheme`（自定义配色）；
 * 现在只保留 `accent`。本模块是 src 内唯一允许出现这两个旧字段名的地方：
 * 它永远不写回旧字段，只把旧值换算成 5 色强调色之一。
 */

import {
  accentFromLegacyScheme,
  isAccentId,
  nearestAccent,
  type AccentId,
} from '../../lib/theme'

/** 旧自定义配色里取一个强调色（先昼后夜）；脏值直接忽略。 */
function legacyCustomAccent(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  for (const mode of ['light', 'dark']) {
    const entry = record[mode]
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const accent = (entry as Record<string, unknown>).accent
    if (typeof accent === 'string') return accent
  }
  return undefined
}

/**
 * 旧偏好 → 强调色：
 * - 已有合法 accent 直接用；
 * - 旧 scheme 按 G-4 映射；custom 取 customScheme 强调色最近的 5 色之一；
 * - 其它/未知值返回 undefined，由调用方回落默认绿色。
 */
export function migrateLegacyAccent(input: Record<string, unknown>): AccentId | undefined {
  if (isAccentId(input.accent)) return input.accent
  const scheme = input.scheme
  if (scheme === 'custom') {
    return nearestAccent(legacyCustomAccent(input.customScheme)) ?? 'green'
  }
  return accentFromLegacyScheme(scheme)
}
