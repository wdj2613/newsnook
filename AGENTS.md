# AGENTS.md — 有所闻X（NewsNook）

给 AI / 自动化助手的项目地图与工作规范。人类贡献流程见 [`CONTRIBUTING.md`](./CONTRIBUTING.md)；详细架构见 [`docs/architecture.md`](./docs/architecture.md)。

## 0. 强制规则（最高优先级，不可绕过）

本节优先于本文件其他内容；与其它小节冲突时以本节为准。用户是最终授权方。

### A. 先出计划，得到明确批准才执行

- 触发：凡会改变状态的动作——写/删/改文件、改配置、装包、启动或重启服务、docker compose up/rebuild、动防火墙或端口、`git commit`/`push`/`tag`、跑迁移、发消息、建定时任务、调用会写数据的接口。只读查询、读文件、看日志、查状态不算。**例外**：任务收尾时为本次改动做的 `commit` 由 **D** 授权，无需再单独申请；`push`/`tag`/发版仍需按本条单独批准。
- 流程：只做只读调查 → 输出计划 → 停下等批准。计划固定五段：目标 / 具体动作与顺序（含命令与文件路径）/ 影响面（哪个入口、会不会让现有链接或数据失效）/ 回滚方式 / 明确不做什么。
- 批准门槛：只有用户明确说「同意 / 可以 / 执行 / 去做」才算批准。沉默、「嗯」、「？」、提问、批评、部分肯定（如「思路对」）都不算。批准只覆盖计划列出的项目；范围、目标、风险或关键做法一变，立刻停手重新出计划。
- 反绕过（禁止）：不得「先做第一步试试」；不得把任务拆成小步，或交给子代理、cron、后台进程、延迟工具规避审批；不得推断「他肯定会同意」，也不得把上次批准当长期授权；不得先执行再补报告；不得以只读名义做实际写入。
- 违规后处理：若发现已在未获批准的情况下执行，立即停止，报告已做的动作与影响，等指示决定回滚或继续；不得继续，也不得悄悄修补。

### B. 进度必须及时同步

- 触发：任何要用工具的任务、任何后台任务、任何预计超过约 60 秒的动作。
- 节奏：连续无文字的工具调用不得超过 4 批——即至少每 5 批工具调用必须汇报一次：在查/改/等什么、得到了什么。任务开始时、遇到失败/超时/阻塞时、进入新阶段时不受 5 批限制，必须立即说明。
- 长等待：超过约 90 秒的等待一律转后台（`terminal background=true, heartbeat=60~120`），靠周期推送报进度；禁止前台命令长时间干等。
- 只报真实进度：读 log / status 文件 / 进程状态 / 文件大小，报已做·总量、速率、ETA（带时区）、有无重试。禁止用「正在进行」「马上就好」「请稍等」占位。
- 异常：失败、超时、被阻塞时立刻说明卡在哪、已尝试什么、下一步有哪几个选项；同一动作静默重试不超过 2 次；不得在等待期间转去做别的任务而不说明。

### C. 计划必须落成 todo list，并实时更新

- 计划一经批准，立刻把计划拆成 todo list（优先用 `todo` 工具；工具不可用时在回复里写 Markdown 清单并说明原因）。一条对应一项可验证的交付物，不写「研究一下」这类无法验收的条目。
- 状态只用四种：待办 / 进行中 / 已完成 / 阻塞。同一时刻只允许一个「进行中」。
- 每完成一项立即更新，禁止留到最后一次性补写；把对应验证依据（命令输出、diff、测试结果）记在该项备注里。
- 每次报进度必须带上「当前第几项 / 总几项」；范围或做法一变，重新出计划并重建 todo，不拿旧清单硬套。
- 收尾回复必须贴出完整终态清单：每项标 ✅ / ❌ 加依据，未完成项写明原因，禁止悄悄删项或合并项。

### D. 完成任务后主动提交

