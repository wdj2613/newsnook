/**
 * WebDAV 同步页：范围勾选、设备备注与冲突提示必须接线到真实模块。
 * 只做源码契约检查，不渲染 React。用法：npx tsx scripts/webdav-sync-ui.test.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (path: string) => readFileSync(resolve(path), 'utf8')
const screen = read('src/screens/settings/WebDavSyncScreen.tsx')
const scopeScreen = read('src/screens/settings/WebDavScopeScreen.tsx')
const config = read('src/features/webdav/config.ts')
const hook = read('src/features/webdav/useWebDavSync.ts')

// 范围选择来自单一常量表，不在页面里手写第二份；主页面只保留下沉入口。
assert.match(screen, /readSyncScopes\(\)\.length/, '主页面必须显示已选范围数量')
assert.match(screen, /onOpenScopes/, '主页面必须提供同步范围入口')
assert.match(scopeScreen, /SYNC_SCOPES\.map/, '同步范围必须由 SYNC_SCOPES 渲染')
assert.match(scopeScreen, /SYNC_SCOPE_LABELS\[scope\]/, '范围标题走统一标签')
assert.match(scopeScreen, /SYNC_SCOPE_HINTS\[scope\]/, '范围说明走统一文案')
assert.match(scopeScreen, /ToggleSwitch/, '范围开关复用统一开关组件')
assert.match(scopeScreen, /saveSyncScopes\(next\)/, '切换范围必须立即持久化')
assert.match(scopeScreen, /if \(!next\.length\) return current/, '至少保留一个同步范围')

// 设备备注：可编辑并落本地，不明文进凭据存储
assert.match(scopeScreen, /readDeviceName\(\)/, '子页必须读取设备备注')
assert.match(scopeScreen, /saveDeviceName\(deviceName\)/, '失焦时必须保存设备备注')
assert.match(config, /export function readSyncScopes/, 'config 必须提供范围读取')
assert.match(config, /export function saveSyncScopes/, 'config 必须提供范围写入')
assert.match(config, /export function readDeviceName/, 'config 必须提供设备备注读取')

// 冲突提示只说明受影响的分区，且只在该状态下出现在顶部。
assert.match(screen, /describeSyncScopes\(state\.conflict\.scopes\)/, '冲突必须列出受影响分区')
assert.match(screen, /state\.conflict \? \(/, '冲突卡只在冲突状态渲染')
assert.match(screen, /立即同步/, '主页面必须保留立即同步主按钮')

// hook 必须按分区比对，而不是整包哈希
assert.match(hook, /for \(const scope of scopes\)/, '必须逐分区比对')
assert.match(hook, /remoteDoc\.sections\[scope\]\?\.updatedAt/, '远端改动按分区时间戳判断')
assert.match(hook, /hashSection\(localSections\[scope\]\)/, '本机改动按分区哈希判断')
assert.match(hook, /push\[scope\] = localSections\[scope\]/, '本机改动按分区上传')
assert.doesNotMatch(hook, /serializeBackup|restoreBackup/, '不得回退到整包覆盖')

console.log('webdav-sync-ui: scope switches, device note, per-scope conflict and hook wiring OK')
