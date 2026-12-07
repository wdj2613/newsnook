# 发布与更新

本项目发布**两条渠道**：**正式版**（stable）与**调试版**（debug）。两者共用同一个版本号、同一个包名、同一个签名，因此可以**相互覆盖安装**；应用内「检查更新」与「更新日志」只读取本仓库的 GitHub Releases，不使用原项目的 CDN manifest。

| 渠道 | 版本号 | Tag | GitHub Release | 产物 |
|---|---|---|---|---|
| 正式版 | `X.Y.Z` | `vX.Y.Z` | 普通发布（`prerelease=false`） | `newsnook-<version>-release.apk` / `.aab` |
| 调试版 | `X.Y.Z-debug.<5位提交>` | `vX.Y.Z-debug.<5位提交>` | 预发布（`prerelease=true`） | `newsnook-<version>-debug-<5位提交>.apk` |

调试版**不递增版本号**：它始终对齐**当前最新的正式版本号**（`package.json` 的 `version`），另带 5 位提交 hash 用于区分同版本号下的不同构建。正式版本号只在发布正式版时递增。

## 仓库与地址

- 仓库：`https://github.com/wdj2613/newsnook`
- 正式版更新检查：`https://api.github.com/repos/wdj2613/newsnook/releases/latest`
- 调试版更新检查：`https://api.github.com/repos/wdj2613/newsnook/releases?per_page=100`（取最新一条 `v*-debug.*` 预发布）
- 更新日志：`https://github.com/wdj2613/newsnook/releases/tag/v<core 版本>`（两个渠道共用同一份说明）
- 安装包：只从对应 Release 的 assets 中选取一个 APK

代码中的 URL 常量集中在 `src/features/appUpdate/github.ts`。任何更新链路的改动都必须保证不回退到原项目的分发地址。

## 安装包命名契约

正式版 Release 上的 APK 产物名固定为：

```text
newsnook-<version>-release.apk
```

调试版 Release 上的 APK 产物名固定为：

```text
newsnook-<version>-debug-<5位提交>.apk
```

两者都不带变体段与 ABI 段（`scripts/android-build.mjs` 生成，Release 工作流原样上传）。

客户端选包时按渠道分开匹配：正式版只认 `-release.apk`，调试版只认 `-debug-<提交>.apk`，并各自有宽松匹配兜底。**正式版绝不会接受调试包，调试版也不会接受正式包**；同版本号但提交不一致的调试包同样不会被选中。

客户端选包按 `apkFileNameCandidates()` 的顺序匹配：

1. `newsnook-<version>-release.apk` — 当前契约
2. `newsnook-<version>-<flavor>-release.apk` — 兼容 ≤0.1.1 的旧变体名
3. 指定 ABI 时先试 `newsnook-<version>-<abi>-release.apk` 再回退通用包

精确名全部落空时还有一层兜底：挑「本版本号 + `.apk` 结尾」的 asset。兜底会排除 `.aab`（不能直接安装）、预发布标记不匹配的包、其他变体的包，以及标注了其他 ABI 的包。

> 改动构建产物名时必须同步更新 `apkFileNameCandidates()` 与 `scripts/app-update.test.ts`。0.1.2 曾把产物名里的 `-cloud-` 去掉却没同步客户端，导致此后所有版本的「检查更新」都提示「未找到适合当前设备的更新文件」——这类漂移不会在构建期暴露，只能靠上面的回归用例拦住。

## 版本与 Tag

版本号唯一源是 `package.json` 的 `version`，采用三段式 `X.Y.Z`（正式版不携带任何预发布后缀）。发布时在 `main` 创建同名 tag `vX.Y.Z`，并触发 `Android Release` 工作流构建 Android APK。

调试版不改 `package.json`，直接以 `v<当前正式版本>-debug.<5位提交>` 建 tag，触发 `Android Debug Channel` 工作流。`Android Release` 的 `on.push.tags` 已排除 `v*-debug.*`，且校验步骤会显式拒绝调试 tag，避免误发成正式版。

工作流发布前会校验：

- tag 版本必须与 `package.json`、`package-lock.json` 顶层一致。
- `versionName` 与按规则计算的 `versionCode` 必须一致，防止元数据漂移。
- 只发布普通 GitHub Release，不设置 Pre-release。
- tag 名不允许是 `v*-debug.*`（调试渠道由单独工作流负责）。

调试发布工作流（`Android Debug Channel`）额外校验：

- tag 形如 `vX.Y.Z-debug.<5 位十六进制>`，且 `X.Y.Z` **等于当前最新正式 tag**（`package.json` 也必须是这个版本，否则先发正式版）。
- tag 指向的提交的短 hash 与 tag 里的 5 位一致。
- tag 提交属于 `main`。
- 构建出的 APK 包名是 `com.yousuo.newsnook`（**不带** `.debug`）、`versionName` 等于 core 版本、`versionCode` 与同版本正式版相同。
- APK 签名证书的 SHA-256 与 `YOUWEN_KEYSTORE_*` 里的正式证书一致，否则直接失败（签名不同就无法覆盖正式版）。
- Release 为预发布（`prerelease=true`），不进入正式版的「检查更新」。