- 触发：本次任务的改动全部落地，且对应验证已通过（`npm run lint`、相关 `npm run test:*`、必要时 `npm run build`）。
- 动作：完成即主动 `git add` 本次任务涉及的文件并 `git commit`，不再单独申请批准；收尾回复里报告 commit hash 与标题。
- 边界：只 `commit`。`push` / `tag` / 发版仍需按 **A** 单独批准。
- 范围：只提交本任务改动；夹带无关文件、生成产物（`dist/`、`artifacts/` 等）、密钥或 `.env.*` 一律禁止。`git status` 中不属于本任务的改动原样留在工作区，不 stash、不丢弃、不顺手格式化。
- 拆分：一个任务一个提交；确属两个独立主题则拆成两个提交，同样由本条授权。多个任务并行时只提交自己的文件。
- 风格：沿用仓库 Conventional Commits 与中文描述，如 `docs(agents): 说明任务完成后主动提交`、`fix(feed): …`。
- 例外：验证未通过、仍有未决问题，或用户明确要求先不提交时，不提交，并在回复中说明原因与当前 `git status`。

### E. 发版（版本号 / tag / Release）

发版是一条固定流水线，任何一步不满足都会让 `Android Release` 工作流失败或产出错误元数据。

- 版本号唯一源是 `package.json` 的 `version`。**调试版不递增版本号**：它对齐当前最新正式版本号，另带 5 位提交（tag `vX.Y.Z-debug.<5位提交>`、`prerelease=true`、产物 `newsnook-<version>-debug-<提交>.apk`、Gradle 构建类型 `debugChannel`），详见 [`docs/release-channels.md`](./docs/release-channels.md)。调试包必须与正式版同包名、同签名、同 versionCode 才能互覆盖，禁止改成 `.debug` 包名或 debug 自签名。`v*-debug.*` tag 由 `android-debug-release.yml` 处理，`android-release.yml` 已排除并显式拒绝。
- 改版本必须三处同时一致：`package.json` 的 `version`、`package-lock.json` 顶层 `version`、`package-lock.json` 的 `packages[""].version`。工作流 `Resolve and validate release contract` 会校验三处，不一致直接失败。
- 递增规则：小版本递增第三位（`0.1.7` → `0.1.8`），大版本递增第二位（`0.2.0`）。只发单一稳定流，不造 `-beta.N`、不做预发布。
- 不要手改 `android/` 里的 `versionName` / `versionCode`：它们由 `package.json` 派生（规则见 `scripts/release-contract.mjs`）。
- 发版前必须全绿（与 `.github/workflows/android-release.yml` 的校验步骤一一对应，本地先跑一遍，别把失败留给 CI）：
  `npm run lint`、`npm run build`、`npm run test:app-update`、`npm run test:debug-channel`、`npm run test:webview-runtime-compat`、`npm run test:react-innerhtml-stability`、`npm run test:hardware-back`、`npm run test:control-text-selection`；再加上本次改动相关的 `test:*` 与 `git diff --check`。
- 顺序固定，不许调换：① 更新 `CHANGELOG.md`（见 **F**）与三处版本号 → ② 提交 `chore(release): 发布 X.Y.Z`（CHANGELOG 进同一个提交）→ ③ `git push origin main` → ④ `git tag -a vX.Y.Z -m "有所闻X X.Y.Z"` → ⑤ `git push origin vX.Y.Z` 触发发布。
- tag 必须是 **annotated tag**（`-a`），且指向 `main` 上已推送的版本提交；工作流会校验 tag 版本等于 `package.json`，且该提交属于 `main`。
- `push` / `tag` 属于 **A** 列出的动作，没有用户明确批准不得执行；**D** 只授权 `commit`。
- 发版后必须核对并报告：Release 已发布且 `draft=false`、`prerelease=false`；资产含 `newsnook-<version>-release.apk` 与 `newsnook-<version>-release.aab`；工作流全部步骤 success。产物命名契约见 `docs/release-channels.md`，改产物名要同步 `apkFileNameCandidates()` 与 `scripts/app-update.test.ts`。
- 严禁：改工作流或测试绕过版本/元数据校验、复用或移动已发布的历史 tag、把旧 tag 重指到新提交、删除已发布的 Release、在版本与 CHANGELOG 不一致的情况下硬发。

### F. CHANGELOG 默认必写

