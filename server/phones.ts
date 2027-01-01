import { randomBytes, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import webpush from 'web-push'
import { hash, one, rows } from './db.ts'
import type { Ctx } from './config.ts'
import { isPersonal } from './personal.ts'
import { phoneTools, type PhoneOffer } from './phone.ts'
import { config, subscription } from './push.ts'

// A phone that its owner linked to the account. A message from the web or another device can
// ask for something on it. The phone gets an encrypted notification, and its owner taps it.
export type LinkedPhone = PhoneOffer & { remote: true; name: string; binding: string }
const link = z.strictObject({
  device: z.uuid(),
  name: z
    .string()
    .trim()
    .max(60)
    .regex(/^[^\u0000-\u001f\u202a-\u202e\u2066-\u2069]*$/)
    .default(''),
  tools: z.array(z.string().max(30)).max(60).default([]),
  sub: subscription.nullable(),
})
// These answer a question and change nothing, so the phone does them without a tap.
const quiet = ['contacts', 'apps', 'status']
export const answersAlone = (offer: PhoneOffer | LinkedPhone, tool: string) =>
  'remote' in offer && quiet.includes(tool)

export async function linkPhone(ctx: Ctx, session: string, body: unknown) {
  if (!isPersonal(ctx)) throw Error('DENIED')
  const { device, name, tools, sub } = link.parse(body)
  if (!sub) {
    await rows(
      'DELETE FROM personal_phones WHERE device=? AND account=? AND session=?',
      device,
      ctx.name,
      session,
    )
    return { linked: false }
  }
  if (!config()) throw Error('NO_PUSH')
  // Refreshing push credentials preserves pending work. Re-linking after revocation never does.
  const linked = await one(
    `INSERT INTO personal_phones(device,binding,account,generation,session,name,tools,subscription,seen)
     VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(device) DO UPDATE SET
       name=excluded.name,tools=excluded.tools,subscription=excluded.subscription,seen=excluded.seen
     WHERE personal_phones.session=excluded.session AND personal_phones.account=excluded.account
       AND personal_phones.generation=excluded.generation RETURNING device`,
    device,
    newTicket(),
    ctx.name,
    ctx.generation,
    session,
    name,
    JSON.stringify(tools.filter((t) => Object.hasOwn(phoneTools, t))),
    JSON.stringify(sub),
    Date.now(),
  )
  if (!linked) return null
  return { linked: true }
}
// A phone that signed out, or whose session was revoked, is no longer part of the account.
export async function linkedPhones(ctx: Ctx): Promise<LinkedPhone[]> {
  if (!isPersonal(ctx) || !config()) return []
  const list = await rows(
    'SELECT p.device,p.name,p.tools,p.binding FROM personal_phones p JOIN sessions s ON s.digest=p.session AND s.account=p.account WHERE p.account=? AND p.generation=? AND s.expires>? ORDER BY p.device LIMIT 4',
    ctx.name,
    ctx.generation,
    Date.now(),
  )
  return list.map((p) => ({
    device: p.device,
    binding: p.binding,
    name: p.name,
    tools: JSON.parse(p.tools),
    remote: true,
  }))
}
export const newTicket = () => randomBytes(24).toString('base64url')
export const holdsTicket = (given: string, kept: unknown) =>
  typeof kept === 'string' && timingSafeEqual(Buffer.from(hash(given)), Buffer.from(hash(kept)))

// Short text for the notification. The full request is shown in the app before a contact is
// reached, and the notification itself names the person from the contacts of the phone.
function summary(tool: string, a: Record<string, any>): { text: string; long?: true } {
  const two = (n: number) => String(n).padStart(2, '0')
  const parts: Record<string, () => unknown[]> = {
    sms: () => [a.text],
    email: () => [a.subject || a.body],
    alarm: () => [two(a.hour) + ':' + two(a.minute), a.label],
    timer: () => [
      a.seconds >= 60 ? Math.floor(a.seconds / 60) + ':' + two(a.seconds % 60) : a.seconds + '″',
      a.label,
    ],
    event: () => [a.title, String(a.start).replace('T', ' ')],
    map: () => [a.query],
    media: () => [a.command],
    volume: () => [a.level + '%'],
    settings: () => [a.page],
  }
  const text = (parts[tool]?.() || []).filter(Boolean).join(' · ')
  return text.length > 400 ? { text: text.slice(0, 399) + '…', long: true } : { text }
}
type Block = {
  device: string
  tool: string
  title: string
  args: Record<string, any>
  confirm: boolean
}
type Send = (sub: z.output<typeof subscription>, body: string, ttl: number) => Promise<void>
const deliver: Send = async (sub, body, ttl) => {
  await webpush.sendNotification(sub, body, {
    TTL: ttl,
    // Wakes a phone that is asleep. It is used only for a request its owner just made.
    urgency: 'high',
    timeout: 8000,
    vapidDetails: config()!,
  })
}
// True when Google accepted the message. That does not prove the phone has it yet.
async function reach(
  device: string,
  account: string,
  binding: string,
  body: object,
  ttl: number,
  send: Send,
) {
  const phone = await one(
    'SELECT p.subscription FROM personal_phones p JOIN sessions s ON s.digest=p.session AND s.account=p.account WHERE p.device=? AND p.account=? AND p.binding=? AND s.expires>?',
    device,
    account,
    binding,
    Date.now(),
  )
  if (!phone) return false
  try {
    await send(subscription.parse(JSON.parse(phone.subscription)), JSON.stringify(body), ttl)
    return true
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode
    if (code === 404 || code === 410)
      await rows(
        'DELETE FROM personal_phones WHERE device=? AND binding=? AND subscription=?',
        device,
        binding,
        phone.subscription,
      )
    console.warn('Phone notification', code || 'failed')
    return false
  }
}
export function askPhone(
  job: { id: string; room: string; account: string; binding: string },
  until: number,
  block: Block,
  ticket: string,
  send: Send = deliver,
) {
  const left = Math.max(1, Math.floor((until - Date.now()) / 1000))
  const { to, app } = block.args
  return reach(
    block.device,
    job.account,
    job.binding,
    {
      job: job.id,
      room: job.room,
      version: until,
      left,
      device: block.device,
      tool: block.tool,
      title: block.title,
      ticket,
      ...summary(block.tool, block.args),
      ...(typeof to === 'string' ? { to } : {}),
      ...(typeof app === 'string' ? { app } : {}),
      // The phone answers this by itself, so it needs the whole question.
      ...(block.confirm ? {} : { args: block.args }),
    },
    left,
    send,
  )
}
// Cancelled somewhere else, so the notification on the phone goes away.
export const withdraw = (
  job: string,
  account: string,
  device: string,
  binding: string,
  send: Send = deliver,
) => reach(device, account, binding, { job, cancel: true }, 300, send)
