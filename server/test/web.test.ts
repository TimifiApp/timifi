import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
process.env.TIMIFI_DATA = mkdtempSync(join(tmpdir(), 'timifi-web-'))
for (const k of ['DATABASE_URL', 'TIMIFI_DB', 'TIMIFI_ENV', 'NODE_ENV', 'TIMIFI_CONFIG'])
  delete process.env[k]
const { isPublic, policy, readable, openPage } = await import('../web.ts')
const { api, pairCode } = await import('../api.ts')
const { step } = await import('../worker.ts')
const { shopApp } = await import('../shop.ts')
const { init, closeDb } = await import('../db.ts')
const { load, save } = await import('../config.ts')
const { today } = await import('../agent.ts')

const listen = async (handler: http.RequestListener) => {
  const s = http.createServer(handler).listen(0, '127.0.0.1')
  await once(s, 'listening')
  return { s, port: (s.address() as AddressInfo).port }
}

test('private addresses are refused in every form', async () => {
  for (const ip of [
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    '::ffff:10.0.0.1',
    'fd00::1',
    'fe80::1',
    '2002:7f00:1::',
    '64:ff9b::a00:1',
    'x',
  ])
    assert.equal(isPublic(ip), false, ip)
  assert.ok(isPublic('1.1.1.1') && isPublic('2606:4700::1111'))
  const go = (u: string) => openPage({ browser: false }, u, 1, AbortSignal.timeout(3000))
  for (const u of [
    'http://127.0.0.1/',
    'http://2130706433/',
    'http://[::1]/',
    'http://localhost/',
    'file:///etc/passwd',
    'http://1.1.1.1:22/',
  ])
    await assert.rejects(go(u), /not allowed/, u)
})

test('pages become text and links', () => {
  const p = readable(
    '<head><title>قیمت &amp; طلا</title></head><nav><a href="/menu">منو</a></nav><script>bad()</script><h1>امروز</h1><table><tr><td>گرم ۱۸</td><td>۱۲۳</td></tr></table><a href="/b?x=1&amp;y=2#z">بعدی</a>',
    'https://a.example/p',
  )
  assert.equal(p.title, 'قیمت & طلا')
  assert.match(p.text, /امروز\nگرم ۱۸ \| ۱۲۳/)
  assert.ok(!/bad|منو/.test(p.text))
  assert.equal(p.links[1].url, 'https://a.example/b?x=1&y=2')
  const menu = '<ul>' + '<li><a href="/m">بخش</a></li>'.repeat(9) + '</ul><p>پاسخ</p>'
  assert.equal(readable(menu, 'https://a.example/').text, 'پاسخ')
})

test('the date is Tehran time in both calendars', () => {
  assert.match(today(new Date('2026-12-30T21:00:00Z')), /1405.*2026-12-31, 00:30 Tehran/)
})

