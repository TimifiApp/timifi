import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { gateway } from '../gateway.ts'
import { aparat } from '../connectors/aparat/index.ts'
import { personalCatalog } from '../sdk/personal.ts'
import { relay, fingerprint } from '../core/relay.ts'
import type { Connector } from '../sdk/index.ts'

async function start(t: TestContext, service: Connector) {
  const server = gateway([service], ['x'.repeat(40)])
  server.listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  await once(server, 'listening')
  const addr = server.address()
  assert.ok(addr && typeof addr !== 'string')
  return async (name?: string, args = {}) => {
    const res = await fetch('http://127.0.0.1:' + addr.port + '/' + service.id + '/mcp', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + 'x'.repeat(40),
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 1,
        jsonrpc: '2.0',
        method: name ? 'tools/call' : 'tools/list',
        params: name ? { name, arguments: args } : {},
      }),
    })
    assert.equal(res.status, 200)
    return (await res.json()).result
  }
}
test('Aparat returns only public metadata and reads a canonical video ID', async (t) => {
  const row = {
    uid: 'ab12',
    title: ' آموزش   موسیقی ',
    description: 'گیتار',
    process: 'done',
    isHidden: false,
    file_link: 'PRIVATE',
    ip_address: 'PRIVATE',
  }
  const urls: string[] = []
  const call = await start(
    t,
    aparat(async (url) => {
      urls.push(url.href)
      return url.pathname.includes('/videobysearch/')
        ? {
            videobysearch: [
              row,
              row,
              { ...row, uid: 'abcd', isHidden: true },
              { ...row, uid: 'cccc', process: 'pending' },
            ],
          }
        : { video: row }
    }),
  )
  const res = await call('aparat_search_videos', { query: 'گیتار کلاسیک' })
  assert.equal(res.structuredContent.results.length, 1)
  const [video] = res.structuredContent.results
  assert.equal(video.title, 'آموزش موسیقی')
  assert.equal(JSON.stringify(res).includes('PRIVATE'), false)
  assert.equal(
    (await call('aparat_get_video', { url: video.url + '?a=b' })).structuredContent.description,
    'گیتار',
  )
  assert.equal(urls[1], 'https://www.aparat.com/etc/api/video/videohash/ab12')
  assert.equal(
    (await call('aparat_get_video', { url: 'https://aparat.com.other/v/ab12' })).isError,
    true,
  )
  assert.equal((await call('aparat_search_videos', { query: '../etc' })).isError, true)
  assert.equal(urls.length, 2)
  assert.equal((await call('aparat_get_video', { url: 'xyz2' })).isError, true)
})
test('relay requires pinned reads, validates before call and rejects changed or sensitive responses', async (t) => {
  const tool = {
    name: 'find',
    description: 'lookup',
    inputSchema: {
      type: 'object' as const,
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
    annotations: { readOnlyHint: true },
  }
  const write = { ...tool, name: 'update', annotations: { readOnlyHint: true, destructiveHint: true } }
  const s = {
    id: 'example',
    title: 'Example',
    url: 'https://tools.example/mcp',
    header: 'Authorization' as const,
    secret: 's'.repeat(32),
    verifiedReads: { find: fingerprint(tool), update: fingerprint(write) },
  }
  let calls = 0,
    changed = false,
    leak = false
  const call = await start(
    t,
    relay(s, async (url, opts) => {
      assert.equal(String(url), s.url)
      assert.equal(opts?.redirect, 'error')
      assert.equal(new Headers(opts?.headers).get('authorization'), 'Bearer ' + s.secret)
      const { method, id } = JSON.parse(String(opts?.body))
      if (method === 'notifications/initialized') return new Response(null, { status: 202 })
      const result =
        method === 'initialize'
          ? {
              protocolVersion: '2025-03-26',
              capabilities: { tools: {} },
              serverInfo: { name: 'source', version: '1' },
            }
          : method === 'tools/list'
            ? {
                tools: [
                  changed ? { ...tool, description: 'changed' } : tool,
                  write,
                  { ...tool, name: 'other' },
                ],
              }
            : { content: [{ type: 'text', text: leak ? s.secret : 'found' }] }
      if (method === 'tools/call') calls++
      return Response.json({ jsonrpc: '2.0', id, result })
    }),
  )
  assert.deepEqual(
    (await call()).tools.map((tool: { name: string }) => tool.name),
    ['find'],
  )
  assert.equal((await call('find', { query: 12 })).isError, true)
  assert.equal((await call('update')).isError, true)
  assert.equal(calls, 0)
  assert.equal((await call('find', { query: 'garden' })).content[0].text, 'found')
  leak = true
  const bad = await call('find', { query: 'tree' })
  assert.equal(bad.isError, true)
  assert.ok(!JSON.stringify(bad).includes(s.secret))
  changed = true
  assert.equal((await call('find', { query: 'forest' })).isError, true)
  assert.equal(calls, 2)
})
test('personal catalog preserves stable IDs and limits, rejects silent removals', () => {
  const previous = [{ id: 'stable', name: 'Maps', url: 'https://maps.example/mcp', dailyLimit: 37 }]
  const feeds = [aparat(), { id: 'maps', title: 'Map', register() {} }]
  const entries = personalCatalog(
    feeds,
    previous,
    '/private/token',
    new Map([['maps', previous[0].url]]),
  )
  assert.equal(entries[1].id, 'stable')
  assert.equal(entries[1].dailyLimit, 37)
  assert.ok(entries.every((e) => e.url.startsWith('https://mcp.timifi.ir/')))
  assert.deepEqual(personalCatalog(feeds, entries, '/private/token'), entries)
  assert.throws(() => personalCatalog([aparat()], previous, '/private/token'))
})
