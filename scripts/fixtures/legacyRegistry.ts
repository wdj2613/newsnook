/**
 * 【仅测试用】历史内置源的查找助手。
 *
 * 精简分支已清空产品注册表 `src/sources/registry` 的 `SOURCES`，但内置源对应的解析器
 * （澎湃 / 南方周末 / 财联社 / 东财 / 见闻 / 网易 / 公众号 / 甲子光年 / Paul Graham /
 * Google News / AI 首方 / 联合早报 等）仍在产品里提供服务，需要真实源定义才能验证。
 *
 * 因此测试统一从这里取源定义：
 * - `legacySource(id)`  取历史内置源（找不到即抛错，让断言失败得明确）；
 * - `legacyHasSource(id)` 判断历史源是否存在（用于「已下线」类断言）。
 *
 * 约定：本模块与 `legacyBuiltinSources.ts` 只能被 `scripts/` 引用，不得进入 `src/`。
 */
import { SOURCES } from './legacyBuiltinSources'
import type { NewsSource } from '../../src/sources/registry/model'

export { SOURCES as LEGACY_SOURCES, WECHAT2RSS_BASE as LEGACY_WECHAT2RSS_BASE } from './legacyBuiltinSources'

const BY_ID = new Map(SOURCES.map((source) => [source.id, source]))

/** 取历史内置源定义；不存在时抛错，比返回 undefined 更早暴露 fixture 缺口。 */
export function legacySource(id: string): NewsSource {
  const source = BY_ID.get(id)
  if (!source) throw new Error(`fixture 中不存在历史内置源：${id}`)
  return source
}

/** 历史内置源是否存在（用于验证「已下线 / 从未注册」）。 */
export function legacyHasSource(id: string): boolean {
  return BY_ID.has(id)
}

/** 批量取历史内置源。 */
export function legacySources(ids: readonly string[]): NewsSource[] {
  return ids.map(legacySource)
}
