# 色彩与字体统一规范（设计令牌体系）

本文是全 App**视觉层唯一标准**：颜色从哪来、字号有哪几档、字体怎么分工、标题栏怎么排。
新增页面或组件先读本文；间距仍遵循 [`design-spacing.md`](./design-spacing.md)，设置页结构见 [`settings-ui-standard.md`](./settings-ui-standard.md)。

2026-12 完成了一次全量治理，起因是四个真实症状：

| 症状 | 根因 |
|---|---|
| 速闻页文章区、顶栏、状态栏颜色不一致 | 顶栏被刷成 raised（`--ui-surface`），文章列表是 ink，差一档明度 |
| 「我的」状态栏与整体背景不一致 | 状态条用 `--tone-ink`，而设置域把底色写死成另一档纸色 |
| 最近阅读与其它设置页背景不一致 | 历史页用更高优先级把 `--paper-*` 抢回旧值 |
| 各页面文字字体与字号不统一 | 全 App 共 40 种 px 字号；`font-mono` 大量包中文；`font-display` 在不同页面是不同字体族 |

---

## 1. 颜色：一块画布 + 三级表面 + 三级文字 + 一个强调色

所有页面底色、卡片、分隔线、文字、强调色都只从下表的语义令牌取。令牌在 [`src/styles/theme.css`](../src/styles/theme.css) 的「语义层」声明，色值仍由各主题方案的 `--tone-*` 提供，因此换方案、切明暗、自定义配色都不用改页面。

| 层 | 令牌 | 派生自 | 唯一用途 |
|---|---|---|---|
| L0 画布 | `--surface-canvas` | `--tone-ink` | **所有页面底**：速闻、我的、全部设置页、历史/收藏、关注动态、站点、浏览器、阅读页；**状态栏恒等于它** |
| L1 浮起 | `--surface-raised` | `--tone-ink-raised` | 卡片、设置分组、列表卡、播放器面板 |
| L2 凹陷 | `--surface-sunken` | `--tone-ink-deep` | 输入框、分段槽、按下态、引用块 |
| L3 弹层 | `--surface-overlay` | `--tone-ink-raised` | 对话框、抽屉、气泡菜单 |
| 遮罩 | `--scrim` | ink 60% | 模态背景；Tailwind 写法用 `bg-canvas/<alpha>` |
| 线 | `--rule` / `--rule-strong` | paper 8% / 18% | 只有这两档 |
| 文字 | `--text-primary` / `--text-secondary` / `--text-tertiary` | `--tone-paper` / `-muted` / `-faint` | 三档，**不再叠透明度** |
| 强调 | `--accent` / `--accent-2` / `--accent-border` / `--accent-wash` / `--accent-on` | `--tone-cinnabar` | 强调色只有这四种表达 |
| 交互 | `--hover-surface` / `--pressed-surface` | paper 6% / 10% | 悬停与按下 |
| 媒体 | `--media-letterbox` | 固定 `#0c0d10` | 视频/图片信箱黑 |
| 状态 | `--status-positive` | 固定 `#4ade80` | 仅播放器「充电中」，**不是通用成功色** |

### 硬规则

1. **一屏只能有一块 L0。** 顶栏、底栏、状态栏与画布同色，靠 `--rule` 分隔；不允许「更深/更浅的顶栏」制造层次。
2. **状态栏底色由 `AppShell` 统一给出**（`--surface-canvas`），页面与 Tab 不得自选。旧的 `statusBarSurface="toolbar"` 已删除。
3. **页面不得自建色板。** 历史页、关注动态页各自维护过 `--history-*` / `--sw-*`，现在只做语义层的别名，不写色值。
4. **语义色不新增调色板。** 危险态、成功态、暂停态一律走 `--accent*` 与 `--text-*`；`rose-*`／`emerald-*`／`amber-*`／`red-*` 已全部清除。
5. **组件不写 hex。** 只有三个地方允许真实色值，且都是「数据」而非样式：品牌 SVG（`BrandLogo`、`browserBrandIcons`）、封面生成调色板（`lib/editorialCover.ts`、`EditorialCoverPlaceholder`）、主题注册表与自定义配色候选项（`lib/theme.ts`、`customScheme*`、`CustomSchemeScreen`）。
6. **带透明度的语义色必须同时提供 RGB 三元组。** 构建期会把 `bg-canvas/60` 降级成 `rgb(var(--tone-canvas-rgb) / .6)`；缺 `--tone-canvas-rgb` 这类变量时整条声明会静默失效。

