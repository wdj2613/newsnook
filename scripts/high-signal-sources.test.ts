/**
 * 高质量深度信源专项测试（精简分支版）。
 *
 * 背景：本分支「有所闻X」已移除全部内置 RSS 源——产品注册表 `SOURCES` 是空数组，
 * `CATEGORIES` 只剩聚合分类「全部」(mix)。但内置源的解析器（Paul Graham 静态列表、
 * Substack/Ghost content:encoded、摘要清理等）仍在产品里使用，需要真实源定义才能验证。
 *
 * 因此本文件分两类断言：
 * A. 产品现状（注册表 / 分类）：产品必须保持「空注册表 + 单一分类 + 无未分类源」，
 *    不再存在「17 个内置源已注册」「AI / 开发主题分类」这类已删除能力。
 * B. 仍在用的解析器：源定义一律取 `scripts/fixtures/legacyRegistry.ts` 里冻结的历史快照
 *    （`legacySource('paulgraham')` 等），完整保留 Paul Graham 解析、Substack / Ghost
 *    富文本与全文判断、摘要前缀清理、V2EX Atom 解析的真实行为验证。
 *    另外遍历 `LEGACY_SOURCES` 做 fixture 自身的完整性自检——注意它守的是 fixture 数据质量
 *    （历史快照没被改坏），不代表产品仍内置这些源。
 *
 * 用法：npx tsx scripts/high-signal-sources.test.ts
 */
import assert from 'node:assert/strict'

import { parseSourcePayload } from '../src/lib/parseFeed'
import { isSubstantialHtml } from '../src/lib/resolveBody'
import { cleanSummaryText } from '../src/lib/cleanSummary'
import { CATEGORIES, duplicateCategoryLabels, uncoveredSourceIds } from '../src/sources/categories'
import { SOURCES, findSource } from '../src/sources/registry'
import { LEGACY_SOURCES, legacyHasSource, legacySource } from './fixtures/legacyRegistry'

// —— 1. 产品现状：内置源注册表必须为空 ——
assert.deepEqual(SOURCES, [], '精简分支不再内置任何 RSS 源，SOURCES 必须为空数组')

for (const id of [
  'foreign-affairs',
  'nyrb',
  'bloomberg-opinion',
  'project-syndicate',
  'sinocism',
  'theinitium',
  'quanta',
  'stratechery',
  'vitalik',
  'fabricated-knowledge',
  'construction-physics',
  'paulgraham',
  'v2ex',
  'astral-codex-ten',
  'marginalian',
  'aldaily',
  'theue',
]) {
  assert.equal(findSource(id), undefined, `内置源 ${id} 已下线，产品注册表不得再返回它`)
}

console.log('✓ Product registry is empty: 17 high-signal built-ins no longer resolvable')

// —— 1b. fixture 数据质量自检（守的是历史快照，不是产品）——
// 这里的源定义只存在于 scripts/fixtures/，仅供下方解析器测试取用；
// 校验它们字段齐全，避免 fixture 被改坏后解析器测试变成「测空气」。
assert.ok(LEGACY_SOURCES.length > 0, 'fixture 必须保留历史源快照')

for (const src of LEGACY_SOURCES) {
  assert.ok(src.id, 'fixture source must have an id')
  assert.ok(src.name, `fixture source ${src.id} must have a name`)
  assert.ok(src.label, `fixture source ${src.id} must have a label`)
  assert.ok(src.url && src.url.startsWith('http'), `fixture source ${src.id} must have a valid http(s) URL`)
  assert.ok(src.group, `fixture source ${src.id} must have a group`)
  assert.ok(src.kind, `fixture source ${src.id} must have a kind`)
}

// 17 个高质量信源的定义仍完整保留在 fixture 里，供解析器测试取用。
for (const id of [
  'foreign-affairs',
  'nyrb',
  'bloomberg-opinion',
  'project-syndicate',
  'sinocism',
  'theinitium',
  'quanta',
  'stratechery',
  'vitalik',
  'fabricated-knowledge',
  'construction-physics',
  'paulgraham',
  'v2ex',
  'astral-codex-ten',
  'marginalian',
  'aldaily',
  'theue',
]) {
  assert.ok(legacyHasSource(id), `fixture 必须保留历史源 ${id} 的定义`)
}

console.log(`✓ Fixture integrity verified for ${LEGACY_SOURCES.length} legacy source definitions`)

// —— 2. 产品分类：只剩「全部」，且没有未分类的内置源 ——
assert.deepEqual(
  CATEGORIES.map((cat) => cat.id),
  ['mix'],
  '精简分支只保留「全部」这一个内置分类',
)
const mixCategory = CATEGORIES[0]
assert.equal(mixCategory.label, '全部', '唯一内置分类必须是「全部」')
assert.deepEqual(mixCategory.sourceIds ?? [], [], '「全部」聚合用户手动添加的源，不内置 sourceIds')
assert.deepEqual(duplicateCategoryLabels(), [], '内置分类标签不得重复')
assert.deepEqual(uncoveredSourceIds(), [], '没有内置源，也就不存在未分类的内置源')

// 分类里引用的 id 必须都已注册（当前为空集，规则本身要守住，防止将来手写来源拼错）
for (const cat of CATEGORIES) {
  for (const id of cat.sourceIds ?? []) {
    assert.ok(findSource(id), `Category ${cat.id} references unregistered source ${id}`)
  }
}

console.log('✓ Categories: single aggregate rail「全部」, no uncategorized built-in sources')

