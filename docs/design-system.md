# 色彩与字体统一规范（设计令牌体系）

本文是全 App**视觉层唯一标准**：颜色从哪来、字号有哪几档、字体怎么分工。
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

## 4. 校验

```bash
npm run test:design-token   # 字号越档、调色板残留、mono 包中文、第二块画布
npm run test:theme          # 主题注册表 + 状态栏唯画布
npm run test:settings-paper # 设置域必须复用语义层
npm run test:webview-css-compat
npm run build
```

`test:design-token` 是这次治理的防回潮闸门，四类断言分别对应上面四条根因。新增页面如果触发它，说明绕开了本文，应该改页面而不是改测试。

旧 WebView（Chrome 69）约束仍然有效：不使用 `color-mix()`、`:where()`、`light-dark()`；透明度只用 Tailwind 的 `/alpha` 语法，由构建期降级。
