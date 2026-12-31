import { hasCredential } from './personalLinks.ts'
export type Update = {
  n: number
  kind: 'browser' | 'tool' | 'watch' | 'search'
  label: string
  result?: string
}
export function publicLine(value: unknown, max = 135) {
  if (
    typeof value !== 'string' ||
    hasCredential(value) ||
    /[{}\x60<>]|https?:\/\/|\S+@\S+|\b[a-zA-Z0-9_-]{32,}\b|(?:\d[ -]?){10,}/i.test(value)
  )
    return ''
  const clean = value
    .replace(/[\u0000-\u001f\u007f\u202A-\u202E\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return clean.length <= max ? clean : ''
}
export function previous(output?: string | null): Update[] {
  const existing = JSON.parse(output || 'null')?.progress
  return Array.isArray(existing) ? existing.slice(-24) : []
}
// These lines are public activity receipts. Never use working notes, arguments,
// tool payloads or hidden model reasoning as text to display.
export function activityLog(output: string | null, save: (partial: string) => Promise<void>) {
  const steps = previous(output)
  const active = () => steps.at(-1)
  const snapshot = () => (steps.length ? { progress: steps } : {})
  const write = () => save(JSON.stringify(snapshot()))
  return {
    snapshot,
    async start(kind: Update['kind'], publicText: unknown, fallback: string) {
      const label = publicLine(publicText, 100) || fallback
      steps.push({ n: (active()?.n ?? 0) + 1, kind, label })
      if (steps.length > 24) steps.shift()
      await write()
    },
    async end(result: string) {
      const step = active()
      if (!step || step.result) return
      step.result = result
      await write()
    },
    async finding(kind: Update['kind'], value: unknown) {
      const step = active(),
        text = publicLine(value)
      if (step?.kind !== kind || !step.result || !text || step.result === text) return
      step.result = text
      await write()
    },
  }
}
