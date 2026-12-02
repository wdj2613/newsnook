/** Web 公开下载入口直接指向本仓库 Releases 最新版，不依赖外部 CDN 域名。 */
export const ANDROID_APP_DOWNLOAD_URL =
  'https://github.com/wdj2613/newsnook/releases/latest'

/** 原生 App 不展示下载自身的提示；桌面与手机浏览器都属于 Web。 */
export function shouldShowWebAppDownloadBanner(isNativePlatform: boolean): boolean {
  return !isNativePlatform
}
