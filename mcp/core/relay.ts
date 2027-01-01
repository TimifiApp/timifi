import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { Ajv } from 'ajv'
import { z } from 'zod'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {
  CallToolRequestSchema,
  CallToolResultSchema,
  ListToolsRequestSchema,
  type Tool,
} from '@modelcontextprotocol/sdk/types.js'
import type { Connector } from '../sdk/index.ts'

// The operator supplies this private manifest. No client can select a target,
// forward headers, override a provider credential or approve a new schema.
const source = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/),
  title: z.string().min(1).max(55),
  url: z.string().regex(/^https:\/\/[a-z0-9.-]+\/[a-zA-Z0-9_/-]+$/),
  header: z.enum(['Authorization', 'Api-Key', 'X-API-Key']),
  secret: z
    .string()
    .min(16)
    .max(4096)
    .regex(/^[!-~]+$/),
  verifiedReads: z.record(z.string(), z.string().regex(/^[0-9a-f]{64}$/)),
})
type Source = z.infer<typeof source>
export function fingerprint(t: Tool) {
  return createHash('sha256')
    .update(
      JSON.stringify([t.name, t.title, t.description, t.inputSchema, t.outputSchema, t.annotations]),
    )
    .digest('hex')
}
export function relays(file?: string) {
  if (!file) return []
  return z
    .array(source)
    .max(30)
    .parse(JSON.parse(readFileSync(file, 'utf8')))
    .map((s) => relay(s))
}

export function relay(s: Source, request = fetch): Connector {
  const blocked = () => {
    throw new Error('Provider unavailable')
  }
  const credentials = [s.secret, encodeURIComponent(s.secret), JSON.stringify(s.secret).slice(1, -1)]
  function safe(data: unknown) {
    const str = JSON.stringify(data)
    return !credentials.some((value) => str.includes(value))
  }
  let cache: { expires: number; tools: Tool[] } | undefined
  let discovery: Promise<Tool[]> | undefined
  async function session<T>(signal: AbortSignal, run: (client: Client, tools: Tool[]) => Promise<T>) {
    const transport = new StreamableHTTPClientTransport(new URL(s.url), {
      fetch: async (url, init = {}) => {
        if (String(url) !== s.url) return blocked()
        const headers = new Headers(init.headers)
        headers.set(s.header, (s.header === 'Authorization' ? 'Bearer ' : '') + s.secret)
        const resp = await request(url, {
          ...init,
          headers,
          redirect: 'error',
          signal: AbortSignal.any([
            signal,
            AbortSignal.timeout(14000),
            ...(init.signal ? [init.signal] : []),
          ]),
        })
        if (!resp.ok) {
          await resp.body?.cancel()
          return blocked()
        }
        if (!resp.body) return resp
        let n = 0
        return new Response(
          resp.body.pipeThrough(
            new TransformStream({
              transform(chunk, ctrl) {
                if ((n += chunk.length) > 1024 * 1024) return blocked()
                ctrl.enqueue(chunk)
              },
            }),
          ),
          { status: resp.status, headers: resp.headers },
        )
      },
      reconnectionOptions: {
        maxRetries: 0,
        initialReconnectionDelay: 1000,
        maxReconnectionDelay: 1000,
        reconnectionDelayGrowFactor: 1,
      },
    })
    const client = new Client({ name: 'timifi-hub', version: '1' })
    try {
      await client.connect(transport, { timeout: 6000, signal })
      let cursor: string | undefined
      const all: Tool[] = []
      const names = new Set<string>()
      for (let page = 0; page < 12; page++) {
        const batch = await client.listTools({ cursor }, { signal, timeout: 6000 })
        for (const raw of batch.tools) {
          if (names.has(raw.name) || names.size >= 150) return blocked()
          names.add(raw.name)
          if (
            !raw.annotations?.readOnlyHint ||
            raw.annotations.destructiveHint ||
            s.verifiedReads[raw.name] !== fingerprint(raw)
          )
            continue
          const { name, title, description, inputSchema, outputSchema, annotations } = raw
          all.push({ name, title, description, inputSchema, outputSchema, annotations })
        }
        cursor = batch.nextCursor
        if (!cursor) break
      }
      if (cursor || !all.length || !safe(all)) return blocked()
      cache = { expires: Date.now() + 300000, tools: all }
      return await run(client, all)
    } finally {
      if (transport.sessionId && !signal.aborted) await transport.terminateSession().catch(() => {})
      await client.close().catch(() => {})
    }
  }
  const available = Object.keys(s.verifiedReads).length > 0
  return {
    id: s.id,
    title: s.title,
    relay: true,
    available,
    tools: Object.keys(s.verifiedReads),
    register(server, signal) {
      server.server.registerCapabilities({ tools: {} })
      server.server.setRequestHandler(ListToolsRequestSchema, async () => {
        if (cache && cache.expires > Date.now()) return { tools: cache.tools }
        discovery ??= session(AbortSignal.timeout(7200), async (_, tools) => tools).finally(() => {
          discovery = undefined
        })
        try {
          return { tools: await discovery }
        } catch {
          return blocked()
        }
      })
      server.server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
        const error = {
          isError: true,
          content: [{ type: 'text' as const, text: 'Tool unavailable or invalid input.' }],
        }
        if (!Object.hasOwn(s.verifiedReads, params.name)) return error
        try {
          return await session(
            AbortSignal.any([signal, AbortSignal.timeout(18000)]),
            async (client, tools) => {
              const tool = tools.find((t) => t.name === params.name)
              const args = params.arguments ?? {}
              if (
                !tool ||
                !new Ajv({ strict: false, logger: false, ownProperties: true }).validate(
                  tool.inputSchema,
                  args,
                )
              )
                return error
              const result = CallToolResultSchema.parse(
                await client.callTool({ name: tool.name, arguments: args }, undefined, {
                  timeout: 13500,
                  signal,
                }),
              )
              if (result.isError || !safe(result)) return error
              return {
                content: result.content.filter((c) => c.type === 'text'),
                structuredContent: result.structuredContent,
              }
            },
          )
        } catch {
          return error
        }
      })
    },
  }
}