- 默认动作：**每次发版都必须更新 `CHANGELOG.md`**，不需要用户提醒，也不因为「改动小」「都是内部重构」而跳过。
- 位置与顺序：在文件顶部说明文字之后插入最新版本小节，版本号从新到旧排列。
- 每节格式：`## vX.Y.Z` 标题 + 若干条面向用户的要点（加粗小标题 + 说明），末尾一行 `**完整对比**：[v前一版...vX.Y.Z](https://github.com/wdj2613/newsnook/compare/v前一版...vX.Y.Z)`。
- 写「用户能感知到什么」：修了哪个入口的什么问题、行为变成什么样。不要抄 commit 标题，不要写文件清单与实现细节。
- 内部重构 / 测试接线 / 依赖清理也要写，但要说清影响面（例如「不改行为」），不要把内部改动写成用户功能。
- 破坏性变化（存储键、同步分区、备份格式、产物名）必须单独一条写明，并说明老数据是否需要迁移。
- 例外：纯 CI / 文档维护且无发版的提交不需要改 CHANGELOG；一旦要发版，就必须有对应小节，不得留空或事后补。补写历史小节时单独提交 `docs(changelog): …`。

## 1. 产品一句话

本地优先的 **Android / Web 新闻阅读客户端**：无账户、无需登录即可完整使用；跨设备配置同步是可选的 **WebDAV 分区同步**。主新闻/RSS 信息流不依赖平台式推荐算法。订阅源由用户配置，列表与正文由客户端直连上游，在应用内阅读。定位是**工具**，不是内容平台。

硬约束（改代码前先过一遍）：

| 约束 | 含义 |
|---|---|
| Local-first | 核心阅读不依赖任何远端服务：断网、WebDAV 故障都不能阻止订阅浏览、正文解析与离线缓存阅读 |
| 可选配置同步 | 跨设备配置经 WebDAV 按分区同步（订阅 / 分类 / 设置 / Secret）；**不得**把列表拉取、正文解析、离线缓存做成远端必经路径；不把业务逻辑下沉到服务端 |
| 站内全文 | 打开条目必须在 App 内可读；「打开原文」只能是次要兜底 |
| 本地持久化 | 偏好、收藏、稍后读、已读、预设、缓存先落本机；WebDAV 只是同步域的投影，不是运行时真相 |
| 依赖方向 | UI → hooks/features → lib → 原生/HTTP；源 URL/`kind` 只来自 `sources/registry.ts`（含自建源）。配置同步：`UI → features/webdav → 本地偏好/contracts`；阅读链路直连上游站点 |

## 2. 技术栈速览

- **UI**：React 19 + TypeScript + Tailwind CSS v4 + Vite 8
- **原生**：Capacitor 8（Android）；无 React Router / Redux / Zustand
- **解析**：fast-xml-parser、@mozilla/readability、linkedom、DOMPurify
- **Lint**：oxlint；测试多为 `scripts/*.test.ts` + `npm run test:*`

版本号唯一源：`package.json` 的 `version`（Gradle `versionName` / `versionCode` 同源）。

**本项目当前基线（精简版）**：品牌名「有所闻X」；当前发版版本见 `package.json`（0.1.x 线），采用三段式 `主.次.补丁`——小版本递增第三位（`0.1.2`），大版本递增第二位（`0.2.0`）。改版本时 `package.json` 与 `package-lock.json` 两处三值必须一致（见 **0.E**），Vite 注入 `__APP_VERSION__`、Android `versionName/versionCode` 自动派生，关于页随之同步。

**精简范围（相对上游）**：只保留手动添加 RSS 订阅源 + 用户自建分组；已移除内置源、内置分类体系、场景预设入口（预设引擎仅供信息流内部依赖）、订阅商店/发现、推荐栏、站点工作区（知乎/Linux.do）、墨水屏模式与品牌彩蛋。首页「全部」聚合所有手动源，下方默认是「速闻 / 我的」两个居中 Tab，「我的」保留全部设置页与其他原有功能（AI、翻译、同步等）。网页链接默认交给手机系统浏览器（`features/browser/browserOpen.ts` 的 `openSystemBrowser`），App 不再注册为系统浏览器；内置浏览器保留为系统浏览器不可用时的兜底，没有独立入口，不要把它接回链接默认路径。改代码前先确认不触碰这些已删除能力的残留引用。

**关注动态（保留，默认关闭）**：功能保留，但底栏入口**默认关闭**——由偏好 `showWatchTab` 控制，默认 `false`，旧偏好与旧备份缺该键时同样按 `false` 处理，不做数据迁移。关闭时底栏仍是「速闻 / 我的」两个 Tab，从「我的 → 关注动态」进入；开关在关注动态页的「提醒设置 → 检测计划」分区（「在底栏显示入口」），打开后底栏为「速闻 / 动态 / 我的」三个 Tab。关闭入口不影响本机已存的关注规则与收件箱，只是不再显示底栏入口。

