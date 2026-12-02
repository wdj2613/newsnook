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

## 1. 产品一句话

本地优先的 **Android / Web 新闻阅读客户端**：不登录即可完整使用；可选账户与云同步增强跨设备体验；主新闻/RSS 信息流不依赖平台式推荐算法。订阅源由用户配置，列表与正文由客户端直连上游，在应用内阅读。定位是**工具**，不是内容平台。

硬约束（改代码前先过一遍）：

| 约束 | 含义 |
|---|---|
| Local-first | 核心阅读不依赖 NewsNook Cloud：未登录、断网、云端故障都不能阻止订阅浏览、正文解析与离线缓存阅读 |
| 可选云同步 | 可有账户与配置同步（订阅 / 分类 / 跨设备设置 / Secret）；**不得**把列表拉取、正文解析、离线缓存做成云必经路径；不把业务逻辑下沉到服务端 |
| 站内全文 | 打开条目必须在 App 内可读；「打开原文」只能是次要兜底 |
| 本地持久化 | 偏好、稍后读、已读、预设、缓存先落本机；云端只是同步域的投影，不是运行时真相 |
| 双变体 | `cloud`（轻量）与 `local`（含 ML Kit / Bergamot）；包名与签名相同 |
| 依赖方向 | UI → hooks/features → lib → 原生/HTTP；源 URL/`kind` 只来自 `sources/registry.ts`（含自建源）。账户/同步：`UI → account/sync → 本地适配/contracts → cloud API`；阅读链路直连上游站点 |

## 2. 技术栈速览

- **UI**：React 19 + TypeScript + Tailwind CSS v4 + Vite 8
- **原生**：Capacitor 8（Android）；无 React Router / Redux / Zustand
- **解析**：fast-xml-parser、@mozilla/readability、linkedom、DOMPurify
- **Lint**：oxlint；测试多为 `scripts/*.test.ts` + `npm run test:*`

版本号唯一源：`package.json` 的 `version`（Gradle `versionName` / `versionCode` 同源）。

**本项目当前基线（精简版）**：品牌名「有所闻X」；版本 **0.1.1**，采用三段式 `主.次.补丁`——小版本递增第三位（`0.1.2`），大版本递增第二位（`0.2.0`）。改版本只改 `package.json`，Vite 注入 `__APP_VERSION__`、Android `versionName/versionCode` 自动派生，关于页随之同步。

**精简范围（相对上游）**：只保留手动添加 RSS 订阅源 + 用户自建分组；已移除内置源、内置分类体系、场景预设、订阅商店/发现、关注动态、推荐栏、站点工作区（知乎/Linux.do）、墨水屏模式与品牌彩蛋。首页「全部」聚合所有手动源，下方为「速闻 / 我的」两个居中 Tab，「我的」保留全部设置页与其他原有功能（浏览器、AI、翻译、同步等）。改代码前先确认不触碰这些已删除能力的残留引用。

