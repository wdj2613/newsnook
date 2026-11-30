/**
 * WebDAV 同步：凭据与配置。
 *
 * 只服务于 Android 原生包（Web 端不启用同步）：服务器地址、用户名、
 * 「应用密码」三项全部由用户在设置页填写；默认预填坚果云的 WebDAV 地址。
 * 凭据存 Android Keystore 支撑的 SecureStore，绝不落进普通 localStorage。
 *
 * 坚果云用法：服务器填 https://dav.jianguoyun.com/dav/ ，用户名填注册邮箱，
 * 密码不是登录密码，而是「账户信息 → 安全选项 → 添加应用」生成的应用密码。
 */

import { Capacitor } from '@capacitor/core'

import { SecureStoreNative, isSecureStoreAvailable } from '../account/native'

/** 坚果云 WebDAV 默认入口；用户可改成任意标准 WebDAV 服务 */
export const DEFAULT_WEBDAV_URL = 'https://dav.jianguoyun.com/dav/'

/** 同步文件落在 WebDAV 根目录下的这个文件名 */
export const WEBDAV_FILENAME = 'newsnook-sync.json'

const CRED_KEYS = {
  url: 'webdav.url',
  username: 'webdav.username',
  password: 'webdav.password',
} as const

export interface WebDavCredentials {
  url: string
  username: string
  password: string
}

export function normalizeWebDavUrl(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return DEFAULT_WEBDAV_URL
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`
}

function normalizeStored(value: string | null): string {
  return value ?? ''
}

/** 原生包才有 Keystore；其余平台一律当作「未配置」，不落盘任何凭据 */
function canPersist(): boolean {
  return Capacitor.isNativePlatform() && isSecureStoreAvailable()
}

export async function readCredentials(): Promise<WebDavCredentials | null> {
  if (!canPersist()) return null
  try {
    const [url, username, password] = await Promise.all([
      SecureStoreNative.get({ key: CRED_KEYS.url }),
      SecureStoreNative.get({ key: CRED_KEYS.username }),
      SecureStoreNative.get({ key: CRED_KEYS.password }),
    ])
    return {
      url: normalizeStored(url.value),
      username: normalizeStored(username.value),
      password: normalizeStored(password.value),
    }
  } catch {
    return null
  }
}

export async function saveCredentials(creds: WebDavCredentials): Promise<void> {
  if (!canPersist()) return
  await Promise.all([
    SecureStoreNative.set({ key: CRED_KEYS.url, value: normalizeWebDavUrl(creds.url) }),
    SecureStoreNative.set({ key: CRED_KEYS.username, value: creds.username.trim() }),
    SecureStoreNative.set({ key: CRED_KEYS.password, value: creds.password }),
  ])
}

export async function clearCredentials(): Promise<void> {
  if (!canPersist()) return
  await Promise.all(
    Object.values(CRED_KEYS).map((key) => SecureStoreNative.remove({ key })),
  )
}

export function hasCredentials(creds: WebDavCredentials | null): creds is WebDavCredentials {
  return Boolean(
    creds && creds.url.trim() && creds.username.trim() && creds.password.trim(),
  )
}

export function isWebDavSupported(): boolean {
  return canPersist()
}

/** Basic 认证头；用户名/密码做 UTF-8 base64，兼容中文账号 */
export function basicAuthHeader(username: string, password: string): string {
  const token = btoa(unescape(encodeURIComponent(`${username}:${password}`)))
  return `Basic ${token}`
}