**自有化方向**：本分支独立演进、不与上游合入；应用更新与仓库链接只指向本仓库，正式版与调试渠道共用一套版本号；项目与文档不放推广公众号与原仓库地址（致谢除外）；界面间距遵循 4 / 8 / 12 / 16 / 24px 固定刻度。细节见 `docs/` 下对应模块文档。

**平台优先级（当前工作重点）**：产品重心是**手机端 App 页面功能**，适配顺序一律**手机端优先、Web 其次**。做页面与交互时先按手机端（Android App 内 WebView）验收：窄屏单列优先、触控目标按 44px 胶囊与既有间距刻度（见 [`docs/design-spacing.md`](./docs/design-spacing.md)）、状态栏与底部安全区留白、手势与硬件返回键可用、竖屏可完整操作。桌面 Web 只是在同一套组件上自适应，不作为设计基准；两者冲突时以手机端为准，不为宽屏牺牲手机端体验（例如强行加侧栏、多列或缩字号）。Web 端出现布局问题的，先确认手机端不受影响再修。

## 3. 仓库地图

```text
newsnook/
├── src/                         # React 应用（主战场）
│   ├── App.tsx                  # 全局状态机、返回键、设置栈、正文预取
│   ├── main.tsx / BootstrapRoot.tsx
│   ├── components/              # 壳、列表项、阅读器控件、通用 UI
│   ├── screens/                 # Feed / Me / Channels + settings/*
│   ├── hooks/                   # useFeeds / usePreferences / usePresets …
│   ├── sources/                 # registry · categories · presets · preferences
│   ├── features/                # 领域能力（按边界分包）
│   │   ├── secureStorage/       # Keystore 安全存储与 Secret 水合（无账户/登录）
│   │   ├── webdav/              # WebDAV 分区同步 · 范围 · 冲突裁决
│   │   ├── translation/         # TranslationService + Provider 接口
│   │   ├── proxy/               # 智能分流 / 隧道 / 原生 HTTP
│   │   ├── comments/            # 跟贴 Provider + 抽屉
│   │   ├── mediaSniffer/        # 媒体候选 / HLS·DASH 清单 / DRM 状态
│   │   └── appUpdate/           # GitHub Release 检测与应用内更新
│   └── lib/                     # http · parseFeed · resolveBody · storage · sanitize …
├── android/                     # Capacitor Android 工程（入库）
├── packages/contracts/          # 共享的同步协议 / DTO（zod schema）
├── functions/                   # Cloudflare Pages Functions（生产 Web 边缘代理）
├── scripts/                     # 构建脚本 + 单元/行为测试
├── public/ · assets/            # 静态资源 / 图标源图
├── docs/                        # 架构、用户手册、构建、设计稿
│   ├── architecture.md
│   ├── user-guide.md
│   ├── android-build.md
│   ├── news-sources.md
│   ├── sync-webdav.md
│   ├── cms-catalog.md
│   └── features/
├── vite.config.ts               # 开发态 /api 代理
├── capacitor.config.ts
└── package.json
```

### 按任务找入口

