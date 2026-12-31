import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { one } from './db.ts'
import { hasCredential } from './personalLinks.ts'

const category = z.enum(['about', 'preference', 'tool', 'person', 'interest'])
const clean = (s: string) => s.trim().normalize('NFC').replace(/ +/g, ' ')
const key = (s: string) =>
  clean(s)
    .toLowerCase()
    .replace(/[يك]/g, (c) => (c === 'ي' ? 'ی' : 'ک'))
    .replace(/[\s‌.,،!?؟]+/gu, '')
function unsafe(s: string) {
  return (
    hasCredential(s) ||
    /[\p{Cc}\p{Cs}\u061C\u200B\u200E\u200F\u2028-\u202E\u2060-\u206F\uFEFF]|(?:\p{Nd}[\s+()-]*){6,}|[A-Za-z0-9_=-]{28,}|(?:https?:\/\/|www\.)\S*[?#@]|\b(?:pass(?:word|code)|pin|otp|secret|api[ -]?key|bearer|private[ -]?key|token|cookie|cvv|sessionid)\b|رمز|گذرواژه|توکن|کد\s*(?:تایید|تأیید|ورود|ملی|یک.?بار)|شماره\s*(?:کارت|شبا)|کلید\s*(?:خصوصی|دسترسی)/iu.test(
      s,
    )
  )
}
const text = z
  .string()
  .max(200)
  .refine((s) => !unsafe(s) && !!key(s))
  .transform(clean)
const fact = z.strictObject({ category, text })
const entry = fact.extend({ id: z.uuid(), manual: z.boolean(), updated: z.int() })
type Entry = z.infer<typeof entry>
const maximum = 60
const book = z.strictObject({ enabled: z.boolean(), items: z.array(entry).max(maximum) })
type Snapshot = z.infer<typeof book> & { revision: number }
export const memoryChange = z.discriminatedUnion('op', [
  z.strictObject({
    op: z.literal('toggle'),
    enabled: z.boolean(),
    revision: z.int().nonnegative(),
  }),
  z.strictObject({
    op: z.literal('save'),
    item: fact,
    id: z.uuid().optional(),
    revision: z.int().nonnegative(),
  }),
  z.strictObject({ op: z.literal('delete'), id: z.uuid(), revision: z.int().nonnegative() }),
])
export async function memories(account: string): Promise<Snapshot> {
  const row = await one('SELECT revision,body FROM personal_memory WHERE account=?', account)
  return row
    ? { ...book.parse(JSON.parse(row.body)), revision: row.revision }
    : { revision: 0, enabled: true, items: [] }
}
async function write(account: string, old: Snapshot, items: Entry[], enabled = old.enabled) {
  const body = JSON.stringify({ items, enabled })
  const row =
    old.revision === 0
      ? await one(
          'INSERT INTO personal_memory(account,revision,body) VALUES(?,1,?) ON CONFLICT(account) DO NOTHING RETURNING revision',
          account,
          body,
        )
      : await one(
          'UPDATE personal_memory SET revision=revision+1,body=? WHERE account=? AND revision=? RETURNING revision',
          body,
          account,
          old.revision,
        )
  return row ? { revision: row.revision, items, enabled } : null
}
export async function modifyMemory(account: string, p: z.infer<typeof memoryChange>) {
  const old = await memories(account)
  if (old.revision !== p.revision) return null
  if (p.op === 'toggle') return write(account, old, old.items, p.enabled)
  if (p.id && !old.items.some((x) => x.id === p.id)) return null
  const rest = old.items.filter((x) => x.id !== p.id)
  if (p.op === 'delete') return write(account, old, rest)
  if (rest.length >= maximum || rest.some((x) => key(x.text) === key(p.item.text))) return null
  return write(account, old, [
    { ...p.item, id: p.id || randomUUID(), manual: true, updated: Date.now() },
    ...rest,
  ])
}
export function recall(b: Snapshot) {
  return b.enabled
    ? b.items.map(({ id, category, text, manual }) => ({ id, category, text, manual }))
    : undefined
}
// The current user message is the only source of new durable facts. Reject stale
// model writes rather than recreating a removed or corrected memory.
const proposal = fact.extend({
  evidence: z.string().trim().min(3).max(240),
  replaceId: z.union([z.uuid(), z.literal('')]),
})
export async function learn(
  account: string,
  b: Snapshot,
  prompt: string,
  data: unknown,
  sharedOrigin?: string,
) {
  if (
    !b.enabled ||
    !Array.isArray(data) ||
    !data.length ||
    unsafe(prompt.replace(/[\n\r\t]/g, ' '))
  )
    return
  let items = b.items
  for (const item of data.slice(0, 3)) {
    const parsed = proposal.safeParse(item)
    if (!parsed.success) continue
    const { evidence, replaceId, category, text } = parsed.data
    if (!clean(prompt).includes(clean(evidence)) || items.some((x) => key(x.text) === key(text)))
      continue
    if (replaceId && !items.some((x) => x.id === replaceId && !x.manual)) continue
    if (!replaceId && items.length >= maximum) continue
    // Never let a completion invent a site as a durable destination.
    const sharedHost = sharedOrigin && category === 'tool' ? new URL(sharedOrigin).hostname : ''
    const domains = text.match(/(?:[\w-]+\.)+[a-z]{2,}/gi) || []
    if (
      domains.some(
        (d) => d.toLowerCase() !== sharedHost && !prompt.toLowerCase().includes(d.toLowerCase()),
      )
    )
      continue
    items = [
      { id: replaceId || randomUUID(), category, text, manual: false, updated: Date.now() },
      ...items.filter((x) => x.id !== replaceId),
    ]
  }
  if (items !== b.items) await write(account, b, items)
}
