import { createConnection } from 'node:net'
import { z } from 'zod'
import type { Ctx } from './config.ts'
import { defaults } from './preferences.ts'

// This connector is deliberately limited to one account and one host-local socket.
export function isPersonal(ctx: Ctx) {
  return (
    process.env.TIMIFI_ENV === 'personal' &&
    ctx.name === 'owner' &&
    ctx.account.profile === 'personal' &&
    ctx.account.shop === 'personal' &&
    ctx.chat?.baseUrl === 'local:codex' &&
    ctx.chat.model === 'chatgpt' &&
    !ctx.profile.servers.length
  )
}
export type Pair = { user: string; assistant: string }
const reply = z.union([
  z.object({
    text: z.string().trim().min(1).max(12000),
    changes: z.unknown().default(null),
    openSettings: z.boolean().default(false),
  }),
  z.object({ error: z.enum(['LOGIN', 'TIMEOUT', 'FAILED', 'LIMIT']) }),
])
type Result = { text: string; changes: unknown; openSettings: boolean }
export function personalChat(
  ctx: Ctx,
  history: Pair[],
  prompt: string,
  signal: AbortSignal,
  preferences = defaults,
) {
  if (!isPersonal(ctx)) throw Error('DENIED')
  signal.throwIfAborted()
  const data =
    JSON.stringify({ history: preferences.context ? history : [], prompt, preferences }) + '\n'
  if (Buffer.byteLength(data) > 98304) throw Error('CODEX_LIMIT')
  return new Promise<Result>((resolve, reject) => {
    let body = ''
    const socket = createConnection({ path: '/run/timifi-codex.sock' })
    const stop = () => socket.destroy(Error('CODEX_TIMEOUT'))
    signal.addEventListener('abort', stop, { once: true })
    socket.once('close', () => signal.removeEventListener('abort', stop))
    socket.once('connect', () => socket.write(data))
    socket.once('error', reject)
    socket.setEncoding('utf8')
    socket.on('data', (chunk: string) => {
      body += chunk
      if (body.length > 65536) socket.destroy(Error('CODEX_LIMIT'))
    })
    socket.once('end', () => {
      try {
        const result = reply.parse(JSON.parse(body))
        if ('error' in result) return reject(Error('CODEX_' + result.error))
        resolve(result)
      } catch {
        reject(Error('CODEX_FAILED'))
      }
    })
  })
}
