export type SpeedReadShareStyle = 'warm-paper' | 'editorial' | 'dusk' | 'journal'

export interface SpeedReadImageInput {
  articleTitle: string
  sourceName: string
  sourceLabel?: string
  model?: string
  markdown: string
}

export type SummaryBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'list'; items: string[] }

/** 速读分享图内容：首段作导语，其余段落与列表按原文顺序排列 */
export interface ParsedSpeedRead {
  lead: string
  blocks: SummaryBlock[]
}
