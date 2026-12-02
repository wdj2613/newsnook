/**
 * WebDAV 同步：凭据与配置。
 *
 * 只服务于 Android 原生包（Web 端不启用同步）：服务器地址、用户名、
 * 「应用密码」三项全部由用户在设置页填写；默认预填坚果云的 WebDAV 地址。
 * 凭据存 Android Keystore 支撑的 SecureStore，绝不落进普通 localStorage。
 *
 * 坚果云用法：服务器填 https://dav.jianguoyun.com/dav/newsnook/ （账户根目录
 * 不允许直接放文件，须用子目录；填根地址会自动展开），用户名填注册邮箱，
 * 密码不是登录密码，而是「账户信息 → 安全选项 → 添加应用」生成的应用密码。
 */

import { Capacitor } from '@capacitor/core'

import { readRaw, writeRawOrThrow } from '../../lib/storage'
import { SecureStoreNative, isSecureStoreAvailable } from '../secureStorage/native'
import {
  DEFAULT_SYNC_SCOPES,
  normalizeSyncScopes,
  type SyncScope,
} from './scopes'

/** 坚果云 WebDAV 默认入口；用户可改成任意标准 WebDAV 服务 */
export const DEFAULT_WEBDAV_URL = 'https://dav.jianguoyun.com/dav/newsnook/'

/** 坚果云账户根目录：不允许直接放文件，自动展开到下面的同步子目录 */
const JIANGUOYUN_ROOT_URL = 'https://dav.jianguoyun.com/dav/'
const JIANGUOYUN_SYNC_DIR = 'newsnook'

/** 同步文件落在 WebDAV 根目录下的这个文件名 */
export const WEBDAV_FILENAME = 'newsnook-sync.json'

const SCOPES_KEY = 'webdav.scopes'
const DEVICE_NAME_KEY = 'webdav.deviceName'

/** 用户勾选的同步范围；非法/缺失时回落到默认三类。 */
export function readSyncScopes(): SyncScope[] {
  const raw = readRaw(SCOPES_KEY)
  if (!raw) return [...DEFAULT_SYNC_SCOPES]
  try {
    return normalizeSyncScopes(JSON.parse(raw))
  } catch {
    return [...DEFAULT_SYNC_SCOPES]
  }
}

export function saveSyncScopes(scopes: SyncScope[]): void {
  writeRawOrThrow(SCOPES_KEY, JSON.stringify(normalizeSyncScopes(scopes)))
}

/** 用户自定义的设备备注（可选），写进同步文件用于冲突提示。 */
export function readDeviceName(): string | undefined {
  const raw = readRaw(DEVICE_NAME_KEY)
  const name = raw?.trim()
  return name ? name.slice(0, 40) : undefined
}

export function saveDeviceName(name: string): void {
  writeRawOrThrow(DEVICE_NAME_KEY, name.trim().slice(0, 40))
}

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
  const withSlash = trimmed.endsWith('/') ? trimmed : `${trimmed}/`
  // 坚果云账户根目录不允许直接 PUT 文件；粘贴根地址时自动展开到专用子目录。
  // 此前保存过根地址的旧配置在读取/请求时也会自愈，无需用户手动修改。
  if (withSlash.toLowerCase() === JIANGUOYUN_ROOT_URL) {
    return `${JIANGUOYUN_ROOT_URL}${JIANGUOYUN_SYNC_DIR}/`
  }
  return withSlash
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
    const storedUrl = normalizeStored(url.value)
    return {
      url: storedUrl ? normalizeWebDavUrl(storedUrl) : '',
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
