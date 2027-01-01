import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import Fastify from 'fastify'
import { WebSocket, WebSocketServer } from 'ws'
import { installLive, liveConfig } from '../realtime.ts'
import type { Ctx } from '../config.ts'
import { LiveEcho, LivePlayback } from '../liveEcho.ts'

test('playback accounts for bursts and stalls before reopening input', () => {
  const playback = new LivePlayback()
  assert.equal(playback.remaining(0), 0)
  playback.enqueue(48000, 100)
  playback.enqueue(96000, 180)
  assert.equal(playback.remaining(200), 3500)
  assert.equal(playback.remaining(3699), 1)
  assert.equal(playback.remaining(3700), 0)
  playback.enqueue(4800, 4000)
  assert.equal(playback.remaining(4700), 0)
})

function tone(hz: number, ms: number, volume = 3000) {
  const pcm = Buffer.alloc(ms * 48)
  for (let i = 0; i < pcm.length / 2; i++)
    pcm.writeInt16LE(Math.round(volume * Math.sin((2 * Math.PI * i * hz) / 24000)), i * 2)
  return pcm
}

test('delayed speaker return is silenced, independent interruptions and other callers pass', () => {
  const echo = new LiveEcho()
  const now = 31980 // Cross the ring boundary, with most of the answer still queued.
  const speaker = tone(347, 2600)
  const reply = tone(347, 40, 1100)
  const user = tone(229, 40)
  const silent = Buffer.alloc(reply.length)
  assert.deepEqual(echo.filter(user, now - 1000), user)
  echo.output(speaker, now)
  assert.deepEqual(echo.filter(reply, now + 400), silent)
  assert.deepEqual(new LiveEcho().filter(reply, now + 400), reply)
  const overlap = Buffer.from(user)
  for (let i = 0; i < overlap.length; i += 2)
    overlap.writeInt16LE(user.readInt16LE(i) + reply.readInt16LE(i), i)
  assert.deepEqual(echo.filter(overlap, now + 440), overlap)
  echo.interrupt()
  assert.deepEqual(echo.filter(reply, now + 480), reply)
})

test('quiet speech passes outside the bounded playback window', () => {
  const echo = new LiveEcho()
  const quiet = tone(215, 40, 60)
  assert.deepEqual(echo.filter(quiet, 5000), quiet)
  echo.output(tone(400, 80), 5200)
  assert.deepEqual(echo.filter(quiet, 5360), Buffer.alloc(quiet.length))
  assert.deepEqual(echo.filter(quiet, 7100), quiet)
})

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
    const client = new WebSocket(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
    const connection = once(upstream, 'connection')
    await once(client, 'open')
    client.send(ticket)
    const [remote] = await connection
    const read = async (peer: WebSocket) => JSON.parse((await once(peer, 'message'))[0].toString())
    const init = await read(remote)
    assert.equal(init.session.audio.input.format.rate, 24000)
    assert.equal(init.session.audio.input.turn_detection.silence_duration_ms, 850)
    assert.equal(init.session.audio.input.turn_detection.interrupt_response, true)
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
    const speaker = tone(310, 40).toString('base64')
    send('response.audio.delta', { delta: speaker })
    assert.equal((await read(client)).type, 'audio')
    client.send(speaker)
    assert.equal((await read(remote)).audio, Buffer.alloc(1920).toString('base64'))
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

test(
  'Android ignores speaker return after model completion and accepts the next utterance',
  { timeout: 7000 },
  async (t) => {
    const app = Fastify()
    const upstream = new WebSocketServer({ host: '127.0.0.1', port: 0 })
    await once(upstream, 'listening')
    const address = upstream.address()
    if (typeof address !== 'object' || !address) throw Error()
    const sessions = new WeakMap<object, Ctx>()
    const env = process.env
    process.env = { ...env, OPENROUTER_API_KEY: 'dummy', TIMIFI_LIVE_ENABLED: '1' }
    t.after(async () => {
      process.env = env
      for (const peer of upstream.clients) peer.terminate()
      upstream.close()
      await app.close()
    })
    app.addHook('onRequest', async (req) => {
      sessions.set(req, { name: 'test', me: { chat: true } } as Ctx)
    })
    installLive(app, sessions, {
      valid: async () => true,
      connect: () => new WebSocket('ws://127.0.0.1:' + address.port),
      recordUsage: async () => {},
    })
    const url =
      (await app.listen({ host: '127.0.0.1', port: 0 })).replace('http', 'ws') + '/v1/live'
    const issued = await app.inject({
      method: 'POST',
      url: '/v1/live',
      headers: { authorization: 'Bearer test' },
      payload: { language: 'fa' },
    })
    const client = new WebSocket(url, { headers: { 'User-Agent': 'okhttp/4.12.0' } })
    const connection = once(upstream, 'connection')
    await once(client, 'open')
    client.send(issued.json().ticket)
    const [remote] = await connection
    const read = async (peer: WebSocket) => JSON.parse((await once(peer, 'message'))[0].toString())
    const send = (type: string, props = {}) => remote.send(JSON.stringify({ type, ...props }))
    assert.equal((await read(remote)).session.audio.input.turn_detection.interrupt_response, false)
    send('session.updated')
    assert.equal((await read(client)).type, 'ready')
    const captured = tone(397, 40).toString('base64')
    const events: string[] = []
    client.on('message', (raw) => events.push(JSON.parse(raw.toString()).type))
    send('response.output_audio.delta', { delta: tone(203, 300).toString('base64') })
    send('response.done', { response: { status: 'completed' } })
    assert.equal((await read(client)).type, 'audio')
    const end = read(client)
    await new Promise((resolve) => setTimeout(resolve, 380))
    client.send(captured)
    assert.equal((await read(remote)).audio, Buffer.alloc(1920).toString('base64'))
    assert.deepEqual(events, ['audio'])
    assert.equal((await end).type, 'end')
    client.send(captured)
    assert.equal((await read(remote)).audio, captured)
    client.close()
    await once(client, 'close')
  },
)
