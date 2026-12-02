/**
 * 设置页分类排序行为测试。
 *
 * 本分支已移除内置分类（`CATEGORIES` 只剩「全部」），因此这里不再使用
 * cn-headlines / cn-public 之类的内置 id，而是先用 `addCustomCategory`
 * 建出用户自建分类，再用它们验证设置页的排序规则：启用分类在前且保持
 * 轨道相对顺序、显式排序的停用分类领先于其余停用分类、重新启用后排到最前。
 */

import assert from 'node:assert/strict'

import {
  DEFAULT_PREFERENCES,
  addCustomCategory,
  isCategoryVisible,
  settingsCategories,
  toggleCategoryVisible,
} from '../src/sources/preferences'

type Prefs = typeof DEFAULT_PREFERENCES

// 依次创建 5 个自建分类，初始轨道顺序即创建顺序（「全部」在最前）。
function addCategory(prefs: Prefs, label: string, short: string) {
  const { nextPrefs, newCategoryId } = addCustomCategory(prefs, {
    label,
    short,
    sourceIds: [],
  })
  assert.ok(newCategoryId, `自建分类「${label}」应成功创建`)
  return { prefs: nextPrefs, id: newCategoryId }
}

const created: string[] = []
let draft: Prefs = DEFAULT_PREFERENCES
for (const [label, short] of [
  ['科技', '科技'],
  ['商业', '商业'],
  ['文化', '文化'],
  ['观点', '观点'],
  ['对话', '对话'],
] as const) {
  const made = addCategory(draft, label, short)
  draft = made.prefs
  created.push(made.id)
}
const [techId, bizId, cultureId, opinionId, dialogueId] = created

// 显式排序：对话 / 观点 排在前面，科技 / 全部 随后，商业 / 文化 靠注册顺序兜底。
// 可见集合只留「科技」与「全部」，其余 4 个自建分类停用。
const prefs = {
  ...draft,
  categoryOrder: [dialogueId, opinionId, techId, 'mix', bizId, cultureId],
  hiddenCategoryIds: [dialogueId, opinionId, bizId, cultureId],
}

const ordered = settingsCategories(prefs)
const firstHidden = ordered.findIndex((category) => !isCategoryVisible(category.id, prefs))

assert.equal(ordered.length, 6, '「全部」+ 5 个自建分类都应出现在设置页')
assert.equal(firstHidden, 2, '两个启用分类之后才开始停用分组')
assert.ok(
  ordered.slice(0, firstHidden).every((category) => isCategoryVisible(category.id, prefs)),
  '分组前半段只能有启用分类',
)
assert.ok(
  ordered.slice(firstHidden).every((category) => !isCategoryVisible(category.id, prefs)),
  '分组后半段只能有停用分类',
)
assert.deepEqual(
  ordered.slice(0, firstHidden).map((category) => category.id),
  [techId, 'mix'],
  '启用分类应保持轨道相对顺序并排在最前面',
)
assert.deepEqual(
  ordered.slice(firstHidden, firstHidden + 2).map((category) => category.id),
  [dialogueId, opinionId],
  '显式排序的停用分类应保持原有相对顺序并领先于其余停用分类',
)
assert.deepEqual(
  ordered.slice(firstHidden + 2).map((category) => category.id),
  [bizId, cultureId],
  '未显式排序的停用分类按注册顺序排在显式顺序之后',
)
assert.deepEqual(
  ordered.map((category) => category.id).sort(),
  ['mix', ...created].sort(),
  '设置页不能丢失或重复任何分类',
)

// 重新启用「对话」：它已是轨道首个分类，启用后应立刻排到设置页第一位。
const enabledAgain = toggleCategoryVisible(prefs, dialogueId)
assert.equal(isCategoryVisible(dialogueId, enabledAgain), true)
assert.equal(settingsCategories(enabledAgain)[0].id, dialogueId)

console.log('category settings order: ok')