---

## 2. 字体：三族 + 阅读器独立体系

| 族 | 令牌 | 允许用途 | 禁止 |
|---|---|---|---|
| 标题族 | `--font-display` | 页面标题、条目/卡片标题、日期分隔、板块大标题（字族随风格方案变化） | 控件、按钮、输入框、正文 |
| 界面 | `--font-body` | 其余全部 UI，**含所有中文标签** | — |
| 等宽 | `--font-mono` | **仅拉丁与数字**：版本号、时间戳、计数、快捷键 | **不得包中文** |
| 阅读 | `--reader-font-family` | 仅 `.reader-prose`、`.reader-title`、`.row-title` | 不外溢到标题与控件 |

- `font-display` 的**角色**全 App 唯一：只用于标题类元素。但**字族可以随风格方案变**——墨问是 Instrument Serif 衬线，群青/不二/珍珠把同一令牌换成无衬线，这是各方案的整体气质设定，属于刻意保留，不属于不一致。
- 治理前的真问题是「同一方案、同一角色，在不同页面换族」：设置域曾用 `.paper-settings-shell-scroll .font-display { font-family: var(--font-body) }` 把标题族强行降级成正文，于是设置页标题与速闻标题在**同一个方案里**都不是一套。该规则已删除，设置页标题现在与速闻、历史同族同角色。
- `font-mono` 里的中文一律改 `font-body`：JetBrains Mono 没有中文字形，中文会回退到系统无衬线，同一行出现两种字形（治理前有 117 处混合）。
- `--reader-font-family` 由用户在「阅读字体」里选择，同时作用于列表标题（`.row-title`）。这是刻意保留的能力，不属于界面字体统一的范围。

---

## 3. 字号：只有六档，全部整数 px

令牌定义在 `theme.css` 的第二个 `@theme` 块，Tailwind 会自动生成 `text-title` 等工具类。

| 工具类 | 字号 | 唯一用途 |
|---|---|---|
| `text-title` | **22px** | 页面标题：我的「设置」、二级设置页标题、历史、收藏、关注动态 |
| `text-heading` | **16px** | 内容标题：列表条目、卡片标题、日期分隔、板块标题 |
| `text-body` | **15px** | 长文案与说明（阅读正文除外） |
| `text-ui` | **14px** | 控件与条目名：设置行、按钮、筛选、输入 |
| `text-meta` | **12px** | 副标题、时间、来源、提示、计数 |
| `text-label` | **10.5px** | 微型标签：徽标、角标、分类计数 |

- **只固定字号，不固定行高与字重**：`leading-*`、`font-*` 仍由组件按场景写，否则会覆盖阅读器的精细排版。
- 页面不得再写 `text-[13px]` 这类任意值，CSS 里也不得出现这六档之外的 `font-size`；`scripts/design-token-audit.test.ts` 会拦截。
- **阅读正文是独立体系**：`--reader-font-size`（默认 15.5px，用户可缩放）与 `calc(var(--reader-font-size) * 1.3)` 这类相对值继续留在 `styles/reader/`，不并入六档。

### 迁移对照（治理前的取值 → 现在的档）

| 治理前的字号 | 归入 |
|---|---|
| 8 / 8.5 / 9 / 9.5 / 10 / 10.5 | `text-label` |
| 11 / 11.5 / 12 / 12.5 / 12.7 / 13.25 / 13.5 | `text-meta` |
| 13 / 14 / 14.5 | `text-ui` |
| 15 / 15.5 | `text-body` |
| 16 / 16.5 / 17 / 17.5 / 18 / 19 | `text-heading` |
| 19.5 / 20 / 21 / 22 / 23 / 24 / 25 / 28 / 35 / 38 | `text-title` |

---

## 4. 标题栏：全 App 只有一个结构

实现只有一份：`src/components/TitleBar.tsx` + `src/styles/editorial-system.css` 的 `.titlebar*`。
设置域的 `SettingsShell` 已经在内部改用 `TitleBar`，因此二级设置页、历史、收藏与其它页面共用同一行几何、同一套字号与同一列宽。

