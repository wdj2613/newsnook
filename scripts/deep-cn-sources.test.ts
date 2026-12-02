/**
 * 中文深读信源（澎湃 / 南方周末）解析与分页。
 *
 * 注意：本分支已移除全部内置源，产品 `SOURCES` 恒为空数组，`CATEGORIES` 只剩「全部」。
 * 但对应的解析器仍在产品里使用（parseFeed 的澎湃 JSON / 南方周末 HTML、上游游标与页码翻页、
 * registry 的桌面 UA 等），需要真实源定义才能验证。因此这里用冻结的历史源 fixture
 * （`scripts/fixtures/legacyRegistry`）取源，只测**解析与分页行为**；
 * fixture 里的 `enabled` / 分类归属等注册表状态不代表产品现状，产品的「无内置源」另行断言。
 *
 * 用法：npx tsx scripts/deep-cn-sources.test.ts
 */
import assert from 'node:assert/strict'

import { CATEGORIES, uncoveredSourceIds } from '../src/sources/categories'
import {
  parseSourcePayload,
  parseThePaperCursor,
  thePaperCursor,
  thePaperCursorAdvances,
  thePaperPageRequest,
} from '../src/lib/parseFeed'
import { DEFAULT_PREFERENCES } from '../src/sources/preferences'
import { BUILTIN_DEPTH_ID, BUILTIN_PRESETS, findBuiltinPreset } from '../src/sources/presets'
import { SOURCES, offsetPageRequest, pagingStrategyOf, userAgentFor } from '../src/sources/registry'
import { legacyHasSource, legacySource, legacySources } from './fixtures/legacyRegistry'

const THEPAPER_IDS = [
  'thepaper-bookreview',
  'thepaper-people',
  'thepaper-research',
  'thepaper-ideas',
  'thepaper-science',
] as const

const INFZM_IDS = [
  'infzm-depth',
  'infzm-feature',
  'infzm-interview',
  'infzm-thinktank',
] as const

const ALL_IDS = [...THEPAPER_IDS, ...INFZM_IDS]

console.log('--- 中文深读信源注册 ---')

// —— 产品现状：内置源与内置分类均已移除 ——
assert.ok(Array.isArray(SOURCES))
assert.equal(SOURCES.length, 0, '精简分支的产品注册表不得再有内置源')
assert.deepEqual(
  CATEGORIES.map((category) => category.id),
  ['mix'],
  '内置分类已移除，只保留「全部」聚合分类',
)
assert.equal(CATEGORIES[0].label, '全部')
assert.deepEqual(uncoveredSourceIds(), [], '没有内置源，也就不存在未归类的内置源')
for (const id of ALL_IDS) {
  assert.ok(!CATEGORIES.some((category) => category.sourceIds?.includes(id)), `${id} 不应再归入任何产品内置分类`)
  assert.ok(
    !Object.values(DEFAULT_PREFERENCES.categorySources).some((sourceIds) => sourceIds.includes(id)),
    `${id} 不应再出现在默认布局里`,
  )
}
for (const preset of BUILTIN_PRESETS) {
  assert.deepEqual(preset.snapshot.categoryOrder, ['mix'], `${preset.id} 只保留「全部」`)
  assert.deepEqual(preset.snapshot.categorySources, {}, `${preset.id} 不再内置任何信源`)
}

// 历史 fixture 仍完整保留这些源，用来驱动下面的解析器断言。
const paperSources = legacySources(THEPAPER_IDS)
const infzmSources = legacySources(INFZM_IDS)
assert.equal(paperSources.length, THEPAPER_IDS.length)
assert.equal(infzmSources.length, INFZM_IDS.length)

for (const source of paperSources) {
  assert.equal(source.kind, 'thepaper')
  assert.equal(source.requestMethod, 'POST')
  assert.equal(source.requestBodyType, 'json')
  assert.equal(typeof source.requestJson?.nodeId, 'number')
}
for (const source of infzmSources) {
  assert.equal(source.kind, 'infzm')
  assert.match(source.url, /infzm\.com\/contents\?term_id=/)
  assert.match(userAgentFor(source), /Windows NT 10\.0/)
  assert.doesNotMatch(userAgentFor(source), /Mobile|Android/i)
}

// 已确认停更的思想湃不应出现在任何源定义里（历史快照与产品注册表都没有）。
assert.equal(legacyHasSource('thepaper-thought'), false)
assert.equal(SOURCES.some((source) => source.id === 'thepaper-thought'), false)

// 「深度人文」预设仍存在，但快照已收敛为单一「全部」栏且不带内置源。
const depth = findBuiltinPreset(BUILTIN_DEPTH_ID)
assert.ok(depth)
assert.deepEqual(depth.snapshot.categoryOrder, ['mix'])
assert.deepEqual(depth.snapshot.categorySources, {})
assert.deepEqual(depth.snapshot.hiddenCategoryIds, [])
assert.deepEqual(DEFAULT_PREFERENCES.categoryOrder, ['mix'])
assert.deepEqual(DEFAULT_PREFERENCES.hiddenCategoryIds, [])
assert.deepEqual(DEFAULT_PREFERENCES.categorySources.mix, [])

