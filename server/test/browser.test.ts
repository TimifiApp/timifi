import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Result } from '../personal.ts'
process.env.TIMIFI_DATA = mkdtempSync(join(tmpdir(), 'timifi-web-'))
process.env.TIMIFI_ENV = 'personal'
for (const key of ['DATABASE_URL', 'TIMIFI_DB', 'NODE_ENV', 'TIMIFI_CONFIG', 'TIMIFI_BROWSER'])
  delete process.env[key]
const { manual, browserAnswer, browser, requestedSites, siteHandoff } =
  await import('../browser.ts')
const { init, closeDb, rows } = await import('../db.ts')
const { save, context } = await import('../config.ts')
const { defaults } = await import('../preferences.ts')
const { api, pairCode, continueShared } = await import('../api.ts')
const room = randomUUID(),
  id = 'a'.repeat(32),
  rev = 'b'.repeat(32)
const origin = 'https://example.org'
test('a named login destination wins over history, current page and model suggestions', () => {
  const prompt = 'سایت my.example.org رو باز کن تا لاگین کنم'
  const current = { state: 'connected', origin: 'https://www.example.com' }
  const reply: Result = {
    action: 'browser',
    target: 'manage',
    argumentsJson: '{"url":"https://www.example.com/"}',
    changes: null,
    text: '',
    openSettings: false,
  }
  assert.deepEqual(requestedSites(prompt), ['https://my.example.org/'])
  for (const target of ['manage', 'open', 'read']) {
    const result = siteHandoff(prompt, { ...reply, target }, current)
    assert.ok(result && 'browserTarget' in result)
    assert.equal(result.browserTarget, 'https://my.example.org/')
  }
  assert.deepEqual(requestedSites('لطفاً «https://My.Example.org/path» رو باز کن.'), [
    'https://my.example.org/path',
  ])
  for (const v of [
    'test@example.com',
    'https://x.local/',
    'https://example.org/auth?token=value',
    '127.0.0.1',
    'https://other.example.com@localhost',
    'http://abc.net/',
  ]) {
    assert.deepEqual(requestedSites(v), [])
  }
  assert.equal(
    siteHandoff(
      'در example.org چه خبر است؟',
      { ...reply, target: 'read' },
      { origin, state: 'connected' },
    ),
    undefined,
  )
  assert.equal(
    siteHandoff('example.org و example.com رو باز کن', reply, current)?.browserOpen,
    false,
  )
  assert.equal(
    siteHandoff('سایت example.org رو باز نکن', { ...reply, action: 'none' }, current),
    undefined,
  )
})
test('client operations never impersonate an agent, owner, or device', () => {
  for (const op of ['execute', 'browse', 'read', 'status', 'visit', 'logout', 'prune'])
    assert.equal(manual.safeParse({ room, op }).success, false)
  for (const override of [
    { owner: 'owner' },
    { session: 'session' },
    { room: 'x' },
    { script: 'hello' },
    { rev: '' },
  ]) {
    assert.equal(
      manual.safeParse({ op: 'text', room, id, rev, value: 'synthetic', ...override }).success,
      false,
    )
  }
  for (const data of [
    { op: 'info', room },
    { op: 'forget', room, origin },
    { op: 'open', room, url: origin, mobile: true },
    { op: 'frame', room, id },
    { op: 'claim', room, id },
    { op: 'stop', room, id },
    { op: 'share', room, id, rev, remember: false },
    { op: 'share', room, id, rev, remember: true },
    { op: 'share', room, id, rev, remember: 'auto' },
    { op: 'claim', room, id, remember: 'auto' },
    { op: 'navigate', room, url: origin, mobile: false, remember: 'auto' },
    { op: 'text', room, id, rev, value: 'synthetic' },
    { op: 'scroll', room, id, rev, dy: -10 },
    { op: 'tap', room, id, rev, x: 0, y: 2 },
  ])
    assert.deepEqual(manual.parse(data), data)
  for (const extra of [{ days: 30 }, { remember: true }, { remember: 'false' }])
    assert.equal(manual.safeParse({ op: 'claim', room, id, ...extra }).success, false)
})
test('personal browser access, step-scoped decision and agent isolation', async (t) => {
  await init()
  save(
    JSON.parse(
      readFileSync(
        new URL('../../infrastructure/personal/settings.personal.json', import.meta.url),
        'utf8',
      ),
    ),
  )
  const ctx = context('owner'),
    app = api()
  t.after(async () => {
    await app.close()
    await closeDb()
  })
  const post = (path: string, payload: object, token?: string) =>
    app.inject({
      method: 'POST',
      url: '/v1/' + path,
      payload,
      headers: token ? { authorization: 'Bearer ' + token } : {},
    })
  const token = (await post('pair', { pin: (await pairCode('owner')).pin })).json().token
  assert.equal((await post('browser', { room, op: 'info' })).statusCode, 401)
  assert.equal((await post('browser', { room, op: 'info' }, token)).statusCode, 403)
  process.env.TIMIFI_BROWSER = '1'
  assert.equal((await post('browser', { room, op: 'visit' }, token)).statusCode, 400)
  const signal = new AbortController().signal
  const ref = 'c'.repeat(32)
  const page = {
    origin,
    id,
    text: 'untrusted',
    controls: [{ ref, label: 'Search', kind: 'fill' as const }],
  }
  let calls = 0
  const call: typeof browser = async (_, data) => {
    calls++
    assert.equal(data.room, room)
    return page
  }
  const output = (target: string, args: unknown): Result => ({
    target,
    action: 'browser',
    text: 'answer',
    argumentsJson: JSON.stringify(args),
    changes: null,
    openSettings: false,
  })
  const route: string[] = []
  const views = ['سبد سهام', 'ترکیب پرتفوی']
  const inspect: typeof browser = async (_, data) => {
    assert.equal(data.room, room)
    route.push(String(data.op))
    const label = views[route.length - 1]
    return {
      ...page,
      text: label || 'profit 405',
      controls: label ? [{ kind: 'click' as const, label, ref, browse: true }] : [],
    }
  }
  const agent = await browserAnswer(
    ctx,
    room,
    'وارد شدم. بررسی کن',
    output('read', {}),
    signal,
    async (_ctx, h, _prompt, _signal, _prefs, mcp) => {
      assert.deepEqual(h, [])
      assert.deepEqual(mcp?.servers, [])
      assert.equal(mcp?.canCall, false)
      return route.length < 3
        ? output('browse', { ref })
        : { ...output('', {}), action: 'none', text: 'profit 405' }
    },
    defaults,
    inspect,
    ['وضعیت سبد را ببین'],
  )
  assert.deepEqual(route, ['read', 'browse', 'browse'])
  assert.equal(agent.text, 'profit 405')
  // The browser's classification is authoritative even if the model uses "click".
  const hops: string[] = []
  const multiple = await browserAnswer(
    ctx,
    room,
    'Open both articles',
    output('read', {}),
    signal,
    async (_ctx, _h, _prompt, _signal, _preferences, mcp) => {
      if (hops.length === 4) {
        assert.deepEqual((mcp!.browser as any).earlierFindings, ['First article'])
        return { ...output('', {}), action: 'none', text: 'Both read' }
      }
      return { ...output('click', { ref }), finding: hops.length === 2 ? 'First article' : '' }
    },
    defaults,
    async (_, data) => {
      hops.push(String(data.op))
      const title = ['List', 'Article A', 'List', 'Article B'][hops.length - 1]
      return {
        ...page,
        text: title,
        controls:
          title === 'List'
            ? ['A', 'B'].map((label) => ({
                kind: 'click' as const,
                ref: label === (hops.length === 1 ? 'A' : 'B') ? ref : 'd'.repeat(32),
                label,
                role: 'item',
                browse: true,
              }))
            : [{ kind: 'click' as const, ref, label: 'Return', role: 'back', browse: true }],
      }
    },
  )
  assert.equal(multiple.text, 'Both read')
  assert.deepEqual(hops, ['read', 'browse', 'browse', 'browse'])
  const uncertain = await browserAnswer(
    ctx,
    room,
    'بررسی کن',
    output('read', {}),
    signal,
    async () => output('browse', { ref }),
    defaults,
    async () => ({
      ...page,
      controls: [{ kind: 'click', ref, label: 'تغییر اطلاعات', browse: false }],
    }),
  )
  assert.ok('pending' in uncertain && uncertain.pending.key === 'web.act')
  const model = async () => output('fill', { ref, value: 'today' })
  const pending = await browserAnswer(
    ctx,
    room,
    'today',
    output('open', { url: origin }),
    signal,
    model,
    defaults,
    call,
  )
  assert.ok('pending' in pending && pending.pending.key === 'web.open')
  assert.equal(calls, 0)
  const action = await browserAnswer(
    ctx,
    room,
    'today',
    pending.pending,
    signal,
    model,
    defaults,
    call,
  )
  assert.equal(calls, 1)
  assert.ok(
    'pending' in action && action.pending.key === 'web.act' && action.pending.args.ref === ref,
  )
  const ignored = await browserAnswer(
    ctx,
    room,
    'today',
    output('read', {}),
    signal,
    async () => ({ ...output('call', {}), action: 'call' }),
    defaults,
    call,
  )
  assert.ok(!('pending' in ignored))
  const refused = await browserAnswer(
    ctx,
    room,
    'today',
    output('read', {}),
    signal,
    async () => output('fill', { ref, value: 'not from user' }),
    defaults,
    call,
  )
  assert.ok(!('pending' in refused))
  const handoff = await browserAnswer(
    ctx,
    room,
    'today',
    output('read', {}),
    signal,
    async () => {
      throw Error('never called')
    },
    defaults,
    async () => ({ ...page, manual: true }),
  )
  assert.equal(handoff.browserOpen, true)
  const job = randomUUID(),
    stamp = Date.now()
  await rows(
    "INSERT INTO jobs(id,account,generation,room,payload,created,changed,status,pending,until_at,output) VALUES(?,?,?,?,?,?,?,'review',?,?,?)",
    job,
    ctx.name,
    ctx.generation,
    room,
    JSON.stringify({ kind: 'text', text: 'today' }),
    stamp,
    stamp,
    JSON.stringify(action.pending),
    stamp + 300000,
    JSON.stringify({ text: 'step', blocks: [] }),
  )
  const path = 'jobs/' + job + '/decision'
  const get = () =>
    app.inject({
      method: 'GET',
      url: '/v1/jobs/' + job,
      headers: { authorization: 'Bearer ' + token },
    })
  const version = (await get()).json().version
  assert.equal(version, stamp + 300000)
  assert.equal((await post(path, { approve: true, version: 1 }, token)).statusCode, 409)
  assert.equal((await post(path, { approve: true, version }, token)).statusCode, 200)
  await rows("UPDATE jobs SET status='review',until_at=? WHERE id=?", stamp + 310000, job)
  assert.equal((await post(path, { approve: true, version }, token)).statusCode, 409)
  await rows(
    "UPDATE jobs SET status='done',pending=NULL,payload=?,output=? WHERE id=?",
    JSON.stringify({ kind: 'text', text: 'my.example.org رو باز کن تا لاگین کنم' }),
    JSON.stringify({ text: 'مرورگر را باز کن', browserOpen: true, blocks: [] }),
    job,
  )
  assert.equal((await get()).json().output.browserTarget, 'https://my.example.org/')
  await t.test(
    'share resumes just one waiting request in the same room, site and account',
    async () => {
      const shared = { id, origin, grant: rev }
      assert.equal(await continueShared(ctx, room, job, shared), undefined)
      await rows(
        'UPDATE jobs SET output=? WHERE id=?',
        JSON.stringify({
          text: 'ورود',
          blocks: [],
          browserOpen: true,
          browserWait: true,
          browserTarget: origin + '/',
        }),
        job,
      )
      assert.equal(await continueShared(ctx, randomUUID(), job, shared), undefined)
      assert.equal(
        await continueShared(ctx, room, job, { ...shared, origin: 'https://www.example.com' }),
        undefined,
      )
      assert.equal(await continueShared(ctx, room, job, { ...shared, grant: undefined }), undefined)
      const resumed = await continueShared(ctx, room, job, shared)
      assert.equal(resumed?.id, job)
      assert.equal(resumed?.browsing, true)
      assert.equal(await continueShared(ctx, room, job, shared), undefined)
      assert.equal((await get()).json().output, null)
      const [queued] = await rows('SELECT pending from jobs WHERE id=?', job)
      const data = JSON.parse(queued.pending)
      assert.equal(data.key, 'web.resume')
      assert.equal(data.args.trail.grant, rev)
      assert.equal((await post('jobs/' + job + '/stop-browser', {}, token)).statusCode, 200)
    },
  )

  await t.test(
    'an empty dynamic page is re-read with the same grant, without replaying navigation',
    async () => {
      const ops: string[] = []
      const res = await browserAnswer(
        ctx,
        room,
        'وضعیت نمایشگاه را بررسی کن',
        output('read', {}),
        signal,
        async (_ctx, _h, _p, _s, _v, d) => {
          assert.equal((d!.browser as any).page.text, 'اطلاعات آماده شد')
          assert.deepEqual(d!.servers, [{ ref: 's1' }])
          assert.ok(d!.search)
          return { ...output('s1.t1', {}), action: 'call' }
        },
        defaults,
        async (_ctx, data) => {
          ops.push(String(data.op))
          if (ops.length > 1) {
            assert.equal(data.id, id)
            assert.equal(data.grant, ref)
          }
          return {
            ...page,
            grant: ref,
            controls: [],
            text: ops.length === 1 ? '' : 'اطلاعات آماده شد',
          }
        },
        [],
        undefined,
        {
          catalog: { servers: [{ ref: 's1' }], search: { action: 'search' } },
          switchTo: (choice) => {
            assert.equal(choice.action, 'call')
            return { text: '', blocks: [], pending: { key: 'mcp.resume', args: {} } }
          },
        },
      )
      assert.ok('pending' in res && res.pending?.key === 'mcp.resume')
      assert.deepEqual(ops, ['read', 'read'])
    },
  )
  await t.test(
    'a repeated screen with rotating refs and time tries another route, then stops',
    async () => {
      let clicks = 0
      const stuck: typeof browser = async (_, data) => {
        if (data.op === 'browse') clicks++
        const labels = clicks === 1 ? ['خلاصه'] : ['مشاهده صندوق‌ها', 'جزئیات']
        return {
          ...page,
          text: (clicks === 1 ? 'B' : 'A') + ' 11:0' + clicks + ' ارزش کل ' + (100 + clicks),
          controls: labels.map((label, i) => ({
            kind: 'click' as const,
            label,
            role: 'navigation',
            browse: true,
            ref: String(10 + clicks * 2 + i).padStart(32, '0'),
          })),
        }
      }
      const answer = await browserAnswer(
        ctx,
        room,
        'صندوق‌ها رو بررسی کن',
        output('read', {}),
        signal,
        async (_c, _h, _p, _sig, _prefs, data) => {
          const b = data?.browser as {
            page: { controls: { ref: string; label: string }[] }
            noProgress: boolean
          }
          if (clicks === 2)
            assert.deepEqual(
              b.page.controls.map((c) => c.label),
              ['جزئیات'],
            )
          if (data?.final) {
            assert.equal(b.noProgress, true)
            assert.equal(b.page.controls.length, 0)
            return { ...output('', {}), action: 'none', text: 'گزارش خالی است' }
          }
          return output('browse', { ref: b.page.controls[0].ref })
        },
        defaults,
        stuck,
      )
      assert.equal(clicks, 3)
      assert.equal(answer.text, 'گزارش خالی است')
    },
  )

  await t.test(
    'model selects between duplicate labels on an unrelated site, without a scripted route',
    async () => {
      const target = randomUUID(),
        other = randomUUID(),
        otherRef = 'e'.repeat(32)
      let chosen: unknown
      const result = await browserAnswer(
        ctx,
        room,
        'Which days is ' + target + ' open?',
        output('read', {}),
        signal,
        async (_c, _h, _prompt, _signal, _prefs, data) => {
          const b = data?.browser as {
            tools: Record<string, string>
            page: { text: string; controls: { kind: string; context: string; ref: string }[] }
          }
          if (b.page.controls.length) {
            assert.ok(b.tools.browse)
            const selection = b.page.controls.find((x) => x.context === target)!
            return output(selection.kind, { ref: selection.ref })
          }
          return { ...output('', {}), action: 'none', text: b.page.text }
        },
        defaults,
        async (_, data) => {
          if (data.op === 'browse') chosen = data.ref
          return {
            ...page,
            text: chosen ? 'Fridays' : 'Venues',
            controls: chosen
              ? []
              : [other, target].map((context, i) => ({
                  kind: 'click' as const,
                  ref: i ? otherRef : ref,
                  role: 'link',
                  context,
                  label: 'Horaires',
                  browse: true,
                })),
          }
        },
      )
      assert.equal(chosen, otherRef)
      assert.equal(result.text, 'Fridays')
    },
  )
  await t.test('only an explicit handoff to continue a task sets auto-resume', () => {
    for (const resume of [true, false]) {
      const task = siteHandoff('bibliotheque.example.org', output('manage', { resume }), {
        state: 'manual',
      })
      assert.ok(task && 'browserTarget' in task)
      assert.equal(!!task.browserWait, resume)
    }
  })
  const { step: tick } = await import('../worker.ts')
  type Runner = typeof import('../agent.ts').run
  const enqueue = async () => {
    const id = randomUUID()
    const response = await post(
      'jobs',
      { id, room, input: { kind: 'text', text: 'صندوق‌ها رو بررسی کن' } },
      token,
    )
    assert.equal(response.statusCode, 200)
    const path = 'jobs/' + id
    return {
      read: async () =>
        (
          await app.inject({
            method: 'GET',
            url: '/v1/' + path,
            headers: { authorization: 'Bearer ' + token },
          })
        ).json(),
      stop: () => post(path + '/stop-browser', {}, token),
      approve: (version: number) => post(path + '/decision', { approve: true, version }, token),
    }
  }
  await t.test(
    'one job navigates ten pages across worker slices and resumes after one genuine approval',
    async () => {
      const request = await enqueue()
      let index = 0,
        writes = 0
      const navigate: typeof browser = async (_, data) => {
        if (data.op === 'browse') {
          assert.notEqual(index, 5)
          index++
        }
        if (data.op === 'execute') {
          assert.equal(index, 5)
          writes++
          index++
        }
        if (data.op === 'read' && data.id) assert.equal(data.grant, rev)
        return {
          ...page,
          grant: rev,
          route: String(index),
          text: 'report',
          controls:
            index === 11
              ? []
              : [
                  {
                    kind: 'click',
                    label: index === 5 ? 'تغییر تنظیم' : index === 0 ? 'مشاهده صندوق‌ها' : 'بعدی',
                    ref,
                    browse: index !== 5,
                  },
                ],
        }
      }
      const runner: Runner = async (c, r, _input, step, sig, _files, slice) =>
        browserAnswer(
          c,
          r,
          'گزارش',
          step ?? output('read', {}),
          sig,
          async (_c, _h, _p, _s, _prefs, data) => {
            const b = data?.browser as {
              notes: string
              previous: string
              page: Record<string, unknown>
            }
            assert.equal(b.notes, index ? 'note ' + index : '')
            if (index === 6) assert.equal(b.previous, 'approved-step-completed')
            assert.ok(!('grant' in b.page))
            return index === 11
              ? { ...output('', {}), action: 'none', text: 'پاسخ نهایی' }
              : {
                  ...output('browse', { ref }),
                  progress: 'بررسی صفحهٔ بعد',
                  finding: 'صفحهٔ ' + index + ' در دسترس است.',
                  text: 'note ' + (index + 1),
                }
          },
          defaults,
          navigate,
          [],
          slice,
        )
      assert.equal((await request.stop()).statusCode, 409)
      await tick(runner)
      for (let i = 0; i <= 11; i++) {
        const job = await request.read()
        assert.equal(job.browsing, true)
        assert.equal(job.output, null)
        assert.doesNotMatch(JSON.stringify(job), /note|web.resume|trail/)
        assert.ok(await tick(runner))
        if (i === 5) {
          const action = await request.read()
          assert.equal(action.status, 'review')
          assert.equal((await request.stop()).statusCode, 409)
          assert.equal((await request.approve(action.version)).statusCode, 200)
          assert.ok(await tick(runner))
        }
      }
      assert.equal(writes, 1)
      assert.equal(index, 11)
      const complete = await request.read()
      assert.equal(complete.output.text, 'پاسخ نهایی')
      assert.equal(complete.progress.length, 12)
      assert.equal(complete.progress[1].label, 'بررسی صفحهٔ بعد')
      assert.equal(complete.progress[1].result, 'صفحهٔ 1 در دسترس است.')
      assert.equal((await request.read()).status, 'done')
    },
  )
  await t.test('stop in queue and during inference prevents any subsequent click', async () => {
    for (const inModel of [true, false]) {
      const request = await enqueue()
      let moves = 0
      const runner: Runner = async (c, r, _input, step, sig, _files, slice) =>
        browserAnswer(
          c,
          r,
          'گزارش',
          step ?? output('read', {}),
          sig,
          async () => {
            assert.equal((await request.stop()).statusCode, 200)
            return output('browse', { ref })
          },
          defaults,
          async (_, data) => {
            if (data.op !== 'read') moves++
            return { ...page, controls: [{ kind: 'click', label: 'بعدی', ref, browse: true }] }
          },
          [],
          slice,
        )
      assert.ok(await tick(runner))
      if (inModel) assert.ok(await tick(runner))
      else assert.equal((await request.stop()).statusCode, 200)
      assert.equal((await request.read()).status, 'cancelled')
      assert.equal(await tick(runner), false)
      assert.equal(moves, 0)
    }
  })
})