| 任务 | 从这里开始 |
|---|---|
| 导航 / 返回键 / 设置栈 | `src/App.tsx` |
| CMS / 网页目录 | `features/siteCatalog/`（service · capabilities · session · profile）→ `catalogEngine/`；身份证据在 `frameworkDetect/`，规则与预算见 `docs/cms-catalog.md`；测试 `test:site-catalog` |
| 新增或修复内置源 | `src/sources/registry.ts` → `lib/parseFeed.ts` / `lib/resolveBody.ts`；探测笔记 `docs/news-sources.md` |
| 在线发现 / 网址发现 | `features/feedDiscovery/`（`onlineSearch.ts` · `siteDiscovery.ts` · `preview.ts`）· `features/rsshub/`；目录已移除，不再有内置源商店 |
| 分类 / 场景预设 | 分类体系 `sources/categories.ts`；场景预设引擎 `sources/presets.ts` · `hooks/usePresets.ts` 仍被信息流依赖，但设置入口已删除，不要恢复预设 UI |
| 列表拉取与缓存 | `hooks/useFeeds.ts` · `lib/http.ts` · `lib/storage.ts` |
| 配置备份与恢复 | `lib/backup.ts` · `components/BackupPanel.tsx`（入口在 `screens/settings/DataSyncScreen.tsx`）；本地文件备份不依赖任何远端服务 |
| 设置信息架构 | `screens/MeScreen.tsx` + `screens/settings/`：`ReadingAppearanceScreen`（阅读与外观） · `TranslationWikiScreen`（翻译与百科） · `TranslationProviderScreen` · `DataSyncScreen`（数据与同步） · `WebDavServerScreen` · `OfflineCacheScreen` · `ProxyDomainsScreen` · `AiEditorScreen`；路由见 `lib/settingsNavigation.ts`，规范见 [`docs/settings-ui-standard.md`](./docs/settings-ui-standard.md) |
| WebDAV 配置同步 | `features/webdav/`：`client.ts`（WebDAV 读写） · `scopes.ts`（同步分区与键白名单） · `syncDocument.ts`（文档合并与冲突裁决） · `useWebDavSync.ts`（接 React）；入口在 `screens/settings/WebDavSyncScreen.tsx`，说明见 [`docs/sync-webdav.md`](./docs/sync-webdav.md)，测试 `test:webdav-sync-scopes` / `test:webdav-config` |
| Secret 安全存储 | `features/secureStorage/`：`secureStore.ts`（Android Keystore 加密） · `secretStore.ts`（运行时 Secret 水合） · `secretFields.ts` · `native.ts`；**不含账户/登录**，仅作密码学存储层被 WebDAV、浏览器代理与偏好复用 |
| 阅读位置记忆 | `lib/readingPosition.ts`（`newsnook:reading-pos`；按文章记滚动位置） |
| 分享 / 阅读器溢出菜单 | `lib/shareToken.ts`（v2 token 编解码，App 与边缘 worker 共用） · `lib/shareLink.ts`（站内短链 `news.aizeek.com/a/<token>` 组装 + 深链冷启动） · `lib/articleId.ts`（收发两端共用的条目 id 规则） · `lib/shareArticle.ts` · `components/ShareArticleSheet.tsx` · `components/ReaderMoreMenu.tsx` · `functions/lib/shareCard.ts`（爬虫抓 `/a/*` 时的 Open Graph 卡片） |
| 本地离线搜索 | `lib/localSearch.ts` · `screens/settings/LocalSearchScreen.tsx`（与 `web-catalog` 的联网站内搜索无关） |
| 功能引导 | `features/productTour/`（steps 纯定义 · Service 封装 driver.js · useProductTour 接 App）；目标元素用 `data-tour` 锚定；重看入口在 `screens/settings/AboutScreen.tsx` |
| 站内正文 | `lib/resolveBody.ts` · `lib/sanitize.ts` · `lib/bodyCache.ts` · `screens/ReaderScreen.tsx` |
| 外部链接出口 / 内置浏览器兜底 | `features/browser/browserOpen.ts`（`openContentLink` · `openSystemBrowser`）→ `features/browser/BrowserLauncher.tsx`；系统浏览器注册在 `android/app/src/main/AndroidManifest.xml`（已移除通用 http/https 与 APP_BROWSER），测试 `test:browser-open-external` |
| 视频悬浮播放 | `features/floatingVideo/`（会话 / 稳定宿主 / 窗口手势） · `components/InkVideoPlayer.tsx` · `BootstrapRoot.tsx`；`test:floating-video`，原生鉴权隔离见 `PlaybackSessionTest` |
| 翻译 | `features/translation/`（稳定边界：`types.ts`；新增引擎实现 Provider 并注册） |
| 划词百科 | `features/wiki/encyclopedia.ts`（Provider / 缓存） · `baiduBaike.ts`（网页提取） · `baiduBrowser.ts` → `EncyclopediaPagePlugin`（Android 官方页面加载 / 人工验证）；`test:wiki` |
| 代理 / 网络 | `features/proxy/` · `lib/http.ts` · `vite.config.ts` · `functions/` |
| 跟贴 | `features/comments/` |
| 分享短链 / App 唤起深链 | `lib/shareToken.ts`（token 编解码） · `lib/shareLink.ts` · `lib/appDeepLink.ts` · `functions/lib/shareCard.ts`（爬虫 OG 卡片） · `wrangler.jsonc`（`run_worker_first`） |
| 主题 / 排版 | `lib/theme.ts`（明暗模式 + 5 色强调色注册表） · `sources/preferences.ts` · `styles/theme.css`（语义令牌 + `data-accent` 强调色块） · `styles/reader/`（阅读排版）；`index.css` 仅维护导入顺序。**颜色与字号只走 [`docs/design-system.md`](./docs/design-system.md)**，校验 `npm run test:design-token` |
| 应用更新 | `features/appUpdate/`（渠道语义 `types.ts` / `semver.ts` / `channel.ts` / `identity.ts`；关于页可切换更新渠道，缺省跟随安装包构建渠道，按渠道隔离选包的规则不因切换放宽；调试渠道构建 `scripts/android-debug-channel.mjs`，发布 `.github/workflows/android-debug-release.yml`） |
| 日志 / 调试输出 | `lib/logger.ts`（`log.*` 命名空间；禁止 `src/` 直接 `console.*`） |
| Android 构建 / 签名 | `docs/android-build.md` · `scripts/android-*.mjs` |
| 产品设计背景 | [`docs/architecture.md`](./docs/architecture.md) · [`docs/fork-customization.md`](./docs/fork-customization.md) |

