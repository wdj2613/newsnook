# 设置界面统一规范（按钮 / 页面类型归档）

本文是设置工作区的**单一标准**：先统计现状，再定义类型与尺寸，最后给出落地规则。
新增或修改设置页时先读本文，不另起一套写法。视觉间距仍遵循 [`design-spacing.md`](./design-spacing.md) 的黄金比例刻度；
颜色与字号不在本文自定，统一走 [`design-system.md`](./design-system.md) 的语义令牌与六档字号。

## 1. 现状统计（2026-11 盘点）

| 项目 | 数量 | 说明 |
|---|---|---|
| 设置相关 TSX 文件 | 25 | `src/screens/settings/*` + `MeScreen` |
| 设置路由 | 24 | `SettingsRoute` 联合类型，全部走 `SettingsShell` |
| `<button>` 原生按钮 | 105 | 剩余为整行入口、卡片、图标按钮与历史/监控页自有设计；动作按钮已全部走统一组件 |
| `SettingsButton` 标准按钮 | 75 | 四种语义 × 两种尺寸 + `iconOnly`，几何全部走 token |
| `SettingsSection` 分组 | 47 | 统一表面：1px 描边、17px 圆角 |
| `ToggleSwitch` | 12 | 开关属于控件，不是按钮 |
| `SegmentedControl` | 6 | 分段选择，独立归档 |
| `OptionPickerDialog` | 22 | 应用内单选，禁止原生 `select` |
| `ConfirmDialog` | 24 | 应用内确认，禁止原生 `confirm` |
| `PromptDialog` | 9 | 应用内输入，禁止原生 `prompt` |

典型不一致（已修复）：
- WebDAV 同步页两个 `w-full` 按钮放进 `flex` 行 → 按钮越过分组背景边框。
- 「划词百科」从「我的」进入的是阅读浮层里的底部弹窗，不是二级页面。
- 删除确认用 `rose-*` 配色、订阅按钮用实心朱砂底白字、翻译测试按钮 `min-h-12`，与其他设置主按钮不一致。
- 分组内容缺少 `page-x` 内边距，控件贴住边框。

## 2. 页面类型（四种，不得混用）

| 类型 | 载体 | 进入方式 | 返回 |
|---|---|---|---|
| 一级 Tab | `MeScreen` 等 | 底部 Tab | — |
| 二级设置页 | `SettingsShell` + 路由 | 从「我的」点条目，`setSettingsRoute({name})` | 左上角返回 / 边缘右滑 / 系统返回键 |
| 三级设置页 | 同上 | 从二级页下钻（如 `custom-scheme` / `ai` / `changelog`） | `settingsBackRoute()` 指向父页 |
| 应用内弹窗 | `OptionPickerDialog` / `ConfirmDialog` / `PromptDialog` | 仅用于**一次性选择/确认/输入** | 取消或确认即关闭 |

硬规则：
- **设置入口一律进二级页面**，不在阅读浮层、底部抽屉或就地展开区域里做设置。
- 阅读器里的「设置」齿轮发送 `newsnook:open-wiki-settings`，由 `App.tsx` 统一转成 `{name:'wiki'}` 路由；它不再是弹层开关。
- 阅读浮层（`WikiSelectionLayer`）只承载词条、搜索与划词工具栏，不承载设置表。
- 新增设置页必须同时更新 `SettingsRoute`、`settingsBackRoute()`、`App.renderSettings()` 与本文统计表。

## 3. 按钮类型（四种语义 × 两种尺寸）

统一实现：`src/components/SettingsButton.tsx` + `src/styles/settings-paper.css` 的 `.settings-btn*`。

| 变体 | 用途 | 视觉 |
|---|---|---|
| `primary` | 每条设置流只有 1 个主操作（保存、同步、确认） | 朱砂 15% 底 / 60% 描边，朱砂字 |
| `secondary` | 次操作（测试、取消、上一步） | 分组表面底 / 1px 描边 / 次级字 |
| `danger` | 删除、清空、覆盖 | 朱砂 22% 底 / 70% 描边；**不另用 rose 配色** |
| `quiet` | 输入行内的图标按钮（显示密码等） | 无描边，hover 才显底色 |

| 尺寸 | 高度 | 左右内边距 | 字号 | 适用 |
|---|---|---|---|---|
| `md`（默认） | 44px | 18px（`--settings-btn-pad-md`） | 12.5px | 页面主/次操作 |
| `sm` | 36px，触屏设备升到 44px | 13px（`--settings-btn-pad-sm`） | 11px | 行内确认、紧凑工具条 |

统一细节：胶囊圆角 `999px`、`1px` 描边（`--settings-btn-border` = 文字色 22% 透明，浅色下也看得见）、`max-width:100%`、标签 `overflow-wrap:anywhere`、禁用态 `opacity:.4`、聚焦可见朱砂 outline。颜色全部走主题 token（`--paper-*`、`--tone-cinnabar-rgb`），明暗和各配色方案自动适配。

**几何硬规则（避免边距过大/过小）**

- 高度、左右内边距、描边宽度只能引用 `--settings-btn-*` token；页面不得再用 `px-3` / `py-1` / `!px-0` 覆盖。
- 纯图标按钮用 `iconOnly`：正方形、零横向内边距（`md` 44×44，`sm` 36×36，触屏 44×44）；必须自带 `aria-label`。
- 并排按钮用 `.settings-btn-row`：按内容收拢、间距 10px、放不下自动换行；不得写 `w-full`。
- 建议/筛选等轻量选项用 `.settings-chip`（32px 高、12px 内边距），不要临时拼 `rounded-full border px-2 py-1`。
- 文字到左右边框的距离必须相等且等于内边距：不要用固定 `min-width` 把短标签拉开（宽度由内容决定）。

