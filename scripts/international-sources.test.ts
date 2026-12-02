/**
 * 国际新闻源：本分支已移除内置源，这里验证两件仍然存在的事：
 * 1. 老布局迁移仍会把 BBC 中英文别名归一（legacyTaxonomy 仍保留）；
 * 2. 用户手动添加的国际媒体 RSS 仍能被通用 / 专用解析器正确解析。
 * 用法：npx tsx scripts/international-sources.test.ts
 */
import assert from 'node:assert/strict'

import { parseSourcePayload } from '../src/lib/parseFeed'
import { cachedListMatchesSourceVersion, type CachedList } from '../src/lib/storage'
import { CATEGORIES, uncoveredSourceIds } from '../src/sources/categories'
import { normalizeSnapshot } from '../src/sources/presets'
import { normalizePreferences } from '../src/sources/preferences/normalize'
import { addCustomSource } from '../src/sources/preferences'
import { DEFAULT_PREFERENCES } from '../src/sources/preferences'
import { findSource, type NewsSource } from '../src/sources/registry'

// 内置源已清空：注册表本身必须为空，避免任何脚本再依赖不存在的源 id。
assert.deepEqual(
  CATEGORIES.map((category) => category.id),
  ['mix'],
  '精简分支只保留「全部」这一个内置分类',
)
assert.deepEqual(uncoveredSourceIds(), [], '没有内置源，也就不存在未分类的内置源')

// 老布局迁移：BBC 中文的三个历史 id 仍归一成一条 legacy 分类，且收藏去重。
const migratedPrefs = normalizePreferences({
  categorySources: { intl: ['bbc-zh-world', 'bbc-zh-china', 'bbc-zh'] },
  favoriteSourceIds: ['bbc-zh-world', 'bbc-zh'],
})
const legacyIntl = migratedPrefs.customCategories?.find((category) => category.id === 'legacy-v1-intl')
assert.ok(legacyIntl, '历史布局仍会被迁移成 legacy-v1-intl 分类')
assert.deepEqual(
  legacyIntl.sourceIds,
  [],
  '内置源已移除，迁移后不再保留任何内置 sourceId',
)
assert.deepEqual(migratedPrefs.favoriteSourceIds, [], '收藏里的内置源 id 同样被清理')

const migratedSnapshot = normalizeSnapshot({
  categoryOrder: ['intl'],
  hiddenCategoryIds: [],
  categorySources: { intl: ['bbc-zh-china', 'bbc-zh-world'] },
  customCategories: [],
  enabledSourceIds: ['bbc-zh-world'],
  favoriteSourceIds: ['bbc-zh-china'],
})
assert.deepEqual(
  migratedSnapshot.customCategories.find((category) => category.id === 'legacy-v1-intl')?.sourceIds,
  [],
  '快照迁移同样不保留已删除的内置 sourceId',
)

// 用户手动订阅的国际媒体：走通用 feed 解析器，缓存版本与描迹保持契约。
const zhFeed: NewsSource = {
  id: 'fixture-bbc-zh',
  name: 'BBC 中文',
  label: 'BBC 中文',
  group: 'custom',
  kind: 'feed',
  url: 'https://feeds.bbci.co.uk/zhongwen/simp/rss.xml',
  siteUrl: 'https://www.bbc.com/zhongwen/simp',
  enabled: true,
  isCustom: true,
  cacheVersion: 'simp-v1',
}
assert.equal(zhFeed.kind, 'feed', '自建国际源统一使用通用 feed 解析器')

const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>BBC 中文</title>
<item>
  <title>习近平访美焦点：贸易、AI、台湾与伊朗</title>
  <description>美国与中国正围绕贸易与人工智能展开新一轮交锋。</description>
  <link>https://www.bbc.com/zhongwen/articles/example123/simp</link>
  <pubDate>Wed, 23 Sep 2026 23:30:08 GMT</pubDate>
  <enclosure url="https://ichef.bbci.co.uk/ace/ws/976/cpsprodpb/example.jpg.webp" type="image/jpeg"/>
</item>
<item>
  <title>习近平访美焦点：贸易、AI、台湾与伊朗</title>
  <description>重复条目按 id 去重。</description>
  <link>https://www.bbc.com/zhongwen/articles/example123/simp</link>
  <pubDate>Wed, 23 Sep 2026 23:30:08 GMT</pubDate>
