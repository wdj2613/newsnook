/**
 * 阅读位置恢复的行为测试。
 *
 * 重点是「退出再进入能不能回到同一段」：像素比例在图片延迟撑开、换字号、
 * 换屏宽时都会漂，段落锚点才是稳定的。这里用可控几何的假 DOM 覆盖两条路径，
 * 以及脏记录、越界、容量淘汰这些边界。
 */

import assert from 'node:assert/strict'

import {
  READING_POSITION_LIMIT,
  anchorAt,
  captureReadingPosition,
  collectBlockKeys,
  hashBlockText,
  normalizeReadingPositions,
  prune,
  resolveScrollTarget,
  resolveScrollTop,
  withPosition,
} from '../src/lib/readingPosition.ts'

/** 视口高度，测试里固定不变，方便手算落点 */
const VIEWPORT = 800

/** 与实现里的「还没开始读」阈值保持一致（顶部 120px 内不记录） */
const MIN_TRACKED_SCROLL_TOP = 120

interface BlockSpec {
  text: string
  height: number
}

/**
 * 极简的「块列表 + 滚动容器」假 DOM。
 * 每块高度可后续篡改以模拟图片加载，顶部位置按当前累计高度**惰性**计算——
 * 这一点很关键：几何必须跟着内容高度一起变，否则测不出「撑开后落点漂移」。
 */
function makeSurface(blocks: BlockSpec[], scrollTop = 0) {
  const heights = blocks.map((block) => block.height)

  const scroller = {
    scrollTop,
    clientHeight: VIEWPORT,
    get scrollHeight() {
      return heights.reduce((sum, value) => sum + value, 0)
    },
    getBoundingClientRect() {
      return { top: 0, height: VIEWPORT }
    },
  }

  const children = blocks.map((block, index) => ({
    textContent: block.text,
    getBoundingClientRect() {
      const top = heights.slice(0, index).reduce((sum, value) => sum + value, 0)
      return { top: top - scroller.scrollTop, height: heights[index]! }
    },
  }))

  const prose = { children }

  return {
    scroller,
    prose,
    /** 模拟图片加载完成：某块变高 */
    grow(index: number, delta: number) {
      heights[index] = heights[index]! + delta
    },
    get range() {
      return Math.max(scroller.scrollHeight - VIEWPORT, 0)
    },
    asScroller: () => scroller as unknown as HTMLElement,
    asProse: () => prose as unknown as HTMLElement,
    setScrollTop(value: number) {
      scroller.scrollTop = value
    },
  }
}

const paragraph = (text: string, height = 400): BlockSpec => ({ text, height })

// ---- 指纹：同文同值、异文异值、空白不敏感、空块不参与 ----
{
  assert.equal(hashBlockText('同一段落'), hashBlockText('  同一段落 \n'))
  assert.notEqual(hashBlockText('第一段'), hashBlockText('第二段'))
  assert.equal(hashBlockText('   '), undefined)
  assert.equal(hashBlockText(''), undefined)
  // 空白折叠后视为同一块，避免 HTML 里的缩进变化导致恢复失败
  assert.equal(hashBlockText('a  b\tc'), hashBlockText('a b c'))
}

// ---- 采集：视口顶部落在哪一块、块内偏移多少 ----
{
  const surface = makeSurface([paragraph('一'), paragraph('二'), paragraph('三'), paragraph('四')], 500)
  const keys = collectBlockKeys(surface.asProse())
  const anchor = anchorAt(surface.asScroller(), surface.asProse(), keys)

  assert.ok(anchor)
  assert.equal(anchor.block, 1, '500px 落在第 2 块（400–800）')
  assert.equal(anchor.offset, 0.25)
  assert.equal(anchor.key, hashBlockText('二'))
}

// 顶部时落在首块、偏移 0
{
  const surface = makeSurface([paragraph('一'), paragraph('二')], 0)
  const anchor = anchorAt(surface.asScroller(), surface.asProse(), collectBlockKeys(surface.asProse()))
  assert.ok(anchor)
  assert.equal(anchor.block, 0)
  assert.equal(anchor.offset, 0)
}

// captureReadingPosition 同时给出像素、可滚动余量与锚点
{
  const surface = makeSurface([paragraph('一'), paragraph('二'), paragraph('三')], 300)
  const patch = captureReadingPosition(surface.asScroller(), surface.asProse())
  assert.ok(patch)
  assert.equal(patch.scrollTop, 300)
  assert.equal(patch.scrollRange, 1200 - VIEWPORT)
  assert.ok(patch.anchor)
  assert.equal(patch.anchor.block, 0)
}

// 不足一屏时不写 scrollRange，避免拿 0 当有效高度
{
  const surface = makeSurface([paragraph('一', 300), paragraph('二', 300)], 120)
  const patch = captureReadingPosition(surface.asScroller(), surface.asProse())
  assert.ok(patch)
  assert.equal(patch.scrollRange, undefined)
}

