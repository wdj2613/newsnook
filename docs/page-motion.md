# 页面切换动效

统一的页面进入 / 退出动效。设计前提是**性能优先**：只动合成层属性（`transform` / `opacity`），不触发重排与重绘。

## 1. 覆盖范围

| 场景 | 动效 | 时长 | 触发 |
|---|---|---|---|
| 设置页进入下一级 | `forward`（右移 16px + 淡入） | 180ms | 设置栈压栈 |
| 设置页返回上一级 | `back`（左移 16px + 淡入） | 180ms | 设置栈出栈 |
| 速闻 / 我的 Tab 切换 | `fade`（纯淡入） | 140ms | Tab 变化 |
| 阅读器进入 | `forward` | 180ms | 打开条目 |
| 阅读器退出 | `back`（退出动效） | 160ms | 关闭条目 |
| 冷启动首帧 | `page-boot-in` 淡入 | 200ms | 启动壳交接 |

**不做应用退出动效**：Android 退到后台时窗口立即不可见，动画必然看不到，只会白等一帧。

## 2. 结构

```
src/lib/pageTransition.ts          纯逻辑：方向判定、时长、Context、抑制判定
src/components/PageTransitionSurface.tsx  包装层：挂 data-page-enter / data-page-leave
src/lib/readerClose.ts             纯逻辑：阅读器关闭判定表（忽略 / 同步收尾 / 播退出动效）
src/lib/settingsNavigation.ts      设置栈深度（决定 forward / back）
src/styles/page-transition.css     全部 keyframes 与抑制规则
```

`App.tsx` 在路由变化时算出方向，经 `PageTransitionContext` 下发；`SettingsShell` 与各包装层读 Context 挂属性，**不新增 prop**，因此 24 个设置页与 `FeedStore` 的嵌套子页无需改动。

## 3. 方向判定

`routeTransition(from, to)` 按以下顺序给出结果：

1. 前后都没有路由 → `none`（首帧不播）
2. 之前没有路由 → `forward`
3. 之后没有路由 → `back`
4. 同一个 key → `none`（同页重渲染不重播）
5. 栈深度变大 → `forward`，变小 → `back`
6. 同深度时看 `settingsBackRoute()`：`back(to) === from` → `forward`，`back(from) === to` → `back`
7. 兜底 `forward`

深度来自 `settingsRouteDepth()`：无页面 0、根页 1、下钻页 2。

## 4. 性能约定（改动时不要破）

- **只动 `transform` + `opacity`**。禁止 `filter` / `backdrop-filter` / `box-shadow` / `height` / `background` 参与动画。
- **`animation-fill-mode` 只用 `backwards`**，绝不用 `both` / `forwards`。
  原因：`both`/`forwards` 会把 `transform` 永久留在包装层上，使其成为 `fixed` 子元素的包含块（阅读器全屏层、悬浮播放器会错位），并且会盖住 `useEdgeSwipeBack` 与分类横向滑动写在元素上的内联 `transform`（合成层失效）。
- **不做双页交叉淡入**。首页列表有 150+ 行，让设置页与它同时在场会把两块同时绘到合成层上。
- **Tab 只淡入不带位移**：`FeedScreen` 逐条自带 `data-reveal` 动画，再叠位移会重复表达。
- 动画元素不参与布局计算，`TabBar` 在包装层之外，底栏几何不受影响。

## 5. 抑制路径

三条，任一命中即完全关闭动效（`pageMotionActive()` 同时短路 JS 侧的退出流程）：

| 条件 | 落点 |
|---|---|
| 系统 `prefers-reduced-motion: reduce` | `page-transition.css` 媒体查询 |
| 墨水屏模式 `html[data-eink='1']` | 同上 |
| 调试开关 `html[data-page-motion='off']` | 同上 |

注意：抑制生效时 `animationend` **不会触发**（`animation-name: none`），因此退出流程必须能同步收尾——`PageTransitionSurface` 在挂载时若判定动效不可用会直接调用 `onLeaveEnd()`，`readerCloseAction()` 也会直接返回 `'finalize'`。这是硬约束，不要改成「等动画结束回调」。

## 6. 阅读器退出

`readerCloseAction(state, options)` 是一张判定表，返回 `'ignore' | 'finalize' | 'animate'`，优先级：

1. 已收尾 → `ignore`（幂等，重复返回不重复导航）
2. 调用方显式 `animate: false` → `finalize`
3. 动效不可用 → `finalize`
4. 已在退出中 → `finalize`
5. 其余 → `animate`

`finalize` 由 `finalizeReaderClose()` 执行，带 `readerFinalizedRef` 闸门，先落闸门再 `setReading(null)`，所以动画结束事件与兜底超时（`PAGE_EXIT_MS + 60`）同时到达也只收尾一次。

边缘右滑返回走 `animate: false`——手势已经给了位移，再播一次退出动效会重复。

退出途中切到后台（`pagehide` / `visibilitychange → hidden`）会立即收尾，否则 WebView 挂起后页面会冻在半透明状态。

## 7. 冷启动交接

`BootstrapRoot` 的 `clearBootSplashShell()` 会临时给 `<html>` 挂 `data-boot-handoff`，由 CSS 对 `#root` 播 200ms 淡入，240ms 后摘除。启动壳与首帧因此是一段连续过渡，而不是硬切。

## 8. 验证

```bash
npm run test:page-transition   # keyframes 只用合成层属性、无 both/forwards、三条抑制齐全、方向真值表
npm run test:reader-exit       # 关闭判定表、单次导航、同步收尾、手势跳过、后台收尾
npm run test:settings-back     # 返回必须立即导航，不得淡出不透明页
npm run test:settings-pages    # 设置页统一走 usePageTransition，无页面级自播动画
npm run test:interaction-performance
```

真机还需确认：安卓返回键在退出途中连按不会重复导航；墨水屏模式下页面切换无闪烁；悬浮视频播放时进设置页位置不偏移。
