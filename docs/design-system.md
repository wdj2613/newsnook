# 色彩、字体与组件规范（设计令牌体系）

本文是全 App **视觉层唯一标准**：颜色从哪来、字号有哪几档、字体怎么分工、标题栏和按钮怎么排。
新增页面或组件先读本文；间距见 [`design-spacing.md`](./design-spacing.md)，设置页结构与 IA 见 [`settings-ui-standard.md`](./settings-ui-standard.md)。

2026-12 的界面统一改版把「多套风格方案 + 自定义配色」收敛成一套外观：

- 画布、卡片、分隔线、文字颜色全局固定，不再随方案变化。
- 个性化只保留 **强调色**（5 色，默认绿），且不改变背景、卡片和正文文字。
- 按钮从多种长相收敛为 4 种；卡片统一 12px 圆角、无描边、无阴影。
- 字号从六档收敛为四档，字重只用 400 / 600。

---

## 1. 颜色：固定中性色 + 可选强调色 + 固定危险色

令牌定义在 [`src/styles/theme.css`](../src/styles/theme.css)。页面只引用语义层，不写 hex，不写调色板类（`rose-*` / `emerald-*` / `red-*` 等）。

| 语义令牌 | 浅色 | 深色 | 用途 |
|---|---|---|---|
| `--surface-canvas` | `#F2F1F6` | `#000000` | 页面底色（灰底） |
| `--surface-raised` | `#FFFFFF` | `#1C1C1E` | 卡片、标题栏、状态栏、底栏、弹窗 |
| `--surface-sunken` | `#F2F1F6` | `#2C2C2E` | 输入框、次按钮、分段槽 |
| `--text-primary` | `#1A1A1A` | `#F2F2F2` | 标题、行名称、输入内容、次按钮 |
| `--text-secondary` | `#6E6E73` | `#A1A1A6` | 说明、右侧值、已读标题、占位文字 |
| `--rule` | `#EFEFF2` | `#2F2F32` | 分隔线 |
| `--accent` | 随所选，默认 `#0B9E58` | 随所选，默认 `#2DBE75` | 开关开启、选中勾、图形强调 |
| `--accent-strong` | 随所选，默认 `#08804A` | 随所选，默认 `#2DBE75` | 主按钮底色、文章详情页链接 |
| `--accent-on` | `#FFFFFF` | `#000000` | 实底强调色上的文字 |
| `--accent-wash` | 强调色 10% | 强调色 10% | 选中筛选项、划词、朗读当前句 |
| `--accent-border` | 强调色 30% | 强调色 30% | 强调色描边 |
| `--danger` | `#C6281C` | `#FF6B60` | 删除、清除、覆盖、错误提示 |

其余交互令牌：`--pressed-surface`（按下态）、`--scrim`（弹窗遮罩）、`--media-letterbox`（视频/看图器信箱黑，保持深色沉浸）、`--status-positive`（仅播放器充电指示）。

### 强调色（全局唯一设置）

入口只有一个：**我的 › 阅读与外观 › 外观**。切换后设置页、阅读页与所有图形同步生效，背景和卡片不变。

| `data-accent` | 名称 | 浅色 `--accent` / `--accent-strong` | 深色 `--accent` / `--accent-strong` |
|---|---|---|---|
| `green`（默认） | 绿 | `#0B9E58` / `#08804A` | `#2DBE75` / `#2DBE75` |
| `blue` | 蓝 | `#1856F3` / `#1856F3` | `#4C8DFF` / `#4C8DFF` |
| `vermilion` | 朱红 | `#8D314D` / `#8D314D` | `#D9899C` / `#D9899C` |
| `purple` | 紫 | `#7E3BA8` / `#7E3BA8` | `#B97AE6` / `#B97AE6` |
| `orange` | 橙 | `#9D5815` / `#9D5815` | `#E7A66E` / `#E7A66E` |

浅色下 `--accent` 用于图形与开关，`--accent-strong` 用于实底与正文链接；绿色两档不同，其余四色在每一档内两值相同（需求文档只给每档一个值）。
`theme.css` 为每个 `[data-accent]` 块同时给出 `--accent-rgb` / `--accent-strong-rgb` 三元组，构建期会把 `bg-accent/20` 这类透明度语法降级成 `rgb(var(--accent-rgb) / .2)`。

### 强调色使用清单

只有以下位置可以用强调色：