// 没有正文节点时仍能记像素，锚点缺省
{
  const surface = makeSurface([paragraph('一'), paragraph('二'), paragraph('三')], 300)
  const patch = captureReadingPosition(surface.asScroller(), null)
  assert.ok(patch)
  assert.equal(patch.scrollTop, 300)
  assert.equal(patch.anchor, undefined)
}

// 没有滚动容器时返回 null，调用方保持原记录
assert.equal(captureReadingPosition(null, null), null)

// ---- 恢复：同一段落，即使前面变高也要落回该段 ----
{
  const blocks = [paragraph('一'), paragraph('二'), paragraph('三'), paragraph('四')]
  const before = makeSurface(blocks, 500)
  const anchor = anchorAt(before.asScroller(), before.asProse(), collectBlockKeys(before.asProse()))
  assert.ok(anchor)
  assert.equal(anchor.block, 1)

  const position = { scrollTop: 500, scrollRange: before.range, anchor, updatedAt: 1 }

  // 再次进入，第 1 块图片撑开 400px
  const after = makeSurface(blocks, 500)
  after.grow(0, 400)

  const target = resolveScrollTarget(position, after.asProse(), after.asScroller())
  // 第 2 块新起点 800 + 块内 25% × 400 = 900
  assert.equal(target, 900, '应落回第 2 块内的同一相对位置')
  assert.ok(target > position.scrollTop, '内容变高后落点必须后移')
}

// ---- 恢复：指纹能对上，说明段落在新布局里换了位置 ----
{
  const position = {
    scrollTop: 500,
    scrollRange: 1200,
    anchor: { block: 1, offset: 0, key: hashBlockText('二') },
    updatedAt: 1,
  }

  // 前面插入了新块，序号变了但文字没变
  const shifted = makeSurface([
    paragraph('新插入的导语', 200),
    paragraph('一', 600),
    paragraph('二', 600),
    paragraph('三', 600),
  ])
  const target = resolveScrollTarget(position, shifted.asProse(), shifted.asScroller())
  assert.equal(target, 800, '导语 200 + 一 600 = 800，即「二」的新起点')
}

// ---- 恢复：指纹对不上就按序号 ----
{
  const position = {
    scrollTop: 1000,
    scrollRange: 1200,
    anchor: { block: 2, offset: 0, key: hashBlockText('已经不存在的段落') },
    updatedAt: 1,
  }
  const surface = makeSurface([
    paragraph('一', 500),
    paragraph('二', 500),
    paragraph('三', 500),
    paragraph('四', 500),
  ])
  const target = resolveScrollTarget(position, surface.asProse(), surface.asScroller())
  assert.equal(target, 1000, '按序号落到第 3 块起点')
}

// ---- 恢复：序号越界时退回比例换算，不能给出超范围的值 ----
{
  const position = {
    scrollTop: 500,
    scrollRange: 2000,
    anchor: { block: 99, offset: 0 },
    updatedAt: 1,
  }
  const surface = makeSurface([paragraph('一'), paragraph('二')])
  const target = resolveScrollTarget(position, surface.asProse(), surface.asScroller())
  assert.equal(target, resolveScrollTop(position, surface.range))
  assert.ok(target >= 0 && target <= surface.range)
}

// ---- 恢复：没有锚点的老记录走比例换算 ----
{
  const surface = makeSurface([paragraph('一', 1200), paragraph('二', 1200)])
  const position = { scrollTop: 600, scrollRange: 1000, updatedAt: 1 }
  const target = resolveScrollTarget(position, surface.asProse(), surface.asScroller())
  assert.equal(target, resolveScrollTop(position, surface.range))
}

// ---- 恢复：正文块还没渲染出来时按比例兜底，不返回 NaN ----
{
  const surface = makeSurface([], 0)
  const position = {
    scrollTop: 200,
    scrollRange: 400,
    anchor: { block: 3, offset: 0.5 },
    updatedAt: 1,
  }
  const target = resolveScrollTarget(position, surface.asProse(), surface.asScroller())
  assert.equal(Number.isNaN(target), false)
  assert.equal(target, 0, '没有可滚动空间时落点为 0')
}

// ---- 写入：顶部与结尾都清掉记录，不留没法用的位置 ----
{
  assert.deepEqual(withPosition({}, 'a', { scrollTop: 5, scrollRange: 1000 }, 1), {}, '顶部不算读过')
  assert.deepEqual(withPosition({}, 'a', { scrollTop: 990, scrollRange: 1000 }, 1), {}, '读到结尾下次从头')

  const kept = withPosition({}, 'a', { scrollTop: MIN_TRACKED_SCROLL_TOP, scrollRange: 1000 }, 1)
  assert.ok(kept.a, '刚过阈值应当记录')

  // 已在表里的记录被滚回顶部时要删掉，不能留着旧位置
  const cleared = withPosition(kept, 'a', { scrollTop: 10, scrollRange: 1000 }, 2)
  assert.equal(cleared.a, undefined)
}

