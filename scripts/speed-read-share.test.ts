import assert from 'node:assert/strict'

const { buildCardHtml } = await import('../src/lib/speedReadShare/buildCardHtml')

const markdown = `第一段概括全文主旨。

第二段补充 **重点** 细节。

- 要点一
- 要点二
`

const styles = ['warm-paper', 'editorial', 'dusk', 'journal'] as const

for (const style of styles) {
  const html = buildCardHtml(
    {
      articleTitle: '测试标题',
      sourceName: '测试源',
      model: 'test-model',
      markdown,
    },
    style,
  )
  assert.match(html, /全文总结/, `${style}: 必须显示全文总结标签`)
  assert.match(html, /第一段概括全文主旨。/, `${style}: 必须包含导语`)
  assert.match(html, /第二段补充/, `${style}: 必须包含后续段落`)
  assert.match(html, /要点一/, `${style}: 必须包含列表要点`)
  assert.match(html, /<div class="sr-summary">/, `${style}: 后续正文必须走 sr-summary`)
  assert.doesNotMatch(
    html,
    /triad|讽世|析世|观世|重点脉络|值得注意/,
    `${style}: 不得残留六段式结构`,
  )
  assert.doesNotMatch(html, /暂无额外可评/, `${style}: 不得出现旧的占位文案`)
}

const editorial = buildCardHtml(
  {
    articleTitle: '测试标题',
    sourceName: '测试源',
    markdown,
  },
  'editorial',
)
assert.match(editorial, /全文总结 \/ SUOWEN/)

const journal = buildCardHtml(
  {
    articleTitle: '测试标题',
    sourceName: '测试源',
    markdown,
  },
  'journal',
)
assert.match(journal, /全文总结 ✎/)

const empty = buildCardHtml(
  {
    articleTitle: '测试标题',
    sourceName: '测试源',
    markdown: '',
  },
  'warm-paper',
)
assert.match(empty, /全文总结/)
assert.match(empty, />—</, '没有正文时导语占位为 —')
assert.doesNotMatch(empty, /class="sr-summary"/, '没有正文时不渲染空正文区')

// B-3：分享图按当前强调色着色（四套版式 × 五色）
const { ACCENTS } = await import('../src/lib/theme')
const { shareAccentColors } = await import('../src/lib/speedReadShare/buildCardHtml')

const accentInput = {
  articleTitle: '测试标题',
  sourceName: '测试源',
  model: 'test-model',
  markdown,
}

for (const accent of ACCENTS) {
  const colors = shareAccentColors(accent.id)
  assert.equal(colors.accent, accent.light.accent, `${accent.id}: 浅色强调色必须与注册表一致`)
  assert.equal(colors.strong, accent.light.strong, `${accent.id}: strong 必须与注册表一致`)
  assert.equal(colors.bright, accent.dark.accent, `${accent.id}: 深色卡必须用深色档强调色`)

  for (const style of styles) {
    const html = buildCardHtml(accentInput, style, accent.id)
    assert.match(html, new RegExp(`data-accent="${accent.id}"`), `${accent.id}/${style}: 必须标记当前强调色`)
    assert.ok(
      html.includes(`--sr-accent-strong:${colors.strong}`),
      `${accent.id}/${style}: 根节点必须内联 strong 强调色`,
    )
    assert.ok(
      html.includes(`--sr-accent-dark:${colors.bright}`),
      `${accent.id}/${style}: 根节点必须内联深色档强调色`,
    )

    // 品牌标取当前强调色：浅色卡用 strong，暮色卡用深色档
    const brandFill = style === 'dusk' ? colors.bright : colors.strong
    assert.ok(html.includes(`fill="${brandFill}"`), `${accent.id}/${style}: 品牌标必须使用当前强调色`)

    // 手绘下划线随强调色重新生成 data URI
    assert.ok(
      decodeURIComponent(html).includes(`stroke='${colors.strong}'`),
      `${accent.id}/${style}: 标题下划线必须使用当前强调色`,
    )

    // 不再回落到旧的固定朱红 / 静态 logo 图
    assert.doesNotMatch(html, /#c2402a/i, `${accent.id}/${style}: 不得残留固定朱红`)
    assert.doesNotMatch(html, /logo-(?:dark|light)\.svg/, `${accent.id}/${style}: 分享图不得再引静态 logo`)
    assert.doesNotMatch(html, /<img\b/, `${accent.id}/${style}: 分享图品牌标必须是内联 SVG`)
  }
}

console.log('speed read share tests passed')
