import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.TIMIFI_DATA = mkdtempSync(join(tmpdir(), 'timifi-private-'))
delete process.env.DATABASE_URL
delete process.env.TIMIFI_DB
delete process.env.NODE_ENV
delete process.env.TIMIFI_CONFIG
const { settings, save, context } = await import('../config.ts')
const { closeDb, init, rows } = await import('../db.ts')
const { runPersonal } = await import('../personalAgent.ts')
const { api, pairCode } = await import('../api.ts')
const { settingsFor, applySuggestion } = await import('../preferences.ts')
const { isPersonal, personalChat } = await import('../personal.ts')
test('the ChatGPT connector only works in the isolated owner profile', async (t) => {
  t.after(closeDb)
  const file = new URL('../../infrastructure/personal/settings.personal.json', import.meta.url)
  const obj = JSON.parse(readFileSync(file, 'utf8'))
  for (const name of ['staging', 'production', 'local']) {
    process.env.TIMIFI_ENV = name
    assert.equal(settings.safeParse(obj).success, false)
  }
  process.env.TIMIFI_ENV = 'personal'
  save(obj)
  const owner = context('owner')
  assert.equal(isPersonal(owner), true)
  assert.equal(owner.me.voice, true)
  // These values were stored with existing conversations. A change here hides them all.
  assert.equal(
    context('g_' + 'a'.repeat(28)).generation,
    '955093e865d8163f1f3aa8a3e2fd965f92927fb7df661ae068868a67451f6510',
  )
  const { organizations, accounts, ...rest } = obj
  const { name, organization, ...account } = accounts.owner
  // The deployed file still has the names of the first release.
  save({ ...rest, accounts: { owner: { ...account, store: name, shop: organization } } })
  for (const { generation } of [owner, context('owner')])
    assert.equal(generation, 'fcc283bbbab7c1367d66eb65723a181d40b52b2aa6557938e230947cc5a90f58')
  assert.throws(() => context('demo'), /DENIED/)
  assert.throws(
    () => personalChat({ ...owner, name: 'demo' }, [], 'test', new AbortController().signal),
    /DENIED/,
  )
  const multi = structuredClone(obj)
  multi.accounts.demo = multi.accounts.owner
  assert.equal(settings.safeParse(multi).success, false)
  const audio = structuredClone(obj)
  audio.profiles.personal.speech = 'owner_chat'
  assert.equal(settings.safeParse(audio).success, false)
  const key = structuredClone(obj)
  key.models.owner_chat.key = 'TIMIFI_KEY_INVALID'
  assert.equal(settings.safeParse(key).success, false)
  await init()
  const app = api()
  t.after(() => app.close())
  const pin = (await pairCode('owner')).pin
  const login = (await app.inject({ method: 'POST', url: '/v1/pair', payload: { pin } })).json()
  const headers = { authorization: 'Bearer ' + login.token, origin: 'https://timifi.ir' }
  {
    const book = async (body?: object) =>
      app.inject({ method: body ? 'POST' : 'GET', url: '/v1/memory', headers, payload: body })
    assert.equal((await app.inject({ method: 'GET', url: '/v1/memory' })).statusCode, 401)
    assert.equal((await book()).json().items.length, 0)
    const prompt = 'گزارش‌ها رو همیشه در reports.example.org می‌خونم'
    const proposal = {
      text: 'گزارش‌ها در reports.example.org هستند.',
      category: 'tool',
      evidence: 'گزارش‌ها رو همیشه در reports.example.org',
      replaceId: '',
    }
    const { learn, memories } = await import('../memory.ts')
    const turn = (room: string, input: string, expected: number | null) =>
      runPersonal(owner, room, input, null, new AbortController().signal, {
        model: async (_ctx, _history, _prompt, _signal, _preferences, meta) => {
          if (expected === null) assert.equal(meta?.memory, undefined)
          else assert.equal((meta?.memory as any[]).length, expected)
          return {
            action: 'none',
            text: 'ok',
            changes: null,
            openSettings: false,
            argumentsJson: '{}',
            target: '',
            memories: [
              proposal,
              proposal,
              { ...proposal, text: 'invented.example.net' },
              { ...proposal, evidence: 'absent', text: 'invented' },
            ],
          }
        },
        call: async () => {
          throw Error('unexpected')
        },
        edit: async () => {
          throw Error('unexpected')
        },
      })
    await turn('a', prompt, 0)
    const learned = (await book()).json()
    assert.equal(learned.items.length, 1)
    assert.equal(learned.items[0].manual, false)
    assert.equal(learned.items[0].text, proposal.text)
    assert.equal(learned.items[0].evidence, undefined)
    await turn('b', 'سایت گزارش‌ها؟', 1)
    const id = learned.items[0].id
    for (const text of [
      'password: unsafe',
      'رمز من ۱۲۳',
      'https://example.org/?token=foo',
      '+1 212 123 4567',
    ])
      assert.equal(
        (await book({ op: 'save', revision: 1, item: { category: 'about', text } })).statusCode,
        400,
      )
    const updated = (
      await book({ op: 'save', id, revision: 1, item: { category: 'tool', text: 'در سایت شخصی' } })
    ).json()
    await learn(owner.name, updated, prompt, [{ ...proposal, replaceId: id }])
    assert.equal((await memories(owner.name)).items[0].text, 'در سایت شخصی')
    assert.equal((await book({ op: 'delete', id, revision: 1 })).statusCode, 409)
    assert.equal((await book({ op: 'delete', id, revision: 2 })).statusCode, 200)
    await learn(owner.name, updated, prompt, [proposal])
    assert.equal((await memories(owner.name)).items.length, 0)
    await book({ op: 'toggle', enabled: false, revision: 3 })
    await turn('c', prompt, null)
    assert.equal((await memories(owner.name)).items.length, 0)
    await book({ op: 'toggle', enabled: true, revision: 4 })
  }
  const post = (revision: number, patch: object) =>
    app.inject({ method: 'POST', url: '/v1/preferences', headers, payload: { revision, patch } })
  assert.equal(login.me.preferences.values.userProfile, null)
  assert.equal((await post(0, { userProfile: { given: '', family: 'Example' } })).statusCode, 400)
  assert.equal(
    (await post(0, { userProfile: { given: 'bad\nlabel', family: '' } })).statusCode,
    400,
  )
  assert.equal(login.me.preferences.values.accent, 'iris')
  assert.deepEqual(login.me.modelChoices, ['gpt-6.1-terra', 'gpt-6.2-sol', 'gpt-6.3-astra'])
  assert.equal(login.me.preferences.values.modelChoice, 'gpt-6.2-sol')
  assert.equal(login.me.preferences.values.effort, 'medium')
  assert.equal((await post(0, { modelChoice: '--config' })).statusCode, 400)
  assert.equal((await post(0, { effort: 'max' })).statusCode, 400)
  assert.equal(
    (await app.inject({ method: 'POST', url: '/v1/preferences', payload: {} })).statusCode,
    401,
  )
  assert.equal((await post(0, { admin: true })).statusCode, 400)
  assert.equal((await post(0, { tone: 'loud' })).statusCode, 400)
  assert.equal((await post(0, { context: false, accent: 'blue' })).statusCode, 200)
  assert.equal((await post(0, { accent: 'jade' })).statusCode, 409)
  const before = await settingsFor(owner.name)
  assert.equal(before.values.context, false)
  const result = {
    text: 'ok',
    openSettings: false,
    changes: { accent: 'jade', replyStyle: 'concise' },
  }
  const bad = await applySuggestion(owner.name, before, {
    ...result,
    changes: { servers: [], accent: 'rose' },
  })
  assert.equal(bad.settingsChange, undefined)
  const done = await applySuggestion(owner.name, before, result)
  assert.equal(done.settingsChange?.revision, 2)
  assert.deepEqual(done.settingsChange?.undo, { accent: 'blue', replyStyle: 'balanced' })
  assert.equal((await applySuggestion(owner.name, before, result)).settingsChange, undefined)
  const me = async () => (await app.inject({ url: '/v1/me', headers })).json()
  assert.equal((await me()).preferences.values.accent, 'jade')
  assert.equal((await post(2, done.settingsChange!.undo)).statusCode, 200)
  assert.deepEqual((await me()).preferences.values, before.values)
  assert.equal((await post(2, done.settingsChange!.undo)).statusCode, 409)
  assert.equal((await me()).scope, login.me.scope)
  const defaults = { assistantName: 'تیمیفی', assistantTitle: 'دستیار شخصی' }
  const { assistantName, assistantTitle, ...old } = before.values
  await rows(
    'UPDATE personal_preferences SET body=? WHERE account=?',
    JSON.stringify(old),
    owner.name,
  )
  const legacy = (await me()).preferences
  assert.deepEqual(legacy.values, { ...old, ...defaults })
  for (const bad of [
    { assistantName: 'A'.repeat(33) },
    { assistantName: 'x\ny' },
    { assistantTitle: '\u202Ehidden' },
    { assistantTitle: 'ن'.repeat(65) },
  ]) {
    assert.equal((await post(legacy.revision, bad)).statusCode, 400)
  }
  const patch = {
    userProfile: { given: 'محمد رضا', family: 'نیک‌نام' },
    assistantName: ' آیلا ',
    assistantTitle: 'همراه من',
    modelChoice: 'gpt-6.3-astra',
    effort: 'high',
  }
  const saved = (await post(legacy.revision, patch)).json()
  assert.deepEqual((await me()).preferences.values.userProfile, patch.userProfile)
  assert.equal(saved.values.assistantName, 'آیلا')
  assert.equal(saved.values.assistantTitle, patch.assistantTitle)
  assert.equal((await me()).preferences.values.modelChoice, patch.modelChoice)
  assert.equal((await me()).preferences.values.effort, patch.effort)
  assert.equal(saved.values.context, false)
  const reply = await runPersonal(
    owner,
    'r',
    'اسم تو نوا باشه و عنوانت همیار روزانه',
    null,
    new AbortController().signal,
    {
      model: async (_ctx, _history, _prompt, _signal, preferences) => {
        assert.equal(preferences?.assistantName, 'آیلا')
        return {
          action: 'none',
          openSettings: false,
          changes: { assistantName: 'نوا', assistantTitle: 'همیار روزانه' },
          text: 'انجام شد',
          argumentsJson: '{}',
          target: '',
        }
      },
      call: async () => {
        throw Error('unexpected call')
      },
      edit: async () => {
        throw Error('unexpected edit')
      },
    },
  )
  assert.ok('settingsChange' in reply && reply.settingsChange)
  const applied = reply.settingsChange as { undo: object; revision: number }
  assert.deepEqual(applied.undo, { assistantName: 'آیلا', assistantTitle: 'همراه من' })
  assert.equal((await me()).preferences.values.assistantName, 'نوا')
  assert.equal((await post(applied.revision, applied.undo)).statusCode, 200)
  assert.deepEqual((await me()).preferences.values, saved.values)
  const reset = await post((await me()).preferences.revision, {
    assistantName: '',
    assistantTitle: '',
  })
  assert.deepEqual(reset.json().values, {
    ...legacy.values,
    userProfile: patch.userProfile,
    modelChoice: patch.modelChoice,
    effort: patch.effort,
  })
  assert.equal(legacy.values.assistantIcon, 'timifi')
  assert.equal(
    (await post(reset.json().revision, { assistantIcon: 'https://example.org/p.png' })).statusCode,
    400,
  )
  assert.equal((await post(reset.json().revision, { assistantIcon: 'spark' })).statusCode, 200)
  assert.equal((await me()).preferences.values.assistantIcon, 'spark')
  assert.equal((await me()).scope, login.me.scope)
  const { loadParts, cleanFiles } = await import('../attachments.ts')
  const id = crypto.randomUUID(),
    room = crypto.randomUUID()
  const data = Buffer.from('label,price\nexample,13571').toString('base64')
  const send = (name: string) =>
    app.inject({
      method: 'POST',
      url: '/v1/jobs',
      headers,
      payload: {
        id,
        room,
        input: { kind: 'text', text: 'جمع کن' },
        attachments: [{ name, kind: 'text', data }],
      },
    })
  assert.equal((await send('file.exe')).statusCode, 422)
  const job = await send('list.csv')
  assert.equal(job.statusCode, 200)
  assert.equal(job.json().files[0].name, 'list.csv')
  const digest = (
    await rows('SELECT digest FROM personal_files WHERE account=? AND job=?', owner.name, id)
  )[0].digest
  const files = await loadParts(owner.name, id, digest)
  assert.match(files[0].text!, /13571/)
  await assert.rejects(loadParts('other', id, digest), /EXPIRED/)
  await assert.rejects(loadParts(owner.name, id, 'other'), /EXPIRED/)
  const archive = await app.inject({
    url: '/v1/jobs?before=' + (Date.now() + 5000) + '&cursor=' + id,
    headers,
  })
  assert.equal(archive.json()[0].id, id)
  assert.ok(
    !archive.body.includes('13571') &&
      !archive.body.includes(data) &&
      !archive.body.includes(digest),
  )
  const response = await runPersonal(
    owner,
    room,
    'جمع کن',
    null,
    new AbortController().signal,
    {
      model: async (_ctx, _history, _prompt, _signal, _preferences, mcp) => {
        assert.match(JSON.stringify(mcp), /13571/)
        return {
          text: 'ok',
          openSettings: true,
          action: 'none',
          changes: { assistantName: 'Other' },
          argumentsJson: '{}',
          target: '',
        }
      },
      edit: async () => {
        throw Error('no edit')
      },
      call: async () => {
        throw Error('no call')
      },
    },
    files,
  )
  assert.deepEqual(response, { text: 'ok', blocks: [] })
  assert.equal((await me()).preferences.values.assistantName, legacy.values.assistantName)
  await rows("UPDATE jobs SET status='done' WHERE id=?", id)
  await cleanFiles()
  await assert.rejects(loadParts(owner.name, id, digest), /EXPIRED/)
  const { withinRequest, invocation } = await import('../inference.ts')
  const { recordUsage, usageFor } = await import('../usage.ts')
  const roomId = crypto.randomUUID(),
    otherRoom = crypto.randomUUID()
  const model = (room: string, payload?: any) =>
    app.inject({
      method: payload ? 'POST' : 'GET',
      url: '/v1/rooms/' + room + '/model',
      headers,
      payload,
    })
  const choice = { modelChoice: 'gpt-6.1-terra', effort: 'low' }
  assert.equal((await model(roomId, { choice, revision: 0 })).json().effective.source, 'room')
  assert.equal((await model(roomId, { choice: null, revision: 0 })).statusCode, 409)
  assert.equal((await model(otherRoom)).json().choice, null)
  assert.equal(
    (await model(otherRoom, { revision: 0, choice: { ...choice, effort: 'ultra' } })).statusCode,
    400,
  )
  const postTurn = (job: string) =>
    app.inject({
      method: 'POST',
      url: '/v1/jobs',
      headers,
      payload: { id: job, room: roomId, input: { kind: 'text', text: 'hello' } },
    })
  const original = crypto.randomUUID(),
    next = crypto.randomUUID()
  assert.equal((await postTurn(original)).json().inference.modelChoice, choice.modelChoice)
  assert.equal(
    (await model(roomId, { revision: 1, choice: null })).json().effective.source,
    'account',
  )
  assert.equal((await postTurn(original)).json().inference.effort, 'low')
  assert.equal((await postTurn(next)).json().inference.effort, 'high')
  const jobs = await rows('SELECT * FROM jobs WHERE id IN (?,?)', original, next)
  await Promise.all(
    jobs.map((job) =>
      withinRequest(owner, job, async () => {
        const settings = invocation.getStore()!.settings!
        await recordUsage(
          owner.name,
          settings.modelChoice,
          { input: 9, output: 3 },
          Date.now(),
          settings.effort,
        )
      }),
    ),
  )
  const calls = (await usageFor(owner.name)).recent
  const first = calls.find((r) => r.request === original)
  assert.ok(first)
  assert.deepEqual(
    [first.model, first.effort, first.source, first.input],
    ['gpt-6.1-terra', 'low', 'room', 9],
  )
  assert.equal(calls.find((r) => r.request === next)?.effort, 'high')
})
