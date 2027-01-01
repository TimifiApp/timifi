import {
  countTools,
  offeredModes,
  filterTools,
  outstanding,
  settingsLayout,
  planAccess,
} from './permissionRules.ts'
import test from 'node:test'
import { greeting, splitName, validName } from './welcomeText.ts'
test('greetings use a confirmed given name only, including compound names', () => {
  assert.deepEqual(splitName('  علی   نیک‌نام  '), { given: 'علی', family: 'نیک‌نام' })
  assert.deepEqual(splitName('Jo'), { given: 'Jo', family: '' })
  assert.ok(validName('آوا سادات') && validName('O’Neil') && !validName('a@b.c'))
  for (const fa of [true, false]) {
    const lines = Array.from({ length: 8 }, (_, i) => greeting(i, fa, 'Mary Jane'))
    assert.equal(new Set(lines).size, 8)
    assert.ok(
      lines.some((l) => l.includes('Mary Jane')) && lines.some((l) => !l.includes('Mary Jane')),
    )
    assert.ok(!greeting(0, fa).includes('undefined'))
  }
})
import { newer, spoken } from './releaseRules.ts'

test('Android checks only increasing releases with bounded sizes and exact hashes', () => {
  const next = { version: '1.3.5', versionCode: 14, sha256: 'ab'.repeat(32), bytes: 67453000 }
  assert.equal(newer(next, 13)?.versionCode, 14)
  for (const installed of [14, 19]) assert.equal(newer(next, installed), null)
  for (const invalid of [
    { versionCode: 2.5 },
    { version: '../test' },
    { sha256: 'bad' },
    { bytes: 300000000 },
  ])
    assert.throws(() => newer({ ...next, ...invalid }, 1))
})
test('readable speech omits URLs and code but keeps link labels and numbers', () => {
  assert.equal(
    spoken('**مبلغ** ۱۲۵ [تومان](https://example.com)\n```js\nsecret\n```'),
    'مبلغ ۱۲۵ تومان',
  )
  assert.equal(
    spoken('Visit https://example.org or [read](https://example.net).'),
    'Visit or read.',
  )
})
import assert from 'node:assert/strict'
import {
  visibleCards,
  submitKey,
  fieldHeight,
  rtl,
  messageAlign,
  safeHref,
  replyTime,
} from './chatRules.ts'
import { lex, highlight, languageOf } from './markdown.ts'
import { activity } from './activity.ts'
import { inferLanguage, isFa } from './locale.ts'
import { body, deliver, pause, withParcels } from './outbox.ts'
import { horizontal, positionAt, completes } from './motion.ts'
import {
  elsewhere,
  failed,
  farStep,
  phoneConsent,
  passiveRead,
  listener,
  onlyOnce,
  phoneBlock,
} from './phoneRules.ts'
import { conversationIndex } from './conversationIndex.ts'

test('navigation respects vertical scroll, swipe speed and playback boundaries', () => {
  assert.equal(horizontal(32, 70), false)
  assert.equal(horizontal(-24, 3), true)
  assert.equal(completes(13, 1.6, 58), false)
  assert.equal(completes(30, 0.9, 58), true)
  assert.equal(completes(64, 0, 58), true)
  assert.deepEqual(
    [-5, 30, 80].map((x) => positionAt(x, 60)),
    [0, 0.5, 1],
  )
})
test('an off-screen step must be a known read with no confirmation', () => {
  const read = { tool: 'agenda', readOnly: true, confirm: false }
  assert.equal(passiveRead(read), true)
  assert.equal(passiveRead({ ...read, confirm: true }), false)
  assert.equal(passiveRead({ ...read, tool: 'sms' }), false)
  assert.equal(passiveRead({ ...read, readOnly: undefined }), false)
})
test('a progress summary never leaves an empty card or hides a useful result', () => {
  const receipt = { type: 'mcpReceipt' }
  const phone = { type: 'phone' }
  const result = { ...receipt, result: 'Status unavailable' }
  const table = { type: 'table', headers: ['Time'] }
  const cards = (blocks, progress = [{ n: 1 }, { n: 2 }]) =>
    visibleCards({ version: 1, output: { blocks }, progress })
  assert.deepEqual(cards([receipt, receipt]), [])
  assert.deepEqual(cards([phone]), [])
  assert.deepEqual(cards([phone, receipt, table, result]), [table, result])
  assert.deepEqual(cards([receipt], []), [receipt])
})

