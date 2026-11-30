# 发布与更新

本项目只发布**单一稳定流**：不做正式/内测更新通道，也不提供安装包类型（cloud / local）切换。应用内「检查更新」与「更新日志」只读取本仓库的 GitHub Releases，不再使用原项目的 CDN manifest。

## 仓库与地址

- 仓库：`https://github.com/wdj2613/newsnook`
- 更新检查：`https://api.github.com/repos/wdj2613/newsnook/releases/latest`
- 更新日志：`https://github.com/wdj2613/newsnook/releases/tag/v<版本>`
- 安装包：只从该 Release 的 assets 中选取一个 APK

代码中的 URL 常量集中在 `src/features/appUpdate/github.ts`。任何更新链路的改动都必须保证不回退到原项目的分发地址。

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

至少执行：

```bash
npm run test:app-update
npm run lint
npm run build
git diff --check
```

全部通过后，再由维护者决定构建 release APK、推送远端并创建 Release。
