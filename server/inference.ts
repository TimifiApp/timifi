import { AsyncLocalStorage } from 'node:async_hooks'
import { z } from 'zod'
import type { Ctx } from './config.ts'
import { one } from './db.ts'
import { availableModels, models, settingsFor } from './preferences.ts'

const choice = z.strictObject({
  modelChoice: z.enum(models),
  effort: z.enum(['low', 'medium', 'high']),
})
export const roomEdit = z.strictObject({
  revision: z.int().min(0).max(2147483646),
  choice: choice.nullable(),
})
const snapshot = choice.extend({
  source: z.enum(['account', 'room']),
  revision: z.int().nonnegative(),
})
type Snapshot = z.infer<typeof snapshot>

// The worker can interleave chats and watches. Only the current invocation inherits its choice.
export const invocation = new AsyncLocalStorage<{
  account: string
  room: string
  request: string
  settings?: Snapshot
}>()

export async function roomChoice(ctx: Ctx, room: string) {
  if (!availableModels(ctx).length) throw Error('DENIED')
  const current = await one(
    'SELECT revision,body FROM personal_room_models WHERE account=? AND generation=? AND room=? ORDER BY revision DESC LIMIT 1',
    ctx.name,
    ctx.generation,
    room,
  )
  const pref = await settingsFor(ctx.name)
  const base = { modelChoice: pref.values.modelChoice, effort: pref.values.effort }
  const selected = current?.body ? choice.parse(JSON.parse(current.body)) : null
  const revision = Number(current?.revision || 0)
  return {
    revision,
    choice: selected,
    base,
    effective: snapshot.parse(
      selected
        ? { ...selected, source: 'room', revision }
        : { ...base, source: 'account', revision: pref.revision },
    ),
  }
}
export async function changeRoom(ctx: Ctx, room: string, input: z.infer<typeof roomEdit>) {
  const allowed: readonly string[] = availableModels(ctx)
  if (!allowed.length || (input.choice && !allowed.includes(input.choice.modelChoice)))
    throw Error('DENIED')
  const before = await roomChoice(ctx, room)
  if (before.revision !== input.revision) return null
  if (JSON.stringify(before.choice) === JSON.stringify(input.choice)) return before
  // Append rather than overwrite so a later change cannot rewrite the history.
  const saved = await one(
    'INSERT INTO personal_room_models(account,generation,room,revision,body,created) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING revision',
    ctx.name,
    ctx.generation,
    room,
    input.revision + 1,
    input.choice ? JSON.stringify(input.choice) : null,
    Date.now(),
  )
  return saved ? roomChoice(ctx, room) : null
}
export async function withinRequest<T>(
  ctx: Ctx,
  job: { id: string; room: string; inference?: string },
  fn: () => Promise<T>,
) {
  const settings = availableModels(ctx).length
    ? job.inference
      ? snapshot.parse(JSON.parse(job.inference))
      : (await roomChoice(ctx, job.room)).effective
    : undefined
  return invocation.run({ account: ctx.name, room: job.room, request: job.id, settings }, fn)
}
