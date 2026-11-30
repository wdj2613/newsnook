# 首屏与响应速度

本文记录当前基线、已经生效的优化，以及调优时的判断依据。改启动路径、懒加载边界或样式入口前先读一遍。

## 1. 现状（2026-12 基线）

| 产物 | 优化前 | 优化后 | 说明 |
|---|---|---|---|
| 首屏 CSS（index-*.css） | 371.9 kB / gzip 55.0 kB | 298.9 kB / gzip 44.3 kB | 功能页样式改为随模块加载 |
| 首屏 JS（index-*.js） | 547.7 kB / gzip 172.2 kB | 547.9 kB / gzip 172.2 kB | React + 首页信息流，未增加 |
| 设置工作区 CSS | 计入首屏 | 14.2 kB 独立 chunk | 首次进入「我的 / 设置」才加载 |
| 知乎工作区 CSS | 计入首屏 | 8.3 kB 独立 chunk | 工作区不可达时永不加载 |
| Linux.do 工作区 CSS | 计入首屏 | 46.6 kB 独立 chunk | 同上 |

结论：首屏样式体积下降约 20%，首屏 JS 不变；减少的是首帧的 CSS 解析与主线程占用，而不是页面功能。

## 2. 已经做到的懒加载

- 24 个二级设置页、阅读器、频道页、站点页、知乎 / Linux.do 工作区、更新日志弹窗都通过 `lazyScreen` / `React.lazy` 分包。
- 首屏只同步加载首页信息流所需模块；其余页面在首帧之后用 `scheduleIdleWork` 逐个预热，预热只下载模块，不发请求、不挂载组件。
- 大依赖按需加载：`driver.js`（功能引导）、Readability、chineseVariant（1.19 MB，仅中文变体归一化时用）、播放器内核都在独立 chunk。
- 设置页样式、知乎样式、Linux.do 样式、阅读历史样式、信源监控样式跟随各自模块加载；主题方案「不二」与基础排版留在首屏，因为随时可能切换。

## 3. 为什么没有继续拆

- **入口 JS 不再硬拆**：剩余体积主要是 React、路由状态机和首页列表，拆出去会让首屏多一次往返，在 Capacitor 本地资源下反而更慢。
- **阅读器样式不拆**：阅读器是信息流之后的第一个目的地，拆出去只是把解析成本从首帧挪到首击；且阅读排版与全局主题层叠顺序耦合，收益小于风险。
- **字体子集不预加载**：`chineseVariant` 只在翻译链路出现，预热会白耗 1.19 MB。

## 4. 验证方法

```bash
npm run build                      # 看 index-*.css / index-*.js 体积
npm run test:initial-css-budget    # 防止功能页样式回流首屏
npm run test:interaction-performance
npm run test:screen-loading
```

真机冷启动可用 `scripts/android-startup-metrics.mjs` 与 macrobenchmark 文档（`docs/android-startup-macrobenchmark.md`）复测；Web 侧用 Chrome Performance 面板确认首帧没有长任务。