test('reply time uses the device clock and elapsed wall time, even across midnight', () => {
  const at = new Date(2026, 2, 4, 0, 0, 9).getTime()
  assert.equal(replyTime(), '')
  assert.equal(replyTime(at), '00:00')
  assert.equal(replyTime(at, at + 10), '00:00')
  assert.equal(
    replyTime(at, at - 70000),
    isFa ? '00:00 · 1 دقیقه و 10 ثانیه' : '00:00 · 1 min and 10 sec',
  )
  assert.equal(replyTime(at, at - 8000), isFa ? '00:00 · 8 ثانیه' : '00:00 · 8 sec')
})

test('history groups rooms and matches Persian spelling, numerals and earlier replies', () => {
  const now = new Date(2026, 7, 2, 12).getTime()
  const jobs = [
    { room: 'a', created: now - 86400000, input: 'سلام', output: { text: 'آماده‌ام' } },
    { room: 'b', created: now - 30000, input: 'شیراز' },
    { room: 'a', created: now - 20000, input: '**کتاب ۳**', output: { text: 'روزنامه‌نگار' } },
    { room: 'a', created: now, input: 'ادامه بده' },
  ]
  const list = conversationIndex(jobs, '', now)
  assert.deepEqual(
    list.map((j) => j.title),
    ['کتاب ۳', 'شیراز'],
  )
  assert.equal(list[0].group, 0)
  for (const q of ['كتاب ٣', 'کتاب3', 'روزنامه نگار'])
    assert.equal(conversationIndex(jobs, q, now)[0].room, 'a')
  assert.equal(conversationIndex(jobs, 'شـيراز', now)[0].room, 'b')
  assert.equal(conversationIndex(jobs, 'اصفهان', now).length, 0)
})

test('home prioritizes approvals, new results and running tasks with one row per other room', () => {
  const job = (room, status, created = 1) => ({ room, status, created, input: 'موضوع ' + room })
  const watch = (room, active, seen = false) => ({
    room,
    active,
    seen,
    title: room,
    created: 2,
    changed: 3,
  })
  const jobs = [
    job('now', 'running'),
    job('review', 'review'),
    job('busy', 'queued'),
    job('done', 'done'),
    job('expired', 'review'),
  ]
  const watches = [
    watch('tracking', true),
    watch('ready', false),
    watch('seen', false, true),
    watch('review', true),
  ]
  const result = activity(jobs, [jobs[1]], watches, 'now')
  assert.deepEqual(
    result.map((x) => x.kind),
    ['review', 'result', 'live', 'watch'],
  )
  assert.equal(result[0].count, 2)
  assert.equal(result[1].room, 'ready')
  assert.deepEqual(activity([jobs[3], jobs[4]], [], [watches[2]], 'new'), [])
})

test('Enter submits without interfering with multiline editing or IMEs', () => {
  const e = { key: 'Enter' }
  assert.ok(submitKey(e, true))
  for (const part of [{ shiftKey: true }, { key: 'a' }, { isComposing: true }, { keyCode: 229 }])
    assert.equal(submitKey({ ...e, ...part }, true), false)
  assert.equal(submitKey(e, false), false)
  assert.deepEqual([0, 80.2, 177].map(fieldHeight), [46, 81, 154])
  assert.ok(rtl('') && rtl('۱۲. کد MCP'))
  assert.ok(!rtl('const a = 1'))
})
test('Mixed Persian and Markdown preserves fenced JSON, list, and table', () => {
  const json = JSON.stringify(
    { mcpServers: { test: { url: 'https://example.org/mcp', id: 1234 } } },
    null,
    2,
  )
  const fence = String.fromCharCode(96).repeat(3)
  const t = lex(
    'برای **MCP** این کار رو بکن\n\n1. تنظیمات\n2. کار بعدی\n\n' +
      fence +
      'json\n' +
      json +
      '\n' +
      fence +
      '\n\n|عنوان|عدد|\n|---|---|\n|کد|2|',
  )
  assert.equal(t[0].tokens[1].type, 'strong')
  assert.equal(t.find((x) => x.type === 'list').items.length, 2)
  assert.equal(t.find((x) => x.type === 'table').rows.length, 1)
  const c = t.find((x) => x.type === 'code')
  assert.equal(c.text, json)
  assert.equal(languageOf(json), 'json')
  assert.equal(lex(json)[0].type, 'code')
  assert.equal(c.lang, 'json')
  const pieces = highlight(c.text, c.lang)
  assert.ok(pieces.some((p) => p.color))
  assert.equal(pieces.map((p) => p.body).join(''), json)
})
test('Syntax highlighting never alters code and unsupported tags fall back to plain text', () => {
  const src = '<script>window.a="&quot;";</script> 12345\n\tپیام'
  for (const tag of ['html', 'js', 'python', 'bash', 'json', 'other', '__proto__']) {
    assert.equal(
      highlight(src, tag)
        .map((p) => p.body)
        .join(''),
      src,
    )
  }
  assert.equal(lex('<script>alert(1)</script>')[0].type, 'html')
  for (const bad of [
    'javascript:alert(0)',
    'data:image/png',
    'https://hello@evil.com',
    'file:///data',
    '//example.org',
  ])
    assert.equal(safeHref(bad), false)
  assert.equal(safeHref('https://example.org/mcp'), true)
})

