# 有所闻X · NewsNook

<p align="center">
  <img src="public/logo-light.svg" alt="有所闻X" width="96" height="96" />
</p>

<p align="center">
  <strong>本地优先的 RSS 新闻阅读客户端：订阅由你配置，正文在应用内读完</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-0.1.3-blue.svg?style=flat-square" alt="Version" />
  <img src="https://img.shields.io/badge/license-AGPL--3.0--or--later-green.svg?style=flat-square" alt="License" />
  <img src="https://img.shields.io/badge/platform-Android%20%7C%20Web-orange.svg?style=flat-square" alt="Platform" />
  <img src="https://img.shields.io/badge/React-19-61dafb.svg?style=flat-square" alt="React 19" />
  <img src="https://img.shields.io/badge/Capacitor-8-119EFF.svg?style=flat-square" alt="Capacitor 8" />
</p>

## 关于本项目

「有所闻X」是 NewsNook 的独立精简分支：只保留**手动添加 RSS 订阅源 + 自建分组**，移除内置源、订阅商店、站点工作区与品牌彩蛋；界面间距统一采用黄金比例（φ≈1.618）刻度。

不登录也能完整使用。订阅、正文、缓存、阅读痕迹全部先落本机；需要跨设备时，可选用自己的 WebDAV 网盘同步，且**同步哪些内容由你勾选**。