</item>
</channel></rss>`
const parsedRss = parseSourcePayload(zhFeed, rss)
assert.equal(parsedRss.length, 1, '同一链接的重复条目必须去重')
assert.equal(parsedRss[0].title, '习近平访美焦点：贸易、AI、台湾与伊朗')
assert.equal(parsedRss[0].originUrl, 'https://www.bbc.com/zhongwen/articles/example123/simp')
assert.equal(parsedRss[0].image, 'https://ichef.bbci.co.uk/ace/ws/976/cpsprodpb/example.jpg.webp')
assert.equal(new Date(parsedRss[0].publishedAt).toISOString(), '2026-09-23T23:30:08.000Z')

// 缓存版本校验：带 cacheVersion 的源会淘汰旧缓存，普通源行为不变。
const legacyCache = { items: [], cachedAt: Date.now(), paging: undefined } satisfies CachedList
const versionedCache = {
  items: [],
  cachedAt: Date.now(),
  paging: { sourceVersion: 'simp-v1' },
} satisfies CachedList
assert.equal(
  cachedListMatchesSourceVersion(legacyCache, zhFeed.cacheVersion),
  false,
  '旧缓存缺少 sourceVersion 时必须失效',
)
assert.equal(cachedListMatchesSourceVersion(versionedCache, zhFeed.cacheVersion), true)
assert.equal(cachedListMatchesSourceVersion(legacyCache, undefined), true, '无版本要求的源不做淘汰')

// 自建源进入偏好后可按 id 反查，链路与内置源一致。
const added = addCustomSource(DEFAULT_PREFERENCES, {
  name: '端传媒',
  label: '端传媒',
  url: 'https://theinitium.com/zh-hans/rss/',
})
const initium = findSource(added.newSourceId, added.nextPrefs.customSources)!
assert.equal(initium.kind, 'feed')
assert.ok(initium.url.includes('/zh-hans/'), '端传媒必须使用简体中文源')
assert.ok(/^custom_/.test(initium.id), '自建源 id 使用 custom_ 前缀')
assert.equal(findSource('bbc-zh'), undefined, '内置源已移除，旧 id 不再可查')

// 新华社式首方 HTML 站点（zaobao kind）仍由专用解析器处理。
const zaobao: NewsSource = {
  id: 'custom-zaobao-fixture',
  name: '联合早报',
  label: '联合早报',
  group: 'custom',
  kind: 'zaobao',
  url: 'https://www.zaobao.com.sg/news/world',
  siteUrl: 'https://www.zaobao.com.sg',
  enabled: true,
  isCustom: true,
}
const zaobaoHtml = `
<ul>
  <li>
    <a class="content-image" aria-label="胡塞军事顾问：若美军支持沙特 胡塞将打击美国利益" href="/news/world/story20260924-9726057"></a>
    <a href="/news/world/story20260924-9726057" aria-label="胡塞军事顾问：若美军支持沙特 胡塞将打击美国利益"><h3>duplicate link</h3></a>
  </li>
  <li>
    <a href="/news/world/story20260923-9725921?ref=listing&amp;src=web" aria-label="克宫：将考虑美国邀请普京参加G20峰会一事"></a>
  </li>
</ul>
`
const parsed = parseSourcePayload(zaobao, zaobaoHtml)
assert.equal(parsed.length, 2, 'Zaobao parser should deduplicate repeated image/title anchors')
assert.equal(parsed[0].title, '胡塞军事顾问：若美军支持沙特 胡塞将打击美国利益')
assert.equal(parsed[0].originUrl, 'https://www.zaobao.com.sg/news/world/story20260924-9726057')
assert.equal(new Date(parsed[0].publishedAt).toISOString().slice(0, 10), '2026-09-24')
assert.equal(parsed[0].hasRealDate, true)
assert.equal(
  parsed[1].originUrl,
  'https://www.zaobao.com.sg/news/world/story20260923-9725921?ref=listing&src=web',
)
assert.equal(new Date(parsed[1].publishedAt).toISOString().slice(0, 10), '2026-09-23')

console.log('international-sources: ok')
