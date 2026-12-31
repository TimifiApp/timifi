import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import type { Result, personalChat } from '../personal.ts'
import type { invoke } from '../personalLinks.ts'
import type { run } from '../agent.ts'
process.env.TIMIFI_DATA = mkdtempSync(join(tmpdir(), 'timifi-generic-'))
process.env.TIMIFI_ENV = 'personal'
for (const k of ['TIMIFI_DB', 'TIMIFI_CONFIG', 'NODE_ENV', 'DATABASE_URL', 'TIMIFI_BROWSER'])
  delete process.env[k]
const { parseReply } = await import('../personal.ts')
test('silent pending decisions are valid only for a monitor, never for a message or notification', () => {
  const silent = { action: 'none', target: 'pending', text: '' }
  assert.deepEqual(parseReply(silent, true), {
    ...silent,
    argumentsJson: '{}',
    changes: null,
    openSettings: false,
  })
  assert.throws(() => parseReply(silent, false))
  assert.throws(() => parseReply({ ...silent, target: 'notify' }, true))
  assert.throws(() => parseReply({ ...silent, action: 'call' }, true))
})
const { init, one, closeDb } = await import('../db.ts')
const { save, context } = await import('../config.ts')
const { editLink, registry } = await import('../personalLinks.ts')
const { listWatches, editWatch, watchStep, planWatch, startWatch } = await import('../watches.ts')
const { runPersonal } = await import('../personalAgent.ts')
const { api, pairCode } = await import('../api.ts')
const { step } = await import('../worker.ts')
const { Rejected } = await import('../mcpSession.ts')
const { today } = await import('../clock.ts')
test('the model gets the date in Tehran time and both calendars', () => {
  assert.match(today(new Date('2026-12-30T21:00:00Z')), /1405.*2026-12-31, 00:30 Tehran/)
})
const decide = (
  action: Result['action'],
  target = '',
  params: object = {},
  text = 'ok',
): Result => ({
  action,
  target,
  argumentsJson: JSON.stringify(params),
  text,
  changes: null,
  openSettings: false,
})
test('generic tool lifecycle', async (t) => {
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
    app = api(),
    room = randomUUID(),
    signal = new AbortController().signal
  t.after(async () => {
    await app.close()
    await closeDb()
  })
  const name = 'الف',
    toolName = 'observe_' + randomUUID().slice(0, 8)
  const tools = [toolName, 'lookup', 'annotate', 'unknown'].map((name, i) => ({
    name,
    description: name,
    readOnly: i < 2,
    noRepeat: i === 2,
    digest: randomUUID(),
    input: { type: 'object' as const },
  }))
  const saved = await editLink(
    ctx,
    { action: 'save', name, revision: 0, auth: 'none', url: 'https://schedule.example.org/mcp' },
    async () => ({ tools }),
  )
  const id = saved.links[0].id
  await editLink(ctx, {
    action: 'bulk',
    scope: 'all',
    tools: [toolName, 'unknown'],
    revision: 1,
    id,
    mode: 'auto',
  })
  const token = (
    await app.inject({
      method: 'POST',
      url: '/v1/pair',
      payload: { pin: (await pairCode(ctx.name)).pin },
    })
  ).json().token
  const http = (path: string, payload?: object) =>
    app.inject({
      method: payload ? 'POST' : 'GET',
      headers: { authorization: 'Bearer ' + token },
      url: '/v1/' + path,
      payload,
    })
  const enqueue = async (target = room) => {
    const id = randomUUID()
    assert.equal(
      (
        await http('jobs', {
          id,
          room: target,
          input: { kind: 'text', text: 'فهرست نمایشگاه‌ها را بررسی کن' },
        })
      ).statusCode,
      200,
    )
    return {
      id,
      read: async () => (await http('jobs/' + id)).json(),
      approve: (version: number) => http('jobs/' + id + '/decision', { approve: true, version }),
      stop: () => http('jobs/' + id + '/stop-tools', {}),
    }
  }
  const runner =
    (model: typeof personalChat, call: typeof invoke): typeof run =>
    (c, r, _i, pending, sig, files, slice) =>
      runPersonal(
        c,
        r,
        'فهرست نمایشگاه‌ها را بررسی کن',
        pending,
        sig,
        { model, call, edit: editLink },
        files,
        slice,
      )
  await t.test(
    'more than eight tools, two approvals and one job without replay or exposing private evidence',
    async () => {
      const job = await enqueue()
      let count = 0,
        lastVersion = 0
      const execute = runner(
        async (_c, _h, _p, _s, _prefs, data) => {
          const results = data!.results as any[]
          assert.equal(results.length, count)
          const line = {
            progress: count === 4 ? 'https://example.invalid/raw' : 'فهرست را می‌خوانم.',
            finding: 'مرحله ' + count + ' بررسی شد.',
            roomTitle: 'برنامهٔ نمایشگاه‌ها',
          }
          return {
            ...line,
            ...(count === 10
              ? decide('none', '', {}, 'پایان')
              : decide('call', count === 2 || count === 7 ? 's1.t2' : 's1.t1', { n: count })),
          }
        },
        async (_c, request, approved) => {
          const live = await job.read()
          assert.equal(live.output, null)
          assert.equal(live.progress.at(-1).n, count + 1)
          assert.equal(live.progress.at(-1).result, undefined)
          assert.equal(live.roomTitle, 'برنامهٔ نمایشگاه‌ها')
          assert.equal(request.args.n, count)
          assert.equal(approved, count === 2 || count === 7)
          count++
          return { service: name, tool: request.tool, result: 'evidence-' + count }
        },
      )
      for (let n = 0; n < 10; n++) {
        assert.ok(await step(execute))
        const item = await job.read()
        assert.doesNotMatch(JSON.stringify(item), /evidence-|trace|mcp.resume/)
        if (n === 2 || n === 7) {
          assert.equal(item.status, 'review')
          assert.equal(item.output.blocks[0].scoped, true)
          assert.equal((await job.approve(lastVersion || 1)).statusCode, 409)
          assert.equal((await job.approve(item.version)).statusCode, 200)
          lastVersion = item.version
          assert.ok(await step(execute))
        }
        assert.equal((await job.read()).usingTools, true)
      }
      assert.ok(await step(execute))
      const done = await job.read()
      assert.equal(done.status, 'done')
      assert.equal(done.output.watchable, undefined)
      assert.equal(done.progress.length, 10)
      assert.equal(done.progress[2].result, 'مرحله 3 بررسی شد.')
      assert.equal(done.progress.at(-1).result, 'مرحله 10 بررسی شد.')
      assert.doesNotMatch(JSON.stringify(done.progress), /example.invalid|evidence-/)
      assert.equal(done.output.blocks.length, 10)
      assert.equal(done.output.text, 'پایان')
      assert.doesNotMatch(JSON.stringify(done), /evidence-/)
      assert.equal(count, 10)
    },
  )
  await t.test(
    'titles follow topic changes, respect scope and stay locked after a concurrent rename',
    async () => {
      const chat = randomUUID()
      const path = 'rooms/' + chat + '/title'
      assert.equal((await http(path, { title: 'missing' })).statusCode, 404)
      const { rename } = await import('../rooms.ts')
      for (let turn = 1; turn <= 10; turn++) {
        const job = await enqueue(chat)
        if (turn === 1) {
          assert.equal(await rename({ ...ctx, generation: 'other' }, chat, 'wrong'), undefined)
          assert.equal(await rename({ ...ctx, name: 'other' }, chat, 'wrong'), undefined)
          assert.equal((await http(path, { title: '   ' })).statusCode, 400)
        }
        const result = await step(
          runner(
            async (_c, _h, _p, _s, _prefs, data) => {
              assert.equal(!!data?.titleRequest, [1, 5, 9].includes(turn))
              if (turn === 9)
                assert.equal((await http(path, { title: 'انتخاب من' })).statusCode, 200)
              return {
                ...decide('none'),
                roomTitle:
                  turn === 1 ? 'سفر گروهی' : turn === 5 ? 'مقایسهٔ اقامتگاه‌ها' : 'دیر رسید',
              }
            },
            async () => {
              throw Error('unexpected')
            },
          ),
        )
        assert.ok(result)
        const j = await job.read()
        assert.equal(j.status, 'done')
        assert.equal(
          j.roomTitle,
          turn < 5 ? 'سفر گروهی' : turn < 9 ? 'مقایسهٔ اقامتگاه‌ها' : 'انتخاب من',
        )
        assert.equal(j.titleManual, turn >= 9)
      }
      const history = (await http('jobs')).json().filter((j: any) => j.room === chat)
      assert.equal(history.length, 10)
      assert.ok(history.every((j: any) => j.roomTitle === 'انتخاب من' && j.titleManual))
    },
  )
  await t.test('results stay in the inbox across reads and room organization', async () => {
    const chat = randomUUID()
    const task = await enqueue(chat)
    await step(
      runner(
        async () => decide('none'),
        async () => {
          throw Error('unexpected')
        },
      ),
    )
    const seen = 'jobs/' + task.id + '/seen'
    const file = 'rooms/' + chat + '/folder'
    const j = await task.read()
    assert.ok(j.unreadAt)
    assert.equal(j.completedAt, j.unreadAt)
    assert.equal((await http(seen, { unreadAt: j.unreadAt - 1 })).statusCode, 409)
    assert.equal(
      (await http('rooms/' + randomUUID() + '/folder', { folder: 'pinned' })).statusCode,
      404,
    )
    for (const folder of ['pinned', 'archive', 'main']) {
      assert.equal((await http(file, { folder })).statusCode, 200)
      const copy = (await http('jobs')).json().find((q: any) => q.id === task.id)
      assert.equal(copy.unreadAt, j.unreadAt)
      assert.equal(copy.folder, folder)
    }
    assert.equal((await http(seen, { unreadAt: j.unreadAt })).statusCode, 200)
    assert.equal((await task.read()).unreadAt, undefined)
    assert.equal((await task.read()).completedAt, j.completedAt)
  })
  await t.test('the watch acknowledgement is not a second unread result', async () => {
    const job = await enqueue(randomUUID())
    await step(
      runner(
        async () => decide('watch', 's1.t1', { args: {}, goal: 'خبر باز شدن ثبت‌نام' }),
        async () => {
          throw Error('unexpected')
        },
      ),
    )
    const receipt = await job.read()
    assert.equal(receipt.output.tracking, true)
    assert.equal(receipt.unreadAt, undefined)
    const active = (await listWatches(ctx)).find((w) => w.room === receipt.room && w.active)
    assert.ok(active)
    await editWatch(ctx, active.id, 'cancel')
  })
  await t.test(
    'a lost response can be resolved by another tool, never by replaying the dispatch',
    async () => {
      for (const replay of [false, true]) {
        const job = await enqueue(randomUUID())
        let calls = 0
        const execute = runner(
          async (_c, _h, _p, _s, _prefs, data) => {
            if (!calls) return decide('call', 's1.t4', { input: 'initial' })
            assert.deepEqual(data?.uncertain, {
              service: name,
              tool: 'unknown',
              outcome: 'unknown',
            })
            if (replay) return decide('call', 's1.t4', { input: 'changed' })
            return calls === 1 ? decide('call', 's1.t1') : decide('none', '', {}, 'resolved')
          },
          async (_ctx, req) => {
            calls++
            if (calls === 1) throw Error('MCP_TIMEOUT')
            assert.equal(req.tool, toolName)
            return { service: name, tool: req.tool, result: 'resolved' }
          },
        )
        await step(execute)
        assert.ok((await job.read()).usingTools)
        await step(execute)
        if (!replay) await step(execute)
        const answer = await job.read()
        assert.equal(answer.status, 'done')
        assert.equal(calls, replay ? 1 : 2)
        assert.equal(answer.output.blocks.length, replay ? 0 : 1)
        assert.match(answer.output.text, replay ? /تکرار نکردم/ : /resolved/)
      }
    },
  )
  await t.test(
    'an auto observer can follow only its returned subject and delivers one final result',
    async () => {
      const ticket = randomUUID()
      for (const matches of [false, true]) {
        const chat = randomUUID()
        let dispatches = 0
        const subject = matches ? ticket : randomUUID()
        const action = decide('watch', 's1.t4', {
          args: { parcel: subject },
          goal: 'بازگشت بسته به انبار',
        })
        const result = await runPersonal(
          ctx,
          chat,
          'وضعیت بسته را تا تحویل بررسی کن',
          null,
          signal,
          {
            model: async () => (dispatches ? action : decide('call', 's1.t1')),
            edit: editLink,
            call: async () => {
              if (++dispatches > 1) throw Error('duplicated')
              return {
                service: name,
                tool: toolName,
                result: JSON.stringify({ receipt: { code: ticket } }),
              }
            },
          },
        )
        assert.equal(dispatches, 1)
        if (!matches) {
          assert.ok('pending' in result && result.pending?.key === 'mcp.watch')
          assert.equal((await listWatches(ctx)).filter((w) => w.active).length, 0)
          continue
        }
        assert.ok('tracking' in result && result.tracking)
        const watch = (await listWatches(ctx)).find((w) => w.room === chat)!
        let delivered = 0
        let evaluations = 0
        for (let i = 0; i < 4; i++) {
          await watchStep(
            watch.created + i * 61000,
            async (_ctx, request, approved) => {
              assert.equal(approved, false)
              assert.equal(request.tool, 'unknown')
              assert.deepEqual(request.args, { parcel: ticket })
              return { service: name, tool: 'unknown', result: i < 2 ? 'en route' : 'arrived' }
            },
            async () => {
              delivered++
            },
            async () => {
              evaluations++
              return i < 2
                ? decide('none', 'pending', {}, '')
                : decide('none', 'notify', {}, 'رسید')
            },
          )
          assert.equal(delivered, i < 2 ? 0 : 1)
        }
        assert.equal(evaluations, 2)
        assert.equal((await one('SELECT count(*) AS n FROM jobs WHERE room=?', chat)).n, 1)
      }
    },
  )
  await t.test(
    'independent public search, then a catalog tool, without forwarding private context',
    async () => {
      const job = await enqueue(randomUUID())
      let i = 0
      const execute = runner(
        async (_ctx, h, p, _sig, _prefs, data) => {
          i++
          if (i === 1) {
            assert.ok(data?.search)
            return decide('search', '', { query: 'تاریخ برگزاری نمایشگاه کتاب' })
          }
          if (i === 2) {
            assert.deepEqual(h, [])
            assert.deepEqual(data, { publicLookup: true })
            assert.equal(p, 'تاریخ برگزاری نمایشگاه کتاب')
            return decide('none', '', {}, 'روز شنبه')
          }
          if (i === 3) {
            assert.ok((data?.searchResults as any[]).length)
            return decide('call', 's1.t1', { n: 123 })
          }
          assert.ok((data?.results as any[]).length)
          return decide('none', '', {}, 'گزارش نهایی')
        },
        async () => ({ service: name, tool: toolName, result: 'باز است' }),
      )
      for (let j = 0; j < 4; j++) await step(execute)
      const done = await job.read()
      assert.equal(done.status, 'done')
      assert.equal(done.progress[0].kind, 'search')
      assert.equal(done.output.text, 'گزارش نهایی')
    },
  )
  await t.test(
    'a rejected call is corrected from its reason and never guessed without end',
    async () => {
      const job = await enqueue(randomUUID())
      const sent: unknown[] = []
      const execute = runner(
        async (_c, _h, _p, _s, _prefs, data) => {
          const failures = (data!.failures || []) as any[]
          assert.match(String(data!.now), /Tehran/)
          if (!sent.length) return decide('call', 's1.t1', { day: 'tomorrow' })
          if (sent.length === 1) {
            assert.deepEqual(failures, [
              {
                service: name,
                tool: toolName,
                reason: 'input',
                detail: 'input/day must match format "date"',
                readOnly: true,
              },
            ])
            return decide('call', 's1.t1', { day: '2027-01-01' })
          }
          return decide('none', '', {}, 'فهرست فردا آماده است')
        },
        async (_c, req) => {
          sent.push(req.args.day)
          if (sent.length === 1)
            throw new Rejected('MCP_ARGS', 'input/day must match format "date"')
          return { service: name, tool: req.tool, result: 'rows' }
        },
      )
      for (let i = 0; i < 3; i++) await step(execute)
      const done = await job.read()
      assert.equal(done.output.text, 'فهرست فردا آماده است')
      assert.deepEqual(sent, ['tomorrow', '2027-01-01'])
      assert.equal(done.progress[0].result, 'ورودی پذیرفته نشد.')
      assert.doesNotMatch(JSON.stringify(done), /must match format/)

      const endless = await enqueue(randomUUID())
      let tries = 0
      const stubborn = runner(
        async () => decide('call', 's1.t1', { n: tries }),
        async () => {
          tries++
          throw new Rejected('MCP_EXECUTION', 'no')
        },
      )
      for (let i = 0; i < 8 && (await endless.read()).status !== 'done'; i++) await step(stubborn)
      assert.equal((await endless.read()).status, 'done')
      assert.equal(tries, 4)
    },
  )
  await t.test('after a refused write the next write waits for the user', async () => {
    const job = await enqueue(randomUUID())
    let calls = 0
    const execute = runner(
      async () => decide('call', 's1.t4', { amount: calls }),
      async () => {
        calls++
        throw new Rejected('MCP_EXECUTION', 'limit reached')
      },
    )
    await step(execute)
    await step(execute)
    const item = await job.read()
    assert.equal(calls, 1)
    assert.equal(item.status, 'review')
    assert.equal(item.output.blocks[0].params.amount, 1)
  })
  await t.test('refused mutation followed by model failure', async () => {
    const job = await enqueue(randomUUID())
    let calls = 0
    const execute = runner(
      async () => {
        if (!calls) return decide('call', 's1.t4', { amount: 1 })
        throw Error('CODEX_FAILED')
      },
      async () => {
        calls++
        throw new Rejected('MCP_EXECUTION', 'not completed')
      },
    )
    await step(execute)
    await step(execute)
    const res = await job.read()
    assert.equal(calls, 1)
    assert.equal(res.status, 'failed')
    assert.equal(res.retry, undefined)
  })
  await t.test('a plain answer can be stopped and frees the model at once', async () => {
    const job = await enqueue(randomUUID())
    let asked = () => {}
    const waiting = new Promise<void>((ok) => (asked = ok))
    const running = step(
      runner(
        async (_c, _h, _p, sig) => {
          asked()
          return new Promise((_ok, no) =>
            sig.addEventListener('abort', () => no(Error('CODEX_TIMEOUT'))),
          )
        },
        async () => {
          throw Error('unexpected')
        },
      ),
    )
    await waiting
    assert.equal((await job.read()).answering, true)
    assert.equal((await job.stop()).statusCode, 200)
    assert.ok(await running)
    const done = await job.read()
    assert.equal(done.status, 'cancelled')
    assert.equal(done.output.text, 'پاسخ متوقف شد.')
    assert.equal((await job.stop()).statusCode, 409)
  })
  await t.test('retry is offered only when nothing can have changed', async () => {
    const job = await enqueue(randomUUID())
    await step(async () => {
      throw Error('CODEX_FAILED')
    })
    assert.deepEqual((await job.read()).retry, {
      kind: 'text',
      text: 'فهرست نمایشگاه‌ها را بررسی کن',
    })
    const lost = await enqueue(randomUUID())
    await one("UPDATE jobs SET status='writing',changed=1 WHERE id=? RETURNING id", lost.id)
    await step(async () => {
      throw Error('unexpected')
    })
    assert.equal((await lost.read()).status, 'failed')
    assert.equal((await lost.read()).retry, undefined)
  })
  await t.test('stop while a model is choosing prevents further calls', async () => {
    const job = await enqueue()
    let count = 0
    const execute = runner(
      async () => {
        if (count) assert.equal((await job.stop()).statusCode, 200)
        return decide('call', 's1.t1', { n: count })
      },
      async () => {
        count++
        return { service: name, tool: toolName, result: 'read' }
      },
    )
    await step(execute)
    await step(execute)
    assert.equal((await job.read()).status, 'cancelled')
    assert.equal(count, 1)
  })
  await t.test(
    'different services, arguments and state vocabularies need no routing rules',
    async () => {
      const link2 = (
        await editLink(
          ctx,
          {
            revision: 2,
            action: 'save',
            name: 'برنامه',
            url: 'https://calendar.example.org/mcp',
            auth: 'none',
          },
          async () => ({ tools: [{ ...tools[0], name: 'calendar_free' }] }),
        )
      ).links[1]
      const state = await registry(ctx)
      const now = Date.now() + 100
      const goal = 'اگر دو جای خالی برای پنجشنبه بود خبرم کن'
      const params = { hall: { code: 'violet' }, weekday: 4 }
      const action = decide('watch', 's2.t1', { args: params, goal })
      const services = {
        model: async () => action,
        call: async () => {
          throw Error('no foreground call')
        },
        edit: editLink,
      }
      const review = await runPersonal(ctx, room, goal, null, signal, services)
      assert.ok('pending' in review && review.pending?.key === 'mcp.watch')
      assert.equal(review.pending.args.id, link2.id)
      assert.deepEqual(review.pending.args.values, params)
      await runPersonal(ctx, room, goal, review.pending, signal, services)
      const [watch] = await listWatches(ctx)
      assert.equal(watch.title, goal)
      const results = [
        '{"seats":0,"zone":"east"}',
        '{"zone":"east","seats":0}',
        '{"seats":1}',
        '{"seats":2}',
      ]
      let calls = 0,
        reports = 0
      const assess: typeof personalChat = async (_ctx, h, p, _s, _pref, data) => {
        assert.equal(p, goal)
        assert.equal(data?.canCall, false)
        assert.deepEqual(data?.servers, [])
        assert.deepEqual(h, [])
        const check = data!.watchCheck as { current: string }
        calls++
        return decide(
          'none',
          JSON.parse(check.current).seats >= 2 ? 'notify' : 'pending',
          {},
          JSON.parse(check.current).seats >= 2 ? 'دو جای خالی هست' : '',
        )
      }
      const query: typeof invoke = async (_ctx, request, approved) => {
        assert.equal(approved, true)
        assert.deepEqual(request.args, params)
        assert.equal(request.recurring, true)
        return { service: 'برنامه', tool: request.tool, result: results.shift()! }
      }
      for (let i = 0; i < 4; i++) {
        await watchStep(
          now + 60000 * i,
          query,
          async () => {
            reports++
          },
          assess,
        )
        assert.equal(reports, i === 3 ? 1 : 0)
      }
      assert.equal(calls, 3)
      const done = await one('SELECT room,output FROM jobs WHERE id=?', watch.id)
      assert.equal(done.room, room)
      assert.match(done.output, /دو جای خالی/)
      assert.throws(() => planWatch(state, id, 'annotate', {}, goal, true), /MCP_OFF/)
      await assert.rejects(
        startWatch(ctx, room, goal, planWatch(state, id, 'unknown', {}, goal)),
        /MCP_CONFLICT/,
      )
      const unverified = await runPersonal(ctx, room, goal, null, signal, {
        ...services,
        model: async () => decide('watch', 's1.t4', { args: {}, goal }),
      })
      assert.ok('pending' in unverified && unverified.pending?.key === 'mcp.watch')
      const auto = planWatch(state, id, toolName, params, goal)
      await startWatch(ctx, room, goal, auto)
      const active = (await listWatches(ctx)).find((w) => w.active)!
      await watchStep(
        now + 300000,
        async () => ({ service: name, tool: toolName, result: 'فعلاً ظرفیت تکمیل است' }),
        async () => {
          reports++
        },
        async () => {
          await editWatch(ctx, active.id, 'cancel')
          return decide('none', 'notify')
        },
      )
      assert.equal(reports, 1)
      assert.ok(!(await one('SELECT 1 FROM jobs WHERE id=?', active.id)))
    },
  )
})
