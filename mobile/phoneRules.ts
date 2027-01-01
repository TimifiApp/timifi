import type { Job } from './net'

// A step of an answer that only this phone can do.
export type PhoneBlock = {
  type: 'phone'
  device: string
  tool: string
  title: string
  args: Record<string, unknown>
  readOnly?: boolean
  confirm: boolean
  // Asked for on another device than the phone.
  remote?: true
  phone?: string
}
// Remote access is a separate opt-in for each account. Unscoped legacy flags
// cannot establish consent. A late link response must not undo a logout.
export function phoneConsent() {
  let epoch = 0
  return {
    start: () => epoch,
    revoke: () => ++epoch,
    current: (attempt: number) => attempt === epoch,
    allowed: (saved: string | undefined, scope: string) => !!scope && saved === scope,
  }
}
// A reminder is never a grant. Store only opaque account scopes, not link credentials.
export function reminderScopes(previous: string[], scope: string | undefined, enabled: boolean) {
  if (!scope) return previous
  const rest = previous.filter((value) => value !== scope)
  return enabled ? [scope, ...rest].slice(0, 20) : rest
}
export type Outcome = { ok: boolean; result: string }
export const failed = (error: string): Outcome => ({ ok: false, result: JSON.stringify({ error }) })
export function phoneBlock(job: Job, now = Date.now()): PhoneBlock | undefined {
  if (
    job.status !== 'review' ||
    job.version !== job.until ||
    job.version <= now ||
    job.version <= 1
  )
    return
  return job.output?.blocks?.find((b) => b.type === 'phone')
}
// The answer goes on when the phone has reported, so the other device keeps looking. A little
// longer than the deadline, to see how the request ended.
export const elsewhere = (job: Job, now = Date.now()) => !!phoneBlock(job, now - 15000)?.remote
// The private address of a notification about one step on this phone.
export function farStep(url: string) {
  const m = url.match(
    /^timifi-assist:\/\/phone\/([a-f0-9-]{36})\/([a-f0-9-]{36})\/(\d{1,16})\?(?:.*&)?at=\d+(?:&go=([a-f0-9-]{36}))?$/,
  )
  return m ? { room: m[1], step: m[2] + ':' + m[3], go: m[4] || '' } : undefined
}
// Only known read-only capabilities may finish off-screen on the sending device.
export function passiveRead(block: PhoneBlock) {
  return (
    block.readOnly === true &&
    block.confirm === false &&
    ['contacts', 'calls', 'agenda', 'apps', 'status'].includes(block.tool)
  )
}
type Records = Record<string, Outcome | null>
// A call or an SMS must never happen twice. The step is written down before it starts, so a
// lost connection sends the same result again and a closed app does not start it again.
export function onlyOnce(read: () => Records, write: (r: Records) => boolean, now = Date.now) {
  const running = new Map<string, Promise<Outcome>>()
  const note = (key: string, value: Outcome | null) => {
    const { [key]: _, ...rest } = read()
    // The version is a server deadline. Do not evict a live step because a
    // different conversation used the phone. Expired steps cannot be executed.
    const live = Object.entries(rest).filter(([id]) => {
      const deadline = Number(id.slice(id.lastIndexOf(':') + 1))
      return !Number.isFinite(deadline) || deadline > now()
    })
    return write(Object.fromEntries([...live, [key, value]]))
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
// Meter readings are peak dB, not the normalized values used for the waveform.
// Let a quiet interval after an immediate start establish the baseline retrospectively.
export const recordingLimit = 45_000
export function listener() {
  let floor = Infinity
  let recent: { db: number; ms: number }[] = []
  let last = -1
  return (db: number | undefined, ms: number): 'go on' | 'finished' | 'review' => {
    if (ms >= recordingLimit) return last < 0 ? 'review' : 'finished'
    if (db === undefined || !Number.isFinite(db)) return 'go on'
    // Android sometimes reports -160 when its meter is unavailable. It is not
    // evidence that the file is empty. Never delete a clip based on metering.
    const level = Math.max(-80, Math.min(0, db))
    if (level > -80) floor = Math.min(floor, level)
    else if (Number.isFinite(floor) && recent.some((sample) => sample.db === -80)) floor = -80
    recent = recent.filter((sample) => ms - sample.ms < 550)
    recent.push({ db: level, ms })
    const threshold = Math.max(-60, floor + 7)
    const voiced = recent.filter((sample) => sample.db >= threshold)
    if (voiced.length >= 2) last = voiced[voiced.length - 1].ms
    if (last >= 0 && ms - last >= 3200) return 'finished'
    if (last < 0 && ms >= 16000 && floor < -67 && level < -67) return 'review'
    return 'go on'
  }
}

export function exitGesture() {
  let first: number | undefined
  return {
    reset() {
      first = undefined
    },
    press(now: number) {
      const exit = first !== undefined && now >= first && now - first <= 2000
      first = exit ? undefined : now
      return exit
    },
  }
}

export type AssistMode = 'live' | 'voice' | 'manual'

// Preserve prior device preferences, including a deliberate opt-out from auto capture.
export function assistMode(saved: { handsFree?: boolean; realtime?: boolean }): AssistMode {
  if (saved.handsFree === false) return 'manual'
  return saved.realtime === false ? 'voice' : 'live'
}

export function startMode(
  mode: AssistMode,
  selected: boolean,
  supported: boolean,
  voice: boolean,
  realtime: boolean,
): AssistMode {
  if (!selected || (mode === 'live' && (!supported || !realtime)) || (mode === 'voice' && !voice))
    return 'manual'
  return mode
}

// Android can pause the activity to show a system permission dialog.
// Only a prompt we opened can keep the socket alive across that pause.
export function permissionWindow() {
  let count = 0
  return {
    pending: () => count > 0,
    async request<T>(open: () => Promise<T>) {
      count++
      try {
        return await open()
      } finally {
        count--
      }
    },
  }
}
export const phonePrompt = permissionWindow()
