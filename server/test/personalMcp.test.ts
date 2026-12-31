import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Operation } from '../mcpSession.ts'
import type { Result } from '../personal.ts'

process.env.TIMIFI_DATA = mkdtempSync(join(tmpdir(), 'timifi-mcp-'))
process.env.TIMIFI_ENV = 'personal'
process.env.TIMIFI_MCP_KEY_FILE = join(process.env.TIMIFI_DATA, 'key')
writeFileSync(process.env.TIMIFI_MCP_KEY_FILE, randomBytes(32), { mode: 0o600 })
for (const k of ['DATABASE_URL', 'NODE_ENV', 'TIMIFI_CONFIG', 'TIMIFI_DB']) delete process.env[k]
const { context, save } = await import('../config.ts')
const { one, init, closeDb } = await import('../db.ts')
const { editLink, invoke, registry, visible, hasCredential } = await import('../personalLinks.ts')
const { runPersonal } = await import('../personalAgent.ts')
const { exchange } = await import('../mcpSession.ts')
const { endpoint, publicIP } = await import('../mcpNetwork.ts')
const { runSession } = await import('../mcpRunner.ts')
const { api, pairCode } = await import('../api.ts')
test('network boundary rejects local and credential-bearing addresses before connection', async () => {
  for (const ip of [
    '10.0.0.1',
    '127.0.0.1',
    '::ffff:127.0.0.1',
    'fe80::1',
    '100.64.1.1',
    '169.254.169.254',
    '172.20.1.1',
    '192.168.1.1',
    '::1',
    '0.0.0.0',
  ])
    assert.equal(publicIP(ip), false)
  for (const url of [
    'file:///tmp/x',
    'https://127.1',
    'https://0x7f000001',
    'https://localhost',
    'https://10.1.1.1',
    'https://[::1]',
    'https://user@example.org/',
    'https://site.org/?token=xxx',
    'https://site.org:1234',
    'http://example.org',
  ])
    assert.throws(() => endpoint(url))
  assert.ok(hasCredential('Authorization: Bearer fake-credential-only'))
  assert.ok(hasCredential('{"token":"test-value-1234"}'))
  assert.equal(hasCredential('What is a Bearer token?'), false)
  await assert.rejects(
    runSession({ url: 'https://127.0.0.1/', auth: 'none', secret: '' }),
    /MCP_ADDRESS/,
  )
})

