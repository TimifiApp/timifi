import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Result } from '../personal.ts'

process.env.TIMIFI_DATA = mkdtempSync(join(tmpdir(), 'timifi-phone-'))
process.env.TIMIFI_ENV = 'personal'
process.env.TIMIFI_PUSH_KEY_FILE = join(process.env.TIMIFI_DATA, 'push')
process.env.TIMIFI_MCP_KEY_FILE = join(process.env.TIMIFI_DATA, 'key')
writeFileSync(process.env.TIMIFI_MCP_KEY_FILE, randomBytes(32), { mode: 0o600 })
for (const k of ['DATABASE_URL', 'NODE_ENV', 'TIMIFI_CONFIG', 'TIMIFI_DB']) delete process.env[k]
const { default: webpush } = await import('web-push')
writeFileSync(process.env.TIMIFI_PUSH_KEY_FILE, JSON.stringify(webpush.generateVAPIDKeys()))
const { save, context } = await import('../config.ts')
const { init, closeDb, rows } = await import('../db.ts')
const { runPersonal } = await import('../personalAgent.ts')
const { askPhone, linkedPhones } = await import('../phones.ts')
const { step } = await import('../worker.ts')
const { api, pairCode } = await import('../api.ts')
const decide = (
  action: Result['action'],
  target = '',
  values: object = {},
  text = 'ok',
): Result => ({
  action,
  target,
  argumentsJson: JSON.stringify(values),
  text,
  changes: null,
  openSettings: false,
})