**自有化方向**：本分支独立演进、不与上游合入；应用更新与仓库链接只指向本仓库、单一稳定流；项目与文档不放推广公众号与原仓库地址（致谢除外）；界面间距遵循黄金比例。细节见 `docs/` 下对应模块文档。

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
│   │   ├── account/             # 可选登录 / Session / 设备身份
│   │   ├── sync/                # SyncEngine · Outbox · 合并与冲突
│   │   ├── translation/         # TranslationService + Provider 接口
│   │   ├── proxy/               # 智能分流 / 隧道 / 原生 HTTP
│   │   ├── comments/            # 跟贴 Provider + 抽屉
│   │   └── appUpdate/           # GitHub Release 检测与应用内更新
│   └── lib/                     # http · parseFeed · resolveBody · storage · sanitize …
├── android/                     # Capacitor Android 工程（入库）
├── cloud/                       # 可选账户与同步 API（Fastify + PostgreSQL）
├── packages/contracts/          # 客户端与 cloud 共享的同步协议 / DTO
├── functions/                   # Cloudflare Pages Functions（生产 Web 边缘代理）
├── scripts/                     # 构建脚本 + 单元/行为测试
├── public/ · assets/            # 静态资源 / 图标源图
├── docs/                        # 架构、用户手册、构建、设计稿
│   ├── architecture.md
│   ├── user-guide.md
│   ├── local-recommend.md
│   ├── android-build.md
│   ├── news-sources.md
│   └── superpowers/{specs,plans}/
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
| 分类 / 场景预设 | `sources/categories.ts` · `presets.ts` · `hooks/usePresets.ts` |
| 列表拉取与缓存 | `hooks/useFeeds.ts` · `lib/http.ts` · `lib/storage.ts` |
| 配置备份与恢复 | `lib/backup.ts` · `components/BackupPanel.tsx`（入口在 `screens/settings/StorageScreen.tsx`）；与云同步并存，本地文件备份不依赖账号 |
| 账户（登录 / Session / SecureStore） | `features/account/`：`authClient.ts`（Better Auth HTTP + Web Cookie / Android Bearer） · `useAccount.ts` · `secureStore.ts` + `secretStore.ts`（Keystore 与 Secret 水合） · `mobileCallback.ts`（`newsnook://auth/callback`） · `screenModel.ts`（页面状态机） |
| 云同步（客户端） | `features/sync/`：`projection.ts`（本地态 → 同步实体） · `reconcile.ts`（影子对账 + Outbox） · `SyncEngine.ts`（push/pull/apply/退避） · `merge.ts` · `runtimeAdapter.ts` + `useCloudSync.ts`（接 React） · `notifier.ts`（Toast / 通知分寸） · `firstSync.ts` · `devices.ts` |
| 云同步（服务端与协议） | `cloud/`（Fastify + PostgreSQL + Better Auth；push 用 `sync_heads ... FOR UPDATE` 行锁串行化） · `packages/contracts/`（zod schema；`./protocol` 子路径供客户端免 zod 引用）；部署见 [`docs/cloud-deploy.md`](./docs/cloud-deploy.md)，规格见 [`docs/superpowers/specs/2026-08-27-account-cloud-sync-design.md`](./docs/superpowers/specs/2026-08-27-account-cloud-sync-design.md) |
| 阅读位置记忆 | `lib/readingPosition.ts`（`newsnook:reading-pos`；按文章记滚动位置） |
| 分享 / 阅读器溢出菜单 | `lib/shareToken.ts`（v2 token 编解码，App 与边缘 worker 共用） · `lib/shareLink.ts`（站内短链 `news.aizeek.com/a/<token>` 组装 + 深链冷启动） · `lib/articleId.ts`（收发两端共用的条目 id 规则） · `lib/shareArticle.ts` · `components/ShareArticleSheet.tsx` · `components/ReaderMoreMenu.tsx` · `functions/lib/shareCard.ts`（爬虫抓 `/a/*` 时的 Open Graph 卡片） |
| 本地离线搜索 | `lib/localSearch.ts` · `screens/settings/LocalSearchScreen.tsx`（与 `web-catalog` 的联网站内搜索无关） |
| 本地推荐（动态分类） | 原理与效果见 [`docs/local-recommend.md`](./docs/local-recommend.md)；代码：`lib/recommend.ts`（排序 + 阅读阈值） · `lib/articleId.ts`（信源归属） · `sources/categories.ts`（`RECOMMEND_CATEGORY` · 保留名） · `sources/preferences/categoryPrefs.ts`（候选池 / 轨道拼装）；接线在 `App.tsx` |
| 功能引导 | `features/productTour/`（steps 纯定义 · Service 封装 driver.js · useProductTour 接 App）；目标元素用 `data-tour` 锚定；重看入口在 `screens/settings/AboutScreen.tsx` |
| 站内正文 | `lib/resolveBody.ts` · `lib/sanitize.ts` · `lib/bodyCache.ts` · `screens/ReaderScreen.tsx` |
| 视频悬浮播放 | `features/floatingVideo/`（会话 / 稳定宿主 / 窗口手势） · `components/InkVideoPlayer.tsx` · `BootstrapRoot.tsx`；`test:floating-video`，原生鉴权隔离见 `PlaybackSessionTest` |
| 翻译 | `features/translation/`（稳定边界：`types.ts`；新增引擎实现 Provider 并注册） |
| 划词百科 | `features/wiki/encyclopedia.ts`（Provider / 缓存） · `baiduBaike.ts`（网页提取） · `baiduBrowser.ts` → `EncyclopediaPagePlugin`（Android 官方页面加载 / 人工验证）；`test:wiki` |
| 代理 / 网络 | `features/proxy/` · `lib/http.ts` · `vite.config.ts` · `functions/` |
| 跟贴 | `features/comments/` |
| 分享短链 / App 唤起深链 | `lib/shareToken.ts`（token 编解码） · `lib/shareLink.ts` · `lib/appDeepLink.ts` · `functions/lib/shareCard.ts`（爬虫 OG 卡片） · `wrangler.jsonc`（`run_worker_first`） |
| 主题 / 排版 | `lib/theme.ts`（明暗 + 风格方案注册表） · `lib/customScheme.ts`（自定义配色推导） · `sources/preferences.ts` · `styles/theme.css`（`data-scheme` 方案块） · `styles/reader/`（阅读排版）；`index.css` 仅维护导入顺序 |
| 应用更新 | `features/appUpdate/` |
| 日志 / 调试输出 | `lib/logger.ts`（`log.*` 命名空间；禁止 `src/` 直接 `console.*`） |
| Android 构建 / 签名 | `docs/android-build.md` · `scripts/android-*.mjs` |
| 产品设计背景 | `docs/superpowers/specs/` |

