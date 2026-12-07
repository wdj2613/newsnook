import { Capacitor } from '@capacitor/core'
import { log } from '../../lib/logger'

export interface BrowserOpenDetail {
  url?: string
  returnToReader?: boolean
}

export const BROWSER_OPEN_EVENT = 'newsnook:open-browser'

/**
 * 唤起内置网页浏览器工作区。
 * 可选带入 url：若传入有效 http/https 网址，则打开后自动加载该网址；
 * 若未传或为空，则展示默认浏览器起始页。
 *
 * 内置浏览器不再是链接的默认出口，只会作为系统浏览器不可用时的兜底。
 */
export function openBrowserWithUrl(url?: string, options?: Pick<BrowserOpenDetail, 'returnToReader'>): void {
  if (typeof window === 'undefined') return
  const EventCtor = (window.CustomEvent || CustomEvent) as typeof CustomEvent
  window.dispatchEvent(
    new EventCtor<BrowserOpenDetail>(BROWSER_OPEN_EVENT, {
      detail: url ? { url, ...options } : {},
    }),
  )
}

async function openInSystemBrowser(url: string, returnToReader?: boolean): Promise<void> {
  try {
    const { Browser } = await import('@capacitor/browser')
    await Browser.open({ url })
  } catch (error) {
    // 没有可用的系统浏览器（或 Custom Tabs 打开被系统拒绝）时兜底回内置浏览器，
    // 避免点击链接后什么也不发生。
    log.app.warn('external browser unavailable, falling back to in-app browser', error)
    openBrowserWithUrl(url, returnToReader ? { returnToReader } : undefined)
  }
}

/**
 * 用手机默认浏览器打开网页链接。
 * Android 交给系统浏览器 / Chrome Custom Tabs；Web 端新开标签页。
 * 系统浏览器打不开时回退到内置浏览器，保证链接仍然可达。
 */
export function openSystemBrowser(url: string, options?: Pick<BrowserOpenDetail, 'returnToReader'>): void {
  if (typeof window === 'undefined') return
  if (Capacitor.getPlatform() === 'android') {
    void openInSystemBrowser(url, options?.returnToReader)
    return
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}

export function openContentLink(
  href: string,
  { baseUrl, returnToReader }: { baseUrl?: string; returnToReader?: boolean } = {},
): boolean {
  let url: URL
  try {
    url = new URL(href, baseUrl)
  } catch {
    return false
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false

  openSystemBrowser(url.href, returnToReader ? { returnToReader } : undefined)
  return true
}
