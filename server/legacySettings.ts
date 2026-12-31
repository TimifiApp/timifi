import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Settings written before organizations existed are read as they are and saved in the new form.
const icons: Record<string, string> = { stock: 'box', sales: 'chart', clients: 'people' }
const grants: Record<string, string> = {
  inventory: 'slots',
  order: 'book',
  sales: 'reports',
  clients: 'patients',
}
// Canonical names used before the icon redesign. Keep the original job partition.
export const historyIcon = (icon: string) =>
  Object.keys(icons).find((key) => icons[key] === icon) ?? icon
function rename(o: any, from: string, to: string) {
  if (o && Object.hasOwn(o, from) && !Object.hasOwn(o, to)) {
    o[to] = o[from]
    delete o[from]
  }
}
const list = (o: unknown): any[] => Object.values((o as object) || {})
export function upgrade(raw: any) {
  if (!raw || typeof raw !== 'object' || raw.organizations) return raw
  const s = structuredClone(raw)
  for (const x of [...list(s.accounts), ...list(s.servers)]) rename(x, 'shop', 'organization')
  for (const a of list(s.accounts)) rename(a, 'store', 'name')
  s.organizations = {}
  for (const x of [...list(s.accounts), ...list(s.servers)])
    if (x.organization) s.organizations[x.organization] ??= { name: x.name || x.organization }
  for (const p of list(s.profiles)) {
    const old = p.shortcuts || []
    for (const x of old) x.icon = icons[x.icon] || x.icon
    if (old.some((x: any) => x.sample)) demonstration(s, p)
  }
  return s
}
// The earlier demonstration was part of the release, and so is its replacement.
// Accounts, models and sign-ins of the test server stay as they are.
function demonstration(s: any, profile: any) {
  const now = JSON.parse(readFileSync(join(import.meta.dirname, 'settings.example.json'), 'utf8'))
  const next = now.profiles.clinic
  const before = s.servers?.sample
  if (before) {
    const link = structuredClone(now.servers.sample_clinic)
    const path = new URL(link.url).pathname
    link.url = new URL(path, before.url).href
    link.organization = before.organization
    s.servers.sample_clinic = link
    const { name } = s.organizations[before.organization]
    s.organizations[before.organization] = { ...now.organizations.clinic, name }
    delete s.servers.sample
  }
  const { label, instruction, shortcuts } = next
  Object.assign(profile, {
    label,
    instruction,
    servers: profile.servers.map((n: string) => (n === 'sample' ? 'sample_clinic' : n)),
    shortcuts: [...shortcuts, ...profile.shortcuts.filter((x: any) => !x.sample)].slice(0, 8),
  })
  // Clone shared plans and roles for the sample accounts only.
  for (const account of list(s.accounts)) {
    if (s.profiles[account.profile] !== profile || account.organization !== before?.organization)
      continue
    for (const field of ['role', 'plan']) {
      const group = s[field + 's']
      const caps: string[] = group[account[field]]
      if (!caps) continue
      let n = 1
      while (Object.hasOwn(group, 'example_' + n)) n++
      account[field] = 'example_' + n
      group[account[field]] = [...new Set([...caps, ...caps.map((c) => grants[c]).filter(Boolean)])]
    }
  }
}