## 4. 架构要点（AI 必读）

1. **无路由库**：Tab / 设置栈 / 阅读器全是 `App.tsx` 的 `useState` 状态机。
2. **源模型**：`SourceKind` 决定列表与正文路径；通用 `feed` 走 RSS/Atom/JSON Feed + Readability；站点定制 kind 有专用解析。
3. **列表不长期存全文**：`contentHtml` 不进列表缓存；正文走 `bodyCache`（约 3MB 预算，稍后可读 pin）。
4. **HTTP 分环境**：
   - Web dev：Vite `/api/*` 代理
   - Web prod：`functions/` 边缘代理（**无** App 内 SOCKS/HTTP 隧道）
   - Android：`CapacitorHttp` 或用户代理隧道
5. **翻译**：Reader 只依赖 `TranslationService`；`cloud` 变体对 ML Kit/Bergamot 给空实现，勿把 JNI 逻辑编进轻量包。
6. **持久化前缀** `newsnook:`，见 `lib/storage.ts`；小配置可镜像 Capacitor Preferences，大缓存走 localStorage。
7. **依赖方向**：UI 不直接拼上游 URL；不要在 `components/` 里硬编码源协议细节。现有业务模块不得直接调云 API——先写本地，再由 Sync Engine 经 Outbox 异步上传。
8. **可选账户与云同步**：登录可选；V1 同步订阅 / 分类排序启停 / 跨设备设置 / Secret；**不同步**正文、列表/正文缓存、稍后读、已读、阅读位置与历史。设备本地项不上传。细节见架构文档与同步规格。
9. **日志**：`src/` 业务代码统一走 `lib/logger.ts` 的 `log.<namespace>`；`scripts/` 测试脚本可继续 `console.log` 输出结果。

## 5. AI 工作规范

### 5.1 改动原则

- **最小必要改动**：只改完成当前任务所需的文件；不顺手重构、不批量格式化无关代码。
- **保护调试数据**：有用户数据的设备/模拟器只用 `adb install -r` 覆盖安装；禁止对该目标运行 `connectedAndroidTest`（UTP 可能卸载目标包）、`adb uninstall` 或 `pm clear`。设备测试使用独立空白 AVD 或隔离包名；更新前先做私有数据备份。
- **融入现有结构**：复用已有模块、命名、错误处理与测试风格；优先扩展（新 Provider / 新 kind）而非改核心路径。
- **先读再改**：改解析、缓存、翻译、代理前，先读对应 `lib/` 或 `features/` 入口与相关 `scripts/*.test.*`。
- **中文给用户，英文给代码**：面向用户的文案与文档用中文；标识符、API、日志字段保持项目既有英文风格。
- **新增生产依赖**：必须说明原因；默认不引入。
- **公开契约**：本地存储键/形状、源 registry 行为、外部网络行为变更时，在说明里写清楚，并评估迁移/兼容。

### 5.2 明确不要做的事