## 4. 架构要点（AI 必读）

1. **无路由库**：Tab / 设置栈 / 阅读器全是 `App.tsx` 的 `useState` 状态机。
2. **源模型**：`SourceKind` 决定列表与正文路径；通用 `feed` 走 RSS/Atom/JSON Feed + Readability；站点定制 kind 有专用解析。
3. **列表不长期存全文**：`contentHtml` 不进列表缓存；正文走 `bodyCache`（约 3MB 预算，稍后可读 pin）。
4. **HTTP 分环境**：
   - Web dev：Vite `/api/*` 代理
   - Web prod：`functions/` 边缘代理（**无** App 内 SOCKS/HTTP 隧道）
   - Android：`CapacitorHttp` 或用户代理隧道
5. **翻译**：Reader 只依赖 `TranslationService`；新增引擎实现 `TranslationProvider` 并在工厂注册，Reader 侧零改动。
6. **持久化前缀** `newsnook:`，见 `lib/storage.ts`；小配置可镜像 Capacitor Preferences，大缓存走 localStorage。
7. **依赖方向**：UI 不直接拼上游 URL；不要在 `components/` 里硬编码源协议细节。业务模块一律先写本地偏好，再由 WebDAV 同步层异步推送，不得直接操作远端文档。
8. **可选 WebDAV 配置同步**：无账户体系；同步订阅 / 分类排序启停 / 跨设备设置 / Secret 分区 / **收藏（仅条目元数据，默认开）**；**不同步**正文、列表/正文缓存、稍后读、已读、阅读位置与历史。设备本地项不上传。细节见 [`docs/sync-webdav.md`](./docs/sync-webdav.md)。
9. **日志**：`src/` 业务代码统一走 `lib/logger.ts` 的 `log.<namespace>`；`scripts/` 测试脚本可继续 `console.log` 输出结果。

## 5. AI 工作规范

### 5.1 改动原则

- **最小必要改动**：只改完成当前任务所需的文件；不顺手重构、不批量格式化无关代码。
- **手机端优先**：新增或修改页面、交互、组件样式时，先在手机端（Android App 内窄屏竖屏）确认可用、可点、不被安全区与键盘挤压，再看 Web 宽屏；规则见 **2 · 平台优先级**。只为桌面端做的布局优化不做，除非不改变手机端表现。
- **保护调试数据**：有用户数据的设备/模拟器只用 `adb install -r` 覆盖安装；禁止对该目标运行 `connectedAndroidTest`（UTP 可能卸载目标包）、`adb uninstall` 或 `pm clear`。设备测试使用独立空白 AVD 或隔离包名；更新前先做私有数据备份。
- **融入现有结构**：复用已有模块、命名、错误处理与测试风格；优先扩展（新 Provider / 新 kind）而非改核心路径。
- **先读再改**：改解析、缓存、翻译、代理前，先读对应 `lib/` 或 `features/` 入口与相关 `scripts/*.test.*`。
- **中文给用户，英文给代码**：面向用户的文案与文档用中文；标识符、API、日志字段保持项目既有英文风格。
- **新增生产依赖**：必须说明原因；默认不引入。
- **公开契约**：本地存储键/形状、源 registry 行为、外部网络行为变更时，在说明里写清楚，并评估迁移/兼容。

