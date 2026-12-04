/// <reference types="vite/client" />

/** 由 vite.config.ts 从 package.json 注入 */
declare const __APP_VERSION__: string
/** 由 vite.config.ts 在构建时写入的 YYYY.MM */
declare const __APP_BUILD__: string
/** 构建渠道：`stable`（默认）或 `debug`（NEWSNOOK_CHANNEL=debug） */
declare const __APP_CHANNEL__: string
/** 5 位提交 hash；取不到时为空串 */
declare const __APP_COMMIT__: string