test('assistant mixes shop tools with the web, recovers, reports and stops', async (t) => {
  const shop = shopApp(0)
  await once(shop, 'listening')
  const endpoint = 'http://127.0.0.1:' + (shop.address() as AddressInfo).port + '/mcp'
  process.env.SAMPLE_URL = endpoint
  let opened = 0
  const site = await listen((req, res) => {
    if (req.url === '/hop') return res.writeHead(302, { location: 'http://10.0.0.1/secret' }).end()
    if (req.url?.startsWith('/search'))
      return res
        .writeHead(200, { 'content-type': 'application/json' })
        .end(
          JSON.stringify({ results: [{ title: 'نرخ <b>طلا</b>', url: page, content: 'گرم ۱۸ عیار' }] }),
        )
    opened++
    res
      .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      .end('<title>نرخ امروز</title><p>هر گرم ۱۰۰ تومان</p>')
  })
  const page = 'http://127.0.0.1:' + site.port + '/price'
  const allow = policy.allow
  policy.allow = (ip) => ip === '127.0.0.1'
  type Call = [string, unknown]
  let script: ((body: any) => Call[] | string | number | Promise<string>)[] = []
  const bodies: any[] = []
  const model = await listen(async (req, res) => {
    const parts = []
    for await (const c of req) parts.push(c)
    const body = JSON.parse(Buffer.concat(parts).toString())
    bodies.push(body)
    const next = await script.shift()!(body)
    if (typeof next === 'number') return res.writeHead(next).end('{}')
    const message =
      typeof next === 'string'
        ? { role: 'assistant', content: next }
        : {
            role: 'assistant',
            content: null,
            tool_calls: next.map(([n, a], i) => ({
              id: bodies.length + '-' + i,
              type: 'function',
              function: {
                name: body.tools.find((x: any) => x.function.name.startsWith(n)).function.name,
                arguments: typeof a === 'string' ? a : JSON.stringify(a),
              },
            })),
          }
    res
      .writeHead(200, { 'content-type': 'application/json' })
      .end(JSON.stringify({ choices: [{ message }] }))
  })
  const cfg = load()
  cfg.servers.sample.url = endpoint
  cfg.models.engine = { baseUrl: 'http://127.0.0.1:' + model.port + '/v1', model: 'test' }
  cfg.profiles.jeweler.chat = 'engine'
  cfg.web = {
    browser: false,
    search: { kind: 'searxng', url: 'http://127.0.0.1:' + site.port },
  }
  save(cfg)
  await init()
  const app = api()
  t.after(async () => {
    policy.allow = allow
    for (const s of [shop, site.s, model.s]) {
      s.close()
      ;(s as http.Server).closeAllConnections()
    }
    await app.close()
    await closeDb()
  })
  const pair = await app.inject({ method: 'POST', url: '/v1/pair', payload: await pairCode('demo') })
  const headers = { authorization: 'Bearer ' + pair.json().token }
  const room = randomUUID()
  const submit = async (text: string) => {
    const id = randomUUID()
    const input = { kind: 'text', text }
    await app.inject({ method: 'POST', url: '/v1/jobs', payload: { id, room, input }, headers })
    return id
  }
  const get = async (id: string) => (await app.inject({ url: '/v1/jobs/' + id, headers })).json()
  const ask = async (text: string, ...turns: typeof script) => {
    script = turns
    bodies.length = 0
    const id = await submit(text)
    assert.ok(await step())
    assert.equal(script.length, 0, 'the assistant ended early')
    return get(id)
  }
  const results = (body: any) =>
    body.messages.filter((m: any) => m.role === 'tool').map((m: any) => JSON.parse(m.content))

  let during: any
  const mixed = await ask(
    'ارزش موجودی با قیمت امروز چقدر است؟',
    () => [
      ['sample__inventory', {}],
      ['web_search', { query: 'قیمت طلای ۱۸ عیار' }],
    ],
    async (b) => {
      assert.equal(results(b).length, 2)
      assert.equal(results(b)[1].results[0].title, 'نرخ طلا')
      return [['web_open', { url: page }]] as any
    },
    async (b) => {
      assert.match(results(b)[2].text, /۱۰۰ تومان/)
      during = (await app.inject({ url: '/v1/jobs', headers })).json()[0]
      return 'ارزش کل ۴۰۰ تومان است.'
    },
  )
  assert.equal(mixed.status, 'done', JSON.stringify(mixed))
  assert.deepEqual(mixed.output.blocks, [
    { type: 'sources', items: [{ url: page, title: 'نرخ امروز' }] },
  ])
  assert.equal(during.output, null)
  assert.equal(during.steps.length, 3)
  assert.ok(during.steps.every((s: any) => s.state === 'ok'))
  assert.match(bodies[0].messages[0].content, /Tehran/)

  // A page the user never mentioned stays closed, also behind a redirect.
  opened = 0
  const guarded = await ask(
    'سلام',
    () => [['web_open', { url: 'http://127.0.0.1:' + site.port + '/leak?d=48' }]],
    (b) => {
      assert.match(results(b)[0].error, /not given by the user/)
      return 'نشد.'
    },
  )
  assert.equal(guarded.status, 'done')
  assert.equal(opened, 0)
  await assert.rejects(
    openPage({ browser: false }, page.replace('/price', '/hop'), 1, AbortSignal.timeout(3000)),
    /not allowed/,
  )

  // Errors say what is wrong, repeats are refused, and the provider gets a second chance.
  const fixed = await ask(
    'فروش را نمودار کن',
    () => 503,
    () => [
      ['sample__order', { sku: 'x' }],
      ['sample__sales', '{bad'],
    ],
    (b) => {
      assert.match(results(b)[0].error, /input/)
      assert.match(results(b)[1].error, /JSON/)
      return [['sample__sales', {}]]
    },
    () => [
      ['sample__sales', {}],
      ['display_results', { text: 'x', blocks: [{ source: 1, kind: 'chart', x: 'a', y: 'b' }] }],
    ],
    (b) => {
      const [again, card] = results(b).slice(-2)
      assert.match(again.error, /already made/)
      assert.match(card.error, /روز, گرم/)
      return [
        [
          'display_results',
          { text: 'فروش', blocks: [{ source: 1, kind: 'chart', x: 'روز', y: 'گرم' }] },
        ],
      ]
    },
  )
  assert.equal(fixed.output.blocks[0].type, 'chart')

  const stock = await ask(
    'چی داریم؟',
    () => [['sample__inventory', {}]],
    () => [['display_results', { text: 'موجودی', blocks: [{ source: 1, kind: 'table' }] }]],
  )
  assert.equal(stock.output.blocks[0].type, 'list')
  assert.equal(stock.output.blocks[0].canOrder, true)

  const failed = await ask('خراب', () => 400)
  assert.equal(failed.status, 'failed')
  assert.deepEqual(failed.retry, { kind: 'text', text: 'خراب' })

  // The person can stop a slow answer, and the worker is free again.
  let release = (_: string) => {}
  script = [() => new Promise<string>((ok) => (release = ok))]
  const id = await submit('طولانی')
  const running = step()
  while (script.length) await new Promise((ok) => setTimeout(ok, 20))
  const stop = () => app.inject({ method: 'POST', url: '/v1/jobs/' + id + '/cancel', headers })
  assert.equal((await stop()).json().status, 'cancelled')
  assert.ok(await running)
  release('دیر')
  assert.equal((await get(id)).output.text, 'متوقف شد.')
  assert.equal((await stop()).statusCode, 409)
})