test('All tools offer automatic access. Counts and filters use the saved modes', () => {
  const tools = [
    { name: 'get_calendar', description: 'صورت‌حساب', mode: 'ask' },
    { name: 'save', description: 'ثبت', mode: 'off' },
    { name: 'find', description: 'خواندن', mode: 'auto' },
  ]
  assert.deepEqual(offeredModes, ['ask', 'auto', 'off'])
  assert.deepEqual(countTools(tools), { ask: 1, auto: 1, off: 1 })
  assert.deepEqual(filterTools(tools, 'get cal', 'all'), tools.slice(0, 1))
  assert.deepEqual(filterTools(tools, 'صورتحساب', 'ask'), tools.slice(0, 1))
  assert.deepEqual(filterTools(tools, '', 'off'), tools.slice(1, 2))
})
test('Batch preview respects filters, optional reactivation, exclusions and unchanged tools', () => {
  const tools = Array.from({ length: 100 }, (_, i) => ({
    name: 'tool' + i,
    description: '',
    readOnly: i < 60,
    mode: i % 10 === 0 ? 'off' : i === 1 ? 'auto' : 'ask',
  }))
  const read = planAccess(tools, 'readOnly', 'auto', false, new Set(['tool2']))
  assert.deepEqual([read.selected.length, read.hidden, read.other, read.reenabled], [52, 6, 0, 0])
  const all = planAccess(tools, 'all', 'auto', true, new Set())
  assert.deepEqual([all.selected.length, all.other, all.reenabled], [99, 40, 10])
  const filtered = filterTools(tools, 'tool9', 'ask')
  assert.equal(planAccess(filtered, 'other', 'off', false, new Set()).selected.length, 9)
  assert.equal(planAccess(tools, 'all', 'ask', false, new Set()).selected.length, 1)
})
test('Only live MCP confirmations are shown and the oldest is first', () => {
  const job = {
    created: 7,
    status: 'review',
    version: 1,
    until: 1000,
    output: { blocks: [{ type: 'mcpReview' }] },
  }
  const rows = [
    job,
    { ...job, until: 50 },
    { ...job, version: 2 },
    { ...job, created: 3 },
    { ...job, output: { blocks: [{ type: 'confirmation' }] } },
    { ...job, status: 'done' },
  ]
  assert.deepEqual(
    outstanding(rows, 50).map((j) => j.created),
    [3, 7],
  )
  assert.equal(outstanding(rows, 1000).length, 0)
})
test('browser reviews render only for the active decision version', () => {
  const job = {
    created: 1,
    status: 'review',
    version: 1000,
    until: 1000,
    output: { blocks: [{ type: 'mcpReview', browser: true }] },
  }
  assert.deepEqual(
    outstanding(
      [job, { ...job, version: 1 }, { ...job, version: 999 }, { ...job, status: 'approved' }],
      50,
    ),
    [job],
  )
  assert.deepEqual(outstanding([job], 1000), [])
})
test('settings navigation switches with usable width and height', () => {
  assert.equal(settingsLayout(390, 844).desktop, false)
  assert.equal(settingsLayout(960, 430).desktop, false)
  assert.equal(settingsLayout(1200, 800).desktop, true)
})
test('history searches generated titles and prioritizes a manual rename over a late reply', () => {
  const items = [
    { room: 'a', created: 1, input: 'یک سوال', roomTitle: 'حسابداری', titleManual: true },
    { room: 'a', created: 2, input: 'یک سوال دیگر', roomTitle: 'بازده ماهانه' },
  ]
  assert.equal(conversationIndex(items, 'حساب')[0].title, 'حسابداری')
  assert.equal(conversationIndex(items, 'سوال دیگر')[0].title, 'حسابداری')
  assert.equal(conversationIndex(items.slice(1), 'بازده')[0].title, 'بازده ماهانه')
})
test('pin sorting and unread results survive until the actual answer is seen', () => {
  const a = { room: 'a', input: 'پاسخ', status: 'done', created: 1, unreadAt: 4, folder: 'pinned' }
  const b = { room: 'b', input: 'پرسش', status: 'done', created: 3, folder: 'archive' }
  assert.equal(conversationIndex([a, b], '')[0].room, 'a')
  assert.equal(conversationIndex([a, b], '')[1].folder, 'archive')
  assert.equal(activity([a, b], [], [], '').at(0).kind, 'result')
  assert.equal(activity([{ ...a, unreadAt: undefined }, b], [], [], '').length, 0)
  assert.equal(activity([a, b], [], [], 'a').length, 0)
})

