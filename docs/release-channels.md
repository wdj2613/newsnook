# 发布与更新

本项目只发布**单一稳定流**：不做正式/内测更新通道，也不区分安装包变体。应用内「检查更新」与「更新日志」只读取本仓库的 GitHub Releases，不再使用原项目的 CDN manifest。

## 仓库与地址

- 仓库：`https://github.com/wdj2613/newsnook`
- 更新检查：`https://api.github.com/repos/wdj2613/newsnook/releases/latest`
- 更新日志：`https://github.com/wdj2613/newsnook/releases/tag/v<版本>`
- 安装包：只从该 Release 的 assets 中选取一个 APK

代码中的 URL 常量集中在 `src/features/appUpdate/github.ts`。任何更新链路的改动都必须保证不回退到原项目的分发地址。

## 安装包命名契约

Release 上的 APK 产物名固定为：

```text
newsnook-<version>-release.apk
```

不带变体段，也不带 ABI 段（`scripts/android-build.mjs` 生成，Release 工作流原样上传）。

客户端选包按 `apkFileNameCandidates()` 的顺序匹配：

1. `newsnook-<version>-release.apk` — 当前契约
2. `newsnook-<version>-<flavor>-release.apk` — 兼容 ≤0.1.1 的旧变体名
3. 指定 ABI 时先试 `newsnook-<version>-<abi>-release.apk` 再回退通用包

精确名全部落空时还有一层兜底：挑「本版本号 + `.apk` 结尾」的 asset。兜底会排除 `.aab`（不能直接安装）、预发布标记不匹配的包、其他变体的包，以及标注了其他 ABI 的包。

> 改动构建产物名时必须同步更新 `apkFileNameCandidates()` 与 `scripts/app-update.test.ts`。0.1.2 曾把产物名里的 `-cloud-` 去掉却没同步客户端，导致此后所有版本的「检查更新」都提示「未找到适合当前设备的更新文件」——这类漂移不会在构建期暴露，只能靠上面的回归用例拦住。

## 版本与 Tag

版本号唯一源是 `package.json` 的 `version`，采用三段式 `X.Y.Z`（无 `-beta.N`）。发布时在 `main` 创建同名 tag `vX.Y.Z`，并触发 Release 工作流构建 Android APK。

工作流发布前会校验：

- tag 版本必须与 `package.json`、`package-lock.json` 顶层一致。
- `versionName` 与按规则计算的 `versionCode` 必须一致，防止元数据漂移。
- 只发布普通 GitHub Release，不设置 Pre-release。

## Android versionCode

版本名和 Android versionCode 使用固定规则：

```text
core = major * 10000 + minor * 100 + patch
stable = core * 1000 + 999
```

例如：

```text
0.1.0 ->  100999
0.1.1 ->  101999
```

小版本递增第三位（`0.1.2`），大版本递增第二位（`0.2.0`）。规则须与 `src/features/appUpdate/semver.ts` 保持一致。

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

```text
写 CHANGELOG + 三处版本号 → commit(chore(release): 发布 X.Y.Z)
→ git push origin main → git tag -a vX.Y.Z → git push origin vX.Y.Z
```

tag 必须是 annotated tag，指向 `main` 上已推送的版本提交；工作流会复校版本一致性与分支归属。
