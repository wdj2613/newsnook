# 设置界面统一规范（页面 / 行 / 控件）

本文是设置工作区的**单一标准**：页面类型、信息架构、行与控件的用法都在这里定义。
颜色、字号与标题栏不在本文自定，统一走 [`design-system.md`](./design-system.md)；间距走 [`design-spacing.md`](./design-spacing.md)。

## 1. 信息架构：3 个快捷入口 + 3 张卡片 + 11 行

「我的」页标题与底栏一致，叫**我的**。移除分组标题、副标题与页脚；用卡片间距表达分组。

| 分组 | 内容 |
|---|---|
| 快捷区 | 收藏 / 稍后读 / 历史（三格入口） |
| 卡片 1 | 阅读设置 · 订阅源 · 分组管理 · 关注动态 |
| 卡片 2 | 外观 · 翻译与百科 · 朗读 · AI 服务 · 网络与代理 |
| 卡片 3 | 数据与同步 · 关于 |

「我的」品牌行、读过的篇数行、分组标题与页脚都已移除；标题栏不再放搜索按钮，本地搜索入口在速闻频道面板右上角。
状态小字（订阅数、分类数、关注未读数、当前主题、缓存占用、版本）一律显示在对应行右侧。

一级页在 390×844 与 412×915 下实测一屏放完（11 行，溢出 0px）；360×640 需要滚动约三分之一屏。切 Tab 或进出二级页后滚动位置原位恢复，**页面切换不得有任何位移**（回归：`npm run test:settings-switch-stability`）。

设置页按用户任务合并，旧入口必须能在新结构里找到：

| 旧页面 / 内容 | 新归属 |
|---|---|
| 阅读字体、排版 | 阅读设置（排版 + 阅读行为开关） |
| 主题、强调色、首页布局 | 外观 |
| 翻译、划词百科 | 翻译与百科 |
| 离线存储与备份、WebDAV 同步 | 数据与同步 |
| 翻译页「清空信息流翻译缓存」 | 数据与同步 › 离线与缓存 |
| 「仅 Wi-Fi 加载图片和视频」 | 网络与代理第一张卡片 |
| 设置页底部版权与隐私说明 | 关于 › 声明 |
| 关于页「架构特性」宣传卡片 | 删除，要点并入声明 |
| 6 套风格方案与自定义配色 | 下线；改为「外观」里的强调色选择 |

### 页面类型

| 类型 | 载体 | 进入方式 | 返回 |
|---|---|---|---|
| 一级 Tab | `MeScreen` | 底部 Tab | — |
| 二级设置页 | `SettingsShell` + 路由 | 从「我的」点行，`setSettingsRoute({name})` | 左上角返回 / 边缘右滑 / 系统返回键 |
| 三级设置页 | 同上 | 从二级页下钻（`translation-provider` / `ai-editor` / `proxy-domains` / `webdav-sync` / `webdav-scope` / `webdav-server` / `offline-cache`） | `settingsBackRoute()` 指向父页 |
| 应用内弹窗 | `OptionPickerDialog` / `ConfirmDialog` / `PromptDialog` | 一次性选择 / 确认 / 输入 | 取消或确认即关闭 |

硬规则：

- 设置一律进二级页面，不在阅读浮层、底部抽屉或就地展开区域里做设置。
- 阅读器齿轮发送 `newsnook:open-wiki-settings`，由 `App.tsx` 转成 `{name:'translation-wiki'}` 路由。
- 新增设置页必须同时更新 `SettingsRoute`、`settingsBackRoute()`、`App.renderSettings()` 与本文。

### 合并后的路由

| 页面 | 路由 | 说明 |
|---|---|---|
| 阅读设置 | `reading-settings` | 排版 + 阅读行为（滑出屏幕自动移入历史） |
| 外观 | `reading-appearance` | 主题 / 强调色 / 首页布局（不再分段） |
| 翻译与百科 | `translation-wiki` | 翻译 / 百科两个分段标签共用一页 |
| 翻译服务 | `translation-provider` | 提供商与云端凭据 |
| AI 服务 | `ai` | 提供商与功能模型列表 |
| AI 提供商 / 功能模型 | `ai-editor` | 名称、Base URL、Key、开关与模型 |
| 网络与代理 | `proxy` | 模式、地址、连通性测试 |
| 域名规则 | `proxy-domains` | 直连白名单与强制代理 |
| 数据与同步 | `data-sync` | WebDAV 同步、服务器凭据、离线缓存、配置备份 |
| WebDAV 同步 | `webdav-sync` | 状态、同步范围入口、立即同步、冲突卡 |
| 同步范围 | `webdav-scope` | 7 个同步分区开关与设备备注 |
| WebDAV 服务器 | `webdav-server` | 地址、用户名、应用密码 |
| 离线与缓存 | `offline-cache` | 预存、正文/列表/翻译缓存 |

已下线的路由：`presets`（场景预设死 UI）、`typography`、`appearance`、`storage`、`translation`、`wiki`、`custom-scheme`。

