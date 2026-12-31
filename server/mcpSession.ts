import { createHash } from 'node:crypto'
import { isMainThread, parentPort, workerData } from 'node:worker_threads'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { Tool } from '@modelcontextprotocol/sdk/types.js'
import { Ajv } from 'ajv'
import { endpoint, lockedFetch, toolTimeout } from './mcpNetwork.ts'

export type Access = 'none' | 'bearer' | 'apiKey'
export type RemoteTool = {
  name: string
  description: string
  readOnly: boolean
  noRepeat?: boolean
  digest: string
  input: Tool['inputSchema']
}
export type Operation = {
  url: string
  auth: Access
  secret: string
  invoke?: { recurring?: boolean; name: string; digest: string; args: Record<string, unknown> }
}
export type SessionResult = { tools: RemoteTool[]; result?: string }
// The reason is a fixed code. The detail explains a rejected call to the model,
// is redacted, and is treated as untrusted data like any other tool output.
export class Rejected extends Error {
  detail: string
  constructor(code: 'MCP_ARGS' | 'MCP_EXECUTION', detail: string) {
    super(code)
    this.detail = detail.replace(/\s+/g, ' ').trim().slice(0, 400)
  }
}
const fail = (name: string): never => {
  throw Error(name)
}
const check = (raw: Tool) => {
  if (!/^[a-zA-Z0-9_.:-]{1,128}$/.test(raw.name)) fail('MCP_SCHEMA')
  const schema = raw.inputSchema
  if (JSON.stringify(schema).length > 32000) fail('MCP_LIMIT')
  const digest = createHash('sha256')
    .update(
      JSON.stringify([raw.name, raw.title, raw.description, schema, raw.outputSchema, raw.annotations]),
    )
    .digest('hex')
  const meta = raw.annotations
  return {
    name: raw.name,
    description: (raw.description || raw.title || '').slice(0, 850),
    input: schema,
    digest,
    noRepeat: meta?.destructiveHint === true || meta?.readOnlyHint === false,
    readOnly: meta?.readOnlyHint === true && meta.destructiveHint !== true,
  }
}
// Never include a credential echoed by a server in tool metadata, persisted results or model input.
function redact(value: string, secret: string) {
  if (!secret) return value
  for (const part of new Set([
    secret,
    encodeURIComponent(secret),
    JSON.stringify(secret).slice(1, -1),
  ])) {
    value = value.replaceAll(part, '[redacted]')
  }
  return value
}
export async function exchange(op: Operation, fetcher: typeof fetch): Promise<SessionResult> {
  const url = endpoint(op.url)
  const headers = new Headers()
  if (op.auth === 'bearer') headers.set('Authorization', 'Bearer ' + op.secret)
  if (op.auth === 'apiKey') headers.set('X-API-Key', op.secret)
  const transport = new StreamableHTTPClientTransport(url, {
    fetch: fetcher,
    requestInit: { headers, redirect: 'error' },
    reconnectionOptions: {
      maxRetries: 0,
      initialReconnectionDelay: 1000,
      maxReconnectionDelay: 1000,
      reconnectionDelayGrowFactor: 1,
    },
  })
  const client = new Client({ name: 'timifi-personal', version: '1.0.0' })
  const tools: RemoteTool[] = []
  let cursor: string | undefined
  try {
    await client.connect(transport, { timeout: 8500 })
    for (let page = 0; page < 12; page++) {
      const batch = await client.listTools({ cursor }, { timeout: 8000 })
      for (const tool of batch.tools) {
        if (tools.some((t) => t.name === tool.name)) fail('MCP_SCHEMA')
        const meta = check(tool)
        if (op.secret && JSON.stringify(meta) !== redact(JSON.stringify(meta), op.secret))
          fail('MCP_SCHEMA')
        tools.push(meta)
        if (tools.length > 150) fail('MCP_LIMIT')
      }
      cursor = batch.nextCursor
      if (!cursor) break
    }
    if (cursor || JSON.stringify(tools).length > 500000) fail('MCP_LIMIT')
    const call = op.invoke
    if (!call) return { tools }
    const tool = tools.find((t) => t.name === call.name)
    if (!tool || tool.digest !== call.digest) throw Error('MCP_CHANGED')
    if (call.recurring && tool.noRepeat) throw Error('MCP_OFF')
    const ajv = new Ajv({ strict: false, addUsedSchema: false, logger: false, ownProperties: true })
    const validate = ajv.compile(tool.input)
    if ('$async' in validate || !validate(call.args))
      throw new Rejected('MCP_ARGS', ajv.errorsText(validate.errors, { dataVar: 'input' }))
    const response = await client.callTool({ name: tool.name, arguments: call.args }, undefined, {
      timeout: toolTimeout,
    })
    const text = ((response.content || []) as { type: string; text?: string }[])
      .filter((c) => c.type === 'text')
      .map((c) => c.text)
      .join('\n')
    if (response.isError) throw new Rejected('MCP_EXECUTION', redact(text, op.secret))
    const data = response.structuredContent ?? text
    const result = redact(typeof data === 'string' ? data : JSON.stringify(data), op.secret)
    return {
      tools: [],
      result:
        result.length > 12000
          ? result.slice(0, 12000) + '\n[truncated]'
          : result || '[no textual output]',
    }
  } finally {
    if (transport.sessionId) await transport.terminateSession().catch(() => {})
    await client.close().catch(() => {})
  }
}
if (!isMainThread && parentPort && workerData?.type === 'personal-mcp') {
  const op: Operation = workerData.op
  try {
    const value = await exchange(op, await lockedFetch(endpoint(op.url)))
    parentPort.postMessage({ value })
  } catch (err) {
    const e = err as { message?: string; code?: number }
    const reason =
      e.code === -32001 || (err instanceof Error && err.name === 'TimeoutError')
        ? 'MCP_TIMEOUT'
        : [401, 403].includes(e.code || 0)
          ? 'MCP_AUTH'
          : /^MCP_(LIMIT|ADDRESS|REDIRECT|EXECUTION|ARGS|CHANGED|SCHEMA|OFF)$/.test(e.message || '')
            ? e.message
            : 'MCP_CONNECTION'
    parentPort.postMessage({ reason, detail: err instanceof Rejected ? err.detail : undefined })
  }
}
