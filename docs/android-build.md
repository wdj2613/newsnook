# News Nook Web / Android 构建指南

有所闻X（News Nook）使用 React + Vite 构建 Web 应用，并通过 Capacitor 8 打包为单一版本的原生 Android 应用（包名 `com.yousuo.newsnook`）。

产品说明见根目录 [`README.md`](../README.md)；本机实测编译环境见 [`build-environment.md`](./build-environment.md)；发布规范见 [`release-channels.md`](./release-channels.md)。

## 保护已有调试数据

有用户数据的设备或模拟器只用 `adb install -r` 覆盖安装，不执行 `adb uninstall` 或 `pm clear`。运行 `connectedAndroidTest` 前必须改用独立空白 AVD 或隔离包名：Gradle 的 UTP 安装器可能设置 `uninstall_after_test: true`，从而在测试结束时删除目标 App 及其本地数据。不要在日常使用的调试 App 上直接运行此任务。

更新前将应用私有目录备份到电脑的私有目录，勿放入仓库。覆盖安装后核对 `firstInstallTime` 与本地偏好/订阅是否保留；包名和签名不一致时停止处理，不能以卸载重装来消除安装错误。

## 环境要求

本机实测版本、路径与构建前环境变量设置见 [`build-environment.md`](./build-environment.md)；换机器时按此复现。

通用要求：

- Node.js 22 或更高版本
- Android SDK（API 36、Build Tools 36）
- JDK 21（Android Studio 内置 JBR 也可以）

构建脚本会依次读取系统环境变量和常见安装目录：`ANDROID_HOME` / `ANDROID_SDK_ROOT`、`JAVA_HOME`，以及 Windows 的 Android Studio / SDK 与 `%LOCALAPPDATA%\NewsNook\toolchains` 本地工具链目录。

## 初始化

```bash
npm install
npm run android:keystore:init
```

`android:keystore:init` 只允许执行一次，会在本机生成：

- `.android-signing/youwen-release.jks`
- `.env.android.local`

二者均已被 Git 忽略。请立即将这两个文件一起备份到安全的密钥托管系统。应用发布后，后续版本必须继续使用同一个签名密钥；丢失密钥可能导致无法更新已发布应用。

CI 环境不应运行初始化脚本，应从密钥系统注入以下变量，并将 keystore 恢复到构建机：

```text
YOUWEN_KEYSTORE_FILE
YOUWEN_KEYSTORE_PASSWORD
YOUWEN_KEY_ALIAS
YOUWEN_KEY_PASSWORD
```

仓库根目录 `.env.local` 供本机 Web / Android 共用（Vite 在 `dev` 与 `build` 都会加载，`*.local` 已 gitignore）。改完需重启 `npm run dev`。

## 构建 Android

本项目只有一个版本，无 product flavor、无 ABI 拆分、无离线翻译引擎。

签名的 Release APK：

```bash
npm run android:apk
```

签名的 Release AAB（用于 Google Play 上架）：

```bash
npm run android:aab
```

两个命令都会自动完成 Web 生产构建、Capacitor 同步、Gradle Release 构建、R8 压缩、资源裁剪和签名校验，并检查包名与 16KB 页对齐。

最终产物：

```text
artifacts/android/newsnook-<version>-release.apk
artifacts/android/newsnook-<version>-release.aab
```

版本号只改一处：`package.json` 的 `version`，同时让 `package-lock.json` 根版本保持一致。发布 tag 与包内 `versionName` 必须等于该版本字符串。

## 启动闪屏

```bash
npm run assets
```

只更新 Android 各密度的 `splash.png`（含 night），**不会**改动 Adaptive Icon。
源图优先 `assets/splash.png` / `assets/splash-dark.png`；没有则用 `public/logo-light.svg` 合成。
启动图标维护于 `android/app/src/main/res/`（Adaptive Icon：`drawable-nodpi` 层 + `mipmap-anydpi-v26/v33`）。

母版在 `assets/android-icon/`：

- 前景/单色按 **48dp** 居中落在 108dp 画布上（logo ≥48dp 且 ≤66dp）。不要画满 66dp 安全区边缘——`AdaptiveIconDrawable` 实际把图层中心 **72dp** 映射到启动器可视区。
- Legacy mipmap：`node scripts/generate-legacy-launcher-icons.mjs`
- Web path SVG（`mark-path.txt`）：`node scripts/generate-web-brand-icons.mjs`

