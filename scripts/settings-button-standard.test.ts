import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (path: string) => readFileSync(resolve(path), 'utf8')
const readDir = (path: string) => readdirSync(resolve(path))
const button = read('src/components/SettingsButton.tsx')
const css = read('src/styles/settings-paper.css')
const webdav = read('src/screens/settings/WebDavSyncScreen.tsx')
const wiki = read('src/screens/settings/WikiSettingsScreen.tsx')
const selection = read('src/features/wiki/WikiSelectionLayer.tsx')
const navigation = read('src/lib/settingsNavigation.ts')
const app = read('src/App.tsx')

// 四种语义、两种尺寸必须统一由组件输出，禁止各页面自造按钮。
for (const variant of ['primary', 'secondary', 'danger', 'quiet']) {
  assert.ok(button.includes(`'${variant}'`), `缺少按钮语义：${variant}`)
}
assert.match(button, /'md'\s*\|\s*'sm'/, '尺寸限定为 md / sm')
assert.match(button, /iconOnly/, '必须支持纯图标按钮')
// 几何统一走 token：描边、左右内边距、高度成比例，避免各页 px-2/px-3/px-5 混用。
assert.match(css, /--settings-btn-border-width:\s*1px/, '描边宽度必须走 token')
assert.match(css, /--settings-btn-pad-md:\s*18px/, 'md 左右内边距必须走 token')
assert.match(css, /--settings-btn-pad-sm:\s*13px/, 'sm 左右内边距必须走 token')
assert.match(css, /--settings-btn-height-md:\s*44px/, '基准触控高度 44px')
assert.match(css, /\.settings-btn\s*\{[\s\S]*?min-height:\s*var\(--settings-btn-height-md\)/, '高度必须引用 token')
assert.match(css, /\.settings-btn\s*\{[\s\S]*?padding:\s*0 var\(--settings-btn-pad-md\)/, 'md 内边距必须引用 token')
assert.match(css, /\.settings-btn--sm\s*\{[\s\S]*?padding:\s*0 var\(--settings-btn-pad-sm\)/, 'sm 内边距必须引用 token')
assert.match(css, /\.settings-btn--icon\s*\{[\s\S]*?padding:\s*0;/, '图标按钮零横向内边距')
assert.match(css, /border-radius:\s*999px/, '统一胶囊圆角')
assert.match(css, /\.settings-btn-row[\s\S]*?flex-wrap:\s*wrap/, '并排按钮容器必须可换行')
assert.match(css, /\.settings-btn-row\s*>\s*\.settings-btn[\s\S]*?flex:\s*0\s+1\s+auto/, '宽屏按钮按内容收拢')
assert.doesNotMatch(css, /\.paper-settings-shell\s+button\s*\{[^}]*min-height\s*:/s, '禁止后代选择器兜底（旧 WebView 约束）')
assert.doesNotMatch(css, /color-mix\(/, '禁止 color-mix（旧 WebView 会错误转换）')

// 页面不得再用 !px- / !w- 之类覆盖组件几何。
for (const file of readDir('src/screens/settings').filter((name) => name.endsWith('.tsx'))) {
  const source = read(`src/screens/settings/${file}`)
  assert.doesNotMatch(
    source,
    /<SettingsButton[\s\S]{0,400}?className="[^"]*(!px-|!py-|!w-|!min-h-)/,
    `${file} 不得用 className 覆盖 SettingsButton 的内边距或尺寸`,
  )
}

// 网络同步页：所有按钮走统一组件，分组补齐内边距，并排容器不再用 w-full 撑破边框。
assert.doesNotMatch(webdav, /<button\b/, '网络同步页不得残留原生 button')
assert.ok((webdav.match(/<SettingsButton\b/g) ?? []).length >= 7, '网络同步页按钮必须全部迁移')
assert.doesNotMatch(webdav, /const\s+(primaryButton|ghostButton)\s*=/, '删除局部按钮样式')
assert.ok((webdav.match(/settings-btn-row/g) ?? []).length >= 1, '并排按钮必须使用统一容器')
// 凭据操作三个按钮纵向同宽：保存 / 测试为普通态，清除为危险色
assert.match(webdav, /<SettingsButton block disabled=\{busy\} icon=\{<Check[^>]*>\}\s*onClick=\{\(\) => void handleSave\(\)\}>\s*保存凭据/, '保存凭据必须是整行普通按钮')
assert.match(webdav, /<SettingsButton block disabled=\{busy\} icon=\{<Wifi[^>]*>\}\s*onClick=\{\(\) => void handleTest\(\)\}>\s*测试连接/, '测试连接必须是整行普通按钮')
assert.ok(webdav.includes('清除凭据') && /variant="danger"[\s\S]{0,200}?清除凭据/.test(webdav), '清除凭据必须是整行危险按钮')
assert.ok((webdav.match(/className="page-x [^"]*py-4"/g) ?? []).length >= 3, '各分组内容必须补 page-x py-4')

// 划词百科：设置是标准二级页，不再在阅读浮层里弹出。
assert.match(navigation, /\{\s*name:\s*'wiki'\s*\}/, 'wiki 必须是 SettingsRoute')
assert.match(app, /name === 'wiki'/, 'App 必须渲染 wiki 二级页')
assert.match(app, /newsnook:open-wiki-settings/, 'App 必须接管设置入口事件')
assert.match(selection, /new window\.Event\('newsnook:open-wiki-settings'\)/, '阅读器齿轮发送导航事件')
assert.doesNotMatch(selection, /view\s*===\s*'settings'/, '阅读浮层不得再承载设置视图')
assert.doesNotMatch(selection, /className="wiki-settings/, '浮层内不再渲染设置面板')
assert.match(wiki, /<SettingsShell/, 'wiki 设置页使用统一外壳')
assert.match(wiki, /<SettingsSection/, 'wiki 设置页使用统一个分组')
assert.match(wiki, /<ToggleSwitch/, 'wiki 设置页使用统一开关')
assert.match(wiki, /<OptionPickerDialog/, 'wiki 设置页使用统一选择器')

// 其他被顺手统一的按钮：不得再出现 rose 危险色或实心朱砂按钮。
for (const file of [
  'src/screens/settings/CategoryEditScreen.tsx',
  'src/screens/settings/FeedStoreScreen.tsx',
  'src/screens/settings/AppearanceScreen.tsx',
  'src/screens/settings/AiProviderSettings.tsx',
  'src/screens/settings/TranslationScreen.tsx',
]) {
  const source = read(file)
  assert.match(source, /SettingsButton/, `${file} 必须接入统一按钮组件`)
  assert.doesNotMatch(source, /className="[^"]*(border-rose-500\/30|bg-rose-500\/10|bg-cinnabar text-white)/, `${file} 不得残留旧按钮配色`)
}

console.log('settings button standard: 4 variants, 2 sizes, row layout, wiki route and 7 migrated screens OK')
