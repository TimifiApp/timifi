import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { gateway } from '../gateway.ts'
import { paziresh24, details, doctors } from '../connectors/paziresh24/index.ts'
import { reader, type Connector } from '../sdk/index.ts'
import { bio, results } from './pages.ts'
const listing = results('کیان', 'tehran')
const key = 'a'.repeat(48)
const other: Connector = {
  id: 'library',
  title: 'Library',
  register(server) {
    reader(server, 'library_books', 'Available books', {}, async () => ({ books: [] }))
  },
}

test('public pages do not treat missing evidence as zero results', () => {
  assert.throws(() => doctors(listing, 'دیگر', 1, 'tehran'))
  assert.throws(() => doctors(listing, 'کیان', 1, 'shiraz'))
  assert.throws(() => doctors(results('قلب', '', [], 10), 'قلب', 1))
  assert.throws(() =>
    doctors(
      results('قلب', '', [{ type: 'doctor', title: 'test', url: 'https://example.com/dr/doc' }]),
      'قلب',
      1,
    ),
  )
  assert.deepEqual(doctors(results('قلب', '', []), 'قلب', 1), [])
  const target = new URL('https://www.paziresh24.com/dr/example/')
  assert.throws(() => details('<h1>Access denied</h1>', target))
  assert.throws(() => details(bio, new URL('/dr/other/', target)))
  assert.deepEqual(details(bio, target), {
    heading: 'پزشک نمونه',
    medicalCode: '123',
    specialties: ['پزشک عمومی'],
    addresses: ['مطب نمونه'],
  })
})

test('stateless authenticated discovery, scoped tools, profile and denied actions', async (t) => {
  const seen: URL[] = []
  const app = gateway(
    [
      paziresh24(async (url) => {
        seen.push(url)
        return url.pathname.startsWith('/s/') ? listing : bio
      }),
      other,
    ],
    [key],
  )
  app.listen(0, '127.0.0.1')
  t.after(() => {
    app.close()
    app.closeAllConnections()
  })
  await once(app, 'listening')
  const addr = app.address()
  assert.ok(addr && typeof addr === 'object')
  const base = 'http://127.0.0.1:' + addr.port
  const headers = { Authorization: 'Bearer ' + key }
  assert.equal((await fetch(base + '/mcp', { method: 'POST' })).status, 401)
  assert.equal(
    (
      await fetch(base + '/mcp', {
        method: 'POST',
        headers: { ...headers, Origin: 'https://example.com' },
      })
    ).status,
    403,
  )
  assert.equal(
    (await fetch(base + '/mcp', { method: 'POST', headers, body: 'x'.repeat(34000) })).status,
    413,
  )
  async function connect(path: string) {
    const client = new Client({ name: 'test', version: '1' })
    await client.connect(
      new StreamableHTTPClientTransport(new URL(base + path), { requestInit: { headers } }),
    )
    t.after(() => client.close())
    return client
  }
  assert.equal((await (await connect('/mcp')).listTools()).tools.length, 3)
  const client = await connect('/paziresh24/mcp')
  const list = await client.listTools()
  assert.equal(list.tools.length, 2)
  assert.ok(list.tools.every((tool) => tool.annotations?.readOnlyHint))
  const call = (name: string, args: Record<string, unknown>) =>
    client.callTool({ name, arguments: args })
  const search = await call('paziresh24_search_doctors', { query: 'کیان', city: 'tehran' })
  assert.deepEqual((search.structuredContent as any)?.results, [
    {
      url: 'https://www.paziresh24.com/dr/example/',
      label: 'پزشک نمونه',
      specialty: 'پزشک عمومی',
      address: '',
    },
  ])
  assert.equal(seen[0].searchParams.get('text'), 'کیان')
  const profile = await call('paziresh24_get_profile', { url: '/dr/example/' })
  assert.deepEqual((profile.structuredContent as any)?.addresses, ['مطب نمونه'])
  for (const url of ['https://example.org/dr/doc', '/dr/a%2fb', '/admin', 'http://127.0.0.1/dr/doc'])
    assert.ok((await call('paziresh24_get_profile', { url })).isError)
  assert.ok((await call('paziresh24_book', {})).isError)
  assert.ok((await call('library_books', {})).isError)
  assert.equal(seen.length, 2)
})
