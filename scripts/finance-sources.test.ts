/**
 * P0 财经解析器：CLS 签名、东财/见闻快讯解析、短讯正文判定。
 *
 * 背景：本分支「有所闻X」已移除全部内置源——产品注册表 `SOURCES` 是空数组。
 * 但内置源的**解析器仍然存在且在用**（parseFeed / resolveBody / registry 的签名与分页工具），
 * 验证它们需要真实的历史源定义，因此这里统一从 `scripts/fixtures/legacyRegistry.ts`
 * 取冻结的历史快照（`legacySource(...)`）。fixture 的 `enabled` / 分组等注册表状态
 * 不复现产品现状；「产品没有内置源」另行断言。
 *
 * 解析器本身不依赖产品注册表，但 `resolveBody` 的 inline flash 判定
 * （`isInlineFlashBody`）内部用 `findSource(sourceId)` 反查 kind，源不在注册表里就一律返回 false。
 * 为了不丢失这条真实分支的覆盖、又不改动 `src/`，测试用 `withRegisteredSources()` 临时把
 * 历史源挂进产品注册表跑完断言，随后立即还原（只在本进程内存里，跑完即消失）。
 *
 * 用法：npx tsx scripts/finance-sources.test.ts
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

import { parseSourcePayload } from '../src/lib/parseFeed'
import { isInlineFlashBody, isSubstantialHtml } from '../src/lib/resolveBody'
import type { NewsSource } from '../src/sources/registry'
import {
  clsSignedListUrl,
  maxOffsetPages,
  offsetPageRequest,
  pagingStrategyOf,
  SOURCES,
} from '../src/sources/registry'
import { legacySource } from './fixtures/legacyRegistry'

/**
 * 临时把历史源挂进产品注册表，让依赖 `findSource` 的判定（inline flash）能走到真实分支。
 * try/finally 保证无论断言如何结束都还原成调用前的注册表状态。
 */
function withRegisteredSources<T>(sources: NewsSource[], run: () => T): T {
  const snapshot = [...SOURCES]
  SOURCES.push(...sources)
  try {
    return run()
  } finally {
    SOURCES.length = 0
    SOURCES.push(...snapshot)
  }
}

function nodeClsSign(params: Record<string, string | number>): string {
  const filtered = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null),
  )
  const search = new URLSearchParams(
    Object.entries(filtered).map(([k, v]) => [k, String(v)]),
  )
  search.sort()
  const sha1 = createHash('sha1').update(search.toString()).digest('hex')
  return createHash('md5').update(sha1).digest('hex')
}

// —— 产品现状：不再内置任何源 ——
assert.ok(Array.isArray(SOURCES))
assert.equal(SOURCES.length, 0)

// —— CLS 签名与列表 URL ——
const clsParams = {
  app: 'CailianpressWeb',
  last_time: 0,
  os: 'web',
  refresh_type: 1,
  rn: 20,
  sv: '8.7.9',
}
const expectedSign = nodeClsSign(clsParams)
const signed = clsSignedListUrl({ rn: 20, lastTime: 0 })
assert.match(signed, /^https:\/\/www\.cls\.cn\/v1\/roll\/get_roll_list\?/)
assert.match(signed, new RegExp(`sign=${expectedSign}`))