// ---- 写入：锚点变化也算变化，否则同像素不同段落会被去重掉 ----
{
  const base = withPosition(
    {},
    'a',
    { scrollTop: 300, scrollRange: 1000, anchor: { block: 1, offset: 0 } },
    1,
  )
  const next = withPosition(
    base,
    'a',
    { scrollTop: 300, scrollRange: 1000, anchor: { block: 2, offset: 0 } },
    2,
  )
  assert.equal(next.a?.anchor?.block, 2)
  assert.equal(next.a?.updatedAt, 2)

  const same = withPosition(
    next,
    'a',
    { scrollTop: 300, scrollRange: 1000, anchor: { block: 2, offset: 0 } },
    3,
  )
  assert.equal(same, next, '完全一致时应返回原表，便于调用方跳过落盘')
}

// ---- 归一化：脏锚点被丢掉，但像素位置仍然保留 ----
{
  const map = normalizeReadingPositions({
    a: { scrollTop: 300, anchor: { block: -1, offset: 0.5 }, updatedAt: 1 },
    b: { scrollTop: 300, anchor: { block: 2, offset: 9 }, updatedAt: 1 },
    c: { scrollTop: 300, anchor: 'nonsense', updatedAt: 1 },
  })
  assert.equal(map.a?.anchor, undefined)
  assert.equal(map.b?.anchor?.offset, 1, '偏移应被夹到 0–1')
  assert.equal(map.c?.anchor, undefined)
  assert.equal(map.a?.scrollTop, 300)
}

// ---- 归一化：老记录（无 anchor）依然可用 ----
{
  const map = normalizeReadingPositions({ old: { scrollTop: 260, scrollRange: 900, updatedAt: 7 } })
  assert.equal(map.old?.scrollTop, 260)
  assert.equal(map.old?.scrollRange, 900)
  assert.equal(map.old?.anchor, undefined)
}

// ---- 容量：超出上限按最近更新淘汰 ----
{
  const map: Record<string, { scrollTop: number; updatedAt: number }> = {}
  for (let i = 0; i < READING_POSITION_LIMIT + 5; i += 1) {
    map[`id-${i}`] = { scrollTop: 300, updatedAt: i }
  }
  const pruned = prune(map as never)
  assert.equal(Object.keys(pruned).length, READING_POSITION_LIMIT)
  assert.equal(pruned['id-0'], undefined, '最旧的应被淘汰')
  assert.ok(pruned[`id-${READING_POSITION_LIMIT + 4}`], '最新的应保留')
}

// ---- 图片陆续加载：每次重算都回到同一段，而不是停在偏前的位置 ----
{
  const blocks = [
    paragraph('第一段文字'),
    paragraph('第二段文字'),
    paragraph('第三段文字'),
    paragraph('第四段文字'),
    paragraph('第五段文字'),
  ]

  // 读到这里：第 3 段中部（800–1200 区间内 1000）
  const before = makeSurface(blocks, 1000)
  const anchor = anchorAt(before.asScroller(), before.asProse(), collectBlockKeys(before.asProse()))
  assert.ok(anchor)
  assert.equal(anchor.block, 2)
  assert.equal(anchor.offset, 0.5)

  const position = { scrollTop: 1000, scrollRange: before.range, anchor, updatedAt: 1 }

  // 再次进入：图片陆续撑开，每撑一次就重算一次（与 ResizeObserver 的行为一致）
  const after = makeSurface(blocks, 0)
  const landed: number[] = []
  for (const [index, delta] of [[0, 260], [1, 180], [3, 320]] as const) {
    after.grow(index, delta)
    after.setScrollTop(resolveScrollTarget(position, after.asProse(), after.asScroller()))
    landed.push(after.scroller.scrollTop)
  }

  // 每次都落在第 3 段内：起点随前面块的撑开而同步后移
  const thirdStart = 400 + 400 + 260 + 180
  const thirdEnd = thirdStart + 400
  assert.ok(
    landed[2]! >= thirdStart && landed[2]! <= thirdEnd,
    `最终落点 ${landed[2]} 应仍在第 3 段 [${thirdStart}, ${thirdEnd}] 内`,
  )
  // 前两次撑开的是锚点之前的块，落点必须同步后移；
  // 第三次撑开的是锚点之后的块，落点应保持不变（这正是「不漂」的证据）
  assert.ok(landed[0]! < landed[1]!, '锚点之前的块变高，落点应后移')
  assert.equal(landed[1], landed[2], '锚点之后的块变高，不应影响落点')
}

console.log('reading-position: ok')