| 归类 | 位置 | 用法 |
|---|---|---|
| 操作 | 主按钮 | `accent-strong` 实底 |
| 操作 | 文章详情页正文链接（其他页面的文字动作仍用主文字色 600） | `accent-strong` |
| 选中与开关 | 开关开启、单选勾、滑块、分类下划线 | `accent` |
| 选中与开关 | 底栏当前项图标、分段条选中指示条 | `accent`（文字用主文字色） |
| 选中与开关 | 筛选项选中 | `accent-wash` 底（文字用主文字色） |
| 选中与开关 | 已收藏（实心书签）、已稍后读（茶杯描边）图标 | `accent` |
| 进度与提示 | 进度条、加载圈、下拉刷新、滚动指示、播放进度 | `accent` |
| 进度与提示 | 未读点、NEW 角标、输入框聚焦框 | `accent` |
| 阅读内容 | 正文链接、引用竖线 | `accent-strong` / `accent` |
| 阅读内容 | 划词选中、朗读当前句 | `accent-wash` 底 |
| 品牌 | 标志、插画、分享图、图标 | 见需求文档 B-1 至 B-6 |

**不用强调色**：页面与卡片背景、标题栏、正文和标题文字、设置行图标、分隔线、删除与错误（走 `--danger`）。

### 硬规则

1. **一屏只有一块画布。** 页面底色是 `--surface-canvas`；卡片、标题栏、状态栏、底栏是 `--surface-raised`。标题栏与状态栏同色。
2. **卡片不描边、不加阴影。** 圆角 12px，左右外边距 8px，卡片间距 12px。
3. **状态栏底色由 `AppShell` 统一给出**（`--surface-raised`），页面与 Tab 不得自选。
4. **语义色不新增调色板。** 成功与警告不新增颜色，用图标 + 文字表达；危险态只走 `--danger`。
5. **组件不写 hex。** 只有数据性文件可以写真实色值：品牌 SVG、封面生成调色板、主题注册表（`lib/theme.ts`）。
6. **带透明度的语义色必须提供 RGB 三元组**，否则整条声明会静默失效；构建期兼容见 `vite.config.ts` 的 `colorMixToRgb`。
7. **旧 WebView（Chrome 69）约束**：源码可以使用 `color-mix()`，但构建期必须降级为 `rgb(var(--<token>-rgb) / α)`，**产物中禁止残留 color-mix**；同样避免 `:where()`、`light-dark()`；透明度也可直接用 Tailwind `/alpha` 语法。

---

## 2. 字体与字重

| 用途 | 字体 | 说明 |
|---|---|---|
| 界面全部文字（含标题） | `--font-body`：Noto Sans SC / PingFang SC / system-ui | 只有一种无衬线；`--font-display` 保留为同一字族的别名 |
| 代码块 | `--font-mono`：JetBrains Mono / ui-monospace | **只用于拉丁与数字代码**，不得包中文 |
| 阅读正文 | `--reader-font-family` | 用户在阅读设置里选择，只作用于阅读页与列表标题 |

字重只有 **400 / 600** 两档。不再使用 500、650、700 等中间值；删除衬线标题。

---

## 3. 字号：只有四档

令牌定义在 `theme.css` 的 `@theme` 块：

| 工具类 | 字号 / 行高 | 用途 |
|---|---|---|
| `text-title` | **20 / 28px** | 页面标题栏、速闻分类标签 |
| `text-heading` | **16 / 24px** | 设置行名称、文章列表标题、按钮、输入框、弹窗正文 |
| `text-ui` | **13 / 20px** | 说明、行右侧值、摘要、分组标题、分段条、筛选 |
| `text-label` | **11 / 16px** | 来源与时间、角标、底栏文字 |

- `text-body` / `text-meta` 保留为兼容别名，分别等同 `text-heading` / `text-ui`。
- 页面不得写 `text-[13px]` 这类任意值；CSS 里也不得出现四档之外的 `font-size`（阅读页的 `--reader-font-size` 相对值除外）。`scripts/design-token-audit.test.ts` 会拦截。
- 阅读页正文由用户 5 档调节（默认 16px）；文章标题、小标题、引用等按正文字号的倍数缩放，排版细节见阅读页源码与 [`docs/architecture.md`](./architecture.md)。

---

## 4. 标题栏：全 App 只有一个结构

实现只有一份：[`src/components/TitleBar.tsx`](../src/components/TitleBar.tsx) + [`src/styles/editorial-system.css`](../src/styles/editorial-system.css) 的 `.titlebar*`。设置域的 `SettingsShell` 内部也改用它。

| 位置 | 内容 | 规格 |
|---|---|---|
| 高度 | 第一行 | **48px**（不含状态栏安全区）；底部 1px `--rule` |
| 背景 | 浅色白、深色深灰 | `--surface-raised`，与状态栏一致 |
| 最左 | 返回（有下级才出现） | 44×44 命中区，图标 20px |
| 中左 | 大字标题 | `20px / 600`、左对齐、无衬线、单行省略 |
| 标题起点 | 无返回 | 距左 16px |
| 标题起点 | 有返回 | 距左 52px（44 命中区 + 4px 边距 + 4px gap） |
| 最右 | 至多 1 个元素 | 文字动作（保存、添加）或图标（搜索、更多）；阅读页例外为 3 个图标 |

