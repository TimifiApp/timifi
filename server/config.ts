import { readFileSync, existsSync, writeFileSync, renameSync } from 'node:fs'
import { z } from 'zod'
import { home, hash } from './db.ts'

const id = z.string().regex(/^[a-z][a-z0-9_]{0,29}$/)
const key = z
  .string()
  .regex(/^TIMIFI_KEY_[A-Z0-9_]+$/)
  .optional()
const url = z.url().refine((x) => {
  const u = new URL(x)
  return (
    !u.username &&
    !u.password &&
    !u.search &&
    !u.hash &&
    (u.protocol === 'https:' ||
      (u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)))
  )
}, 'Use HTTPS or loopback HTTP')
const model = z
  .object({
    baseUrl: z.union([z.literal('local:nava'), z.literal('local:codex'), url]),
    key,
    model: z.string().min(1),
  })
  .refine(
    (m) => m.baseUrl !== 'local:codex' || (m.model === 'chatgpt' && !m.key),
    'Invalid personal model',
  )
  .refine(
    (m) => m.baseUrl !== 'local:nava' || (m.model === 'nava-nano-q8' && !m.key),
    'Invalid local speech model',
  )
const tool = z.object({
  mode: z.enum(['read', 'confirm']),
  digest: z.string().length(64),
  title: z.string().min(1),
  capability: id,
})
export const linkSchema = z.object({ url, key, shop: id, tools: z.record(z.string(), tool) })
export const settings = z
  .object({
    models: z.record(id, model),
    servers: z.record(id, linkSchema),
    profiles: z.record(
      id,
      z.object({
        label: z.string(),
        instruction: z.string(),
        chat: id.nullable(),
        speech: id.nullable(),
        servers: z.array(id),
        shortcuts: z
          .array(
            z.object({
              id,
              icon: z.enum(['stock', 'bag', 'sales', 'clients', 'report']),
              title: z.string().max(24),
              prompt: z.string().min(1),
              capability: id,
              sample: z.enum(['stock', 'order', 'sales', 'clients']).optional(),
            }),
          )
          .max(8),
      }),
    ),
    plans: z.record(id, z.array(id)),
    roles: z.record(id, z.array(id)),
    accounts: z.record(
      id,
      z.object({ shop: id, store: z.string(), profile: id, enabled: z.boolean(), plan: id, role: id }),
    ),
  })
  .superRefine((s, ctx) => {
    function check(ok: unknown, msg: string) {
      if (!ok) ctx.addIssue({ code: 'custom', message: msg })
    }
    for (const [name, p] of Object.entries(s.profiles)) {
      check(
        p.servers.every((t) => s.servers[t]) &&
          (!p.chat || s.models[p.chat]) &&
          (!p.speech || s.models[p.speech]),
        'Missing model or MCP: ' + name,
      )
      check(!p.chat || s.models[p.chat]?.baseUrl !== 'local:nava', 'Nava is a speech model')
      check(!p.speech || s.models[p.speech]?.baseUrl !== 'local:codex', 'Codex cannot process audio')
      if (p.chat && s.models[p.chat]?.baseUrl === 'local:codex') {
        check(
          process.env.TIMIFI_ENV === 'personal' &&
            name === 'personal' &&
            !p.servers.length &&
            !p.shortcuts.length &&
            Object.keys(s.accounts).length === 1 &&
            s.accounts.owner?.profile === name &&
            s.accounts.owner.shop === 'personal',
          'Codex is limited to the isolated personal owner',
        )
      }
      check(new Set(p.shortcuts.map((x) => x.id)).size === p.shortcuts.length, 'Duplicate shortcut')
    }
    for (const [name, a] of Object.entries(s.accounts))
      check(
        s.profiles[a.profile] && s.plans[a.plan] && s.roles[a.role],
        'Unknown role, plan or profile: ' + name,
      )
  })
export type Config = z.infer<typeof settings>
export type Connector = z.infer<typeof linkSchema>
export type Model = z.infer<typeof model>
const file = process.env.TIMIFI_CONFIG || home + '/settings.json'
export function load() {
  if (process.env.NODE_ENV === 'production' && !existsSync(file))
    throw Error('Missing deployed configuration')
  const result = settings.parse(
    JSON.parse(readFileSync(existsSync(file) ? file : './settings.example.json', 'utf8')),
  )
  if (
    process.env.TIMIFI_ENV === 'production' &&
    (result.accounts.demo ||
      result.servers.sample ||
      Object.values(result.profiles).some((p) => p.shortcuts.some((i) => i.sample)))
  )
    throw Error('Sample configuration forbidden in production')
  return result
}
export function save(data: unknown) {
  const s = settings.parse(data)
  writeFileSync(file + '.tmp', JSON.stringify(s, null, 2), { mode: 0o600 })
  renameSync(file + '.tmp', file)
}
export function auth(key?: string): Record<string, string> {
  if (!key) return {}
  const secret = process.env[key]
  if (!secret) throw new Error('MISSING_KEY')
  return { Authorization: 'Bearer ' + secret }
}
export function isMemberId(name: string) {
  return process.env.TIMIFI_ENV === 'personal' && /^g_[0-9a-f]{28}$/.test(name)
}
export function context(name: string) {
  const config = load()
  const member = isMemberId(name)
  // Identifiers come from verified Google registrations and server-issued sessions.
  // Members never inherit the owner's role, capabilities or model.
  const account = member
    ? {
        enabled: true,
        shop: name,
        store: 'حساب شخصی',
        profile: 'personal',
        role: 'member',
        plan: 'personal',
      }
    : config.accounts[name]
  if (!account?.enabled) throw new Error('DENIED')
  const shared = process.env.TIMIFI_MEMBER_MODEL
  const provider =
    member && shared && Object.hasOwn(config.models, shared) ? config.models[shared] : null
  const profile = member
    ? {
        label: 'دستیار شخصی',
        instruction: '',
        chat: provider && /^https?:/.test(provider.baseUrl) ? shared! : null,
        speech: null,
        servers: [],
        shortcuts: [],
      }
    : config.profiles[account.profile]
  const caps = member
    ? []
    : config.roles[account.role].filter((c) => config.plans[account.plan].includes(c))
  const allowed = profile.servers.filter((s) => config.servers[s].shop === account.shop)
  const shortcuts = profile.shortcuts.filter((x) => caps.includes(x.capability))
  const chat = profile.chat ? config.models[profile.chat] : null
  const speech = profile.speech && caps.includes('voice') ? config.models[profile.speech] : null
  const generation = hash(
    JSON.stringify([account, profile, caps, chat, speech, allowed.map((id) => config.servers[id])]),
  )
  const scope = hash(JSON.stringify([name, account.shop, account.profile]))
  const me = {
    ...(member ? { member: true } : {}),
    store: account.store,
    assistant: profile.label,
    scope,
    chat: !!chat,
    voice: !!speech,
    version: 1,
    shortcuts: shortcuts.map(({ id, title, icon }) => ({ id, title, icon })),
  }
  return {
    member,
    config,
    name,
    profile,
    account,
    allowed,
    caps,
    shortcuts,
    generation,
    scope,
    me,
    chat,
    speech,
  }
}
export type Ctx = ReturnType<typeof context>
