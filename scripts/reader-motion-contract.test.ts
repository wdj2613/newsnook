/**
 * 阅读页正文入场契约回归：
 *
 * 正文加载完成（`loadState === 'ready'`）后不得再播纵向入场位移。
 * 曾经的 `revealReader` 会标题下移 18px、前 8 个正文块从下方 14px 错落淡入，
 * 全文出现时观感就是「小幅下拉」，与列表页已移除的入场动画同类，因此删除。
 * 这里用源码级断言防止它被重新接回。
 *
 * 页面级 `reader-in`（仅在冷启动 / 深链 / 从设置返回时给 shell 播一次的整页淡入）
 * 不属于正文入场，不在本契约范围内。
 *
 * 用法：node --import tsx scripts/reader-motion-contract.test.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const readerSource = readFileSync(resolve('src/screens/ReaderScreen.tsx'), 'utf8')
const motionSource = readFileSync(resolve('src/lib/motion.ts'), 'utf8')

assert.ok(
  !readerSource.includes('revealReader'),
  '阅读页不得再引用已删除的 revealReader，否则全文落位时会重播下拉位移',
)
assert.ok(
  !readerSource.includes("'[data-reader-block]'"),
  '阅读页不得再按 data-reader-block 批量查询并动画正文块',
)
assert.ok(
  !motionSource.includes('revealReader') && !motionSource.includes('readerEntranceBudget'),
  'motion 调用库不得保留阅读页入场 helper，避免被其他页面误接回',
)
// 阅读页不再接入 lib/motion 的入场能力：正文落位即静态，任何动画调用都必须显式回到这里复核。
assert.ok(
  !readerSource.includes("from '../lib/motion'"),
  '阅读页不得再导入 lib/motion 的入场 helper',
)

console.log('reader-motion-contract: 正文落位不再播入场位移动画')