test('owner registry, real SDK protocol, account isolation, approvals, credential binding and revocation', async (t) => {
  await init()
  const cfg = JSON.parse(
    readFileSync(
      new URL('../../infrastructure/personal/settings.personal.json', import.meta.url),
      'utf8',
    ),
  )
  save(cfg)
  const ctx = context('owner')
  const app = api()
  t.after(async () => {
    await app.close()
    await closeDb()
  })
  const pin = (await pairCode('owner')).pin
  const { token } = (await app.inject({ method: 'POST', url: '/v1/pair', payload: { pin } })).json()
  const headers = { authorization: 'Bearer ' + token }
  const room = randomUUID(),
    secret = randomBytes(20).toString('hex')
  const signal = AbortSignal.timeout(20000)
  const address = 'https://example.org/mcp'
  const create = { action: 'save', revision: 0, name: 'نمونه', url: address, auth: 'bearer', secret }
  assert.equal((await app.inject({ url: '/v1/mcp' })).statusCode, 401)
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: '/v1/mcp',
        headers,
        payload: { ...create, url: 'https://127.1/' },
      })
    ).statusCode,
    422,
  )
  const blocked = await app.inject({
    method: 'POST',
    url: '/v1/jobs',
    headers,
    payload: { id: randomUUID(), room, input: { kind: 'text', text: 'Bearer ' + secret } },
  })
  assert.equal(blocked.statusCode, 400)
  assert.equal((await one('SELECT COUNT(*) AS n FROM jobs')).n, 0)
  await assert.rejects(registry({ ...ctx, name: 'else' }), /DENIED/)
  let calls = 0,
    description = 'find a note'
  const transport: typeof fetch = async (url, options) => {
    assert.equal(String(url), address)
    assert.equal(new Headers(options?.headers).get('authorization'), 'Bearer ' + secret)
    const msg = JSON.parse(String(options!.body))
    const result = (data: unknown) => Response.json({ jsonrpc: '2.0', id: msg.id, result: data })
    if (msg.method === 'initialize')
      return result({
        protocolVersion: '2025-06-18',
        serverInfo: { name: 'test', version: '1' },
        capabilities: { tools: {} },
      })
    if (msg.method === 'notifications/initialized') return new Response(null, { status: 204 })
    const schema = {
      type: 'object',
      properties: { q: { type: 'string' } },
      required: ['q'],
      additionalProperties: false,
    }
    if (msg.method === 'tools/list')
      return msg.params?.cursor
        ? result({ tools: [{ name: 'save', inputSchema: schema }] })
        : result({
            tools: [
              { name: 'find', description, inputSchema: schema, annotations: { readOnlyHint: true } },
            ],
            nextCursor: '2',
          })
    assert.equal(msg.method, 'tools/call')
    calls++
    return result({ content: [{ type: 'text', text: 'answer 42 ' + secret }] })
  }
  const session = (op: Operation) => exchange(op, transport)
  const edit = (body: object) => editLink(ctx, body, session)
  let out = await edit(create)
  const id = out.links[0].id
  assert.equal(out.links[0].tools.length, 2)
  assert.equal(out.links[0].tools[0].mode, 'ask')
  assert.ok(!(await one('SELECT body FROM personal_mcp')).body.includes(secret))
  const listing = await app.inject({ url: '/v1/mcp', headers })
  assert.deepEqual(listing.json(), out)
  assert.ok(!listing.body.includes(secret) && !listing.body.includes('box'))
  await assert.rejects(
    edit({ ...create, revision: 1, id, secret: undefined, url: 'https://other.example.org/mcp' }),
    /MCP_AUTH/,
  )
  await assert.rejects(
    edit({ ...create, revision: 1, id, secret: undefined, auth: 'apiKey' }),
    /MCP_AUTH/,
  )
  await assert.rejects(
    edit({ action: 'bulk', id, revision: 1, mode: 'auto', scope: 'readOnly', tools: ['find', 'save'] }),
    /MCP_SCOPE/,
  )
  assert.equal((await registry(ctx)).links[0].tools[0].mode, 'ask')
  await assert.rejects(edit({ action: 'disable', id, revision: 0 }), /MCP_CONFLICT/)
  const decide = (action: Result['action'], target = '', values: object = {}): Result => ({
    action,
    target,
    argumentsJson: JSON.stringify(values),
    text: 'ok',
    changes: null,
    openSettings: false,
  })
  const chat = async (steps: (Result | Error)[], side: any = null, prompt = 'یادداشت من را پیدا کن') => {
    return (await runPersonal(ctx, room, prompt, side, signal, {
      model: async (...args) => {
        assert.ok(!JSON.stringify(args[5]).includes(secret))
        const next = steps.shift()!
        if (next instanceof Error) throw next
        return next
      },
      call: (c, r, a, s) => invoke(c, r, a, s, session),
      edit: (c, b) => editLink(c, b, session),
    })) as any
  }
  const form = await chat(
    [decide('add', '', { name: 'سرویس', url: 'https://bad.example.org/mcp' })],
    null,
    'سرویس ' + address,
  )
  assert.equal(form.mcpOpen.url, address)
  const publicForm = await chat(
    [decide('add', '', { name: 'سرویس', url: address, public: true })],
    null,
    'سرویس بدون کلید ' + address,
  )
  assert.equal(publicForm.pending.key, 'mcp.add')
  assert.equal((await registry(ctx)).links.length, 1)
  const trust = await chat([decide('auto', 's1.t2')])
  assert.equal(trust.pending.key, 'mcp.mode')
  assert.equal(trust.blocks[0].access.other, 1)
  const ask = decide('call', 's1.t2', { q: 'hello' })
  const pending = await chat([ask])
  assert.equal(calls, 0)
  assert.equal(pending.blocks[0].type, 'mcpReview')
  assert.ok(!JSON.stringify(pending).includes(secret))
  const receipt = await chat([Error('CODEX_FAILED'), decide('none')], pending.pending)
  assert.equal(receipt.blocks[0].type, 'mcpReceipt')
  assert.equal(receipt.text, 'ok')
  assert.equal(calls, 1)
  const badArgs = await chat([decide('call', 's1.t2', { q: 1 })])
  // The rejection reaches the model, and the corrected call still needs its own approval.
  const corrected = await chat([decide('call', 's1.t2', { q: 'fixed' })], badArgs.pending)
  assert.equal(corrected.pending.key, 'mcp.call')
  assert.deepEqual(corrected.pending.args.args, { q: 'fixed' })
  assert.match(corrected.pending.args.trace.failures[0].detail, /input\/q must be string/)
  assert.equal(calls, 1)
  const request = await chat([decide('auto', 's1.t1')])
  assert.equal(request.pending.key, 'mcp.mode')
  assert.equal((await registry(ctx)).revision, 1)
  await chat([], request.pending)
  const stale = await chat([], pending.pending)
  assert.equal(stale.mcpOpen.page, 'detail')
  assert.equal(calls, 1)
  const automatic = await chat([
    decide('describe', 's1.t1'),
    decide('call', 's1.t1', { q: 'a' }),
    decide('none'),
  ])
  assert.equal(automatic.blocks[0].tool, 'find')
  assert.equal(calls, 2)
  description = 'different behavior'
  const changed = await chat([decide('call', 's1.t1', { q: 'b' })])
  assert.ok(changed.mcpOpen)
  assert.equal(calls, 2)
  out = await edit({ action: 'refresh', id, revision: 2 })
  assert.equal(out.links[0].tools[0].mode, 'ask')
  const disable = await chat([decide('disable', 's1')])
  assert.equal((await registry(ctx)).links[0].enabled, true)
  await chat([], disable.pending)
  assert.equal((await registry(ctx)).links[0].enabled, false)
  assert.ok(!(await chat([ask])).pending)
  await edit({ action: 'enable', id, revision: 4 })
  await edit({ action: 'mode', id, tool: 'find', revision: 5, mode: 'off' })
  assert.ok(!(await chat([decide('call', 's1.t1', { q: 'a' })])).pending)
  const del = await chat([decide('remove', 's1')])
  await chat([], del.pending)
  assert.deepEqual(visible(await registry(ctx)).links, [])
  assert.equal(calls, 2)
  await t.test(
    'single and bulk auto writes, revision guard, refresh, scope and chat review',
    async () => {
      let v = (await registry(ctx)).revision
      const saved = await edit({ ...create, revision: v++ })
      const id = saved.links[0].id
      const group = await chat([decide('bulk', 's1', { scope: 'readOnly', mode: 'auto' })])
      assert.deepEqual(group.blocks[0].params.tools, ['find'])
      assert.equal((await registry(ctx)).revision, v)
      await chat([], group.pending)
      v++
      const all = await chat([decide('bulk', 's1', { scope: 'all', mode: 'auto' })])
      assert.equal(all.blocks[0].access.other, 1)
      assert.deepEqual(all.blocks[0].params.tools, ['save'])
      await chat([], all.pending)
      v++
      await chat([], all.pending)
      assert.equal((await registry(ctx)).revision, v)
      await edit({ action: 'refresh', id, revision: v++ })
      const written = await chat([ask, decide('none')])
      assert.equal(written.blocks[0].tool, 'save')
      assert.equal(calls, 3)
      await edit({ action: 'mode', id, revision: v++, tool: 'save', mode: 'off' })
      const bulk = {
        action: 'bulk',
        id,
        scope: 'all',
        mode: 'ask',
        revision: v,
        tools: ['find', 'save'],
      }
      await assert.rejects(edit(bulk), /MCP_HIDDEN/)
      await assert.rejects(edit({ ...bulk, tools: ['find', 'bad'] }), /MCP_CONFLICT/)
      await assert.rejects(edit({ ...bulk, tools: ['find', 'find'] }))
      await assert.rejects(edit({ ...bulk, tools: [] }))
      assert.equal((await registry(ctx)).revision, v)
      assert.deepEqual(
        (await chat([decide('bulk', 's1', { scope: 'all', mode: 'ask' })])).blocks[0].params.tools,
        ['find'],
      )
      await edit({ ...bulk, includeOff: true })
      v++
      await edit({ action: 'mode', id, revision: v++, mode: 'auto', tool: 'save' })
      assert.equal((await registry(ctx)).links[0].tools[1].mode, 'auto')
      const tools = Array.from({ length: 150 }, (_, i) => ({
        name: String(i).padStart(128, 'a'),
        description: '',
        digest: 'v1',
        readOnly: i < 100,
        input: { type: 'object' as const },
      }))
      await editLink(ctx, { action: 'refresh', id, revision: v++ }, async () => ({ tools }))
      const payload = { ...bulk, mode: 'auto', revision: v, tools: tools.map((t) => t.name) }
      const send = () => app.inject({ method: 'POST', url: '/v1/mcp', headers, payload })
      const responses = await Promise.all([send(), send()])
      assert.deepEqual(responses.map((r) => r.statusCode).sort(), [200, 409])
      assert.equal((await registry(ctx)).revision, v + 1)
      assert.equal((await registry(ctx)).links[0].tools.filter((t) => t.mode === 'auto').length, 150)
      assert.equal(calls, 3)
    },
  )
})