本项目基于上游 [NewsNook（有所闻）](https://github.com/t59688/newsnook) 构建，感谢上游作者的开源工作。除本节致谢外，项目代码与文档中的链接均指向本仓库 `https://github.com/wdj2613/newsnook`。

## 核心特性

- **本地优先**：不强制注册，不依赖中心化账户；断网、云盘故障都不影响已有订阅、缓存与阅读。
- **订阅自己管**：RSS / Atom / JSON Feed 手动添加，OPML 导入导出，自建分组与排序。
- **站内全文**：Readability 解析 + 正文清洗，打开条目即可在读屏器里读完；「打开原文」只是兜底。
- **阅读体验**：明暗主题与多套配色、自定义配色、正文字体/字号/行高/段距、收藏、稍后读、已读、阅读历史与阅读位置记忆。
- **翻译与朗读**：Google / Azure / DeepL / DeepLX / OpenAI 兼容 AI 五种翻译通道，双语对照；系统 TTS 与 AI 速读。
- **划词百科**：选中词句即可查询百科释义，可配置百科来源。
- **内置浏览器与媒体嗅探**：网页内打开、脚本管理、图片灯箱、视频嗅探与悬浮播放。
- **备份与同步**：导出/导入本地 JSON 备份；WebDAV 分区同步，范围可选。
- **应用内更新**：检查本仓库 GitHub Releases，支持二进制差量更新。

## 截图

<p align="center">
  <img src="docs/screenshots/home.jpg" alt="信息流 · 昼读" width="45%" />
  <img src="docs/screenshots/home-dark.jpg" alt="信息流 · 夜读" width="45%" />
</p>
<p align="center">
  <img src="docs/screenshots/categories.jpg" alt="分组与信源" width="45%" />
  <img src="docs/screenshots/me.jpg" alt="设置" width="45%" />
</p>
<p align="center">
  <img src="docs/screenshots/appearance.jpg" alt="外观" width="30%" />
  <img src="docs/screenshots/reading-font.jpg" alt="阅读字体" width="30%" />
  <img src="docs/screenshots/translation.jpg" alt="翻译" width="30%" />
</p>

## 安装

**Android**：从 [Releases](https://github.com/wdj2613/newsnook/releases) 下载 APK，覆盖安装即可，无需注册。包名 `com.yousuo.newsnook`。

**Web**：`npm run build` 后部署 `dist/`；开发态用 `npm run dev`。

## WebDAV 同步（可选）

入口：**我的 → WebDAV 同步**，仅在 Android 客户端可用。

1. 填写服务器地址、用户名与应用密码。默认预填坚果云 `https://dav.jianguoyun.com/dav/newsnook/`（根目录不能直接放文件，应用会自动建子目录）；坚果云密码需在网页端「账户信息 → 安全选项 → 添加应用」生成。
2. 在「同步范围」里勾选要同步的分区：
   - 订阅与分组（自建源、自建分类、顺序与显隐、启用状态）
   - 应用设置（外观、排版、翻译、朗读、代理、RSSHub 等）
   - 场景预设
   - 收藏（默认开启，只同步条目元数据）
   - 稍后读 / 已读标记 / 阅读位置（默认关闭，属于阅读痕迹）
3. 可填一个设备备注（如「主力手机」），只用于冲突提示。
4. 点「立即同步」。每个分区独立比对本地与云端，只有勾选的分区会被上传或覆盖；未勾选的分区保持原样。

凭据只存本机 Keystore 支撑的安全存储，不进日志、不上传；同步文件是你 WebDAV 目录下的 `newsnook-sync.json`。两端改了同一分区时会停下来让你选保留哪一份。旧版整包同步文件可直接读取，首次同步时按分区映射。

## 开发

```bash
npm install
npm run dev                 # Web 开发（含 /api 代理）
npm run lint                # oxlint
npm run build               # 字体子集 + tsc -b + vite build

npm run test:settings-pages # 二级页统一规范
npm run test:webdav-sync-scopes
npm run test:initial-css-budget
npm run test:interaction-performance
```

Android 构建、签名与发布见 [`docs/android-build.md`](docs/android-build.md)；本地工具链见 [`docs/build-environment.md`](docs/build-environment.md)。

## 架构

```text
src/
├── App.tsx                # 全局状态机、Tab、设置栈、阅读器入口
├── screens/               # Feed / Me / Reader / settings/*
├── components/            # 外壳、列表项、设置外壳与通用控件
├── hooks/                 # useFeeds / usePreferences / usePresets …
├── features/              # 订阅发现、正文解析、翻译、朗读、浏览器、百科、同步…
├── lib/                   # http、storage、backup、bodyCache、logger …
└── sources/               # 信源注册表、分类、偏好
```

几条硬约束：

- **无路由库**：Tab / 设置栈 / 阅读器都是 `App.tsx` 的状态机。
- **本地优先**：所有写操作先落本机；同步只是可选投影，不能成为阅读必经路径。
- **依赖方向**：UI → hooks/features → lib → 原生/HTTP；UI 不直接拼上游 URL。
- **日志**：`src/` 统一走 `lib/logger.ts` 的 `log.<namespace>`。

细节见 [`docs/architecture.md`](docs/architecture.md)；二级设置页规范见 [`docs/settings-ui-standard.md`](docs/settings-ui-standard.md)；首屏与性能基线见 [`docs/performance.md`](docs/performance.md)。

## 文档

- [`docs/fork-customization.md`](docs/fork-customization.md) — 分支定位与精简范围
- [`docs/user-guide.md`](docs/user-guide.md) — 用户手册
- [`docs/settings-ui-standard.md`](docs/settings-ui-standard.md) — 设置页与按钮规范
- [`docs/design-spacing.md`](docs/design-spacing.md) — 黄金比例间距
- [`docs/performance.md`](docs/performance.md) — 首屏与响应速度
- [`docs/sync-webdav.md`](docs/sync-webdav.md) — WebDAV 分区同步设计
- [`docs/android-build.md`](docs/android-build.md) · [`docs/build-environment.md`](docs/build-environment.md)
- [`CONTRIBUTING.md`](CONTRIBUTING.md) · [`SECURITY.md`](SECURITY.md)

## 贡献

欢迎订阅源适配、阅读体验、性能与可访问性方面的改进。提交前请跑相关 `npm run test:*`，并保持「本地优先 / 站内全文」不被破坏。详见 [`CONTRIBUTING.md`](CONTRIBUTING.md)。

## 许可

AGPL-3.0-or-later，见 [`LICENSE`](LICENSE) 与 [`NOTICE`](NOTICE)。
