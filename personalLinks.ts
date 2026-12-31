import { randomUUID, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { one } from './db.ts'
import { isPersonal } from './personal.ts'
import type { Ctx } from './config.ts'
import { endpoint } from './mcpNetwork.ts'
import { runSession } from './mcpRunner.ts'
import type { Access, RemoteTool } from './mcpSession.ts'

export type Mode = 'ask' | 'off' | 'auto'
type Link = {
  id: string
  name: string
  url: string
  auth: Access
  box: string
  enabled: boolean
  checked: number
  tools: (RemoteTool & { mode: Mode })[]
}
export type Registry = { revision: number; links: Link[] }
const revision = z.int().min(0).max(2147483646)
const id = z.uuid()
const accessMode = z.enum(['ask', 'auto', 'off'])
export const scope = z.enum(['readOnly', 'other', 'all'])
export const batchOptions = z.strictObject({ mode: accessMode, scope })
export function inScope(t: Pick<RemoteTool, 'readOnly'>, group: z.infer<typeof scope>) {
  return group === 'all' || (group === 'readOnly' ? t.readOnly === true : t.readOnly !== true)
}
const name = z
  .string()
  .trim()
  .min(1)
  .max(55)
  .regex(/^[\p{L}\p{N}_. \u200c-]+$/u)
export const editRequest = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('save'),
    revision,
    id: id.optional(),
    name,
    url: z.string().trim().max(600),
    auth: z.enum(['none', 'bearer', 'apiKey']),
    secret: z
      .string()
      .trim()
      .regex(/^[!-~]{1,4096}$/)
      .optional(),
  }),
  z.strictObject({ action: z.enum(['disable', 'enable', 'remove', 'refresh']), revision, id }),
  z.strictObject({
    action: z.literal('mode'),
    revision,
    id,
    tool: z.string().max(128),
    mode: accessMode,
  }),
  z.strictObject({
    action: z.literal('bulk'),
    revision,
    id,
    scope,
    tools: z
      .array(z.string().regex(/^[a-zA-Z0-9_.:-]{1,128}$/))
      .min(1)
      .max(150)
      .refine((names) => new Set(names).size === names.length),
    mode: accessMode,
    includeOff: z.boolean().default(false),
  }),
])
export const errors: Record<string, string> = {
  MCP_CONFLICT: 'اتصال‌ها تغییر کرده‌اند. دوباره انتخاب کن.',
  MCP_ADDRESS: 'نشانی عمومی HTTPS با درگاه استاندارد، بدون پارامتر و اطلاعات ورود لازم است.',
  MCP_REDIRECT: 'آدرس نهایی سرویس را بدون تغییر مسیر وارد کن.',
  MCP_AUTH: 'دسترسی تأیید نشد. روش ورود یا کلید را بررسی کن.',
  MCP_KEY: 'کلید نگهداری اتصال‌ها روی سرور آماده نیست.',
  MCP_LIMIT: 'تعداد اتصال‌ها یا اندازهٔ فهرست ابزارها بیش از حد مجاز است.',
  MCP_SCHEMA: 'تعریف ابزارهای این سرویس پشتیبانی نمی‌شود.',
  MCP_SCOPE: 'ابزارها با گروه انتخاب‌شده همخوانی ندارند. انتخابت را دوباره بررسی کن.',
  MCP_BUSY: 'چند اتصال در حال بررسی است. کمی بعد دوباره تلاش کن.',
  MCP_DUPLICATE: 'این نام یا آدرس قبلاً ثبت شده.',
  MCP_CHANGED: 'ابزار تغییر کرده. فهرست ابزارهای این اتصال را به‌روز کن.',
  MCP_ARGS: 'ورودی ابزار با تعریف آن همخوان نیست.',
  MCP_EXECUTION: 'ابزار خطا داد. قبل از تکرار، نتیجه را در سرویس مقصد بررسی کن.',
  MCP_TIMEOUT: 'مهلت پاسخ ابزار تمام شد. هنوز نتیجهٔ قطعی نرسیده است.',
  MCP_CONNECTION: 'اتصال برقرار نشد. نشانی، کلید و پشتیبانی از Streamable HTTP را بررسی کن.',
  MCP_OFF: 'این ابزار یا اتصال غیرفعال است.',
  MCP_HIDDEN: 'برای فعال کردن ابزارهای خاموش، آن‌ها را صریحاً در انتخاب گروهی وارد کن.',
}
export function problem(e: unknown) {
  const value = e instanceof Error ? e.message : ''
  return Object.hasOwn(errors, value) ? errors[value] : errors.MCP_CONNECTION
}
function key() {
  try {
    const data = readFileSync(process.env.TIMIFI_MCP_KEY_FILE || '/etc/timifi/personal/mcp.key')
    if (data.length === 32) return data
  } catch {}
  throw Error('MCP_KEY')
}
function aad(account: string, l: Pick<Link, 'id' | 'url' | 'auth'>) {
  return Buffer.from(JSON.stringify([account, l.id, l.url, l.auth]))
}
function seal(account: string, l: Link, value: string) {
  if (l.auth === 'none') return ''
  if (!value) throw Error('MCP_AUTH')
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  cipher.setAAD(aad(account, l))
  const content = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), content]).toString('base64')
}
function open(account: string, l: Link) {
  if (l.auth === 'none') return ''
  try {
    const data = Buffer.from(l.box, 'base64')
    const cipher = createDecipheriv('aes-256-gcm', key(), data.subarray(0, 12))
    cipher.setAAD(aad(account, l))
    cipher.setAuthTag(data.subarray(12, 28))
    return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString()
  } catch {
    throw Error('MCP_KEY')
  }
}
export async function registry(ctx: Ctx): Promise<Registry> {
  if (!isPersonal(ctx)) throw Error('DENIED')
  const row = await one('SELECT revision,body FROM personal_mcp WHERE account=?', ctx.name)
  return row ? { revision: row.revision, links: JSON.parse(row.body) } : { revision: 0, links: [] }
}
export function visible(state: Registry) {
  return {
    revision: state.revision,
    links: state.links.map(({ id, name, url, auth, enabled, checked, tools }) => ({
      id,
      name,
      url,
      auth,
      enabled,
      checked,
      tools: tools.map(({ name, description, readOnly, mode }) => ({
        name,
        description,
        readOnly,
        mode,
      })),
    })),
  }
}
export async function editLink(ctx: Ctx, raw: unknown, session = runSession) {
  const body = editRequest.parse(raw)
  const { links, revision } = await registry(ctx)
  if (body.revision !== revision) throw Error('MCP_CONFLICT')
  let link = links.find((l) => l.id === body.id)
  if (body.id && !link) throw Error('MCP_CONFLICT')
  if (body.action === 'save') {
    let url: string
    try {
      url = endpoint(body.url).href
    } catch {
      throw Error('MCP_ADDRESS')
    }
    if (
      links.some(
        (l) => l.id !== body.id && (l.name.toLowerCase() === body.name.toLowerCase() || l.url === url),
      )
    )
      throw Error('MCP_DUPLICATE')
    if (!link) {
      if (links.length >= 10) throw Error('MCP_LIMIT')
      link = {
        name: body.name,
        url,
        id: randomUUID(),
        auth: body.auth,
        enabled: true,
        tools: [],
        box: '',
        checked: 0,
      }
      links.push(link)
    }
    const same = link.url === url && link.auth === body.auth && !body.secret
    if (!same) {
      link.tools = []
      link.box = ''
    }
    Object.assign(link, { name: body.name, url, auth: body.auth })
    if (!same || !link.box) link.box = seal(ctx.name, link, body.secret || '')
  }
  if (!link) throw Error('MCP_CONFLICT')
  if (body.action === 'remove') links.splice(links.indexOf(link), 1)
  else if (body.action === 'disable') link.enabled = false
  else if (body.action === 'mode' || body.action === 'bulk') {
    // Validate the complete selection against this service and revision before the single write.
    const names = body.action === 'mode' ? [body.tool] : body.tools
    const index = new Map(link.tools.map((t) => [t.name, t]))
    const selected = names.map((name) => {
      const tool = index.get(name)
      if (!tool) throw Error('MCP_CONFLICT')
      if (body.action === 'bulk' && !inScope(tool, body.scope)) throw Error('MCP_SCOPE')
      if (body.action === 'bulk' && body.mode !== 'off' && tool.mode === 'off' && !body.includeOff)
        throw Error('MCP_HIDDEN')
      return tool
    })
    if (selected.every((t) => t.mode === body.mode)) return visible({ links, revision })
    for (const tool of selected) tool.mode = body.mode
  } else {
    const secret = open(ctx.name, link)
    const { tools } = await session({ url: link.url, auth: link.auth, secret })
    const old = new Map(link.tools.map((t) => [t.name, t]))
    link.tools = tools.map((t) => {
      const last = old.get(t.name)
      const mode =
        last?.mode === 'off' ? 'off' : last?.mode === 'auto' && last.digest === t.digest ? 'auto' : 'ask'
      return { ...t, mode }
    })
    link.checked = Date.now()
    if (body.action === 'enable') link.enabled = true
  }
  const data = JSON.stringify(links)
  if (links.reduce((n, l) => n + l.tools.length, 0) > 300 || data.length > 1600000)
    throw Error('MCP_LIMIT')
  const saved =
    revision === 0
      ? await one(
          'INSERT INTO personal_mcp(account,revision,body) VALUES(?,1,?) ON CONFLICT(account) DO NOTHING RETURNING revision',
          ctx.name,
          data,
        )
      : await one(
          'UPDATE personal_mcp SET revision=revision+1,body=? WHERE account=? AND revision=? RETURNING revision',
          data,
          ctx.name,
          revision,
        )
  if (!saved) throw Error('MCP_CONFLICT')
  return visible({ links, revision: saved.revision })
}

