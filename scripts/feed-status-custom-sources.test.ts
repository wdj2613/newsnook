import assert from 'node:assert/strict'

import { buildFeedStatusList } from '../src/lib/feedStatusList'
import type { SourceStatus } from '../src/lib/types'
import type { NewsSource } from '../src/sources/registry'
import { SOURCES } from '../src/sources/registry'

console.log('Testing feed status list with custom sources...')

const custom: NewsSource = {
  id: 'custom_status01',
  name: 'Custom Status',
  label: '自测',
  group: 'custom',
  kind: 'feed',
  url: 'https://example.com/atom.xml',
  enabled: true,
  isCustom: true,
}

const statuses: Record<string, SourceStatus> = {
  [custom.id]: {
    sourceId: custom.id,
    state: 'ready',
    count: 3,
    fetchedAt: Date.now(),
  },
}

const list = buildFeedStatusList(SOURCES, [custom], statuses, new Map())
assert.ok(list.some((s) => s.sourceId === custom.id && s.state === 'ready' && s.count === 3))
// 内置源已移除（SOURCES 为空），列表应恰好只包含自建源，不出现占位项。
assert.equal(SOURCES.length, 0)
assert.deepEqual(list.map((s) => s.sourceId), [custom.id])

console.log('feed-status-custom-sources tests passed')