console.log('✓ registry/taxonomy/preset/default isolation ok')

console.log('--- 澎湃 JSON 解析与游标 ---')

const paper = legacySource('thepaper-bookreview')
const paperFixture = JSON.stringify({
  code: 200,
  data: {
    hasNext: true,
    startTime: 1788837532062,
    excludeContIds: ['34000000'],
    list: [
      {
        contId: '34080585',
        name: '顾真评《作家们毫无进展》｜他的天才，在于能够理解',
        pic: 'https://imgpai.thepaper.cn/example.png',
        publishTime: '2026-09-19 09:25:58',
        isOutForward: '0',
      },
      {
        contId: '34070000',
        name: '第二篇深度文章',
        smallPic: 'https://image.thepaper.cn/example.jpg',
        pubTimeLong: 1789700000000,
        isOutForward: '0',
      },
    ],
  },
})

const paperArticles = parseSourcePayload(paper, paperFixture)
assert.equal(paperArticles.length, 2)
assert.equal(
  paperArticles[0].originUrl,
  'https://www.thepaper.cn/newsDetail_forward_34080585',
)
assert.equal(paperArticles[0].hasRealDate, true)
assert.equal(paperArticles[0].image, 'https://imgpai.thepaper.cn/example.png')
assert.equal(paperArticles[0].neteaseDocId, undefined, '澎湃不得借用网易专属正文 id 字段')

const cursor = thePaperCursor(paperFixture)
assert.ok(cursor)
assert.deepEqual(parseThePaperCursor(cursor), {
  startTime: 1788837532062,
  excludeContIds: ['34000000'],
  hasNext: true,
})
assert.deepEqual(thePaperPageRequest(paper, cursor!, 1), {
  ...(paper.requestJson ?? {}),
  pageNum: 2,
  startTime: 1788837532062,
  excludeContIds: ['34000000'],
})
assert.equal(pagingStrategyOf(paper), 'upstream-cursor')
assert.equal(
  thePaperCursorAdvances(
    JSON.stringify({ startTime: 200, hasNext: true }),
    JSON.stringify({ startTime: 100, hasNext: true }),
  ),
  true,
)
assert.equal(
  thePaperCursorAdvances(
    JSON.stringify({ startTime: 100, hasNext: true }),
    JSON.stringify({ startTime: 100, hasNext: true }),
  ),
  false,
)

const exhaustedCursor = thePaperCursor(
  JSON.stringify({
    code: 200,
    data: { hasNext: false, startTime: 1788837532062, list: [] },
  }),
)
assert.ok(exhaustedCursor)
assert.equal(thePaperPageRequest(paper, exhaustedCursor!, 2), undefined)

console.log('✓ thepaper parser/cursor ok')

console.log('--- 南方周末 HTML 解析与页码 ---')

const infzm = legacySource('infzm-depth')
const infzmFixture = `
<ul class="nfzm-list">
  <li>
    <a href="/contents/331142?source=133&amp;source_1=202">
      <div class="nfzm-content-item">
        <img src="http://images.infzm.com/cms/medias/image/example.jpg">
        <header class="nfzm-content-item__title"><h5>7.7级误报背后：地震预警“两网”之争</h5></header>
        <div class="nfzm-content-item__description"><div>这是文章摘要，用于列表预览。</div></div>
        <footer class="nfzm-content-item__meta">
          <span>社会</span><span>7小时前</span><span>5评论</span>
        </footer>
      </div>
    </a>
  </li>
  <li>
    <a href="/contents/330813?source=133&amp;source_1=202">
      <div class="nfzm-content-item">
        <header class="nfzm-content-item__title"><h5>城中村里，一场野生的儿童艺术节</h5></header>
        <footer class="nfzm-content-item__meta">
          <span>文化头条</span><span>09-16</span><span>18评论</span>
        </footer>
      </div>
    </a>
  </li>
</ul>
`

const infzmArticles = parseSourcePayload(infzm, infzmFixture)
assert.equal(infzmArticles.length, 2)
assert.equal(infzmArticles[0].originUrl, 'https://www.infzm.com/contents/331142')
assert.equal(infzmArticles[0].hasRealDate, true)
assert.equal(infzmArticles[1].hasRealDate, true)
assert.equal(
  infzmArticles[0].image,
  'https://images.infzm.com/cms/medias/image/example.jpg',
)

const infzmPage2 = offsetPageRequest(infzm, 1)
assert.equal(new URL(infzmPage2.url).searchParams.get('term_id'), '202')
assert.equal(new URL(infzmPage2.url).searchParams.get('page'), '2')
assert.equal(pagingStrategyOf(infzm), 'upstream-offset')

console.log('✓ infzm parser/pagination ok')
console.log('All Chinese deep-source tests passed!')