### 5.2 明确不要做的事

- 普通新闻/RSS 主路径不要引入平台式「热度排序强推」或服务端推荐依赖，也不要把正文/离线缓存同步做成阅读必经路径。
- 不要引入账户或强制登录；不要让断网/WebDAV 故障阻断本地订阅浏览与站内正文。
- 不要同步正文、列表缓存、稍后读、已读、阅读位置；收藏只同步条目元数据，正文同样不同步。不要为此预埋 CRDT / Event Sourcing / Redis / MQ。
- 不要用外链浏览器替代站内正文主路径（错误态可提示打开原文，但不能变成默认阅读方式）。
- 不要把 keystore、`.env.android.local`、用户 API Key、真实代理凭证、OAuth Client Secret 写进仓库或示例；日志中永不打印明文 Secret。
- 不要为了「优雅」引入新的全局状态库或路由库，除非任务明确要求且已讨论。
- 不要删除或弱化现有 `test:*` 来让检查通过。
- 不要在公开回复中展开可利用的安全细节；安全流程见 [`SECURITY.md`](./SECURITY.md)。
- 不要在 `src/` 直接写 `console.*`；用 `log.http` / `log.sniffer` 等（仅 `lib/logger.ts` 内部可调 `console`）。

### 5.3 功能边界提示

| 场景 | 期望做法 |
|---|---|
| 新内置源 | 在 `registry.ts` 注册；必要时扩展 `SourceKind` + `parseFeed` / `resolveBody`；更新 `docs/news-sources.md`（若涉及探测结论） |
| 新翻译引擎 | 实现 `TranslationProvider`，在工厂注册；Reader 侧尽量零改动 |
| 新跟贴源 | 实现 `CommentProvider`，在 `comments/service` 注册 |
| UI 文案 | 与现有「我的 / 设置」语气一致；避免营销腔与平台化话术 |
| 应用内选择与提示 | 复用 `OptionPickerDialog` / `ConfirmDialog` 等主题组件；不新增原生 `select`、`alert`、`confirm`、`prompt` 默认对话框 |
| 分享链接 | 主链接必须是站内 `/a/<token>` 深链（`lib/shareLink.ts`），原站地址只用于「打开原文」；token 自解释，不得为此新增服务端存储或短链服务。v2 载荷只放原文地址 + 信源 id，别再往里塞中文（标题打开后由 `resolveBody` 补） |
| WebDAV 配置同步 | 改动落在 `features/webdav/` 与 `packages/contracts/`；业务先写本地偏好，再由同步层推文档；UI 不直接读写 WebDAV；同步分区变更须同步更新 `docs/sync-webdav.md` 与 `test:webdav-sync-scopes` |
| 调试日志 | 见 **5.4**；新增模块优先复用已有命名空间，必要时在 `LogNamespace` 扩展 |

### 5.4 日志（`lib/logger.ts`）

**级别**（阈值，从安静到详细）：`silent` < `error` < `warn` < `info` < `debug` < `trace`。  
设 `level: 'warn'` 时只输出 `error` 与 `warn`；`info`/`debug`/`trace` 被丢弃。

**默认**：Vite 开发态（`import.meta.env.DEV`）→ `debug`；正式 APK / Web 生产构建 → `warn`。  
正式版默认 `warn` 的原因：避免 logcat 被 HTTP/嗅探等调试信息刷屏、减少性能与隐私泄露风险，同时仍保留存储失败、翻译分块失败等可行动告警。

**命名空间**（分模块开关）：`app` · `boot` · `catalog` · `feed` · `http` · `proxy` · `reader` · `sniffer` · `storage` · `translation`。  
`namespaces` 里显式 `false` 关闭单模块；未列出则默认启用。

**运行时覆盖**（不改代码、不重打包）：

```javascript
__newsnookLog.setLevel('trace')
__newsnookLog.enable('http'); __newsnookLog.disable('sniffer')
localStorage.setItem('newsnook:log', JSON.stringify({ level: 'debug', namespaces: { http: true } }))
// Web：?log=debug&logNs=http,-sniffer
```

**代码约定**：`import { log } from '../lib/logger'` → `log.http.debug(...)`；临时调试结束后勿留 `trace`/`debug` 热路径日志。oxlint 对 `src/**` 启用 `no-console`。

