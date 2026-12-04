import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (path: string) => readFileSync(resolve(path), 'utf8')
const readDir = (path: string) => readdirSync(resolve(path))
const button = read('src/components/Button.tsx')
const css = read('src/styles/components.css')
const webdavSync = read('src/screens/settings/WebDavSyncScreen.tsx')
const webdavServer = read('src/screens/settings/WebDavServerScreen.tsx')
const wiki = read('src/screens/settings/WikiSettingsScreen.tsx')
const selection = read('src/features/wiki/WikiSelectionLayer.tsx')
const navigation = read('src/lib/settingsNavigation.ts')
const app = read('src/App.tsx')

// 四种语义必须统一由 Button 输出；迁移期别名已在 t6 删除。
for (const variant of ['primary', 'secondary', 'danger', 'icon']) {
  assert.ok(button.includes(`'${variant}'`), `缺少按钮语义：${variant}`)
}
assert.equal(readDir('src/components').includes('SettingsButton.tsx'), false, 'SettingsButton 必须已删除')
assert.doesNotMatch(read('src/screens/settings/CustomSourcesScreen.tsx'), /SettingsButton/, '最后一个调用方必须迁移到 Button')

// 唯一尺寸与几何：44px 胶囊，无描边
assert.match(css, /\.ui-btn\s*\{[\s\S]*?min-height:\s*44px/, '按钮基准高度必须 44px')
assert.match(css, /\.ui-btn\s*\{[\s\S]*?border:\s*0/, '按钮不得描边')
assert.match(css, /\.ui-btn\s*\{[\s\S]*?border-radius:\s*var\(--radius-pill\)/, '按钮必须胶囊圆角')
assert.match(css, /\.ui-btn\s*\{[\s\S]*?font-size:\s*16px/, '按钮字号必须 16px')
assert.match(css, /\.ui-btn--primary\s*\{[\s\S]*?background:\s*var\(--accent-strong\)/, '主按钮必须强调色实底')
assert.match(css, /\.ui-btn--primary\s*\{[\s\S]*?color:\s*var\(--accent-on\)/, '主按钮文字必须用 accent-on（深色黑字）')
assert.match(css, /\.ui-btn--secondary\s*\{[\s\S]*?background:\s*var\(--surface-sunken\)/, '次按钮必须灰底')
assert.match(css, /\.ui-btn--danger\s*\{[\s\S]*?color:\s*var\(--danger\)/, '危险按钮必须红字')
assert.match(css, /\.ui-btn--icon\s*\{[\s\S]*?width:\s*44px;[\s\S]*?height:\s*44px/, '图标按钮必须 44×44')
assert.match(css, /\.ui-btn-row > \.ui-btn\s*\{[^}]*flex:\s*0 1 auto/, '并排按钮按内容收拢')
assert.doesNotMatch(css, /color-mix\(/, '禁止 color-mix（旧 WebView 会错误转换）')

// 页面不得再用 !px- / !w- 覆盖按钮几何。
for (const file of readDir('src/screens/settings').filter((name) => name.endsWith('.tsx'))) {
  const source = read(`src/screens/settings/${file}`)
  assert.doesNotMatch(
    source,
    /<Button[\s\S]{0,400}?className="[^"]*(!px-|!py-|!w-|!min-h-)/,
    `${file} 不得用 className 覆盖 Button 的内边距或尺寸`,
  )
}

// 网络同步页：所有动作走统一 Button，不再保留局部按钮样式。
assert.doesNotMatch(webdavSync, /<button\b/, '同步页不得残留原生 button')
assert.match(webdavSync, /<Button[\s\S]*?立即同步/, '立即同步必须走统一主按钮')
assert.match(webdavSync, /variant="primary"[\s\S]{0,500}?立即同步/, '立即同步必须是主按钮')
assert.doesNotMatch(webdavSync, /const\s+(primaryButton|ghostButton)\s*=/, '删除局部按钮样式')
assert.match(webdavSync, /ui-btn-row/, '并排按钮必须使用统一容器')
assert.match(webdavServer, /<Button\s+block[\s\S]{0,160}?保存凭据/, '保存凭据必须是整行按钮')
assert.match(webdavServer, /icon=\{<Check/, '保存凭据必须带统一图标')
assert.match(webdavServer, /<Button\s+block[\s\S]{0,160}?测试连接/, '测试连接必须是整行按钮')
assert.match(webdavServer, /icon=\{<Wifi/, '测试连接必须带统一图标')
assert.ok(webdavServer.includes('清除凭据') && /variant="danger"[\s\S]{0,200}?清除凭据/.test(webdavServer), '清除凭据必须是整行危险按钮')

// 划词百科：设置是标准二级页，不再在阅读浮层里弹出。
assert.match(navigation, /\{\s*name:\s*'translation-wiki'\s*\}/, '百科必须并入 translation-wiki 路由')
assert.match(app, /name === 'translation-wiki'/, 'App 必须渲染翻译与百科二级页')
assert.match(app, /newsnook:open-wiki-settings/, 'App 必须接管设置入口事件')
assert.match(selection, /new window\.Event\('newsnook:open-wiki-settings'\)/, '阅读器齿轮发送导航事件')
assert.doesNotMatch(selection, /view\s*===\s*'settings'/, '阅读浮层不得再承载设置视图')
assert.match(wiki, /<SettingsShell/, 'wiki 设置页使用统一外壳')
assert.match(wiki, /<SettingsSection/, 'wiki 设置页使用统一个分组')
assert.match(wiki, /<ToggleSwitch/, 'wiki 设置页使用统一开关')
assert.match(wiki, /<OptionPickerDialog/, 'wiki 设置页使用统一选择器')

// 其余已迁移页面必须接入统一按钮组件。
for (const file of [
  'src/screens/settings/CategoryEditScreen.tsx',
  'src/screens/settings/DataSyncScreen.tsx',
  'src/screens/settings/AiEditorScreen.tsx',
  'src/screens/settings/TranslationProviderScreen.tsx',
  'src/screens/settings/OfflineCacheScreen.tsx',
  'src/screens/settings/WebDavServerScreen.tsx',
]) {
  const source = read(file)
  assert.match(source, /Button|ListRow/, `${file} 必须接入统一按钮或列表行`)
  assert.doesNotMatch(source, /className="[^"]*(border-rose-500\/30|bg-rose-500\/10)/, `${file} 不得残留旧按钮配色`)
}

console.log('settings button standard: 4 variants, one 44px pill, alias and migrated screens OK')