不归为按钮的控件：`ToggleSwitch`（38×22 开关）、`SegmentedControl`（等分分段）、`OptionPickerDialog` 的列表项（整行列表，min-h 44+）、整行入口（`page-x w-full`，min-h 55+）。

### 按钮位置规则（标题栏只剩一个动作位）

二级页标题栏的结构唯一（见 [`design-system.md`](./design-system.md#4-标题栏全-app-只有一个结构)）：返回 + 大字标题 + 同行小字 + **右侧至多一个元素**。

- **标题栏的按钮位只留给单一提交动作**：保存、创建、完成、同步这一档。它是"离开本页前必须做的事"，放右上角用户才找得到。
- 其余动作一律进**内容分组**（自己的行、自己的按钮，走 `SettingsButton`），或收进**三点菜单**（`TitleBar` 的 `more`）。
- 搜索、切换视图、批量选择这类"浏览辅助"不是提交动作：放内容区顶部的 `toolbar`，不要和提交按钮并排塞进标题栏。
- 标题栏里出现第二个按钮即违规。"全选 + 排序 + 更多"并排是历史遗留写法，改为「一个『⋯』菜单」。
- 破坏性动作（删除、清空）不放标题栏，即使它是单一动作——它需要二次确认，属于内容分组。

`SettingsShell` 的对应 props：`action`（提交动作）与 `more`（三点菜单内容）二选一；同时给出时以 `action` 为准，`more` 不渲染。

## 4. 背景与边框

- 页面底色只能引用 `--surface-canvas`（透过 `.paper-settings-root` 的 `--paper-bg`）：设置域**不再**为任何主题方案写死纸色，否则「我的」、其它设置页与阅读历史会出现三段不同底色。
- 顶栏与底栏与页面同色，靠 `--rule` 分隔，不要用 `bg-ink/90` 这类二次底色叠在画布上。
- 分组表面统一由 `SettingsSection` 提供：外层 `margin: var(--gr-3)`，内容 `border: 1px solid var(--paper-outline)`、`border-radius: 17px`。
- 分组内容必须自己加 `page-x`（左右黄金间距）和 `py-4`（上下 21px），控件不得贴边。
- 两个及以上按钮并排时放进 `.settings-btn-row`：`flex-wrap` + 子项 `flex:0 1 auto; min-width:44px`，按内容收拢。**禁止在外层 `flex` 行里给按钮写 `w-full`**——这正是 WebDAV 越界的根因。
- 独占一行的按钮用 `block`（`display:flex; width:100%`），不要再手写 `w-full` + `flex`。
- 图标按钮不要手写 `p-1.5` 描边：用 `iconOnly`，否则图标到边框的距离会随字号漂移。

## 5. 禁止项

- 不写 `.paper-settings-shell button { min-height: ... }` 这类后代兜底（旧 WebView CSS 兼容测试明令禁止）。
- 不在设置样式里用 `color-mix()`（旧 WebView 会错误转换含变量的表达式）。
- 不写任意字号（`text-[13px]`）与调色板类（`rose-*`／`emerald-*`／`amber-*`）：`npm run test:design-token` 会拦。
- 不把 `.font-display` 在设置域强行降级成正文字体：标题族全 App 只有一个含义。
- 不新增原生 `select` / `alert` / `confirm` / `prompt`。
- 不把设置做成底部弹窗、手风琴或就地展开面板。
- 不在 `src/` 里写 `console.*`；日志走 `lib/logger.ts`。
- 不给标题栏加第二个右侧元素，也不把解说文字挪到标题下方另起一行（`.paper-settings-shell-caption` 现在就是同行小字的别名）。
- 不写页面私有的标题栏高度、内边距、字号或字距覆盖：历史和收藏页曾经把顶栏写成 `68px` + `-0.05em`，与其它页并排就是两块画布。

## 6. 本次迁移清单

- 标题栏归一：`SettingsShell` 内部改用 `src/components/TitleBar.tsx`；`caption` 从"标题下方说明"改为"与标题同行的小字"，并新增 `meta` / `count` 便捷写法。历史页与收藏页删除私有的 68px 顶栏、`-0.05em` 字距与私有 gap，走共享 `.titlebar`。
- `WebDavSyncScreen`：7 个按钮全量迁移；凭据/同步/冲突分组补 `page-x py-4`；并排按钮改 `.settings-btn-row`（越界修复）。
- `WikiSettingsScreen`（新增）：划词百科改为标准二级页，复用 `SettingsShell` / `SettingsSection` / `ToggleSwitch` / `OptionPickerDialog`；原浮层设置视图与下拉删除。
- `CategoryEditScreen`：删除确认从 rose 改 `danger` 标准按钮。
- `AppearanceScreen`：自定义配色入口从 34px 小按钮改 `secondary sm` 标准按钮。
- `AiProviderSettings`：添加提供商按钮改为标准 `secondary`。
- `TranslationScreen`：测试连接从 `min-h-12` 改为标准 `primary`。

## 7. 验证

```bash
npm run lint                       # 不得新增 error
npx tsc -b --pretty false
npm run test:wiki                  # 含 wiki-settings-ui.test.tsx
npm run test:settings-paper && npm run test:settings-back && npm run test:settings-section-plain
npm run test:settings-pages && npm run test:reading-history-ui && npm run test:favorites
npm run test:design-token
npm run test:webview-css-compat
npm run build
```

浏览器实测：390×844 视口打开「我的 → WebDAV 同步」，逐个量测按钮 `getBoundingClientRect().right` 必须 ≤ 分组内容框 `right`，且按钮高度 ≥ 44px；再打开「我的 → 划词百科」确认是带返回箭头的二级页，而非底部弹窗。