// —— 3. Paul Graham Essays 网页列表解析测试 ——
const pgSource = legacySource('paulgraham')
const pgHtmlFixture = `
<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01 Transitional//EN">
<html>
<head><title>Articles</title></head>
<body>
<table border="0" cellspacing="0" cellpadding="0">
<tr><td>
<table border="0" cellspacing="0" cellpadding="0">
<font size="2" face="verdana">
<a href="superlinear.html">Superlinear Returns</a><br>
<a href="howtodo.html">How to Do Great Work</a><br>
<a href="articles.html">Articles</a><br>
<a href="index.html">Index</a><br>
<a href="https://www.paulgraham.com/read.html">Need to Read</a><br>
</font>
</table>
</td></tr>
</table>
</body>
</html>
`

const pgArticles = parseSourcePayload(pgSource, pgHtmlFixture)
assert.equal(pgArticles.length, 3, 'Should extract 3 valid articles, skipping articles.html & index.html')
assert.equal(pgArticles[0].title, 'Superlinear Returns')
assert.equal(pgArticles[0].originUrl, 'https://www.paulgraham.com/superlinear.html')
assert.equal(pgArticles[1].title, 'How to Do Great Work')
assert.equal(pgArticles[1].originUrl, 'https://www.paulgraham.com/howtodo.html')
assert.equal(pgArticles[2].title, 'Need to Read')
assert.equal(pgArticles[2].originUrl, 'https://www.paulgraham.com/read.html')
// 列表无真实日期：源内仍倒序，但不得把抓取时刻标成发稿时间
assert.equal(pgArticles[0].hasRealDate, false)
assert.ok(pgArticles[0].publishedAt > pgArticles[1].publishedAt)
assert.ok(pgArticles[1].publishedAt > pgArticles[2].publishedAt)

console.log('✓ Paul Graham HTML catalog parser verified')

// —— 4. Substack / Ghost content:encoded 富文本解析与全文判断 ——
const vitalikSource = legacySource('vitalik')
const substackRssFixture = `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>Vitalik Buterin's website</title>
    <link>https://vitalik.eth.limo/</link>
    <item>
      <title>Possible futures of the Ethereum protocol, part 1: The Merge</title>
      <link>https://vitalik.eth.limo/general/2024/10/14/futures1.html</link>
      <pubDate>Mon, 14 Oct 2024 00:00:00 +0000</pubDate>
      <description>Summary of the Merge and proof of stake.</description>
      <content:encoded><![CDATA[
        <p>Special thanks to Justin Drake, Hsiao-wei Wang and others for feedback and review.</p>
        <p>The Ethereum network has successfully transitioned to proof of stake over two years ago. In this post, we will explore the future roadmap and long-term milestones for improving the consensus layer, reducing slot times, and enhancing single-slot finality across the entire decentralized network of validators.</p>
        <p>Proof of stake has dramatically decreased energy consumption by over 99.9% while increasing economic security through slashing mechanisms.</p>
        <p>Further improvements to the consensus mechanism include single slot finality (SSF), which allows blocks to be finalized in a single 12-second slot rather than requiring two epochs (64 slots / 12.8 minutes).</p>
        <p>This is achieved through advanced cryptographic primitives such as aggregate BLS signatures and validator rotation committees that distribute the computation load evenly across participants.</p>
      ]]></content:encoded>
    </item>
  </channel>
</rss>`

const vitalikArticles = parseSourcePayload(vitalikSource, substackRssFixture)
assert.equal(vitalikArticles.length, 1)
assert.equal(vitalikArticles[0].title, 'Possible futures of the Ethereum protocol, part 1: The Merge')
assert.ok(vitalikArticles[0].contentHtml, 'contentHtml should be populated from content:encoded')
assert.ok(isSubstantialHtml(vitalikArticles[0].contentHtml), 'Substantial Substack body should be recognized as full text')

console.log('✓ Substack / Ghost content:encoded extraction & fulltext check verified')

// —— 5. 摘要清理：Substack 订阅导语过滤 ——
const rawSummary = 'Thanks for reading Fabricated Knowledge! Subscribe now to receive new posts. Semiconductor manufacturing equipment is experiencing a multi-year supercycle.'
const cleaned = cleanSummaryText(rawSummary)
assert.ok(!cleaned.includes('Thanks for reading'))
assert.ok(!cleaned.includes('Subscribe now'))
assert.ok(cleaned.includes('Semiconductor manufacturing equipment'))

console.log('✓ Substack boilerplate summary cleaner verified')

// —— 6. V2EX 分享创造（非普通发帖/水帖）验证 ——
const v2exSource = legacySource('v2ex')
assert.equal(v2exSource.url, 'https://www.v2ex.com/feed/create.xml')
assert.equal(v2exSource.name, 'V2EX 分享创造')

const v2exFixture = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>分享创造</title>
  <updated>2026-08-06T09:48:29Z</updated>
  <entry>
    <title>开源我的终端套壳项目，无限横向拓展的 libghostty 窗口</title>
    <link rel="alternate" type="text/html" href="https://www.v2ex.com/t/1232515#reply2" />
    <id>tag:www.v2ex.com,2026-08-06:/t/1232515</id>
    <published>2026-08-06T09:48:29Z</published>
    <content type="html"><![CDATA[<p>这是我利用业余时间开发的项目，支持多种终端布局与多标签管理。</p>]]></content>
  </entry>
</feed>`
const v2exArticles = parseSourcePayload(v2exSource, v2exFixture)
assert.equal(v2exArticles.length, 1)
assert.equal(v2exArticles[0].title, '开源我的终端套壳项目，无限横向拓展的 libghostty 窗口')
assert.ok(v2exArticles[0].summary.includes('业余时间开发'))

console.log('✓ V2EX curated "create" (分享创造) feed verified')

console.log('\nAll high-signal sources intake tests passed!')
