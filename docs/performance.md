# 首屏与响应速度

本文记录当前基线、已经生效的优化，以及调优时的判断依据。改启动路径、懒加载边界或样式入口前先读一遍。

## 1. 现状（2026-12 基线）

| 产物 | 优化前 | 优化后 | 说明 |
|---|---|---|---|
| 首屏 CSS（index-*.css） | 371.9 kB / gzip 55.0 kB | 331.6 kB / gzip 48.4 kB | 阅读器与播放器样式改为随 ReaderScreen 加载；页面切换动效新增约 1.1 kB |
| 首屏 JS（index-*.js） | 547.7 kB / gzip 172.2 kB | 548.7 kB / gzip 172.4 kB | React + 首页信息流，基本持平 |
| 阅读器 CSS chunk | 计入首屏 | 42.4 kB 独立 chunk | 首次进入阅读器才加载 |

结论：首屏样式体积下降约 11%，首屏 JS 不变；减少的是首帧的 CSS 解析与主线程占用，而不是页面功能。

## 2. 已经做到的懒加载

- 24 个二级设置页、阅读器、频道页、站点页、知乎 / Linux.do 工作区、更新日志弹窗都通过 `lazyScreen` / `React.lazy` 分包。
- 首屏只同步加载首页信息流所需模块；其余页面在首帧之后用 `scheduleIdleWork` 逐个预热，预热只下载模块，不发请求、不挂载组件。
- 大依赖按需加载：`driver.js`（功能引导）、Readability、chineseVariant（1.19 MB，仅中文变体归一化时用）、播放器内核都在独立 chunk。
- 阅读器与播放器样式、阅读历史样式、信源监控样式跟随各自模块加载；主题方案「不二」、设置与工作区样式留在首屏（原因见第 3 节）。

## 3. 为什么没有继续拆

- **设置/知乎/Linux.do 样式留在首屏**：试过把它们的 `@import` 移进组件模块，构建体积能再降约 20%，但 `scripts/*.tsx` 用 tsx 直接渲染组件，Node 无法加载 `.css`，会让设置与工作区测试整体失败。改成 App 层懒加载又会把 CSS 依赖塞进组件测试看不到的路径，收益与维护成本不成比例，因此回退。
- **入口 JS 不再硬拆**：剩余体积主要是 React、路由状态机和首页列表，拆出去会让首屏多一次往返，在 Capacitor 本地资源下反而更慢。
- **字体子集不预加载**：`chineseVariant` 只在翻译链路出现，预热会白耗 1.19 MB。

## 4. 验证方法

```bash
npm run build                      # 看 index-*.css / index-*.js 体积
npm run test:initial-css-budget    # 防止功能页样式回流首屏
npm run test:interaction-performance
npm run test:screen-loading
npm run test:page-transition       # 页面切换只允许合成层属性，且三条抑制路径齐全
npm run test:reader-exit           # 阅读器退出必须单次导航、可同步收尾
```

真机冷启动可用 `scripts/android-startup-metrics.mjs` 与 macrobenchmark 文档（`docs/android-startup-macrobenchmark.md`）复测；Web 侧用 Chrome Performance 面板确认首帧没有长任务。