## 6. 常用命令

```bash
npm install
npm run dev                 # Web 开发（含 /api 代理）
npm run lint                # oxlint
npm run build               # 字体子集 + tsc -b + vite build

# 按改动选择相关测试，例如：
npm run test:json-feed
npm run test:resolve-body
npm run test:translation
npm run test:proxy
npm run test:custom-sources
npm run test:share-article
npm run test:share-link
npm run test:logger
npm run test:share-og
npm run test:config-backup
npm run test:local-search
npm run test:product-tour
npm run test:source-watch
npm run test:haptics
npm run test:netease-docid
npm run test:article-time

# WebDAV 配置同步与 Secret 存储
npm run test:webdav-config
npm run test:webdav-sync-scopes
npm run test:secure-secret-hydration

# 发版前必跑（与 Android Release 工作流校验步骤一致）
npm run test:app-update
npm run test:webview-runtime-compat
npm run test:react-innerhtml-stability
npm run test:hardware-back
npm run test:control-text-selection
git diff --check

# 版本号规则自检（输出 versionCode，如 0.1.8 -> 108999）
node scripts/release-contract.mjs 0.1.8

npm run android:run         # 构建并安装到已连接的 Android 设备
npm run android:apk:debug-channel   # 调试渠道 APK（与正式版同包名同签名，可互覆盖）
```

发版流水线的完整顺序与禁区见 **0.E**，CHANGELOG 写法见 **0.F**。

Android SDK / 签名 / 发版细节：[`docs/android-build.md`](./docs/android-build.md)。
WebDAV 同步说明：[`docs/sync-webdav.md`](./docs/sync-webdav.md)。

## 7. 验证清单（改完再声称完成）

1. 改动是否仍满足「本地优先 / 站内全文」？核心阅读路径是否仍可不依赖任何远端服务？
2. 是否只碰了必要文件？有无把业务逻辑下沉到同步层，或让阅读路径依赖远端？
3. 解析 / 缓存 / 翻译 / 代理 / 同步类改动：是否跑过对应 `npm run test:*`？
4. 是否引入密钥、新依赖或存储格式破坏？Secret 是否只落在本机 Keystore 与 `.env.*`，没进仓库、示例或日志？
5. 用户可见文案是否为中文且语气一致？
6. 本次是否要发版？要发版就必须有 `CHANGELOG.md` 小节、三处版本号一致，并按 **0.E** 的固定顺序走。
7. 提交前 `git status` 是否只含本任务文件？没有 `dist/`、`artifacts/`、密钥被误加入？

## 8. 文档索引

| 文档 | 用途 |
|---|---|
| [`README.md`](./README.md) | 产品说明与特性 |
| [`docs/fork-customization.md`](./docs/fork-customization.md) | 本分支自有化定位、上游致谢与精简范围 |
| [`docs/design-system.md`](./docs/design-system.md) | 色彩与字体统一规范：语义色令牌、四档字号、字体分工与校验 |
| [`docs/design-spacing.md`](./docs/design-spacing.md) | 4/8/12/16/24 固定间距刻度与用法 |
| [`docs/release-channels.md`](./docs/release-channels.md) | 正式版与调试渠道的发布、产物命名与更新规范 |
| [`docs/build-environment.md`](./docs/build-environment.md) | 本地编译环境、工具链版本与构建前设置 |
| [`CONTRIBUTING.md`](./CONTRIBUTING.md) | 人类贡献与 PR 约定 |
| [`docs/architecture.md`](./docs/architecture.md) | 分层、数据流、持久化、风险 |
| [`docs/user-guide.md`](./docs/user-guide.md) | 用户操作手册 |
| [`docs/android-build.md`](./docs/android-build.md) | 构建、签名、CI |
| [`docs/news-sources.md`](./docs/news-sources.md) | 源探测与频道笔记 |
| [`docs/legal.md`](./docs/legal.md) | 法律与声明 |
| [`SECURITY.md`](./SECURITY.md) | 安全报告 |
| [`docs/sync-webdav.md`](./docs/sync-webdav.md) | WebDAV 配置同步：分区、冲突与安全 |

---

更新本文件时：保持简短可执行；细节仍以 `docs/architecture.md` 为准。架构级变更请同步更新架构文档与本地图中的入口表。
