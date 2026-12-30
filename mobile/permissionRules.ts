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
    hint: 'دستیار بدون پرسیدن، ورودی را برای این ابزار می‌فرستد و نتیجه را می‌خواند.',
  },
  off: {
    label: 'خاموش',
    icon: 'off',
    hint: 'دستیار این ابزار را نمی‌بیند و نمی‌تواند از آن استفاده کند.',
  },
} as const
export function offeredModes(readOnly: boolean): Mode[] {
  return readOnly ? ['ask', 'auto', 'off'] : ['ask', 'off']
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
  return job.version === 1 ? job.output?.blocks?.find((b) => b.type === 'mcpReview') : undefined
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