## Android versionCode

版本名和 Android versionCode 使用固定规则：

```text
core = major * 10000 + minor * 100 + patch
stable = core * 1000 + 999
debug  = core * 1000 + 999   # 与同版本正式版相同，才能相互覆盖安装
```

例如：

```text
0.1.0 ->  100999
0.1.1 ->  101999
```

小版本递增第三位（`0.1.2`），大版本递增第二位（`0.2.0`）。规则须与 `src/features/appUpdate/semver.ts`、`scripts/release-contract.mjs`、`android/app/build.gradle` 保持一致，校验用 `npm run test:app-update` 与 `npm run test:debug-channel`。

## 调试渠道构建

本地生成可覆盖正式版的调试渠道包：

```bash
npm run android:apk:debug-channel   # 产物 artifacts/android/newsnook-<version>-debug-<5位提交>.apk
```

该命令设置 `NEWSNOOK_CHANNEL=debug`（前端据此在关于页显示调试标识与提交 hash），用 `assembleDebugChannel` 构建，并校验包名、`versionName`、`versionCode` 与签名证书。缺少正式签名材料时直接失败，**不会**退回 debug 自签名。

> 本地日常开发用的 `npm run android:apk:debug` / `npm run android:run` 仍是独立包名 `com.yousuo.newsnook.debug` 的调试版，可以与正式版并存、**不能**互相覆盖。只有 `debug-channel` 产物参与覆盖安装与调试渠道检查。

## 发布前检查

至少执行（与 `.github/workflows/android-release.yml` 的校验步骤一致）：

```bash
npm run lint
npm run build
npm run test:app-update
npm run test:webview-runtime-compat
npm run test:react-innerhtml-stability
npm run test:hardware-back
npm run test:control-text-selection
git diff --check
```

另外必须满足：

- `package.json` 与 `package-lock.json`（顶层与 `packages[""].version`）三处版本一致。
- `CHANGELOG.md` 已写好本次版本小节（含对比链接），并与版本提交一起入库。

全部通过后，再由维护者决定构建 release APK、推送远端并创建 Release。

## CHANGELOG

每次发版默认都要写 `CHANGELOG.md`，不因改动小或属内部重构而省略。

- 新版本小节插在文件顶部说明之后，版本从新到旧排列。
- 写法面向用户：说明修了哪个入口的什么问题、行为变成什么样，不抄 commit 标题、不列文件清单。
- 内部重构 / 测试接线也要写，并注明「不改行为」之类的边界。
- 破坏性变化（存储键、同步分区、备份格式、安装包命名）单独一条，写明老数据是否需要迁移。
- 每节末尾附 `**完整对比**` 链接：`https://github.com/wdj2613/newsnook/compare/v<上一版>...v<本版>`。

## 发布顺序

正式版：

```text
写 CHANGELOG + 三处版本号 → commit(chore(release): 发布 X.Y.Z)
→ git push origin main → git tag -a vX.Y.Z → git push origin vX.Y.Z
```

调试版（**不**改版本号、**不**改 CHANGELOG）：

```text
当前 main 上准备发调试包 → git tag -a vX.Y.Z-debug.<5位提交> → git push origin v<同上>
```

两条 tag 都必须是 annotated tag，指向 `main` 上已推送的提交；工作流会复校版本一致性与分支归属。

## 应用内更新渠道

**订阅渠道可在「我的 → 关于 → 更新渠道」切换**（正式版 / 调试版），缺省跟随安装包构建渠道：正式包默认只查正式 Release，`NEWSNOOK_CHANNEL=debug` 构建的调试包默认只查调试渠道，不会因为旧偏好残留而串渠道。偏好字段仍是 `appUpdate.track`，只存本机、不参与 WebDAV 同步。

- 切换渠道只改变「检查并安装哪条发布线」，不改变当前已安装的包；切换后会立即按新渠道检查一次，同版本换渠道时弹窗显示「切换到调试版 / 正式版」，安装完成才真正换包。
- 按渠道隔离的选包规则不因切换而放宽：正式版仍绝不接受调试包，调试版也绝不接受正式包；同版本号但提交不一致的调试包同样不会被选中。
- 关于页同时标明「本机安装包」渠道，避免把订阅渠道误读成当前装的是哪个包。
- 同为调试版但提交不同时提示更新；同渠道同提交不提示。
- 两个渠道同包名、同签名、同 `versionCode`，安装后**保留原用户数据**（订阅、收藏、缓存不丢）；也可以直接安装另一渠道的包来换渠道。
- 调试包的 debug 信息经 GitHub 预发布分发；调试包内的「检查更新」默认只取调试渠道。