AI 服务跨页返回：路由带 `returnTo`，来源决定返回目标——从「朗读」进入为 `returnTo: 'read-aloud'`（返回回朗读），从「翻译与百科」进入为 `returnTo: 'translation'`（返回回翻译与百科），从「我的」卡片进入为 `returnTo: 'me'`（返回回我的）；进入 AI 提供商/功能模型编辑页时保留同一 `returnTo`，编辑器先回 AI 服务，再按来源回上一页。阅读器内没有 AI 设置入口，关闭设置栈后仍回到阅读页。
`sources/presets.ts`、`usePresets` 与同步 / 备份的 presets 分区保留，只是不再有设置页面。

## 2. 行的类型（能用行就不用按钮）

| 类型 | 用途 | 高度 |
|---|---|---|
| 单行 | 进入子页、显示当前值、执行轻操作 | 52px |
| 带说明行 | 需要 1–2 行解释的开关或值 | 最小 68px |

规格：左右内边距 16px；名称 16px；图标 20px 线性、无底框；右侧值 13px 次级色；分隔线从名称左缘开始、右侧缩进 16px，卡片末行不画。

- 行右侧只放一个元素：值、开关、箭头或图标；不要再并排两个按钮。
- 破坏性动作（删除、清空）放页尾，用例外的 `danger` 按钮并二次确认；不放标题栏。
- 长说明超过 2 行收进「帮助」弹窗，不在行下堆长文。

## 3. 控件

| 控件 | 用途 | 规格 |
|---|---|---|
| `ToggleSwitch` | 所有开 / 关 | 40×24，点击区域至少 44×44 |
| `SegmentedControl` | 2–5 个短选项互斥选择 | 等分槽、选中指示条用强调色 |
| `OptionPickerDialog` | 长列表或带说明的单选 | 整行列表，替代原生 `select` |
| `FilterChip` | 只用于列表筛选 | 选中 `accent-wash` 底、文字主文字色 |

禁止：复选框（改用开关）、原生 `select` / `alert` / `confirm` / `prompt`、页面内自绘分段条。

## 4. 按钮

统一实现：[`src/components/Button.tsx`](../src/components/Button.tsx)。只有 4 种变体、一个尺寸：

| 变体 | 用途 | 视觉 |
|---|---|---|
| `primary` | 每屏最多 1 个（保存、同步、确认） | 强调色实底；浅色白字、深色黑字 |
| `secondary` | 次操作（测试连接、取消） | 灰底深字 |
| `danger` | 删除、清除、覆盖 | 灰底红字，必须二次确认 |
| `icon` | 标题栏或输入行图标 | 44×44，无底无框，必须有 `aria-label` |

统一：高 44px、胶囊圆角、16px 字、无描边。禁止页面用 `className` 覆盖高度、内边距或颜色。
并排按钮用 `.settings-btn-row`（放不下自动换行），不得在 flex 行里给按钮写 `w-full`；独占一行的按钮用 `block`。

标题栏右侧只留给**单一提交动作**（保存、添加、完成）。搜索、排序、批量等浏览辅助放内容区；破坏性动作放页尾。

## 5. 背景、卡片与边框

- 页面底色只能引用 `--surface-canvas`（设置域通过 `--paper-bg` 转接），不得为任何主题写死纸色。
- 标题栏、状态栏、底栏与卡片同为 `--surface-raised`；靠 `--rule` 分隔，不用二次底色叠在画布上。
- 分组表面由 `Card` 提供：12px 圆角、无描边、无阴影、左右外边距 8px、卡片间距 12px。
- 分组内容自己加 `page-x`（8px）与 `py-3`（12px），控件不得贴边。
- 图标按钮不要手写 `p-1.5` 描边：用 `icon` 变体，否则图标到边框的距离会随字号漂移。

## 6. 禁止项

- 不写 `.paper-settings-shell button { min-height: ... }` 这类后代兜底（旧 WebView CSS 兼容测试明令禁止）。
- 不在设置样式里用 `color-mix()`（旧 WebView 会错误转换含变量的表达式）。
- 不写任意字号（`text-[13px]`）与调色板类（`rose-*` / `emerald-*` / `amber-*`）：`npm run test:design-token` 会拦。
- 不把 `font-display` 降级成另一套字体：它已经是同一无衬线字族。
- 不把设置做成底部弹窗、手风琴或就地展开面板。
- 不在 `src/` 里写 `console.*`；日志走 `lib/logger.ts`。
- 不给标题栏加第二个右侧元素，也不把解说文字挪到标题下方另起一行。
- 不写页面私有的标题栏高度、内边距、字号或字距覆盖。

## 7. 验证

```bash
npm run lint
npx tsc -b --pretty false
npm run test:settings-pages && npm run test:settings-buttons
npm run test:settings-paper && npm run test:settings-section-plain
npm run test:settings-switch-stability
npm run test:title-bar && npm run test:design-token
npm run test:webview-css-compat
npm run build
```

浏览器实测（390×844）：设置首页无需滚动；切 Tab 或进出二级页后滚动位置与标题栏、底栏几何不变（零位移）；任取二级页，按钮与行的可点区域不小于 44×44；标题栏高度、背景、字号与速闻、阅读页一致。
