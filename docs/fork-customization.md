# 分支自有化说明

本项目「有所闻X」是 NewsNook 的独立精简分支，由维护者在自己的仓库 `https://github.com/wdj2613/newsnook` 独立演进，与上游无合入计划。

## 上游致谢

本项目基于上游原始项目 [NewsNook（有所闻）](https://github.com/t59688/newsnook) 构建，感谢上游作者的开源工作。这是全项目**唯一**保留上游地址的位置（README 的致谢段同源）；其余代码、文档与运行时链接均指向本仓库。

上游采用 AGPL-3.0：`NOTICE` 与 `src/features/oss/licenses.ts` 中的原作者版权声明按许可证要求保留，不属于推广或原仓库跳转入口。

## 精简范围

只保留手动添加 RSS 订阅源与自建分组；已移除内置源、订阅商店、站点工作区、场景预设入口（引擎仅供信息流兼容）与品牌彩蛋。首页「全部」聚合所有手动源，下方为「速闻 / 我的」两个居中 Tab。

## 关于页面

`src/screens/settings/AboutScreen.tsx` 展示品牌（有所闻X / News Nook）、版本与构建号、检查更新、更新日志、开源许可与重看引导。仓库按钮指向本仓库。已移除的入口：推广公众号、安装包类型切换；更新渠道切换保留（正式版 / 调试版，缺省跟随安装包构建渠道）。

## 更新链路

应用内「检查更新」与「更新日志」只读取本仓库 GitHub Releases，不提供安装包类型（变体）切换；更新渠道可选正式版或调试版，默认跟随安装包构建渠道。完整规则见 [`release-channels.md`](./release-channels.md)。

## 清理项

下列内容已从代码中移除，后续改动不得重新引入：

- 推广公众号入口：`browserHistory.ts` 中的公众号书签、固定推广文章链接。
- 更新通道选择（stable / beta）与安装包类型切换（cloud / local）的 UI 与状态。
- 对原项目 CDN 域名（`news-update.aizeek.com`）的运行时依赖：更新检查只走本仓库 GitHub Releases，Web 下载入口指向本仓库 Releases 页面，Android 只允许从 GitHub 域名下载全量 APK（增量差分已移除）。
- 内置 RSS 订阅目录及其联网刷新、维护数据、采集工具与发布流水线（应用只保留手动添加订阅源）。
- 6 套风格方案（墨问 / 竹青 / 群青 / 赤霞 / 紫宸 / 不二）与自定义配色：已下线，改为浅色 / 深色 / 跟随系统 + 5 种强调色（默认绿）。旧偏好与旧备份按 G-4 映射迁移，订阅与其它数据不丢失。

注意：「公众号」作为可添加的 RSS 源类型属于正常功能描述，不在清理范围内；清理的只是项目自身的推广入口。

## 相关文档

- 设计令牌与字号：[`design-system.md`](./design-system.md)
- 间距体系：[`design-spacing.md`](./design-spacing.md)
- 发布与更新：[`release-channels.md`](./release-channels.md)