test('waiting messages go once, in order, and stay when the connection or the server is not ready', async () => {
  const parcel = (id, extra) => ({
    id,
    room: 'r',
    scope: 's',
    input: { kind: 'text', text: id },
    label: id,
    media: [],
    created: 1,
    ...extra,
  })
  let line = [parcel('a'), parcel('b'), parcel('c')]
  const seen = [],
    server = new Map()
  const answers = [0, 503, 'ok', 422, 'lost', 'ok']
  const post = async (p) => {
    const next = answers.shift()
    seen.push(p.id)
    if (next === 'lost') server.set(p.id, 1)
    if (next === 'lost' || !next) throw Object.assign(Error('offline'), { status: 0 })
    if (next !== 'ok') throw Object.assign(Error('refused'), { status: next })
    server.set(p.id, (server.get(p.id) ? 0 : 0) + 1)
    return { id: p.id }
  }
  const on = {
    sent: (p) => (line = line.filter((x) => x.id !== p.id)),
    refused: (p, fault) => (line = line.map((x) => (x.id === p.id ? { ...x, fault } : x))),
  }
  const go = () => deliver(() => line, post, on)
  assert.equal(await go(), 'offline')
  assert.equal(await go(), 'busy')
  assert.equal(line.length, 3)
  // a arrives, b is refused and does not hold back c, whose answer is lost on the way.
  assert.equal(await go(), 'offline')
  assert.deepEqual(
    line.map((p) => [p.id, p.fault]),
    [
      ['b', 'refused'],
      ['c', undefined],
    ],
  )
  assert.equal(await go(), 'empty')
  assert.deepEqual(seen, ['a', 'a', 'a', 'b', 'c', 'c'])
  assert.deepEqual(
    [...server],
    [
      ['a', 1],
      ['c', 1],
    ],
  )
  assert.equal(
    await deliver(
      () => [parcel('x')],
      async () => {
        throw Object.assign(Error(), { status: 401 })
      },
      on,
    ),
    'signin',
  )
  assert.ok(pause(0) < pause(3) && pause(50) === 30000)
  assert.equal(body(parcel('x')).attachments, undefined)
  const shown = withParcels(
    [{ id: 'a' }],
    [parcel('a'), parcel('b', { fault: 'no' }), parcel('c'), parcel('d')],
    'd',
  )
  assert.deepEqual(
    shown.map((j) => j.status),
    [undefined, 'refused', 'waiting', 'sending'],
  )
})

