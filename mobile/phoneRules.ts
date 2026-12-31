import type { Job } from './net'

// A step of an answer that only this phone can do.
export type PhoneBlock = {
  type: 'phone'
  device: string
  tool: string
  title: string
  args: Record<string, unknown>
  confirm: boolean
}
export type Outcome = { ok: boolean; result: string }
export const failed = (error: string): Outcome => ({ ok: false, result: JSON.stringify({ error }) })
export function phoneBlock(job: Job): PhoneBlock | undefined {
  if (job.status !== 'review' || job.version !== job.until || job.version <= 1) return
  return job.output?.blocks?.find((b) => b.type === 'phone')
}
type Records = Record<string, Outcome | null>
// A call or an SMS must never happen twice. The step is written down before it starts, so a
// lost connection sends the same result again and a closed app does not start it again.
export function onlyOnce(read: () => Records, write: (r: Records) => boolean) {
  const running = new Map<string, Promise<Outcome>>()
  const note = (key: string, value: Outcome | null) => {
    const { [key]: _, ...rest } = read()
    return write(Object.fromEntries([...Object.entries(rest).slice(-19), [key, value]]))
  }
  return (key: string, execute: () => Promise<Outcome>) => {
    const known = running.get(key)
    if (known) return known
    const work = (async () => {
      const old = read()
      if (Object.hasOwn(old, key))
        return (
          old[key] ??
          failed(
            'The app closed in the middle, so this may have happened. Do not repeat it. Ask the user.',
          )
        )
      if (!note(key, null)) return failed('The phone storage is full, so nothing was done.')
      const outcome = await execute().catch(() => failed('The phone could not do that.'))
      note(key, outcome)
      return outcome
    })().finally(() => running.delete(key))
    running.set(key, work)
    return work
  }
}
// Ends a spoken request when the person stops talking. Loud means above the quietest moment so
// far, because a street is never as quiet as a room.
export function listener() {
  let floor = 1,
    last = 0
  return (level: number, ms: number): 'go on' | 'finished' | 'nothing' => {
    floor = Math.min(floor, level)
    if (level > floor + 0.2) last = ms
    if (last) return ms - last > 1700 ? 'finished' : 'go on'
    return ms > 8000 ? 'nothing' : 'go on'
  }
}
