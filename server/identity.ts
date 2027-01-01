import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { hash, one, rows, token } from './db.ts'
import { context } from './config.ts'
import { settingsFor } from './preferences.ts'

const my = 'https://my.timifi.ir'
const hub = 'https://mcp.timifi.ir'
const cookie = '__Host-timifi-panel'
const read = (req: FastifyRequest) =>
  req.headers.cookie
    ?.split(/;\s*/)
    .find((c) => c.startsWith(cookie + '='))
    ?.slice(cookie.length + 1)
const subject = (account: string) => hash('timifi-hub/v1/' + account)
const enabled = () =>
  process.env.TIMIFI_ENV === 'personal' && /^[a-f0-9]{64}$/.test(process.env.MCP_PANEL_KEY || '')

// Only an authenticated first-party web session can establish a dashboard grant.
// The grant is never accepted by the normal Bearer authentication path.
export function identity(app: FastifyInstance) {
  app.options('/v1/identity/mcp', panelRequest)
  app.post('/v1/identity/mcp', { bodyLimit: 2048 }, panelRequest)
  app.post('/v1/identity/start', async (req, r) => {
    r.header('Cache-Control', 'private, no-store')
    if (!enabled() || req.headers.origin !== my) return r.code(403).send({})
    const session = hash(req.headers.authorization!.slice(7))
    const existing = read(req)
    if (
      existing &&
      (await one('SELECT 1 FROM personal_panel WHERE digest=? AND session=?', hash(existing), session))
    )
      return { ok: true }
    const grant = token()
    await rows(
      'INSERT INTO personal_panel(digest,session) VALUES(?,?) ON CONFLICT(session) DO UPDATE SET digest=excluded.digest',
      hash(grant),
      session,
    )
    r.header('Set-Cookie', cookie + '=' + grant + '; Secure; HttpOnly; Path=/; SameSite=Strict')
    return { ok: true }
  })
}

// Cross-origin credentials only for this exact read/create/revoke interface.
// Resolve the parent on each request. Logout and device revocation cascade.
export async function panelRequest(req: FastifyRequest, r: FastifyReply) {
  const fail = (status: number) => r.code(status).send({})
  r.header('Cache-Control', 'private, no-store').header('Vary', 'Origin')
  if (!enabled() || req.headers.origin !== hub) return fail(403)
  r.header('Access-Control-Allow-Origin', hub)
    .header('Access-Control-Allow-Credentials', 'true')
    .header('Access-Control-Allow-Headers', 'Content-Type')
    .header('Access-Control-Allow-Methods', 'POST,OPTIONS')
  if (req.method === 'OPTIONS') return r.code(204).send()
  if (req.method !== 'POST' || req.headers['content-type']?.split(';')[0] !== 'application/json')
    return fail(403)
  const grant = read(req)
  if (!grant || !/^[a-f0-9]{60}$/.test(grant)) return fail(401)
  const parent = await one(
    'SELECT s.account FROM personal_panel p JOIN sessions s ON s.digest=p.session WHERE p.digest=? AND s.expires>?',
    hash(grant),
    Date.now(),
  )
  if (!parent) return fail(401)
  try {
    context(parent.account)
  } catch {
    return fail(401)
  }
  const body = req.body as { action?: string; account?: string; input?: unknown } | null
  const action = body?.action
  if (action !== 'me' && action !== 'create' && action !== 'revoke' && action !== 'logout')
    return fail(400)
  const user = subject(parent.account)
  if (action !== 'me' && body?.account !== user) return fail(409)
  if (action === 'logout') {
    await rows('DELETE FROM personal_panel WHERE digest=?', hash(grant))
    r.header('Set-Cookie', cookie + '=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Strict')
    return r.send({})
  }
  const response = await fetch('http://127.0.0.1:4470/internal/' + action, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(4000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + process.env.MCP_PANEL_KEY,
    },
    body: JSON.stringify({ subject: user, input: body?.input }),
  })
  if (!response.ok) return fail(response.status)
  const data = (await response.json()) as Record<string, unknown>
  if (action === 'me') {
    const profile = (await settingsFor(parent.account)).values.userProfile
    data.name = profile?.given || 'Timifi'
    data.account = user
  }
  return r.code(response.status).send(data)
}
