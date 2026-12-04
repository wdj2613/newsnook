import { readAppStyles } from './helpers/readAppStyles'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const css = readAppStyles()
const reader = readFileSync(new URL('../src/screens/ReaderScreen.tsx', import.meta.url), 'utf8')
const speedRead = readFileSync(new URL('../src/components/AiSpeedReadPanel.tsx', import.meta.url), 'utf8')
const channelRail = readFileSync(new URL('../src/components/ChannelRail.tsx', import.meta.url), 'utf8')
const channelPanel = readFileSync(new URL('../src/components/ChannelPanel.tsx', import.meta.url), 'utf8')
// 桌面（lg+）仍保留独立信源筛选条：手机端的频道轨之外，这一处也要抑制系统文本选择。
const sourceFilters = readFileSync(new URL('../src/components/SourceFilterChips.tsx', import.meta.url), 'utf8')

// Match the semantic-controls rule itself, not an earlier `button,` selector
// followed by unrelated CSS/comments that may mention editable inputs.
const controlSelectionBlock = css.match(
  /^button,\s*\r?\nbutton \*,[\s\S]*?^\}/m,
)?.[0] ?? ''

assert.ok(controlSelectionBlock, 'semantic UI controls must globally opt out of text selection')
assert.match(controlSelectionBlock, /-webkit-user-select:\s*none;/)
assert.match(controlSelectionBlock, /\buser-select:\s*none;/)
for (const selector of [
  'button',
  "[role='button']",
  "[role='tab']",
  "[role='menuitem']",
  "[role='option']",
  "[role='switch']",
  "[role='checkbox']",
  "[role='radio']",
]) {
  assert.ok(controlSelectionBlock.includes(selector), `missing non-selectable control selector: ${selector}`)
}

assert.doesNotMatch(
  controlSelectionBlock,
  /input|textarea|contenteditable/i,
  'editable text controls must remain outside the non-selectable control selector',
)

// Reader toolbar regressions explicitly named by product requirements.
assert.match(reader, /aria-label=\{speedReadState[\s\S]*?<span[\s\S]*?速读/)
assert.match(reader, /aria-label=\{favorited \? '取消收藏' : '收藏文章'\}/)
assert.match(reader, /aria-label=\{saved \? '移出稍后读' : '加入稍后读'\}/)
assert.match(speedRead, /aria-label="AI 速读"/)

// Long-press channel/source controls also suppress the Android native callout.
assert.match(channelRail, /custom-long-press-target/)
assert.match(
  channelRail,
  /whitespace-nowrap[\s\S]*?\{channel\.label\}/,
  '移动端频道栏必须显示完整 label，不能用 short 把“知识阅读”等名称缩短成“知识”',
)
// 「我的频道」面板编辑态的拖动也必须抑制系统文本选择与长按菜单。
assert.match(channelPanel, /WebkitUserSelect: 'none'/)
assert.match(channelPanel, /WebkitTouchCallout: 'none'/)
assert.match(sourceFilters, /custom-long-press-target/, '桌面信源条的长按目标必须禁止系统文本选择')
assert.match(css, /\.custom-long-press-target,[\s\S]*?-webkit-touch-callout:\s*none;/)

console.log('control text selection: ok')
