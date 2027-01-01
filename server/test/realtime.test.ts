import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import Fastify from 'fastify'
import { WebSocket, WebSocketServer } from 'ws'
import { installLive, liveConfig } from '../realtime.ts'
import type { Ctx } from '../config.ts'

test('live uses only the configured trusted WSS host with no credentials in the URL', () => {
  const env = process.env
  try {
    process.env = { ...env, OPENROUTER_API_KEY: 'dummy', TIMIFI_LIVE_ENABLED: '1' }
    delete process.env.TIMIFI_LIVE_HOST
    delete process.env.TIMIFI_LIVE_MODEL
    assert.equal(liveConfig()?.url.hostname, 'openrouter.ai')
    process.env.TIMIFI_LIVE_HOST = 'openrouter.timifi.ir'
    assert.equal(
      liveConfig()?.url.href,
      'wss://openrouter.timifi.ir/api/alpha/realtime?model=qwen%2Fqwen3.8-omni-flash-realtime',
    )
    process.env.TIMIFI_LIVE_HOST = 'openrouter.timifi.ir@other.example'
    assert.equal(liveConfig(), undefined)
  } finally {
    process.env = env
  }
})

test(
  'live uses a single account ticket and forwards audio only, including interruption and billing',
  { timeout: 10000 },
  async (t) => {
    const app = Fastify()
    const upstream = new WebSocketServer({ host: '127.0.0.1', port: 0 })
    await once(upstream, 'listening')
    const address = upstream.address()
    if (typeof address !== 'object' || !address) throw Error()
    const sessions = new WeakMap<object, Ctx>()
    const key = process.env.OPENROUTER_API_KEY
    const prior = process.env.TIMIFI_LIVE_ENABLED
    const model = process.env.TIMIFI_LIVE_MODEL
    delete process.env.OPENROUTER_API_KEY
    delete process.env.TIMIFI_LIVE_MODEL
    delete process.env.TIMIFI_LIVE_ENABLED
    t.after(async () => {
      for (const peer of upstream.clients) peer.terminate()
      upstream.close()
      await app.close()
      for (const [name, value] of Object.entries({
        OPENROUTER_API_KEY: key,
        TIMIFI_LIVE_ENABLED: prior,
        TIMIFI_LIVE_MODEL: model,
      })) {
        if (value === undefined) delete process.env[name]
        else process.env[name] = value
      }
    })
    let logged: unknown[] = []
    app.addHook('onRequest', async (req) => {
      if (req.headers.authorization) sessions.set(req, { name: 'alice', me: { chat: true } } as Ctx)
    })
    installLive(app, sessions, {
      valid: async (permit) => permit.account === 'alice',
      connect: () => new WebSocket('ws://127.0.0.1:' + address.port),
      recordUsage: async (...args) => {
        logged = args
      },
    })
    const url =
      (await app.listen({ host: '127.0.0.1', port: 0 })).replace('http', 'ws') + '/v1/live'
    const issue = () =>
      app.inject({
        method: 'POST',
        url: '/v1/live',
        headers: { authorization: 'Bearer test' },
        payload: { language: 'fa' },
      })
    assert.equal((await issue()).statusCode, 503)
    process.env.OPENROUTER_API_KEY = 'dummy'
    assert.equal(liveConfig()?.model, 'qwen/qwen3.8-omni-flash-realtime')
    process.env.TIMIFI_LIVE_MODEL = 'vendor/another'
    const ticket = (await issue()).json().ticket
    assert.match(ticket, /^[a-f0-9]{64}$/)
    const client = new WebSocket(url)
    const connection = once(upstream, 'connection')
    await once(client, 'open')
    client.send(ticket)
    const [remote] = await connection
    const read = async (peer: WebSocket) => JSON.parse((await once(peer, 'message'))[0].toString())
    const init = await read(remote)
    assert.equal(init.session.audio.input.format.rate, 24000)
    assert.equal(init.session.audio.input.transcription, undefined)
    const send = (type: string, props = {}) => remote.send(JSON.stringify({ type, ...props }))
    send('session.updated')
    assert.equal((await read(client)).type, 'ready')
    const replay = new WebSocket(url)
    await once(replay, 'open')
    replay.send(ticket)
    await once(replay, 'close')
    assert.equal((await issue()).statusCode, 429)
    client.send('AAAAAA==')
    assert.deepEqual(await read(remote), { type: 'input_audio_buffer.append', audio: 'AAAAAA==' })
    send('response.output_audio.delta', { delta: 'AAAAAA==' })
    assert.equal((await read(client)).type, 'audio')
    send('response.done', { response: { status: 'cancelled' } })
    send('input_audio_buffer.speech_started')
    assert.equal((await read(client)).type, 'speech')
    send('response.audio.delta', { delta: 'AAAAAA==' })
    send('input_audio_buffer.speech_stopped')
    assert.equal((await read(client)).type, 'wait')
    send('response.done', { response: { usage: { input_tokens: 14, output_tokens: 17 } } })
    assert.equal((await read(client)).type, 'end')
    assert.deepEqual(logged, ['alice', 'vendor/another', { input: 14, output: 17, cached: 0 }])
    client.send(JSON.stringify({ type: 'session.update' }))
    await once(client, 'close')
  },
)