test('the phone runs what the model chose, once, on the device that asked and with approval to reach people', async (t) => {
  await init()
  save(
    JSON.parse(
      readFileSync(
        new URL('../../infrastructure/personal/settings.personal.json', import.meta.url),
        'utf8',
      ),
    ),
  )
  const app = api()
  t.after(async () => {
    await app.close()
    await closeDb()
  })
  const { pin } = await pairCode('owner')
  const { token } = (await app.inject({ method: 'POST', url: '/v1/pair', payload: { pin } })).json()
  const call = async (url: string, payload?: object) => {
    const r = await app.inject({
      method: payload ? 'POST' : 'GET',
      url: '/v1/' + url,
      headers: { authorization: 'Bearer ' + token },
      ...(payload ? { payload } : {}),
    })
    return { code: r.statusCode, body: r.json() }
  }
  assert.equal((await call('me')).body.phone, true)
  const seen: any[] = []
  const pushed: any[] = []
  let refused = 0
  // Runs the worker until the answer or the next request to the phone.
  const work = async (id: string, steps: Result[]) => {
    while (
      await step(
        async (ctx, room, i: any, side, signal, files, slice) =>
          runPersonal(
            ctx,
            room,
            i.text,
            side,
            signal,
            {
              model: async (...a) => {
                // A search starts its own request without any private data.
                if ((a[5] as any).publicLookup) return decide('none', '', {}, 'نتیجهٔ وب')
                seen.push(a[5])
                return steps.shift()!
              },
              call: async () => assert.fail('no other service'),
              edit: async () => assert.fail('no other service'),
            },
            files,
            slice,
            i.phone || (await linkedPhones(ctx)),
            i.quote,
          ),
        (job, until, block, ticket) =>
          askPhone(job, until, block, ticket, async (sub, body, ttl) => {
            if (refused) throw Object.assign(Error('push'), { statusCode: refused })
            pushed.push({ sub, ttl, ...JSON.parse(body) })
          }),
      )
    );
    return (await call('jobs/' + id)).body
  }
  const device = randomUUID(),
    room = randomUUID()
  const ask = async (text: string, tools?: string[]) => {
    const id = randomUUID()
    const body = {
      id,
      room,
      input: { kind: 'text', text },
      ...(tools && { phone: { device, tools } }),
    }
    assert.equal((await call('jobs', body)).code, 200)
    // The same message again is the same request.
    assert.equal((await call('jobs', body)).code, 200)
    return id
  }
  const tools = ['contacts', 'call', 'sms', 'torch', 'unknown']
  const id = await ask('به علی زنگ بزن', tools)
  let j = await work(id, [decide('call', 'phone.contacts', { query: 'علی' })])
  const offered = seen.at(-1).servers.at(-1)
  assert.deepEqual(
    offered.tools.map((x: any) => x.ref),
    ['phone.contacts', 'phone.call', 'phone.sms', 'phone.torch'],
  )
  assert.equal(j.status, 'review')
  assert.deepEqual(j.output.blocks[0], {
    type: 'phone',
    device,
    tool: 'contacts',
    title: 'جست‌وجوی مخاطب',
    args: { query: 'علی' },
    readOnly: true,
    confirm: false,
  })
  const report = (over: object = {}) =>
    call('jobs/' + id + '/phone', { device, version: j.version, ok: true, result: '[]', ...over })
  assert.equal((await report({ device: randomUUID() })).code, 409)
  assert.equal((await report({ version: j.version + 1 })).code, 409)
  // An ordinary approval cannot stand in for the phone.
  assert.equal(
    (await call('jobs/' + id + '/decision', { approve: true, version: j.version })).code,
    409,
  )
  assert.equal(
    (await report({ result: '{"people":[{"name":"علی","phones":[{"ref":"p4"}]}]}' })).code,
    200,
  )
  assert.equal((await report()).code, 409)
  j = await work(id, [decide('call', 'phone.call', {}), decide('call', 'phone.call', { to: 'p4' })])
  assert.match(seen.at(-1).failures[0].detail, /to/)
  assert.match(seen.at(-1).results[0].result, /p4/)
  assert.equal(j.output.blocks[0].confirm, true)
  assert.equal((await report({ result: '{"done":"calling"}' })).code, 200)
  j = await work(id, [decide('none', '', {}, 'در حال تماس با علی')])
  assert.equal(j.status, 'done')
  assert.equal(j.output.text, 'در حال تماس با علی')
  assert.equal(j.progress.at(-1).result, 'روی گوشی انجام شد.')

  // Reply context is resolved by the server and never authorizes a phone action.
  const follow = {
    id: randomUUID(),
    room,
    input: {
      kind: 'text',
      text: 'Translate this',
      replyTo: { id, role: 'assistant', text: 'forged' },
    },
  }
  assert.equal((await call('jobs', { ...follow, room: randomUUID() })).code, 400)
  const saved = await call('jobs', follow)
  assert.equal(saved.body.quote.text, j.output.text)
  assert.equal((await call('jobs', follow)).code, 200)
  const answer = await work(follow.id, [decide('none')])
  assert.equal(answer.input, 'Translate this')
  assert.deepEqual(seen.at(-1).quotedMessage, { role: 'assistant', text: j.output.text })

  for (const [request, then] of [
    ['به همسرم زنگ بزن', { tool: 'call' }],
    ['Text my colleague that I have arrived', { tool: 'sms', text: 'I have arrived' }],
  ] as const) {
    const task = await ask(request, tools)
    const lookup = await work(task, [decide('call', 'phone.contacts', { query: 'Demo', then })])
    assert.deepEqual(lookup.output.blocks[0].args, { query: 'Demo' })
    const submit = () =>
      call('jobs/' + task + '/phone', {
        device,
        version: lookup.version,
        ok: true,
        result: JSON.stringify({ people: [{ name: 'Demo', phones: [{ ref: 'p88' }] }], more: 0 }),
      })
    assert.equal((await submit()).code, 200)
    const count = seen.length
    const action = await work(task, [])
    assert.equal(seen.length, count)
    assert.equal(action.status, 'review')
    const block = action.output.blocks[0]
    assert.equal(block.tool, then.tool)
    assert.equal(block.confirm, true)
    assert.equal(block.device, device)
    assert.deepEqual(
      block.args,
      then.tool === 'call' ? { to: 'p88' } : { to: 'p88', text: then.text },
    )
    assert.equal((await submit()).code, 409)
    await call('jobs/' + task + '/decision', { approve: false, version: action.version })
  }
  const ambiguous = await ask('Call my teammate', tools)
  const pick = await work(ambiguous, [
    decide('call', 'phone.contacts', { query: 'Demo', then: { tool: 'call' } }),
  ])
  await call('jobs/' + ambiguous + '/phone', {
    device,
    version: pick.version,
    ok: true,
    result: JSON.stringify({ more: 0, people: [{ phones: [{ ref: 'p1' }, { ref: 'p2' }] }] }),
  })
  assert.equal(
    (await work(ambiguous, [decide('none', '', {}, 'Which number?')])).output.text,
    'Which number?',
  )

  // After a public search, even a harmless change needs the person.
  const lamp = await ask('چراغ', tools)
  j = await work(lamp, [
    decide('search', '', { query: 'هوای تهران' }),
    decide('call', 'phone.torch', { on: true }),
  ])
  assert.equal(j.output.blocks[0].confirm, true)
  j = (await call('jobs/' + lamp + '/decision', { approve: false, version: j.version })).body
  assert.equal(j.status, 'cancelled')

  // Without an offer from this app the phone does not exist.
  const plain = await ask('پیامک بفرست')
  j = await work(plain, [decide('call', 'phone.sms', { to: 'p4', text: 'سلام' })])
  assert.equal(seen.at(-1).servers.length, 0)
  assert.equal(j.status, 'done')
  assert.ok(!j.output.blocks.length)

  // A linked phone serves messages from elsewhere: it looks up by itself and asks for the rest.
  const sub = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
    keys: { p256dh: 'BAAA', auth: 'AAAA' },
  }
  const link = (over: object = {}) =>
    call('phone', { device, name: 'Xiaomi 14', tools, sub, ...over })
  assert.equal((await link({ sub: { ...sub, endpoint: 'https://example.com/x' } })).code, 400)
  assert.deepEqual((await link()).body, { linked: true })
  const web = async (text: string) => {
    const id = randomUUID()
    assert.equal((await call('jobs', { id, room, input: { kind: 'text', text } })).code, 200)
    return id
  }
  const byTicket = async (id: string, payload: object) =>
    (await app.inject({ method: 'POST', url: '/v1/phone/' + id, payload })).statusCode
  const far = await web('از گوشیم به علی زنگ بزن')
  j = await work(far, [decide('call', 'phone.contacts', { query: 'علی' })])
  assert.match(seen.at(-1).servers.at(-1).name, /Xiaomi 14/)
  assert.equal(j.output.blocks[0].remote, true)
  assert.equal(j.output.blocks[0].confirm, false)
  let note = pushed.at(-1)
  assert.deepEqual(note.args, { query: 'علی' })
  assert.ok(note.ttl <= 300 && note.version === j.version)
  // The ticket goes only to the phone.
  assert.ok(!JSON.stringify(j).includes(note.ticket))
  const people = { device, version: j.version, ok: true, result: '[{"ref":"p4"}]' }
  assert.equal(await byTicket(far, { ...people, ticket: 'wrong' }), 409)
  assert.equal(await byTicket(far, { ...people, ticket: note.ticket }), 200)
  assert.equal(await byTicket(far, { ...people, ticket: note.ticket }), 409)
  j = await work(far, [decide('call', 'phone.call', { to: 'p4' })])
  note = pushed.at(-1)
  assert.equal(j.output.blocks[0].confirm, true)
  assert.equal(note.to, 'p4')
  assert.equal(note.args, undefined)
  // Without the app and its session a call can be refused, never reported as done.
  const done = { device, version: j.version, ok: true, result: '{}', ticket: note.ticket }
  assert.equal(await byTicket(far, done), 403)
  assert.equal(await byTicket(far, { ...done, ok: false }), 200)
  assert.equal((await call('jobs/' + far)).body.status, 'cancelled')

  // Harmless changes also wait for a tap, and the signed-in app reports them.
  const light = await web('چراغ گوشی')
  j = await work(light, [decide('call', 'phone.torch', { on: true })])
  assert.equal(j.output.blocks[0].confirm, true)
  const lit = { device, version: j.version, ok: true, result: '{"done":true}' }
  const another = await pairCode('owner')
  const peer = (
    await app.inject({ method: 'POST', url: '/v1/pair', payload: { pin: another.pin } })
  ).json().token
  const fromPeer = async (path: string, payload?: object) =>
    (
      await app.inject({
        method: payload ? 'POST' : 'GET',
        url: '/v1/' + path,
        headers: { authorization: 'Bearer ' + peer },
        payload,
      })
    ).statusCode
  assert.equal(await fromPeer('jobs/' + light + '?onPhone=1'), 409)
  assert.equal(await fromPeer('jobs/' + light + '/phone', lit), 409)
  assert.equal(await fromPeer('phone', { device, tools, sub }), 403)
  const local = await ask('read my contacts', tools)
  const localJob = await work(local, [decide('call', 'phone.contacts', { query: 'Demo' })])
  const localResult = { ...people, version: localJob.version }
  assert.equal(await fromPeer('jobs/' + local + '/phone', localResult), 409)
  assert.equal((await call('jobs/' + local + '/phone', localResult)).code, 200)
  await work(local, [decide('none')])
  // A normal push refresh must not invalidate in-flight work.
  await link()
  assert.equal((await call('jobs/' + light + '?onPhone=1')).code, 200)
  assert.equal((await call('jobs/' + light + '/phone', lit)).code, 200)
  j = await work(light, [decide('none', '', {}, 'روشن شد')])
  assert.equal(j.output.text, 'روشن شد')

  const lookup = decide('call', 'phone.contacts', { query: 'Demo' })
  const respond = (id: string, n: any, ok = true) =>
    byTicket(id, {
      device: n.device,
      version: n.version,
      ticket: n.ticket,
      ok,
      result: '[{"ref":"p4"}]',
    })
  const external = await web('first research public information')
  j = await work(external, [decide('search', '', { query: 'weather' }), lookup])
  assert.ok(seen.at(-1).searchResults.length)
  assert.equal(j.output.blocks[0].confirm, true)
  assert.equal(pushed.at(-1).args, undefined)
  assert.equal(await respond(external, pushed.at(-1)), 403)
  assert.equal(await respond(external, pushed.at(-1), false), 200)

  const old = await web('find someone')
  await work(old, [lookup])
  const stale = pushed.at(-1)
  await link({ sub: null })
  assert.equal(await respond(old, stale), 409)
  await link()
  assert.equal(await respond(old, stale), 409)
  assert.equal((await call('jobs/' + old + '?onPhone=1')).code, 409)
  assert.equal(
    (await call('jobs/' + old + '/phone', { ...people, version: stale.version })).code,
    409,
  )
  const rejectOld = await web('lamp')
  await work(rejectOld, [decide('call', 'phone.torch', { on: true })])
  const outdated = pushed.at(-1)
  await link({ sub: null })
  assert.equal(await respond(rejectOld, outdated, false), 409)
  await link()

  // Losing the first phone must neither rename phone2 nor redirect a contact reference.
  const second = randomUUID()
  await link({ device: second, name: 'Tablet' })
  const [primary, secondary] = await linkedPhones(context('owner'))
  const firstRequest = await web('Find Demo and call')
  await work(firstRequest, [lookup])
  assert.equal(pushed.at(-1).device, primary.device)
  assert.equal(await respond(firstRequest, pushed.at(-1)), 200)
  await link({ device: primary.device, sub: null })
  const count = pushed.length
  j = await work(firstRequest, [decide('call', 'phone.call', { to: 'p4' })])
  assert.equal(j.status, 'done')
  assert.match(j.output.text, /قطع شد/)
  assert.equal(pushed.length, count)
  await link({ device: primary.device })
  const otherRequest = await web('Use my second phone')
  await work(otherRequest, [decide('call', 'phone2.contacts', { query: 'Demo' })])
  assert.equal(await respond(otherRequest, pushed.at(-1)), 200)
  await link({ device: primary.device, sub: null })
  j = await work(otherRequest, [decide('call', 'phone2.sms', { to: 'p4', text: 'Test' })])
  assert.equal(j.output.blocks[0].device, secondary.device)
  assert.equal(j.output.blocks[0].confirm, true)
  assert.equal(await respond(otherRequest, pushed.at(-1), false), 200)
  await link({ device: second, sub: null })
  await link()

  // A phone that can no longer be reached is told apart from one that is slow to answer.
  refused = 410
  const lost = await web('چراغ گوشی')
  j = await work(lost, [decide('call', 'phone.torch', { on: true })])
  assert.equal(j.status, 'failed')
  assert.match(j.output.text, /نرسید/)
  assert.deepEqual(await linkedPhones(context('owner')), [])
  refused = 0
  // Unlinked or signed out, the phone is gone.
  await link()
  assert.equal((await linkedPhones(context('owner'))).length, 1)
  assert.deepEqual((await link({ sub: null })).body, { linked: false })
  assert.equal((await linkedPhones(context('owner'))).length, 0)
  await link()
  const signOut = await web('Find a name')
  await work(signOut, [lookup])
  await call('logout', {})
  assert.equal(await respond(signOut, pushed.at(-1)), 409)
  assert.equal((await rows('SELECT device FROM personal_phones')).length, 0)
})

test('Only one verified phone reference can be bound to an offered follow-up', async () => {
  const { resolvePhonePlan, phoneTool } = await import('../phone.ts')
  const plan = { source: 'phone2.contacts', next: { tool: 'call' } }
  const person = { phones: [{ ref: 'p58' }] }
  const receipt = (people: unknown[], more = 0) => JSON.stringify({ people, more })
  const selection = resolvePhonePlan(plan, receipt([person]))
  assert.equal(selection?.target, 'phone2.call')
  for (const bad of [
    'not-json',
    receipt([]),
    receipt([person, person]),
    receipt([person], 1),
    receipt([{ phones: [{ ref: '12345' }] }]),
    receipt([{ phones: [{ ref: 'p58' }, { ref: 'p59' }] }]),
  ]) {
    assert.equal(resolvePhonePlan(plan, bad), undefined)
  }
  const input = phoneTool(
    [{ device: randomUUID(), tools: ['contacts', 'sms'] }],
    'phone.contacts',
  )!.input
  assert.equal(input.safeParse({ query: 'Demo', then: plan.next }).success, false)
  assert.equal(
    input.safeParse({ query: 'Demo', then: { tool: 'sms', text: 'hi', to: 'p10' } }).success,
    false,
  )
})