const cls = legacySource('cls-telegraph')
assert.ok(cls)
assert.equal(cls.kind, 'cls')
assert.ok(cls.userAgent?.includes('Windows NT') || cls.userAgent?.includes('Chrome/'))
assert.match(cls.url, /^https:\/\/www\.cls\.cn\//)
const clsReq = offsetPageRequest(cls, 0)
assert.match(clsReq.url, /sign=/)
assert.match(clsReq.url, /rn=20/)

// —— 解析：财联社 ——
const clsPayload = JSON.stringify({
  data: {
    roll_data: [
      {
        id: 1001,
        brief: '【快讯标题】',
        content: '【快讯标题】市场消息称某公司拟回购股份。',
        ctime: 1720000000,
      },
    ],
  },
})
const clsArticles = parseSourcePayload(cls, clsPayload)
assert.equal(clsArticles.length, 1)
assert.equal(clsArticles[0].title.includes('快讯标题'), true)
assert.ok(clsArticles[0].contentHtml?.includes('回购'))
assert.ok(clsArticles[0].originUrl.includes('cls.cn'))
assert.equal(clsArticles[0].hasRealDate, true)
// 快讯正文短于 substantial 阈值，但应被判为 inline flash 直接渲染
assert.equal(isSubstantialHtml(clsArticles[0].contentHtml), false)

// 收到移动 H5 劫持 HTML 时明确抛错
assert.throws(
  () => parseSourcePayload(cls, '<!DOCTYPE html><html><title>财联社</title></html>'),
  /财联社返回了 HTML 页面/,
)

// —— 解析：东方财富快讯 ——
const emKx = legacySource('eastmoney-kx')
assert.ok(emKx)
assert.equal(emKx.kind, 'eastmoney-kx')
assert.equal(pagingStrategyOf(emKx), 'upstream-offset')
assert.ok(maxOffsetPages(emKx) > 1)
assert.match(offsetPageRequest(emKx, 0).url, /_ajaxResult_50_1_\.html/)
assert.match(offsetPageRequest(emKx, 2).url, /_ajaxResult_50_3_\.html/)
const emKxPayload =
  'var ajaxResult={"LivesList":[{"title":"创业板指翻红","digest":"【创业板指翻红】市场低开高走。","newsid":"[ID]","showtime":"2026-08-06 10:26:02"}]};'
const emKxArticles = parseSourcePayload(emKx, emKxPayload)
assert.equal(emKxArticles.length, 1)
assert.equal(emKxArticles[0].title, '创业板指翻红')
assert.ok(emKxArticles[0].contentHtml?.includes('低开高走'))
assert.ok(emKxArticles[0].originUrl.includes('[ID]'))

// —— 解析：东方财富专栏 ——
const emNews = legacySource('eastmoney-news')
assert.ok(emNews)
assert.equal(emNews.kind, 'eastmoney-news')
assert.equal(pagingStrategyOf(emNews), 'upstream-offset')
assert.ok(maxOffsetPages(emNews) > 1)
const emNewsReq = offsetPageRequest(emNews, 0)
assert.match(emNewsReq.url, /req_trace=/)
assert.match(emNewsReq.url, /page_index=1/)
assert.match(offsetPageRequest(emNews, 1).url, /page_index=2/)
const emNewsPayload = JSON.stringify({
  code: '1',
  data: {
    list: [
      {
        title: 'DeepSeek拟上调API服务定价',
        url: 'http://finance.eastmoney.com/news/1350,[ID].html',
        summary: 'DeepSeek今日公告计划上调定价。',
        showTime: '2026-08-06 10:00:00',
      },
    ],
  },
})
const emNewsArticles = parseSourcePayload(emNews, emNewsPayload)
assert.equal(emNewsArticles.length, 1)
assert.equal(emNewsArticles[0].title.includes('DeepSeek'), true)
assert.ok(emNewsArticles[0].originUrl.includes('eastmoney.com'))

// —— 解析：华尔街见闻快讯 ——
const wscn = legacySource('wscn-live')
assert.ok(wscn)
assert.equal(wscn.kind, 'wscn-live')
const wscnPayload = JSON.stringify({
  data: {
    items: [
      {
        id: 555,
        title: '',
        content_text: '美股期货走低，科技股承压。',
        content: '<p>美股期货走低，科技股承压。</p>',
        display_time: 1720000100,
        uri: 'https://wallstreetcn.com/livenews/555',
      },
    ],
  },
})
const wscnArticles = parseSourcePayload(wscn, wscnPayload)
assert.equal(wscnArticles.length, 1)
assert.ok(wscnArticles[0].title.includes('美股期货') || wscnArticles[0].title.length > 0)
assert.ok(wscnArticles[0].contentHtml)

// —— inline flash 判定：三家快讯放行，东财专栏不做 inline flash ——
// `isInlineFlashBody` 用 `findSource(sourceId)` 反查 kind，产品注册表已清空，
// 因此临时挂载历史源，把这条真实分支跑一遍，结束后还原空注册表。
withRegisteredSources([cls, emKx, emNews, wscn], () => {
  assert.equal(isInlineFlashBody(clsArticles[0].contentHtml, cls.id), true)
  assert.equal(isInlineFlashBody(emKxArticles[0].contentHtml, emKx.id), true)
  assert.equal(isInlineFlashBody(wscnArticles[0].contentHtml, wscn.id), true)
  // 专栏列表只有摘要，不走 inline flash
  assert.equal(isInlineFlashBody(emNewsArticles[0].contentHtml, emNews.id), false)
  // 空正文永远不算 inline flash
  assert.equal(isInlineFlashBody(undefined, cls.id), false)
})

// 还原后：产品注册表仍为空，未注册的源不再被判为 inline flash
assert.equal(SOURCES.length, 0)
assert.equal(isInlineFlashBody(clsArticles[0].contentHtml, cls.id), false)

// —— BBC Business / gnews / 网易：kind 与历史 URL（产品已无 enabled 语义）——
const bbcBiz = legacySource('bbc-business')
assert.ok(bbcBiz)
assert.equal(bbcBiz.kind, 'feed')
assert.match(bbcBiz.url, /^https:\/\//)
assert.match(bbcBiz.url, /bbc/)

const gnewsBiz = legacySource('gnews-business')
assert.ok(gnewsBiz)
assert.equal(gnewsBiz.kind, 'google-news')
assert.match(gnewsBiz.url, /news\.google\.com/)

const neteaseStock = legacySource('netease-stock')
assert.ok(neteaseStock)
assert.equal(neteaseStock.kind, 'netease')
assert.match(neteaseStock.url, /163\.com/)

// 这些历史源不再出现在产品注册表里（「内置源启用状态」断言已失去意义，改为断言未注册）
assert.deepEqual(SOURCES, [])
for (const id of ['cls-telegraph', 'eastmoney-kx', 'eastmoney-news', 'wscn-live', 'bbc-business', 'gnews-business', 'netease-stock']) {
  assert.equal(
    SOURCES.some((source) => source.id === id),
    false,
    `产品不应再内置 ${id}`,
  )
}

console.log('finance-sources: all ok')