**不再允许**：品牌行、标语、标题旁的「N 篇」版本号小字、标题下方另起一行的解释性副标题。
状态信息（篇数、当前值）显示在对应列表行的右侧，而不是标题栏。

「⋯」弹出的二级菜单是一条**纯文字的窄卡**：宽度上限 = 六个字（6 × 16px 文本 + 按钮与菜单左右内边距 32px = 128px），短菜单按内容收窄；行高 44px、16px 字、行内不放图标，选项文案一律 ≤ 6 字。阅读页的「⋯」复用同一条契约，文案超长时收进 `title` 提示而不是撑宽菜单。

阅读页滚动隐藏顶栏的行为保留；内置浏览器与桌面宽屏页头遵循同一规格。

速闻页保留分类轨，但分类轨与标题栏同高、白底：标签 20px，选中 600 + 主文字色 + 强调色下划线，未选 400 + 次级色；标签间距 22px，不显示未读数字，也不再画分组段与订阅源段之间的竖线。

「我的」标题栏复用同一行结构：无返回时用 44px 占位补齐返回位，标题起点与二级设置页一致；标题栏不再放搜索按钮，本地搜索入口在速闻频道面板。

---

## 5. 页面与组件

公共组件清单，页面不得再自定义圆角、高度和颜色（页面滚动仍由 `AppShell` / `SettingsShell` 各自负责；`Page` 组件保留但当前未接线，不列为必用组件）：

| 组件 | 文件 | 规格 |
|---|---|---|
| `Card` | `src/components/Card.tsx` | 12px 圆角、无描边、无阴影、白色/深灰面，左右外边距 8px、卡片间距 12px |
| `ListRow` | `src/components/ListRow.tsx` | 单行 52px、左右内边距 16px、名称 16px、图标 20px；带说明时最小 68px、说明 13px 最多 2 行 |
| `Button` | `src/components/Button.tsx` | 4 种变体，唯一 44px 胶囊 |
| `TitleBar` | `src/components/TitleBar.tsx` | 见上 |
| `SegmentedControl` | 同名组件 | 2–5 个短选项互斥选择 |
| `ToggleSwitch` | 同名组件 | 40×24，点击区域至少 44×44 |
| `OptionPickerDialog` | 同名组件 | 长列表或带说明的单选 |
| `FilterChip` | `src/components/FilterChip.tsx` | 只用于列表筛选 |
| `ConfirmDialog` / `PromptDialog` / 抽屉 | 同名组件 | 16px 圆角，按钮取消在左、确认在右 |

分隔线从名称左缘开始、右侧缩进 16px；卡片末行不画分隔线。

### 按钮：4 种，只有一个尺寸

| 变体 | 样式 | 何时用 | 限制 |
|---|---|---|---|
| `primary` | 强调色实底（浅色白字，深色黑字 `--accent-on`） | 立即同步、选择关注信源、弹窗确认 | 每屏最多 1 个 |
| `secondary` | `--surface-sunken` 底 + 主文字色 | 取消、测试连接 | 不与主按钮抢位置 |
| `danger` | `--surface-sunken` 底 + `--danger` 文字 | 删除、清除凭据、覆盖数据 | 必须二次确认 |
| `icon` | 44×44，无底无框 | 返回、更多、显示密码、播放控制 | 必须有 `aria-label` |

统一：高 44px、胶囊圆角 `999px`、16px 字、无描边。原 `SettingsButton` 已在 t6 删除；页面与组件只使用 `Button`。

---

## 6. 校验

```bash
npm run test:design-token     # 四档字号、语义色、字体分工、单一画布、禁用残留
npm run test:title-bar        # 标题栏结构与 48px/20px 唯一来源
npm run test:settings-buttons # 4 种按钮变体
npm run test:settings-pages   # 设置页外壳与统一控件
npm run test:theme            # 5 色注册表与明暗对比度 ≥ 4.5
npm run test:settings-paper   # 设置域复用语义层
npm run test:initial-css-budget
npm run lint && npm run build
```

新增页面如果触发这些门禁，说明绕开了本文，应改页面而不是改测试。

> 变更记录：`scripts/scheme-onboarding.test.ts` 随开屏「选择阅读风格」弹层（需求 G-4）一并删除；
> 旧方案 → 强调色的迁移契约由 `scripts/theme-schemes.test.ts` 接管，不再保留引导层测试。