## 开发和调试

同步 Web 资源与原生工程：

```bash
npm run android:sync
```

连接设备或启动模拟器后运行 Debug 版本：

```bash
npm run android:run
```

本地日常调试用的 Debug 变体使用独立包名 `com.yousuo.newsnook.debug`，可与正式版 `com.yousuo.newsnook` 同时安装，本地设置与缓存各自独立。它不能通过应用内更新安装正式发布的 APK（包名与签名不匹配）。

需要与正式版**相互覆盖安装**的调试包走「调试渠道」变体（见下）。

涉及 WebView 真实布局的 CSS 回归需要先在调试版打开对应页面。运行 `adb shell cat /proc/net/unix` 查找当前应用的 `webview_devtools_remote_<pid>`，用 `adb forward tcp:9223 localabstract:webview_devtools_remote_<pid>` 转发，再执行对应布局测试。自定义调试地址可通过 `NEWSNOOK_WEBVIEW_CDP_URL` 指定。

只打包、不安装 Debug APK：

```bash
npm run android:apk:debug
```

该命令自动构建 Web、同步 Capacitor、构建 Debug APK 并校验包名、签名和 16KB 对齐；不要求正式签名材料，不连接或安装到设备。产物归档为 `artifacts/android/newsnook-<version>-debug.apk`。

## 调试渠道 APK（可覆盖正式版）

```bash
npm run android:apk:debug-channel
```

- 构建类型是 Gradle 的 `debugChannel`：**可调试但用正式签名**，包名仍是 `com.yousuo.newsnook`，`versionCode` 与同版本正式版相同（`core*1000+999`），因此两个渠道可以双向覆盖安装。
- 前端以 `NEWSNOOK_CHANNEL=debug` 打包，「设置 → 关于」会显示 `v<版本>+<5 位提交>` 并标注「调试版」，更新渠道默认即为调试版；用户仍可在「关于 → 更新渠道」手动切回正式版。
- 产物名 `artifacts/android/newsnook-<version>-debug-<5位提交>.apk`；提交 hash 取 `NEWSNOOK_COMMIT`，未设置时用 `git rev-parse --short=5 HEAD`。
- 缺正式签名材料时构建直接失败，不会退回 debug 自签名——否则装不上正式版。
- CI 由 `.github/workflows/android-debug-release.yml` 发布为 GitHub 预发布，tag 形如 `v<当前正式版本>-debug.<5位提交>`；正式发布工作流已排除这类 tag。

设计细节与应用内更新渠道见 [`release-channels.md`](./release-channels.md)。

在 Android Studio 中打开原生工程：

```bash
npm run android:open
```

## 发布前检查

1. 确认包名 `com.yousuo.newsnook`；首次上架后不要修改。
2. 更新版本：修改 `package.json` 并同步 `package-lock.json`，tag 与包内 `versionName` 保持一致。
3. 执行 `npx tsc -b`、`npm run lint`、`npm run test:app-update`、`npm run build`。
   桌面图标与 activity-alias 契约另跑 `npm run test:android-icons`（只读静态校验，不需要设备或 Gradle；改过强调色先 `npm run android:icons`）。
4. 验证安装包时执行 `npm run android:apk` / `npm run android:aab`，并在至少一台真实 Android 设备上验证覆盖安装、启动、新闻加载、正文阅读、外链打开、返回键和持久化设置。
5. 发调试渠道包时执行 `npm run android:apk:debug-channel`，并确认它能覆盖安装已安装的正式版、正式版也能反向覆盖它，且安装后订阅与收藏仍在。
5. 仅在对应版本创建匹配 tag；CI 会拒绝错误的版本与 APK 元数据不一致。
6. 确认 GitHub 正式 Release 已上传更新后的安装包（应用内更新指向本仓库 Releases）。
7. 需要上架 Google Play 时上传 Release AAB，并遵循 Play App Signing。

分支、tag 与 GitHub Release 流程以 [`release-channels.md`](./release-channels.md) 为唯一现行发布规范。

原生工程位于 `android/`，应与 Web 代码一同纳入版本控制；构建产物、本机 SDK 配置和签名材料不得提交。
