# WebDAV 分区同步设计

面向维护者。用户视角见 [`user-guide.md`](./user-guide.md#webdav-同步)；取用范围与默认值见 `src/features/webdav/scopes.ts`。

## 1. 目标

- 用用户自己的 WebDAV 网盘（默认坚果云）在多设备间同步**配置**，不需要账户体系。
- 用户可以选择同步哪些分区；不勾选的分区既不上传也不被覆盖。
- 本地永远是可用的真相：任何同步失败都只影响同步，不影响阅读。

## 2. 分区

| scope | 内容 | 默认 |
|---|---|---|
| `subscriptions` | 自建订阅源、自建分类、分类顺序/显隐、分类选源、启用状态、源改名、首页频道轨顺序与隐藏 | 开 |
| `settings` | 外观（明暗 + 强调色）、排版、翻译、朗读、代理、RSSHub 实例、预读设置、底栏入口 | 开 |
| `presets` | 场景预设状态 | 开 |
| `favorites` | 收藏（只存条目元数据，不含正文） | 开 |
| `laterItems` | 稍后读（只存条目元数据，不含正文） | 关 |
| `readIds` | 已读 ID | 关 |
| `readingPositions` | 阅读位置 | 关 |

`preferences` 是单个存储键，按字段拆成 `subscriptions` / `settings` 两个 scope；合并时只覆盖属于已勾选 scope 的字段。
设备本地项（仅 Wi-Fi 加载媒体等）永远以本机为准，不参与上传。

改版前的外观字段是 `scheme`（六套风格方案）与 `customScheme`（自定义配色），现在统一为 `accent`（green / blue / vermilion / purple / orange，默认 green）。新版上传只写 `accent`；读取旧 synced 文档或旧整包备份时，`normalizePreferences` 会按 G-4 换算：墨问→朱红、群青→蓝、紫宸→紫、赤霞→橙、竹青/不二→绿；旧 `customScheme` 取强调色最接近的 5 色之一，缺数据回落绿色。旧字段不写回存储。

混合版本同步（旧客户端仍写 `scheme`、新客户端写 `accent`）：

- 远端文档带合法 `accent` 时，按设置分区正常覆盖本机强调色；
- 远端只有旧 `scheme`、没有 `accent` 时，**不覆盖本机已保存的 accent**；只有本机此前从未保存过 accent（首次迁移）才按 G-4 映射一次；
- 旧字段永远不会写回本机存储，也不会出现在新版上传文档里。

`settings` 里的 `showWatchTab` 是底栏「动态」（关注动态）入口的开关，**默认 `false`**：旧偏好与旧备份缺这个键时按 `false` 处理，不做数据迁移；它在设备间随设置分区同步，所以在一台设备打开后会带到其它已勾选设置的设备。关闭入口不影响本机已存的关注规则与收件箱，只是不再显示底栏入口。

`settings` 里的 `autoArchiveOnScroll` 是首页「滑出屏幕自动移入历史」的开关，**默认 `true`**：旧偏好与旧备份缺这个键时按 `true` 处理，行为与旧版本一致，不做数据迁移。它随设置分区同步；关闭只停用滚动自动归档，手动「忽略全部」和已读归档照旧，已归档的历史不受影响。

## 3. 文档格式

```json
{
  "format": "newsnook-sync",
  "version": 2,
  "exportedAt": 1760000000000,
  "appVersion": "0.1.3",
  "deviceName": "主力手机",
  "sections": {
    "subscriptions": { "updatedAt": 1760000000000, "data": { "preferences": {}, "enabledSources": [] } },
    "settings":      { "updatedAt": 1760000000000, "data": { "preferences": {} } },
    "presets":       { "updatedAt": 1760000000000, "data": {} },
    "favorites":     { "updatedAt": 1760000000000, "data": [] },
    "laterItems":    { "updatedAt": 1760000000000, "data": [] }
  }
}
```

- 一个文件 `newsnook-sync.json`，落在 WebDAV 目录下。
- `sections` 可以只包含部分分区；不存在等于「云端没有这份数据」。
- 旧版 `format: "newsnook-backup"` 的整包文件会被 `parseSyncDocument` 映射成分区，`updatedAt` 取 `exportedAt`。

## 4. 同步流程

1. 采集本机已勾选分区（`collectLocalSections`）。
2. `GET` 云端文件；解析为 `SyncDocument`（兼容旧整包）。
3. 读取本地基线：`{ version, remoteExportedAt, hashes, stamps }`，`hashes` 是各分区内容哈希，`stamps` 是上次看到的云端 `updatedAt`。
4. 逐分区判断：
   - 本机哈希变了、云端时间戳没变 → 推送本机；
   - 云端时间戳变了、本机没变 → 应用云端；
   - 两边都变 → 冲突，整份交给用户选择；
   - 都没变 → 跳过。
5. 推送时以云端文档为底，只覆盖要推送的分区；**未勾选分区的云端值原样保留**。
6. 应用云端分区后写盘并重载应用（React state 不会自动刷新）。

首次接入已有云端文件（没有基线）按冲突处理，避免静默覆盖任何一侧。

## 5. 冲突

冲突只报告受影响的分区（`WebDavConflict.scopes`）。用户选择：

- 「用本地覆盖云端」：把本机已勾选分区全部推上去；
- 「用云端覆盖本地」：把云端已勾选分区写回本机并重载。

不做字段级自动合并：分区内的整体覆盖更容易解释，也不会把两份配置混成第三种状态。

## 6. 安全

- 凭据（地址/用户名/应用密码）存 Android Keystore 支撑的 `SecureStore`，不进 localStorage、不进日志、不上传。
- 同步文件只含配置与条目元数据，不含正文、缓存、API Key 之外的凭据；AI Key 等 Secret 是否随 `settings` 同步由既有偏好决定，日志与错误提示不打印明文。
- 只有 Android 原生包启用；Web 端不显示入口（WebDAV 服务通常不允许跨域）。

## 6.1 收藏分区的取舍

`favorites` 默认勾选，理由是收藏是跨设备的长期书架：在手机存下的文章，平板上应该也能找到。它与阅读痕迹分区（`laterItems` / `readIds` / `readingPositions`）不同：

- 只同步条目元数据（标题、来源、摘要、原文地址、加入时间），正文仍由各设备自行缓存；
- 写回本机时统一落到 `newsnook:favorites:v1`，形状是 `{ version: 1, items }`，与备份、渲染共用同一份校验（`normalizeFavoriteEntries`），脏数据不会落地；
- 老版本客户端读到未知分区会原样忽略，不会回写，也不会报错。

## 7. 测试

```bash
npm run test:webdav-sync-scopes   # 分区拆分、按范围合并、v2 文档、旧整包兼容
npm run test:webdav-sync-ui       # 页面接线：范围开关、设备备注、冲突提示
npm run test:webdav-config        # 地址规范化（坚果云根目录自愈）
```

`scripts/webdav-sync-scopes.test.ts` 覆盖的关键不变量：

- 只勾订阅时，云端设置不会覆盖本机主题；
- 只勾设置时，本机自建源不会被清空；
- 未推送的分区在重新组装文档时保留云端值。
