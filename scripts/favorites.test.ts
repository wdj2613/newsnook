/**
 * 收藏存储：增删改查、去重、幂等、脏数据兜底与存储形状。
 * 只测纯逻辑，不连网。用法：npx tsx scripts/favorites.test.ts
 */
import assert from 'node:assert/strict'
import {
  addFavorite,
  clearFavorites,
  hasFavorite,
  listFavorites,
  normalizeFavoriteEntries,
  removeFavorite,
  removeFavorites,
  restoreFavorites,
  writeFavorites,
} from '../src/features/favorites/store'
import { FAVORITES_KEY } from '../src/lib/storage'
import type { Article } from '../src/lib/types'

const map = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value) },
    removeItem: (key: string) => { map.delete(key) },
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() { return map.size },
  },
})

const article = (id: string, overrides: Partial<Article> = {}): Article => ({
  id,
  title: `标题 ${id}`,
  summary: `摘要 ${id}`,
  publishedAt: 1000,
  hasRealDate: true,
  sourceId: 'rss',
  sourceName: '站点',
  sourceLabel: 'RSS',
  sourceGroup: 'custom',
  originUrl: `https://example.org/${id}`,
  contentHtml: '<b>正文不该进收藏</b>',
  ...overrides,
})

// 1. 空表
assert.deepEqual(listFavorites(), [], '初始为空')

// 2. 加入收藏：按加入时间倒序，正文被剔除
const a = addFavorite(article('a'), 10_000)
assert.equal(a.length, 1)
assert.equal(a[0].article.id, 'a')
assert.equal(a[0].addedAt, 10_000)
assert.equal(a[0].origin, 'feed', '默认来源大类是 feed')
addFavorite(article('b'), 20_000, 'cms')
assert.deepEqual(listFavorites().map((item) => item.article.id), ['b', 'a'], '新加入的排在前面')
assert.equal(listFavorites()[0].origin, 'cms', '来源大类随加入时记录')
assert.ok(!map.get(`newsnook:${FAVORITES_KEY}`)!.includes('正文不该进收藏'), '正文不得写进收藏')

// 3. 幂等：重复加入不改变加入时间，也不产生重复条目
const again = addFavorite(article('a'), 30_000)
assert.equal(again.length, 2)
assert.equal(again.find((item) => item.article.id === 'a')!.addedAt, 10_000, '重复加入保留原加入时间')
assert.equal(hasFavorite('a'), true)
assert.equal(hasFavorite('missing'), false)

// 4. 移除与批量移除
assert.deepEqual(removeFavorite('a').map((item) => item.article.id), ['b'])
assert.equal(listFavorites().length, 1)
removeFavorites(['b', 'nope'])
assert.equal(listFavorites().length, 0)

// 5. 撤销：按 id 合并回去，不重复
addFavorite(article('a'), 10_000)
const snapshot = listFavorites()
removeFavorite('a')
assert.equal(listFavorites().length, 0)
assert.deepEqual(restoreFavorites(snapshot).map((item) => item.article.id), ['a'], '撤销恢复原条目')
assert.equal(restoreFavorites(snapshot).length, 1, '重复撤销不会产生重复条目')
assert.deepEqual(restoreFavorites([]), listFavorites(), '空撤销是空操作')

// 6. 脏数据：坏条目、坏时间、缺字段一律丢弃；重复 id 只留一条
const dirty = normalizeFavoriteEntries([
  { article: article('ok'), addedAt: 5_000, origin: 'feed' },
  { article: article('ok'), addedAt: 9_000, origin: 'feed' },
  { article: article('bad-time'), addedAt: 'yesterday' },
  { article: { id: 'no-url', title: 'x', sourceId: 's', originUrl: '' }, addedAt: 1_000 },
  null,
  'nope',
])
assert.deepEqual(dirty.map((item) => item.article.id), ['ok'], '只保留合法且去重后的条目')
assert.equal(dirty[0].addedAt, 9_000, '重复 id 保留时间较新的那条')

// 7. 整表写入（WebDAV / 备份恢复路径）也走同一套校验
const written = writeFavorites([
  { article: article('x'), addedAt: 3_000 },
  { article: article('y'), addedAt: 4_000, origin: 'cms' },
])
assert.deepEqual(written.map((item) => item.article.id), ['y', 'x'], '整表写入按加入时间倒序')
assert.equal(listFavorites()[0].origin, 'cms')

// 8. 存储形状是 { version: 1, items }，供备份与同步直接写回
const stored = JSON.parse(map.get(`newsnook:${FAVORITES_KEY}`)!) as { version: number; items: unknown[] }
assert.equal(stored.version, 1)
assert.ok(Array.isArray(stored.items))

// 9. 清空
clearFavorites()
assert.deepEqual(listFavorites(), [])

// 10. 缺 id / 标题 / 原文地址的文章不写入
addFavorite(article('', {}), 1_000)
addFavorite(article('no-title', { title: '' }), 1_000)
addFavorite(article('no-url', { originUrl: '' }), 1_000)
assert.deepEqual(listFavorites(), [], '不合法文章不写入收藏')

console.log('favorites store: add/remove/dedupe/restore/dirty-data/store-shape OK')