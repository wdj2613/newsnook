/**
 * 极简 WebDAV 客户端：只需要 PUT（上传整包）与 GET（下载整包）。
 *
 * 走 CapacitorHttp（Android 原生层），不受浏览器 CORS 限制——坚果云 WebDAV
 * 默认不放行跨域，Web 端不启用本功能。调用方必须保证只在原生包里使用。
 *
 * 认证用 HTTP Basic（坚果云「应用密码」）。所有失败都抛成带可读信息的 Error，
 * 由同步 hook 收敛成状态，不打断本地阅读。
 */

import { CapacitorHttp } from '@capacitor/core'

import {
  type WebDavCredentials,
  WEBDAV_FILENAME,
  basicAuthHeader,
  normalizeWebDavUrl,
} from './config'

export class WebDavError extends Error {
  readonly status: number
  constructor(message: string, status = 0) {
    super(message)
    this.name = 'WebDavError'
    this.status = status
  }
}

function fileUrl(creds: WebDavCredentials): string {
  return `${normalizeWebDavUrl(creds.url)}${WEBDAV_FILENAME}`
}

function authHeaders(creds: WebDavCredentials): Record<string, string> {
  return { Authorization: basicAuthHeader(creds.username, creds.password) }
}

const PROBE_FILENAME = 'newsnook-probe.tmp'

/**
 * 尽力创建同步文件所在的各级目录（WebDAV MKCOL）。
 * 目录已存在（405）或新建成功都继续；全部尽力而为，真正可写性由随后的 PUT 判定。
 */
async function ensureParentCollection(creds: WebDavCredentials): Promise<void> {
  try {
    const target = new URL(normalizeWebDavUrl(creds.url))
    const segments = target.pathname.split('/').filter(Boolean)
    let current = `${target.origin}/`
    for (const segment of segments) {
      current = `${current}${segment}/`
      await CapacitorHttp.request({ url: current, method: 'MKCOL', headers: authHeaders(creds), responseType: 'text' })
    }
  } catch {
    // 尽力而为：PUT 阶段会给出最终结论
  }
}

function describeStatus(status: number): string {
  if (status === 401 || status === 403) return '用户名或应用密码错误（坚果云请用「应用密码」，不是登录密码）'
  if (status === 404) return '写入失败：该目录不允许直接放文件。坚果云请填带子目录的地址（如 https://dav.jianguoyun.com/dav/newsnook/），应用会自动创建子目录'
  if (status >= 500) return 'WebDAV 服务暂时不可用，请稍后再试'
  return `WebDAV 请求失败（HTTP ${status}）`
}

/** 真实试写探针文件确认目录可写，随后尽力删除，不影响同步文件。 */
async function probeWrite(creds: WebDavCredentials): Promise<void> {
  await ensureParentCollection(creds)
  const probeUrl = `${normalizeWebDavUrl(creds.url)}${PROBE_FILENAME}`
  const put = await CapacitorHttp.request({
    url: probeUrl,
    method: 'PUT',
    headers: { ...authHeaders(creds), 'Content-Type': 'text/plain' },
    data: 'ok',
    responseType: 'text',
  }).catch(() => {
    throw new WebDavError('连不上 WebDAV 服务，请检查网络与服务器地址')
  })
  if (put.status < 200 || put.status >= 300) {
    throw new WebDavError(describeStatus(put.status), put.status)
  }
  try {
    await CapacitorHttp.request({ url: probeUrl, method: 'DELETE', headers: authHeaders(creds), responseType: 'text' })
  } catch {
    // 清理失败不影响连接结论
  }
}

/** 下载整包文本。文件不存在时返回 null（首次同步）。 */
export async function fetchSyncFile(creds: WebDavCredentials): Promise<string | null> {
  let response
  try {
    response = await CapacitorHttp.get({
      url: fileUrl(creds),
      headers: { ...authHeaders(creds), Accept: 'application/json' },
      responseType: 'text',
    })
  } catch {
    throw new WebDavError('连不上 WebDAV 服务，请检查网络与服务器地址')
  }
  if (response.status === 404) return null
  if (response.status < 200 || response.status >= 300) {
    throw new WebDavError(describeStatus(response.status), response.status)
  }
  return typeof response.data === 'string' ? response.data : String(response.data ?? '')
}

/** 上传整包文本；WebDAV 用 PUT，若服务不支持覆盖则以 405 提示。 */
export async function putSyncFile(creds: WebDavCredentials, content: string): Promise<void> {
  await ensureParentCollection(creds)
  let response
  try {
    response = await CapacitorHttp.request({
      url: fileUrl(creds),
      method: 'PUT',
      headers: { ...authHeaders(creds), 'Content-Type': 'application/json; charset=utf-8' },
      data: content,
      responseType: 'text',
    })
  } catch {
    throw new WebDavError('连不上 WebDAV 服务，请检查网络与服务器地址')
  }
  // WebDAV PUT 成功通常是 200/201/204
  if (response.status < 200 || response.status >= 300) {
    throw new WebDavError(describeStatus(response.status), response.status)
  }
}

/** 与服务器连通性测试：能 GET 到（存在）或明确 404（不存在）都算凭据有效。 */
export async function testConnection(creds: WebDavCredentials): Promise<{ ok: boolean; exists: boolean; message: string }> {
  try {
    // 先真实试写，确保地址可写——避免「测试成功但同步失败」（坚果云根目录即此类）。
    await probeWrite(creds)
    const text = await fetchSyncFile(creds)
    return {
      ok: true,
      exists: text != null,
      message: text != null ? '连接成功，云端已有同步文件' : '连接成功，云端暂无同步文件，可以开始同步',
    }
  } catch (error) {
    return { ok: false, exists: false, message: error instanceof Error ? error.message : '连接失败' }
  }
}