| 位置 | 内容 | 规格 |
|---|---|---|
| 最左 | 返回按钮（有下级才出现） | 44×44 命中区，图标 19–20px、1.6 描边 |
| 中左 | **大字标题** | `text-title` 22px、`font-display`、字重 650、字距 `-0.024em`、单行省略 |
| 紧接标题 | **同行小字**（可选） | `text-meta` 12px、`--text-tertiary`、`align-items: baseline`，**不得换到第二行** |
| 最右 | **至多一个动作元素** | 提交类按钮（保存／创建），或三点菜单「⋯」，或空。**唯一例外**是阅读页：两个状态开关（「收藏」「稍后读」）+「⋯」并排，见下 |

列宽与内边距唯一：`max-width: 800px` + 黄金比例 `page-x`（`--gr-3` / `--gr-4` / `--gr-5`）。页面不得再写自己的标题栏高度（如 `68px`）、私有 gap 或第二套字号。

字号也只有一个来源：设置页（`SettingsShell`）、收藏/历史、关注动态、阅读页的标题都用 `.titlebar-title` 这一档（`text-title` 22px、650、`-0.024em`、行高 1.3），任何页面私有选择器（例如 `.paper-settings-shell-title`、`.paper-settings-header h1`）都不得再声明字号、字重、字距或行高。`npm run test:title-bar` 会把 CSS 拆成规则逐条检查这条约束。

速闻分类轨的 tab 标签同样取 `text-title` 22px 这一档，但它作为**标签**而非页面标题，字重（500/400）与字距（`0.012em`）有意不同 —— 统一的是字号档位，不是整套排版参数。

阅读页是「最右」唯一允许并排的页面：右侧是「收藏」「稍后读」两个**状态开关**（`aria-pressed`，表达文章当前状态）加「⋯」菜单，共三个；它们不是动作按钮，不再增加第四个。工具条其余部分复用同一套 `.titlebar*` 几何与同一档字号。

### 高度：全 App 约 57px，只有一处定义

- `.titlebar` 的 `padding: 8px 0 9px` + `.titlebar-row` 的 `min-height: 40px` = **57px**，写在 `src/styles/editorial-system.css` 一处。
- 阅读页、关注动态、设置各页都**不得**再写私有的 `padding-top/padding-bottom`（阅读页原先各写 7px 会把高度压成 54px，已删除）。「我的」一级页不走 `TitleBar` 组件（列表自带网格列宽），但用的是同一组数字（`pt-2 pb-[9px]` + 行 `min-h-10`）。
- 返回按钮 `.titlebar-back-button` 与「⋯」`.titlebar-more-trigger` 的命中区**仍是 44×44**；4px 的高度差用 `margin-block: -2px` 做视觉压缩，**不得缩小触控区**。

### 速闻页：一行频道轨，没有独立的标题行

速闻（「速闻」Tab 的主信息流）是全 App 唯一的例外形态——它的顶栏**只有一行**：既没有第二行大字标题，也没有独立的信源筛选条：

| 位置 | 内容 |
|---|---|
| 行内滚动区 | 频道轨：历史 / 全部 /（收藏）/ 各分组 / 未归入任何分组的订阅源；标签取 `text-title` 22px（与标题栏同一档），未读数（0 时不渲染）作小字缀在标签后 |
| 行最右 | 固定「≡」（三条横向细线）：展开内嵌「我的频道」面板 |
| 面板内 | 「我的频道」+ 同行小字「点击进入频道」/ 编辑态「长按调整顺序」+ 搜索入口 + 「编辑 / 完成」+ 收起箭头；频道按 2 / 4 列网格平铺 |
| 之下 | 列表 / 下拉刷新进度；`.editorial-feed-header` 只用 1px `--rule` 与列表分隔 |

要点：

