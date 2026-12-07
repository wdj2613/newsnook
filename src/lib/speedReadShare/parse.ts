import type { ParsedSpeedRead, SummaryBlock } from './types'

const LIST_ITEM = /^(?:[-*+]|\d{1,2}[.)])\s+(.+)$/
const HEADING = /^#{1,6}\s+/
const THEMATIC_BREAK = /^(?:-{3,}|\*{3,}|_{3,})$/

/** 从速读 Markdown 提取导语与正文块：空行分段、列表聚组、忽略分隔线 */
export function parseSpeedReadMarkdown(markdown: string): ParsedSpeedRead {
  const blocks: SummaryBlock[] = []
  let paragraph: string[] = []
  let list: string[] = []

  const flushParagraph = () => {
    const text = paragraph.join(' ').trim()
    paragraph = []
    if (text) blocks.push({ type: 'paragraph', text })
  }

  const flushList = () => {
    if (!list.length) return
    blocks.push({ type: 'list', items: list })
    list = []
  }

  for (const line of markdown.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || THEMATIC_BREAK.test(trimmed)) {
      flushParagraph()
      flushList()
      continue
    }

    if (HEADING.test(trimmed)) {
      flushParagraph()
      flushList()
      continue
    }

    const item = trimmed.match(LIST_ITEM)
    if (item) {
      flushParagraph()
      list.push(item[1].trim())
      continue
    }

    flushList()
    paragraph.push(trimmed)
  }

  flushParagraph()
  flushList()

  const [first, ...rest] = blocks
  if (first?.type === 'paragraph') return { lead: first.text, blocks: rest }
  return { lead: '', blocks }
}