test('a call on the phone happens once, also after a lost result or a closed app', async () => {
  let saved = {},
    calls = 0
  const once = onlyOnce(
    () => structuredClone(saved),
    (r) => {
      saved = structuredClone(r)
      return true
    },
  )
  const run = async () => {
    calls++
    await new Promise((ok) => setTimeout(ok, 5))
    return { ok: true, result: '{}' }
  }
  // Two screens show the same step.
  await Promise.all([once('a:1', run), once('a:1', run)])
  assert.deepEqual(await once('a:1', run), { ok: true, result: '{}' })
  assert.equal(calls, 1)
  // The app closed after the start of this one.
  saved['b:1'] = null
  assert.match((await once('b:1', run)).result, /may have happened/)
  assert.equal(calls, 1)
  assert.deepEqual(
    await once('c:1', async () => {
      throw Error()
    }),
    failed('The phone could not do that.'),
  )
  const full = onlyOnce(
    () => ({}),
    () => false,
  )
  assert.equal((await full('d:1', run)).ok, false)
  assert.equal(calls, 1)
  for (let i = 0; i < 30; i++) await once('x:' + i, async () => ({ ok: true, result: '{}' }))
  assert.ok(Object.keys(saved).length <= 2)
  const valid = 'important:' + (Date.now() + 90000)
  await once(valid, run)
  for (let i = 0; i < 30; i++)
    await once(i + ':' + (Date.now() + 60000), async () => ({ ok: true, result: '{}' }))
  await once(valid, run)
  assert.equal(calls, 2)
})

test('only an open step for the phone is offered to it', () => {
  const block = { type: 'phone', tool: 'call' }
  const job = {
    status: 'review',
    version: Date.now() + 60000,
    until: 0,
    output: { blocks: [block] },
  }
  job.until = job.version
  assert.equal(phoneBlock(job), block)
  assert.equal(phoneBlock(job, job.until), undefined)
  for (const other of [{ status: 'expired' }, { version: 1 }, { output: null }])
    assert.equal(phoneBlock({ ...job, ...other }), undefined)
})

test('hands-free keeps speaking through pauses and recognizes quiet or immediate speech', () => {
  for (const [background, talk] of [
    [-59, -29],
    [-72, -55],
    [-43, -32],
    [-160, -24],
  ]) {
    const hear = listener()
    for (let ms = 0; ms <= 12500; ms += 100) {
      const level = ms > 2200 && ms < 5000 ? background : talk
      assert.equal(hear(level, ms), 'go on')
    }
    for (let ms = 12600; ms < 15700; ms += 100) assert.equal(hear(background, ms), 'go on')
    assert.equal(hear(background, 15700), 'finished')
  }
})

test('hands-free retains unverified audio for review, including an unreliable Android meter', () => {
  for (const level of [undefined, -160, -61, -20]) {
    const hear = listener()
    for (let ms = 0; ms < 45000; ms += 100) assert.equal(hear(level, ms), 'go on')
    assert.equal(hear(level, 45000), 'review')
  }
  const delayed = listener()
  for (let ms = 0; ms < 12000; ms += 100) assert.equal(delayed(-73, ms), 'go on')
  delayed(-43, 12000)
  delayed(-39, 12100)
  assert.equal(delayed(-72, 15400), 'finished')
  const silent = listener()
  silent(-74, 0)
  assert.equal(silent(-74, 16000), 'review')
})

test('stop delivery when durable storage did not record the result', async () => {
  for (const status of [200, 403]) {
    let n = 0
    const result = await deliver(
      () => [{ id: 'x' }],
      async () => {
        n++
        if (status === 403) throw { status }
        return { id: 'x' }
      },
      { sent: () => {}, refused: () => {} },
    )
    assert.equal(result, 'storage')
    assert.equal(n, 1)
  }
})

test('UI language uses the time zone unless explicitly chosen', async () => {
  assert.equal(inferLanguage('Asia/Tehran', 'en-US'), 'fa')
  assert.equal(inferLanguage('Asia/Kabul'), 'fa')
  assert.equal(inferLanguage('Europe/Rome', 'fa-IR'), 'en')
  assert.equal(inferLanguage('', 'fa-IR'), 'fa')
  for (const [lang, expected] of [
    ['en', 'Send'],
    ['fa', 'ارسال'],
  ]) {
    globalThis.timifiLanguage = lang
    const { tr } = await import('./locale.ts?test=' + lang)
    assert.equal(tr('ارسال'), expected)
    assert.equal(tr('unknown'), 'unknown')
  }
  delete globalThis.timifiLanguage
})

