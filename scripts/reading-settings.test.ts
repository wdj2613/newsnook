/**
 * 阅读设置：滑出屏幕自动归档开关的偏好契约与设置页接线。
 *
 * 覆盖：
 * 1. 偏好键 `autoArchiveOnScroll` 默认开启，缺键 / 非布尔回落 true（旧数据行为不变）；
 * 2. setter 幂等并可关闭；
 * 3. 键进「设置」分区的同步白名单，能随配置同步上传；
 * 4. 设置入口接在「我的 → 阅读设置」，「外观」页不再承载排版；
 * 5. 首页信息流按开关门控自动归档，手动「忽略全部」不受影响。
 *
 * 用法：npx tsx scripts/reading-settings.test.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  DEFAULT_PREFERENCES,
  normalizePreferences,
  setAutoArchiveOnScroll,
} from '../src/sources/preferences'
import { SETTINGS_PREF_KEYS, pickPreferenceKeys } from '../src/features/webdav/scopes'

// —— 1. 默认值与归一化：缺键保持旧版本行为（自动归档开启） ——
assert.equal(DEFAULT_PREFERENCES.autoArchiveOnScroll, true, '新装默认开启自动归档')
assert.equal(normalizePreferences({}).autoArchiveOnScroll, true, '旧偏好缺键按开启处理')
assert.equal(
  normalizePreferences({ autoArchiveOnScroll: false }).autoArchiveOnScroll,
  false,
  '显式关闭必须保留',
)
assert.equal(
  normalizePreferences({ autoArchiveOnScroll: 'no' as unknown as boolean }).autoArchiveOnScroll,
  true,
  '脏值回落到开启，不做迁移',
)
assert.equal(
  normalizePreferences({ autoArchiveOnScroll: true }).autoArchiveOnScroll,
  true,
)

// —— 2. setter：幂等，只改这一个键 ——
const off = setAutoArchiveOnScroll(DEFAULT_PREFERENCES, false)
assert.equal(off.autoArchiveOnScroll, false)
assert.equal(off.typography, DEFAULT_PREFERENCES.typography, '不得顺手改排版偏好')
assert.equal(setAutoArchiveOnScroll(off, false), off, '同值返回原对象')
assert.equal(setAutoArchiveOnScroll(off, true).autoArchiveOnScroll, true)

// —— 3. 同步白名单：随「设置」分区上传，且只按勾选范围取键 ——
assert.ok(
  (SETTINGS_PREF_KEYS as readonly string[]).includes('autoArchiveOnScroll'),
  'autoArchiveOnScroll 必须进设置分区同步白名单',
)
assert.equal(
  pickPreferenceKeys(off, ['settings']).autoArchiveOnScroll,
  false,
  '勾选设置分区时应带上该开关',
)
assert.equal(
  pickPreferenceKeys(off, ['subscriptions']).autoArchiveOnScroll,
  undefined,
  '只勾订阅分区时不得带上阅读行为开关',
)

// —— 4. 页面与入口接线（源码契约） ——
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const me = read('src/screens/MeScreen.tsx')
const readingSettings = read('src/screens/settings/ReadingSettingsScreen.tsx')
const appearance = read('src/screens/settings/ReadingAppearanceScreen.tsx')
const app = read('src/App.tsx')
const feed = read('src/screens/FeedScreen.tsx')

assert.match(me, /title="阅读设置"/, '「我的」需要阅读设置入口')
assert.match(me, /title="外观"/, '「阅读与外观」必须改名为「外观」')
assert.doesNotMatch(me, /title="阅读与外观"/, '旧名称不得回流')
assert.match(me, /onOpenReadingSettings/, '入口必须接真实回调')

assert.match(readingSettings, /title="阅读设置"/, '新页面标题是阅读设置')
assert.match(readingSettings, /滑出屏幕自动移入历史/, '开关文案必须与需求一致')
assert.match(readingSettings, /autoArchiveOnScroll/, '开关必须绑定偏好')
assert.match(readingSettings, /SegmentedControl/, '排版设置必须留在阅读设置页')

assert.match(appearance, /title="外观"/, '外观页标题')
assert.doesNotMatch(appearance, /阅读与外观分区/, '外观页不再有分段标签')
assert.doesNotMatch(appearance, /fontScale|首行缩进|PREVIEW_TEXT/, '排版设置不得留在外观页')

assert.match(app, /name: 'reading-settings'/, '新增阅读设置路由')
assert.match(app, /autoArchiveOnScroll=\{prefs\.autoArchiveOnScroll\}/, '首页信息流必须收到开关')
assert.match(app, /setAutoArchiveOnScroll/, '开关变更必须写回偏好')

assert.match(feed, /autoArchiveOnScroll\?: boolean/, 'FeedScreen 需要开关入参')
assert.match(
  feed,
  /if \(!scroller \|\| !onIgnoreArticles \|\| ignoreDisabled \|\| !autoArchiveOnScroll\) return/,
  '关闭时不得启动自动归档扫描',
)
assert.match(feed, /onIgnoreArticles\(\s*listIds\s*\)/, '「忽略全部」仍走同一归档通道，不受开关影响')

console.log('reading settings: auto-archive preference, sync scope and page wiring OK')