export type Call = {
  recurring?: boolean
  revision: number
  id: string
  tool: string
  digest: string
  args: Record<string, unknown>
}
export async function invoke(
  ctx: Ctx,
  call: Call,
  approved: boolean,
  signal: AbortSignal,
  session = runSession,
) {
  signal.throwIfAborted()
  const state = await registry(ctx)
  if (state.revision !== call.revision) throw Error('MCP_CONFLICT')
  const link = state.links.find((l) => l.id === call.id)
  const tool = link?.tools.find((t) => t.name === call.tool)
  if (!link?.enabled || !tool || tool.mode === 'off' || tool.digest !== call.digest)
    throw Error('MCP_OFF')
  if (tool.mode !== (approved ? 'ask' : 'auto')) throw Error('DENIED')
  const result = await session(
    {
      url: link.url,
      auth: link.auth,
      secret: open(ctx.name, link),
      invoke: {
        name: tool.name,
        digest: tool.digest,
        args: call.args,
        ...(call.recurring ? { recurring: true } : {}),
      },
    },
    signal,
  )
  if (result.result === undefined) throw Error('MCP_EXECUTION')
  return { service: link.name, tool: tool.name, result: result.result }
}

// Refuse common config/credential pastes before they can be queued as a chat message.
export function hasCredential(text: string) {
  return /\bBearer\s+(?!token\b)[!-~]{5,}|(?:authorization|x-api-key|access[_-]?token|api[_-]?key|client[_-]?secret|password|token)["']?\s*[:=]\s*["']?[!-~]{5,}|(?:sk-|nsin_|ghp_|github_pat_)[\w-]{12,}|https:\/\/[^\s/]+@|https:\/\/\S+\?[^\s#]*(?:token|auth|key|secret)=/i.test(
    text,
  )
}
