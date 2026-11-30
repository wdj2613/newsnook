/**
 * WebDAV 地址规范化：坚果云账户根目录自愈为子目录，避免 PUT 404。
 * 不连真实服务，只验证纯逻辑。用法：npx tsx scripts/webdav-config.test.ts
 */
import assert from 'node:assert/strict'

import {
  DEFAULT_WEBDAV_URL,
  WEBDAV_FILENAME,
  normalizeWebDavUrl,
} from '../src/features/webdav/config'

// 默认地址必须带子目录（坚果云根目录不允许直接放文件）
assert.equal(DEFAULT_WEBDAV_URL, 'https://dav.jianguoyun.com/dav/newsnook/')
assert.equal(WEBDAV_FILENAME, 'newsnook-sync.json')

// 空地址回落到默认
assert.equal(normalizeWebDavUrl(''), DEFAULT_WEBDAV_URL)
assert.equal(normalizeWebDavUrl('   '), DEFAULT_WEBDAV_URL)

// 坚果云根地址（带/不带尾斜杠、大小写）自愈为子目录
assert.equal(normalizeWebDavUrl('https://dav.jianguoyun.com/dav/'), 'https://dav.jianguoyun.com/dav/newsnook/')
assert.equal(normalizeWebDavUrl('https://dav.jianguoyun.com/dav'), 'https://dav.jianguoyun.com/dav/newsnook/')
assert.equal(normalizeWebDavUrl('https://DAV.Jianguoyun.com/DAV/'), 'https://dav.jianguoyun.com/dav/newsnook/')

// 已带子目录的地址保持不变（幂等）
assert.equal(normalizeWebDavUrl('https://dav.jianguoyun.com/dav/newsnook/'), 'https://dav.jianguoyun.com/dav/newsnook/')
assert.equal(normalizeWebDavUrl('https://dav.jianguoyun.com/dav/myfolder/'), 'https://dav.jianguoyun.com/dav/myfolder/')

// 其它 WebDAV 服务只补尾斜杠，不强行加子目录
assert.equal(normalizeWebDavUrl('https://dav.example.com/remote.php/dav/files/user'), 'https://dav.example.com/remote.php/dav/files/user/')

// 拼接后的同步文件 URL 落在子目录内
assert.equal(
  `${normalizeWebDavUrl('https://dav.jianguoyun.com/dav/')}${WEBDAV_FILENAME}`,
  'https://dav.jianguoyun.com/dav/newsnook/newsnook-sync.json',
)

console.log('webdav-config: OK')
