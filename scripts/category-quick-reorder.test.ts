/**
 * 首页快捷左右移动（分类轨道）行为验证。
 *
 * 本分支已移除内置分类（`SOURCES` 为空、`CATEGORIES` 只剩「全部」），
 * 这里改用**用户自建分类**重建同样的场景，继续守护产品行为：
 * 快捷前移/后移按「可见分类序列」取相邻项交换，因此会跨越隐藏分类；
 * 首个可移动项前移、末个可移动项后移都返回原对象引用；隐藏分类与系统分类不接受移动。
 */
import assert from 'node:assert/strict'

import {
  FAVORITES_CATEGORY_ID,
  IGNORED_CATEGORY_ID,
  RECOMMEND_CATEGORY_ID,
  type CategoryId,
} from '../src/sources/categories'
import {
  DEFAULT_PREFERENCES,
  moveCategory,
  normalizePreferences,
  reorderCategories,
  visibleCategories,
  type Preferences,
} from '../src/sources/preferences'

const category = (id: CategoryId, label: string) => ({
  id,
  label,
  short: label,
  caption: '',
  sourceIds: [],
  isCustom: true,
})

/**
 * 自建分类布局（`categoryOrder` 的真实次序，隐藏项用括号标出）：
 * 科技 · (读书) · 财经 · (全部) · 日常 · (体育) · 旅行 · 美食
 *
 * 可见序列应为：科技 · 财经 · 日常 · 旅行 · 美食。
 * 刻意让隐藏分类落在相邻可见项之间，才能验证快捷移动是「跨过」而不是「与隐藏项互换」；
 * 「全部」也被隐藏，否则它会成为可见序列的首/末项，干扰首末判定。
 */
const prefs: Preferences = {
  ...DEFAULT_PREFERENCES,
  customCategories: [
    category('custom_tech', '科技'),
    category('custom_books', '读书'),
    category('custom_finance', '财经'),
    category('custom_daily', '日常'),
    category('custom_travel', '旅行'),
    category('custom_sports', '体育'),
    category('custom_food', '美食'),
  ],
  categoryOrder: [
    'custom_tech',
    'custom_books',
    'custom_finance',
    'mix',
    'custom_daily',
    'custom_sports',
    'custom_travel',
    'custom_food',
  ],
  hiddenCategoryIds: ['custom_books', 'mix', 'custom_sports'],
}
const labels = (next: Preferences) => visibleCategories(next).map(({ id }) => id)

assert.deepEqual(
  labels(prefs),
  ['custom_tech', 'custom_finance', 'custom_daily', 'custom_travel', 'custom_food'],
  '可见序列只应包含未被隐藏的分类，并保持用户自定义顺序',
)

const movedLeft = moveCategory(prefs, 'custom_finance', -1)
assert.notEqual(movedLeft, prefs, '移动分类必须返回新的偏好对象')
assert.deepEqual(
  labels(movedLeft),
  ['custom_finance', 'custom_tech', 'custom_daily', 'custom_travel', 'custom_food'],
  '前移应跨越隐藏分类，与用户在首页看到的相邻标签交换',
)
assert.deepEqual(
  movedLeft.categoryOrder,
  ['custom_finance', 'custom_tech', 'custom_books', 'mix', 'custom_daily', 'custom_sports', 'custom_travel', 'custom_food'],
  '跨越时隐藏的「读书」只是被跳过，未被换到可见位置',
)
assert.deepEqual(
  labels(normalizePreferences(JSON.parse(JSON.stringify(movedLeft)))),
  labels(movedLeft),
  '顺序必须经过持久化/归一化后仍保持',
)

const movedRight = moveCategory(prefs, 'custom_daily', 1)
assert.deepEqual(
  labels(movedRight),
  ['custom_tech', 'custom_finance', 'custom_travel', 'custom_daily', 'custom_food'],
  '后移应跨越隐藏分类，与用户在首页看到的相邻标签交换',
)
assert.deepEqual(
  movedRight.categoryOrder,
  ['custom_tech', 'custom_books', 'custom_finance', 'mix', 'custom_sports', 'custom_travel', 'custom_daily', 'custom_food'],
  '后移只把「日常」挪到「旅行」之后，隐藏的「体育」不参与交换',
)
assert.deepEqual(
  labels(normalizePreferences(JSON.parse(JSON.stringify(movedRight)))),
  labels(movedRight),
  '后移后的顺序同样必须经过持久化/归一化后保持',
)

// 「旅行」与「美食」是相邻可见项，中间没有隐藏分类：仍是普通的一次交换
assert.deepEqual(
  labels(moveCategory(prefs, 'custom_food', -1)),
  ['custom_tech', 'custom_finance', 'custom_daily', 'custom_food', 'custom_travel'],
  '相邻可见项之间直接交换',
)

// 拖拽排序：把末位分类拖到首位
assert.deepEqual(
  labels(reorderCategories(prefs, 'custom_food', 'custom_tech')),
  ['custom_food', 'custom_tech', 'custom_finance', 'custom_daily', 'custom_travel'],
  '拖拽排序应把目标分类插入到被拖分类的位置',
)

// 首个/末个可移动分类：前面/后面只剩隐藏分类，仍返回原引用
assert.equal(moveCategory(prefs, 'custom_tech', -1), prefs, '首个可移动分类不能前移')
assert.equal(moveCategory(prefs, 'custom_food', 1), prefs, '末个可移动分类不能后移')
assert.equal(moveCategory(prefs, 'custom_books', 1), prefs, '隐藏分类不接受首页快捷移动')
assert.equal(moveCategory(prefs, 'custom_sports', -1), prefs, '隐藏分类不接受首页快捷移动')
assert.equal(moveCategory(prefs, 'mix', 1), prefs, '「全部」是聚合分类，不接受快捷移动')
assert.equal(moveCategory(prefs, FAVORITES_CATEGORY_ID, 1), prefs, '收藏是固定的系统入口')
assert.equal(moveCategory(prefs, RECOMMEND_CATEGORY_ID, -1), prefs, '推荐是固定的系统入口')
assert.equal(moveCategory(prefs, IGNORED_CATEGORY_ID, 1), prefs, '历史是固定的系统入口')

console.log('category quick reorder: ok')
