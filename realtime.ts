import { randomBytes } from 'node:crypto'
import { WebSocket, WebSocketServer } from 'ws'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Ctx } from './config.ts'
import { hash, one } from './db.ts'
import { recordUsage } from './usage.ts'
import { LiveEcho } from './liveEcho.ts'

type Permit = { account: string; digest: string; language: 'en' | 'fa'; until: number }
const fallback = 'qwen/qwen3.8-omni-flash-realtime'
export function liveConfig() {
  const key = process.env.OPENROUTER_API_KEY?.trim()
  const model = process.env.TIMIFI_LIVE_MODEL?.trim() || fallback
  const voice = process.env.TIMIFI_LIVE_VOICE?.trim()
  const host = process.env.TIMIFI_LIVE_HOST?.trim() ?? 'openrouter.ai'
  if (
    !key ||
    (host !== 'openrouter.ai' && host !== 'openrouter.timifi.ir') ||
    process.env.TIMIFI_LIVE_ENABLED === '0' ||
    !/^[a-z0-9._-]+\/[a-z0-9._:-]{1,80}$/i.test(model)
  )
    return
  const url = new URL(`wss://${host}/api/alpha/realtime`)
  url.searchParams.set('model', model)
  return { key, model, voice, url }
}
async function valid(p: Permit) {
  return !!(await one(
    'SELECT account FROM sessions WHERE account=? AND digest=? AND expires>?',
    p.account,
    p.digest,
    Date.now(),
  ))
}
function connect() {
  const cfg = liveConfig()!
  return new WebSocket(cfg.url, {
    followRedirects: false,
    headers: { Authorization: 'Bearer ' + cfg.key },
    handshakeTimeout: 8500,
    perMessageDeflate: false,
    maxPayload: 1024 * 1024,
  })
}
export function installLive(
  app: FastifyInstance,
  sessions: WeakMap<object, Ctx>,
  deps = { connect, valid, recordUsage },
) {
  const tickets = new Map<string, Permit>()
  const active = new Set<string>()
  const recent = new Map<string, number>()
  const gateway = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: 8192,
  })
  app.post('/v1/live', async (req, res) => {
    const ctx = sessions.get(req)
    if (!ctx?.me.chat || !liveConfig()) return res.code(503).send({ error: 'Live unavailable' })
    const { language } = z
      .object({ language: z.enum(['en', 'fa']) })
      .strict()
      .parse(req.body)
    const account = ctx.name
    const now = Date.now()
    for (const [key, p] of tickets) if (p.until < now || p.account === account) tickets.delete(key)
    for (const [k, time] of recent) if (time < now) recent.delete(k)
    if (active.has(account) || recent.has(account) || tickets.size >= 200 || active.size >= 12)
      return res.code(429).send({ error: 'Busy' })
    recent.set(account, now + 3000)
    const ticket = randomBytes(32).toString('hex')
    tickets.set(ticket, {
      account,
      digest: hash(req.headers.authorization!.slice(7)),
      language,
      until: now + 15000,
    })
    return { ticket }
  })
  app.server.on('upgrade', (request, stream, head) => {
    const origin = request.headers.origin
    if (
      request.url !== '/v1/live' ||
      !liveConfig() ||
      gateway.clients.size >= 40 ||
      (origin &&
        !['https://timifi.ir', 'https://staging.timifi.ir', process.env.WEB_ORIGIN].includes(
          origin,
        ))
    ) {
      stream.destroy()
      return
    }
    gateway.handleUpgrade(request, stream, head, (client) => {
      let upstream: WebSocket | undefined, permit: Permit | undefined
      let echo: LiveEcho | undefined
      let ready = false,
        closed = false,
        opening = false,
        validating = false
      let lastSignal = Date.now(),
        audioBudget = 96000,
        updated = Date.now(),
        lastMute = 0,
        interrupted = false
      const handshake = setTimeout(close, 13500)
      const deadline = setTimeout(close, 15 * 60 * 1000)
      const check = setInterval(async () => {
        if (!permit || validating) return
        validating = true
        try {
          if (Date.now() - lastSignal > 90000 || !(await deps.valid(permit))) close()
        } catch {
          close()
        } finally {
          validating = false
        }
      }, 10000)
      function close() {
        if (closed) return
        closed = true
        clearTimeout(handshake)
        clearTimeout(deadline)
        clearInterval(check)
        if (permit) active.delete(permit.account)
        upstream?.terminate()
        client.close()
      }
      client.on('close', close).on('error', close)
      const emit = (type: string, data?: string) => {
        if (closed || client.bufferedAmount > 512000) return close()
        client.send(JSON.stringify({ type, data }))
      }
      client.on('message', async (buf, binary) => {
        if (binary || closed) return close()
        const data = buf.toString()
        if (!opening) {
          opening = true
          const p = tickets.get(data)
          tickets.delete(data)
          if (!p || p.until < Date.now() || active.has(p.account) || active.size >= 12)
            return close()
          permit = p
          active.add(p.account)
          try {
            if (!(await deps.valid(p)) || closed) return close()
            const cfg = liveConfig()!
            echo = new LiveEcho()
            const remote = deps.connect()
            upstream = remote
            remote.on('error', close).on('close', close)
            remote.on('open', () => {
              const format = { type: 'audio/pcm', rate: 24000 }
              remote.send(
                JSON.stringify({
                  type: 'session.update',
                  session: {
                    type: 'realtime',
                    output_modalities: ['audio'],
                    instructions:
                      'You are Timifi in a live voice conversation. Answer briefly and naturally in the language the caller uses. Default to ' +
                      (p.language === 'fa' ? 'Persian' : 'English') +
                      '. This call has no external tools or prior chat history. Do not claim actions you have not performed.',
                    audio: {
                      input: {
                        format,
                        turn_detection: {
                          type: 'server_vad',
                          silence_duration_ms: 850,
                          create_response: true,
                          interrupt_response: true,
                        },
                      },
                      output: { format, voice: cfg.voice },
                    },
                  },
                }),
              )
            })
            remote.on('message', (raw) => {
              if (closed) return
              try {
                const event = JSON.parse(raw.toString())
                switch (event.type) {
                  case 'session.updated':
                    clearTimeout(handshake)
                    ready = true
                    emit('ready')
                    break
                  case 'input_audio_buffer.speech_started':
                    lastSignal = Date.now()
                    echo?.interrupt()
                    interrupted = true
                    emit('speech')
                    break
                  case 'input_audio_buffer.speech_stopped':
                    interrupted = false
                    emit('wait')
                    break
                  case 'response.created':
                    interrupted = false
                    break
                  case 'response.output_audio.delta':
                  case 'response.audio.delta':
                    if (
                      !interrupted &&
                      typeof event.delta === 'string' &&
                      /^[A-Za-z0-9+/]+=*$/.test(event.delta)
                    ) {
                      echo?.output(Buffer.from(event.delta, 'base64'), Date.now())
                      emit('audio', event.delta)
                    }
                    break
                  case 'response.output_audio_transcript.delta':
                  case 'response.audio_transcript.delta':
                  case 'response.output_text.delta':
                    if (!interrupted && typeof event.delta === 'string')
                      emit('caption', event.delta.slice(0, 2000))
                    break
                  case 'response.done': {
                    const usage = event.response?.usage
                    void deps
                      .recordUsage(
                        p.account,
                        cfg.model,
                        usage
                          ? {
                              input: usage.input_tokens,
                              output: usage.output_tokens,
                              cached: usage.input_token_details?.cached_tokens || 0,
                            }
                          : undefined,
                      )
                      .catch(() => console.warn('Live usage write failed'))
                    if (event.response?.status === 'failed') return close()
                    // The provider can cancel the old turn before announcing new speech.
                    if (!interrupted && event.response?.status !== 'cancelled') emit('end')
                    break
                  }
                  case 'error':
                    if (event.error?.code !== 'session_option_ignored') close()
                }
              } catch {
                close()
              }
            })
          } catch {
            close()
          }
          return
        }
        if (!ready || upstream?.readyState !== WebSocket.OPEN || upstream.bufferedAmount > 160000)
          return close()
        const now = Date.now()
        let audio = data
        if (data === 'mute') {
          if (now - lastMute < 1000) return
          lastMute = now
          audio = Buffer.alloc(48000).toString('base64')
        } else {
          if (!/^[a-zA-Z0-9+/]+={0,2}$/.test(data) || data.length % 4 !== 0) return close()
          const bytes = Buffer.byteLength(audio, 'base64')
          audioBudget = Math.min(96000, audioBudget + (now - updated) * 50) - bytes
          updated = now
          if (bytes % 2 || audioBudget < 0) return close()
          if (echo) audio = echo.filter(Buffer.from(data, 'base64'), now).toString('base64')
        }
        upstream.send(JSON.stringify({ type: 'input_audio_buffer.append', audio }))
      })
    })
  })
  app.addHook('preClose', async () => {
    for (const client of gateway.clients) client.terminate()
    gateway.close()
  })
}
