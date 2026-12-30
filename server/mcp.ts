import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { Tool } from '@modelcontextprotocol/sdk/types.js'
import { Ajv } from 'ajv'
import { hash } from './db.ts'
import { auth, context, type Connector, type Ctx } from './config.ts'
const schema = new Ajv({ strict: false, addUsedSchema: false, logger: false, ownProperties: true })
const digest = (t: Tool) =>
  hash(JSON.stringify([t.name, t.description, t.inputSchema, t.outputSchema, t.annotations]))
const boundedFetch: typeof fetch = async (url, init) =>
  fetch(url, {
    ...init,
    redirect: 'error',
    signal: AbortSignal.any([AbortSignal.timeout(13000), ...(init?.signal ? [init.signal] : [])]),
  })
// The code stays short for logs. The detail lets the model or the person fix the request.
export class ToolError extends Error {
  detail: string
  constructor(code: string, detail: string) {
    super(code)
    this.detail = detail.replace(/\s+/g, ' ').trim().slice(0, 300)
  }
}
export async function connect(link: Connector) {
  const client = new Client({ name: 'timifi', version: '0.1.0' })
  const transport = new StreamableHTTPClientTransport(new URL(link.url), {
    requestInit: { headers: auth(link.key), redirect: 'error' },
    fetch: boundedFetch,
  })
  try {
    await client.connect(transport, { timeout: 8500 })
    let cursor: string | undefined
    const tools: Tool[] = []
    for (let page = 0; page < 24; page++) {
      const batch = await client.listTools({ cursor }, { timeout: 9000 })
      tools.push(...batch.tools)
      cursor = batch.nextCursor
      if (!cursor)
        return {
          client,
          tools,
          close: async () => {
            if (transport.sessionId) await transport.terminateSession().catch(() => {})
            await client.close()
          },
        }
    }
    throw Error('TOO_MANY_TOOLS')
  } catch (e) {
    await client.close().catch(() => {})
    throw e
  }
}
export async function discover(link: Connector) {
  const c = await connect(link)
  try {
    return c.tools.map((t) => ({
      name: t.name,
      description: t.description,
      readHint: t.annotations?.readOnlyHint,
      input: t.inputSchema,
      output: t.outputSchema,
      digest: digest(t),
    }))
  } finally {
    await c.close()
  }
}
export async function catalog(ctx: Ctx) {
  const links = new Map<string, Awaited<ReturnType<typeof connect>>>()
  const entries = new Map<
    string,
    {
      link: string
      t: Tool
      policy: Connector['tools'][string]
      validate: ReturnType<typeof schema.compile>
    }
  >()
  const failures: string[] = []
  await Promise.all(
    ctx.allowed.map(async (name) => {
      const link = ctx.config.servers[name]
      if (!Object.values(link.tools).some((t) => ctx.caps.includes(t.capability))) return
      try {
        const c = await connect(link)
        links.set(name, c)
        for (const t of c.tools) {
          if (!Object.hasOwn(link.tools, t.name)) continue
          const policy = link.tools[t.name]
          if (!ctx.caps.includes(policy.capability)) continue
          if (
            policy.digest !== digest(t) ||
            (policy.mode === 'read' && t.annotations?.readOnlyHint === false)
          ) {
            failures.push(name)
            continue
          }
          const alias =
            name +
            '__' +
            t.name.replace(/[^a-z0-9_-]/gi, '_').slice(0, 22) +
            '_' +
            hash(t.name).slice(0, 7)
          entries.set(alias, { link: name, t, policy, validate: schema.compile(t.inputSchema) })
        }
      } catch {
        failures.push(name)
      }
    }),
  )
  function find(link: string, name: string) {
    return [...entries].find(([, e]) => e.link === link && e.t.name === name)?.[0]
  }
  function check(key: string, args: unknown) {
    const entry = entries.get(key)
    if (!entry) throw new ToolError('INVALID_TOOL', 'This tool does not exist.')
    if (!entry.validate(args))
      throw new ToolError('INVALID_TOOL', schema.errorsText(entry.validate.errors, { dataVar: 'input' }))
    if (JSON.stringify(args).length > 12000) throw new ToolError('INVALID_TOOL', 'Input is too long.')
    return entry
  }
  async function call(key: string, args: Record<string, unknown>, confirmed = false) {
    const e = check(key, args)
    if (confirmed !== (e.policy.mode === 'confirm')) throw Error('DENIED')
    if (context(ctx.name).generation !== ctx.generation) throw Error('DENIED')
    const response = await links
      .get(e.link)!
      .client.callTool({ name: e.t.name, arguments: args }, undefined, { timeout: 12500 })
    const text = ((response.content as any[]) || [])
      .filter((x) => x.type === 'text')
      .map((x) => x.text)
      .join('\n')
    if (response.isError) throw new ToolError('TOOL_ERROR', text)
    let data: any = response.structuredContent
    if (!data) {
      try {
        data = JSON.parse(text)
      } catch {
        data = { text }
      }
    }
    if (data == null) throw new ToolError('OUTPUT', 'The tool returned nothing.')
    if (JSON.stringify(data).length > 48000)
      throw new ToolError('OUTPUT', 'The result is too large. Ask for a narrower range or fewer rows.')
    if (e.t.outputSchema && !schema.compile(e.t.outputSchema)(data)) throw Error('OUTPUT')
    return data
  }
  return {
    entries,
    find,
    check,
    call,
    failures,
    close: () => Promise.allSettled([...links.values()].map((c) => c.close())),
  }
}
export type Catalog = Awaited<ReturnType<typeof catalog>>
