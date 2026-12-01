import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// The registry is also loaded by edge/Node forwarding code. It must stay DOM-free.
const hook = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'linkedom') throw new Error('Source registry unexpectedly loads the client DOM parser')
    return nextResolve(specifier, context)
  },
})
try {
  const { findSource, offsetPageRequest, pagingStrategyOf, SOURCES } = await import('../src/sources/registry')
  // 内置源已移除；用自建 web-catalog 源继续校验分页与查找，不再假定 SOURCES 非空。
  assert.equal(SOURCES.length, 0)
  const source = {
    id: 'custom_boundary01',
    name: 'Boundary Feed',
    label: '边界',
    group: 'custom' as const,
    kind: 'web-catalog' as const,
    url: 'https://example.test/list/',
    enabled: true,
    isCustom: true,
  }
  assert.equal(findSource(source.id, [source])?.id, source.id)
  assert.equal(offsetPageRequest(source, 0).url, source.url)
  assert.equal(pagingStrategyOf(source), 'upstream-offset')
  console.log('site catalog shared registry DOM boundary: ok')
} finally {
  hook.deregister()
}
