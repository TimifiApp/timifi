import { createServer } from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { Connector } from './sdk/index.ts'
import { paziresh24 } from './connectors/paziresh24/index.ts'
import { aparat } from './connectors/aparat/index.ts'
import { relays } from './core/relay.ts'
import { portal, payload } from './core/portal.ts'

export function gateway(
  connectors: Connector[],
  tokens: string[],
  dbPath = ':memory:',
  panelKey?: string,
) {
  if (!tokens.length || tokens.some((token) => !/^[a-zA-Z0-9_-]{32,128}$/.test(token)))
    throw Error('Set MCP_TOKENS to comma-separated random tokens (32+ characters each)')
  const keys = tokens.map((t) => Buffer.from('Bearer ' + t))
  const routes = new Map<string, Connector[]>([['/mcp', connectors]])
  for (const c of connectors) {
    const path = '/' + c.id + '/mcp'
    if (!/^[a-z][a-z0-9-]{1,39}$/.test(c.id) || routes.has(path))
      throw Error('Invalid or duplicate connector')
    routes.set(path, [c])
  }
  let active = 0
  const ui = portal(dbPath, connectors, panelKey)
  const app = createServer({ requestTimeout: 10000, headersTimeout: 8000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    const reject = (status: number) => {
      res.writeHead(status).end()
    }
    const selected = routes.get(req.url || '')
    if (!selected) {
      try {
        await ui.handle(req, res)
      } catch {
        if (!res.headersSent) reject(500)
        else res.destroy()
      }
      return
    }
    if (req.headers.origin !== undefined) return reject(403)
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      return reject(405)
    }
    const auth = Buffer.from(req.headers.authorization || '')
    const operator = keys.some((k) => k.length === auth.length && timingSafeEqual(k, auth))
    const secret = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1] || ''
    if (!operator && !ui.authorize(secret)) {
      res.setHeader('WWW-Authenticate', 'Bearer')
      return reject(401)
    }
    if (active >= 12) return reject(429)
    active++
    const controller = new AbortController()
    const server = new McpServer({ name: 'timifi-mcp', version: '0.1.0' })
    res.once('close', () => {
      active--
      controller.abort()
      void server.close().catch(() => {})
    })
    try {
      let body
      try {
        body = await payload(req)
      } catch (err) {
        return reject(err instanceof RangeError ? 413 : 400)
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return reject(400)
      const grant = operator ? undefined : ui.authorize(secret)
      // Different upstreams may use identical tool names. Never combine
      // their handlers. A scoped panel key selects one service even at /mcp.
      const allowed = operator
        ? selected.filter((c) => req.url !== '/mcp' || !c.relay)
        : selected.filter((c) => c.id === grant?.scope)
      if (!allowed.length) return reject(403)
      if (allowed.some((c) => c.available === false)) return reject(503)
      if (grant && body.method === 'tools/call' && !grant.consume()) return reject(429)
      for (const c of allowed) c.register(server, controller.signal)
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      })
      await server.connect(transport)
      await transport.handleRequest(req, res, body)
    } catch {
      if (!res.headersSent) reject(500)
      else res.destroy()
    }
  })
  app.setTimeout(20000)
  app.once('close', ui.close)
  return app
}

export function directory(file?: string) {
  return [aparat(), paziresh24(), ...relays(file)]
}
if (import.meta.main) {
  gateway(
    directory(process.env.MCP_SOURCES_FILE),
    (process.env.MCP_TOKENS || '').split(','),
    process.env.MCP_DB || 'hub.sqlite',
    process.env.MCP_PANEL_KEY,
  ).listen(4470, '127.0.0.1')
}