- 普通新闻/RSS 主路径不要引入平台式「热度排序强推」或服务端推荐依赖，也不要把正文/离线缓存上云做成阅读必经路径。
- 不要强制登录；不要让未登录/断网/云故障阻断本地订阅浏览与站内正文。
- 不要在 V1 同步正文、列表缓存、稍后读、已读、阅读位置；不要为此预埋 CRDT / Event Sourcing / Redis / MQ。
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
| 账户 / 云同步 | 改动落在 `features/account`、`features/sync`、`cloud/`、`packages/contracts/`；业务写本地再进 Outbox；UI 不直接调云 API；协议变更走共享 contracts |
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
npm run test:recommend
npm run test:product-tour

# 账户与云同步（客户端）
npm run test:sync-projection
npm run test:sync-engine
npm run test:account-auth
npm run test:secure-secret-hydration
npm run test:cloud-sync-runtime
npm run test:account-sync-ui
npm run test:sync-notifier

# 账户与云同步（协议与服务端；cloud 需要 TEST_DATABASE_URL 指向真实 PostgreSQL）
npm run test:cloud-contracts
npm run test:cloud            # 或 test:cloud-{health,auth,secrets,sync}
npm run cloud:migrate         # 显式迁移，API 启动不自动跑
# Docker：cd cloud && ./deploy db migrate
npm run cloud:build

npm run android:run         # 轻量 cloud
npm run android:run:local   # 完整 local（Bergamot 需先 bergamot:init）
npm run bergamot:init
```

Android SDK / 签名 / 发版细节：[`docs/android-build.md`](./docs/android-build.md)。
Cloud 单机部署：[`docs/cloud-deploy.md`](./docs/cloud-deploy.md)（`cloud/deploy` CLI）。

## 7. 验证清单（改完再声称完成）

1. 改动是否仍满足「本地优先 / 站内全文」？核心阅读路径是否仍可不依赖 NewsNook Cloud？
2. 是否只碰了必要文件？有无误改 `cloud`/`local` 变体边界，或把业务逻辑下沉到同步服务？
3. 解析 / 缓存 / 翻译 / 代理 / 同步类改动：是否跑过对应 `npm run test:*`？
4. 是否引入密钥、新依赖或存储格式破坏？Secret 是否避免明文日志与入库示例？
5. 用户可见文案是否为中文且语气一致？

## 8. 文档索引

| 文档 | 用途 |
|---|---|
| [`README.md`](./README.md) | 产品说明与特性 |
| [`docs/fork-customization.md`](./docs/fork-customization.md) | 本分支自有化定位、上游致谢与精简范围 |
| [`docs/design-spacing.md`](./docs/design-spacing.md) | 黄金比例间距体系与用法 |
| [`docs/release-channels.md`](./docs/release-channels.md) | 单一稳定流的发布与更新规范 |
| [`docs/build-environment.md`](./docs/build-environment.md) | 本地编译环境、工具链版本与构建前设置 |
| [`CONTRIBUTING.md`](./CONTRIBUTING.md) | 人类贡献与 PR 约定 |
| [`docs/architecture.md`](./docs/architecture.md) | 分层、数据流、持久化、风险 |
| [`docs/user-guide.md`](./docs/user-guide.md) | 用户操作手册 |
| [`docs/local-recommend.md`](./docs/local-recommend.md) | 本地推荐：原理、权重与效果（与代码同步） |
| [`docs/android-build.md`](./docs/android-build.md) | 构建、签名、CI |
| [`docs/cloud-deploy.md`](./docs/cloud-deploy.md) | NewsNook Cloud 部署、迁移、备份与冒烟 |
| [`docs/news-sources.md`](./docs/news-sources.md) | 源探测与频道笔记 |
| [`docs/legal.md`](./docs/legal.md) | 法律与声明 |
| [`SECURITY.md`](./SECURITY.md) | 安全报告 |
| [`docs/superpowers/specs/`](./docs/superpowers/specs/) | 历史设计规格 |
| [`docs/superpowers/specs/2026-08-27-account-cloud-sync-design.md`](./docs/superpowers/specs/2026-08-27-account-cloud-sync-design.md) | 可选账户与云同步设计 |
| [`docs/superpowers/plans/`](./docs/superpowers/plans/) | 历史实现计划 |
| [`docs/superpowers/plans/2026-08-27-account-cloud-sync.md`](./docs/superpowers/plans/2026-08-27-account-cloud-sync.md) | 账户与云同步实现计划 |

---

更新本文件时：保持简短可执行；细节仍以 `docs/architecture.md` 为准。架构级变更请同步更新架构文档与本地图中的入口表。