- 频道身份由选中的 tab 表达，**不再有第二处大字标题**，也没有「N 篇」这种第二处计数。
- 左右横滑沿这一行的**整串频道**逐个切换（分组与订阅源都在其中，隐藏项不参与），指示器与标签透明度跟手联动，两端是橡皮筋阻尼；不存在「某些频道只能点不能滑」的情况。
- 分组代表其成员信源：组内信源不再单独占位，只有未归入任何分组的源才是独立频道。
- 「≡」复用 `.titlebar-more-trigger` 的 44×44 命中区几何，但打开的是**内嵌面板**（`ChannelPanel`），不是 `.titlebar-more-menu` 那种右上角锚定二级菜单。
- 面板编辑态：非固定频道显示 `×`（隐藏）/ `＋`（已隐藏，点击恢复），长按在「分组段」「订阅源段」内部换位；历史 / 全部 / 收藏是固定频道，置灰只读。隐藏只作用于轨道显示，不改订阅归属。
- 本地离线搜索的入口在这个面板里（放大镜），不再占用轨道右侧的第二个按钮位。
- 频道轨这一行的实际高度不超过 57px（`.editorial-channel-rail` 上下各 4px + 标签行高）。

桌面（`lg+`）分类交给左侧栏，这一行改由共享标题栏承担「分组名 + 篇数 + 搜索」并保留独立的信源筛选条；单源聚焦页（无频道轨）用共享标题栏给出返回与信源名。这两处都不是「速闻页的第二行」。

### 允许

- 标题 + 一行小字（篇数、当前预设、版本号、已选数量这类**状态**）。
- 右侧一个提交动作：保存、创建、完成。
- 右侧一个三点菜单；菜单内容由调用方传入 `more`，开合、点击外部关闭、Esc 与 Android 返回键都由 `TitleBar` 处理。菜单是**右上角锚定的二级菜单**（`border-radius: 13px`、`border: 1px solid var(--rule-strong)`、`background: var(--surface-overlay)`、`box-shadow: var(--shadow-lift)`），任何页面都不得改成居中对话框或从下方升起的 sheet。
  - 宽度：标签栏/设置页这类短菜单是内容宽度（基础 `min-width: 180px`）；阅读页菜单动作多，固定 `280px`，并在窄屏收窄到 `100vw - 24px`，硬上限 `300px`。
  - 定位取舍：纵向复用 `resolveContextMenuPosition` 做上下判定（空间不足时内部滚动而不翻到标题栏上方）；横向按「右边缘与触发按钮右边缘对齐」直接计算并夹在视口内，**不做左右翻转**——这是有意为之，因为三个入口（速闻分类轨、设置页、阅读页）的三点按钮都在右上角，翻转永远用不上。

### 禁止

- 品牌行、品牌圆点、标语（「更大的世界，更好的判断」这类）。
- 独立成行的解释性副标题（旧 `.paper-settings-shell-caption` 的下行副文案；该类名现在是同行小字的别名）。
- 两个及以上并排的功能按钮（搜索 + 切换 + 更多这类）；只留一个，其余进内容分组或三点菜单。
- 页面私有的标题栏高度、间距、字号、字距覆盖。

### 字号档位

标题只用 `text-title`（22px），同行小字只用 `text-meta`（12px）。这两档之外的取值都会被 `npm run test:design-token` 拦下。

速闻的分类轨标签也属于 `text-title` 档：它与标题栏是同一屏上的主标题级文字，因此不另开一套 15px 私有字号（该覆盖已删除，字号只来自共享令牌）。

### 复用

```tsx
<TitleBar
  back={<button type="button" aria-label="返回" className="titlebar-back-button">…</button>}
  title="阅读历史"
  meta="共 12 篇"
  action={<SettingsButton variant="primary">保存</SettingsButton>}
/>
```

`SettingsShell` 的便捷写法：`caption`（旧名，现在同行）、`meta`、`count` 三者等价，`meta` 优先；`action` 与 `more` 二选一，同时给出时以 `action` 为准。

---

## 5. 校验

```bash
npm run test:design-token   # 字号越档、调色板残留、mono 包中文、第二块画布
npm run test:theme          # 主题注册表 + 状态栏唯画布
npm run test:settings-paper # 设置域必须复用语义层
npm run test:webview-css-compat
npm run build
```

`test:design-token` 是这次治理的防回潮闸门，四类断言分别对应上面四条根因。新增页面如果触发它，说明绕开了本文，应该改页面而不是改测试。

旧 WebView（Chrome 69）约束仍然有效：不使用 `color-mix()`、`:where()`、`light-dark()`；透明度只用 Tailwind 的 `/alpha` 语法，由构建期降级。
