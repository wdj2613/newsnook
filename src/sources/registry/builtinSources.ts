/**
 * 内置数据源已移除：本应用只展示用户手动添加的 RSS 订阅源。
 * 保留此模块是为了维持 registry 的公共导出契约，避免影响解析/同步等下游模块。
 */
import type { NewsSource } from './model'

/** 公众号镜像地址保留，供历史导入的自定义源归一化使用。 */
export const WECHAT2RSS_BASE = 'https://wechat2rss.xlab.app'

export const SOURCES: NewsSource[] = []
