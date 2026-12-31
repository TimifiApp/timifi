import type { Job, Turn, Upload } from './net'

// A message waits here from the moment it is sent until the server has it. The id never
// changes, so sending the same parcel again can never run it twice.
export type Parcel = {
  id: string
  room: string
  scope: string
  input: Turn
  quote?: import('./net').Quote
  label: string
  media: Upload[]
  created: number
  // What the assistant may ask of this phone while it answers.
  phone?: { device: string; tools: string[] }
  // The server answered and does not want this message. Only the person can change that.
  fault?: string
}
export const body = ({ id, room, input, media, phone }: Parcel) => ({
  id,
  room,
  input,
  ...(media.length ? { attachments: media } : {}),
  ...(phone ? { phone } : {}),
})
export const pause = (misses: number) => Math.min(30000, 1500 * 2 ** Math.min(misses, 6))
type Events = { sent: (p: Parcel, job: Job) => void; refused: (p: Parcel, reason: string) => void }
export async function deliver(
  list: () => Parcel[],
  post: (p: Parcel) => Promise<Job>,
  on: Events,
): Promise<'empty' | 'offline' | 'busy' | 'signin' | 'storage'> {
  for (;;) {
    const p = list().find((x) => !x.fault)
    if (!p) return 'empty'
    try {
      on.sent(p, await post(p))
    } catch (e) {
      const { status, message } = e as { status?: number; message: string }
      if (status === 401) return 'signin'
      if (!status) return 'offline'
      if (status === 429 || status >= 500) return 'busy'
      on.refused(p, message)
    }
    // Disk full, failed rename or concurrent delivery. Don't hot-loop on the same parcel.
    if (list().some((item) => item.id === p.id && !item.fault)) return 'storage'
  }
}
// Waiting messages are shown in their conversation like any other, with their own state.
export function withParcels(jobs: Job[], parcels: Parcel[], sending: string): Job[] {
  const known = new Set(jobs.map((j) => j.id))
  const waiting = parcels.filter((p) => !known.has(p.id))
  if (!waiting.length) return jobs
  return [
    ...jobs,
    ...waiting.map((p) => ({
      id: p.id,
      room: p.room,
      input: p.label,
      quote: p.quote,
      files: p.media.map(({ data, ...f }) => ({ ...f, size: Math.floor(data.length * 0.75) })),
      status: p.fault ? 'refused' : p.id === sending ? 'sending' : 'waiting',
      created: p.created,
      until: null,
      version: 1,
      output: null,
      ...(p.fault ? { fault: p.fault } : {}),
    })),
  ]
}
