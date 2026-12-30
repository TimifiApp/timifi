import type { Job, McpTool } from './net'
export type Mode = McpTool['mode']
export const permissions = {
  ask: {
    label: 'هر بار بپرس',
    icon: 'shield',
    hint: 'قبل از هر اجرا، درخواست تأیید را در گفتگو می‌بینی.',
  },
  auto: {
    label: 'اجرای خودکار',
    icon: 'flash',
    hint: 'دستیار بدون پرسیدن از تو این ابزار را اجرا می‌کند.',
  },
  off: {
    label: 'خاموش',
    icon: 'off',
    hint: 'دستیار این ابزار را نمی‌بیند و نمی‌تواند از آن استفاده کند.',
  },
} as const
export const offeredModes: Mode[] = ['ask', 'auto', 'off']
export type Scope = 'readOnly' | 'other' | 'all'
export function planAccess(
  tools: McpTool[],
  scope: Scope,
  mode: Mode,
  includeOff: boolean,
  excluded: ReadonlySet<string>,
) {
  const group = tools.filter((t) => scope === 'all' || (scope === 'readOnly') === t.readOnly)
  const hidden = group.filter((t) => t.mode === 'off').length
  const candidates = group.filter((t) => t.mode !== mode && (t.mode !== 'off' || includeOff))
  const selected = candidates.filter((t) => !excluded.has(t.name))
  const other = selected.filter((t) => !t.readOnly).length
  return {
    candidates,
    hidden,
    selected,
    other,
    reenabled: selected.filter((t) => t.mode === 'off').length,
  }
}
export function countTools(tools: McpTool[]) {
  const counts = { ask: 0, auto: 0, off: 0 }
  for (const tool of tools) counts[tool.mode]++
  return counts
}
export function filterTools(tools: McpTool[], query: string, mode: Mode | 'all') {
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[_\s\-.\u200C]+/g, '')
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
  const q = normalize(query)
  return tools.filter(
    (t) =>
      (mode === 'all' || t.mode === mode) && (!q || normalize(t.name + ' ' + t.description).includes(q)),
  )
}
export function reviewBlock(job: Job) {
  const block = job.output?.blocks?.find((b) => b.type === 'mcpReview')
  if (!block) return
  // Browser decisions are scoped to the exact action, not the card schema.
  if (block.browser)
    return job.status === 'review' && job.version === job.until && job.version > 1 ? block : undefined
  return job.version === 1 ? block : undefined
}
export function outstanding(jobs: Job[], now: number) {
  return jobs
    .filter((j) => j.status === 'review' && (j.until || 0) > now && reviewBlock(j))
    .sort((a, b) => a.created - b.created)
}
export function settingsLayout(width: number, height: number) {
  const desktop = width >= 850 && height >= 530
  return { desktop, pad: desktop ? 30 : width < 360 ? 14 : 19 }
}
