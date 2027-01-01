import { results } from './pages.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { exchange } from '../../server/mcpSession.ts'
import { gateway } from '../gateway.ts'
import { paziresh24 } from '../connectors/paziresh24/index.ts'

test('Timifi discovery and approved call via injected local transport', async (t) => {
  const secret = 'b'.repeat(48)
  const server = gateway([paziresh24(async () => results('نمونه'))], [secret])
  server.listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  await once(server, 'listening')
  const op = { auth: 'bearer', secret, url: 'https://example.org/paziresh24/mcp' }
  const local = (target, init) =>
    fetch('http://127.0.0.1:' + server.address().port + new URL(target).pathname, init)
  const { tools } = await exchange(op, local)
  const tool = tools.find((t) => t.name === 'paziresh24_search_doctors')
  assert.ok(tool.readOnly)
  const { result } = await exchange(
    { ...op, invoke: { name: tool.name, digest: tool.digest, args: { query: 'نمونه' } } },
    local,
  )
  assert.equal(JSON.parse(result).results[0].label, 'پزشک نمونه')
})
