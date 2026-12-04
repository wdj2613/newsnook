import assert from 'node:assert/strict'

const { buildCardHtml } = await import('../src/lib/speedReadShare/buildCardHtml')
const { SPEED_READ_SECTION_TITLES: S } = await import('../src/features/speedRead/sections')

const markdown = `## ${S.conclusion}
核心判断。
## ${S.satire}
把改革说成换桌布。
## ${S.structure}
补贴进门，风险出门。
## ${S.situation}
续签成了晚饭唯一的正经话题。
## ${S.keyPoints}
- 脉络一条
## ${S.warnings}
- 注意一条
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
  const triad = html.indexOf('class="triad"')
  const satire = html.indexOf(`>${S.satire}<`)
  const structure = html.indexOf(`>${S.structure}<`)
  const situation = html.indexOf(`>${S.situation}<`)
  const keyPoints = html.indexOf(S.keyPoints)
  assert.notEqual(triad, -1, `${style}: 必须有 triad 带`)
  assert.ok(satire > triad, `${style}: 讽世在 triad 内`)
  assert.ok(structure > satire, `${style}: 析世在讽世后`)
  assert.ok(situation > structure, `${style}: 观世在析世后`)
  assert.ok(keyPoints > situation, `${style}: 重点脉络在三评后`)
  assert.match(html, /把改革说成换桌布/)
  assert.match(html, /补贴进门，风险出门/)
  assert.match(html, /续签成了晚饭唯一的正经话题/)
}

const editorial = buildCardHtml(
  {
    articleTitle: '测试标题',
    sourceName: '测试源',
    markdown,
  },
  'editorial',
)
assert.match(editorial, /<span class="no">02<\/span><h3>重点脉络<\/h3>/)
assert.match(editorial, /<span class="no">03<\/span><h3>值得注意<\/h3>/)
assert.doesNotMatch(editorial, /<span class="no">02<\/span><h3>讽世<\/h3>/)

const empty = buildCardHtml(
  {
    articleTitle: '测试标题',
    sourceName: '测试源',
    markdown: `## ${S.conclusion}\n结论\n## ${S.keyPoints}\n- a\n## ${S.warnings}\n- b\n`,
  },
  'warm-paper',
)
assert.match(empty, /class="triad"/)
assert.equal((empty.match(/>—</g) || []).length >= 3, true, '缺三评时每行占位为 —')
assert.doesNotMatch(empty, /暂无额外可评/)

const explicit = buildCardHtml(
  {
    articleTitle: '测试标题',
    sourceName: '测试源',
    markdown: `## ${S.conclusion}\n结论\n## ${S.satire}\n暂无额外可评\n## ${S.structure}\n暂无额外可评\n## ${S.situation}\n暂无额外可评\n## ${S.keyPoints}\n- a\n## ${S.warnings}\n- b\n`,
  },
  'warm-paper',
)
assert.match(explicit, /暂无额外可评/)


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