test('message alignment follows prose, independently of the interface', () => {
  for (const text of [
    'سلام',
    '۱۲. پرداخت شد',
    'MCP رو بررسی کن',
    'https://example.org نتیجه آماده شد',
    '✅ متن فارسی English',
  ]) {
    assert.deepEqual(messageAlign(text, false), { writingDirection: 'rtl', textAlign: 'right' })
  }
  for (const text of [
    'Hello',
    '42. Task complete',
    'Translate سلام to English',
    'https://example.org',
  ]) {
    assert.deepEqual(messageAlign(text), { writingDirection: 'ltr', textAlign: 'left' })
  }
  assert.equal(messageAlign('123', false).textAlign, 'left')
})

import { exitGesture } from './phoneRules.ts'

test('Android exit needs two recent root back presses with no interruption', () => {
  const gesture = exitGesture()
  assert.equal(gesture.press(0), false)
  assert.equal(gesture.press(2001), false)
  gesture.reset()
  assert.equal(gesture.press(2100), false)
  assert.equal(gesture.press(2500), true)
  assert.equal(gesture.press(2600), false)
  assert.equal(gesture.press(100), false)
})
test('remote access is scoped and an old registration cannot survive sign-out', () => {
  const grant = phoneConsent()
  assert.equal(grant.allowed(undefined, 'B'), false)
  assert.equal(grant.allowed('A', 'B'), false)
  assert.equal(grant.allowed('A', 'A'), true)
  const pending = grant.start()
  grant.revoke()
  assert.equal(grant.current(pending), false)
  assert.equal(grant.current(grant.start()), true)
})

test('a request for the phone is followed from another device, and only its notification approves', () => {
  const until = 1_800_000_000_000
  const block = { type: 'phone', tool: 'call', confirm: true, remote: true }
  const job = { status: 'review', version: until, until, output: { blocks: [block] } }
  assert.equal(elsewhere(job, until - 1), true)
  // Long enough to see that it expired, then the screen stops asking.
  assert.equal(elsewhere(job, until + 5000), true)
  assert.equal(elsewhere(job, until + 60000), false)
  assert.equal(elsewhere({ ...job, status: 'done' }, until - 1), false)
  const { remote: _, ...here } = block
  assert.equal(elsewhere({ ...job, output: { blocks: [here] } }, until - 1), false)

  const room = '11111111-1111-4111-8111-111111111111'
  const id = '22222222-2222-4222-8222-222222222222'
  const go = '33333333-3333-4333-8333-333333333333'
  const url = `timifi-assist://phone/${room}/${id}/${until}?at=5`
  assert.deepEqual(farStep(url), { room, step: id + ':' + until, go: '' })
  assert.deepEqual(farStep(url + '&go=' + go), { room, step: id + ':' + until, go })
  assert.equal(farStep(`https://timifi.ir/phone/${room}/${id}/${until}?at=5`), undefined)
})

import { assistMode, startMode, reminderScopes, permissionWindow } from './phoneRules.ts'
test('assistant launch selects a single input and never falls back to another recorder', () => {
  assert.equal(assistMode({}), 'live')
  assert.equal(assistMode({ handsFree: false, realtime: true }), 'manual')
  assert.equal(assistMode({ realtime: false }), 'voice')
  assert.equal(startMode('live', true, true, true, true), 'live')
  assert.equal(startMode('live', true, false, true, true), 'manual')
  assert.equal(startMode('live', true, true, true, false), 'manual')
  assert.equal(startMode('voice', true, true, true, false), 'voice')
  assert.equal(startMode('voice', true, true, false, true), 'manual')
  assert.equal(startMode('manual', true, true, true, true), 'manual')
  assert.equal(startMode('live', false, true, true, true), 'manual')
})

test('phone prompts mark only their own lifetime, including cancellation', async () => {
  const p = permissionWindow()
  assert.equal(p.pending(), false)
  await p.request(async () => {
    assert.equal(p.pending(), true)
    await assert.rejects(
      p.request(async () => {
        throw Error('denied')
      }),
    )
    assert.equal(p.pending(), true)
  })
  assert.equal(p.pending(), false)
})

test('signing in again preserves a scoped reminder, never grants access', () => {
  const left = reminderScopes([], 'alice', true)
  const login = reminderScopes(left, undefined, true)
  assert.deepEqual(login, ['alice'])
  assert.equal(phoneConsent().allowed(undefined, 'alice'), false)
  assert.deepEqual(reminderScopes(reminderScopes(login, 'bob', true), 'alice', false), ['bob'])
  assert.deepEqual(reminderScopes(login, 'alice', false), [])
})
