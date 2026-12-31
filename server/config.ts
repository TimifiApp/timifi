import { readFileSync, existsSync, writeFileSync, renameSync } from 'node:fs'
import { z } from 'zod'
import { home, hash } from './db.ts'
import { organizationDefaults, personalizable } from './preferences.ts'
import { run } from './viewSchema.ts'
import { upgrade, historyIcon } from './legacySettings.ts'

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
export const linkSchema = z.object({
  url,
  key,
  organization: id,
  tools: z.record(z.string(), tool),
})
// White text sits on this color and the color itself is used for text on white.
function readable(color: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) >= 4.5
}
const line = (max: number) => z.string().trim().min(1).max(max)
// What an organization decides about the app. People can change only what is listed in personalize.
const organization = z.strictObject({
  name: line(60),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .refine(readable, 'این رنگ روشن است و متن رویش خوانا نیست. رنگ تیره‌تری انتخاب کن.')
    .optional(),
  logo: z
    .string()
    .max(64000)
    .regex(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/)
    .optional(),
  welcome: line(120).optional(),
  placeholder: line(80).optional(),
  web: z.boolean().default(false),
  defaults: organizationDefaults.default({}),
  personalize: z.array(personalizable).default([]),
})
const web = z.object({
  search: z
    .object({ kind: z.enum(['searxng', 'brave', 'tavily']), url: url.optional(), key })
    .refine((s) => (s.kind === 'searxng' ? !!s.url : !!s.key), 'Search needs an address or a key')
    .optional(),
  browser: z.boolean().default(false),
})
export type Web = z.infer<typeof web>
const icons = [
  'box',
  'bag',
  'chart',
  'people',
  'report',
  'calendar',
  'clock',
  'document',
  'checks',
  'search',
  'bell',
  'chat',
  'tool',
] as const
export const settings = z
  .object({
    organizations: z.record(id, organization),
    web: web.optional(),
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
              icon: z.enum(icons),
              title: z.string().max(24),
              prompt: z.string().min(1),
              capability: id,
              // Without a run, the prompt goes to the chat model.
              run: run.optional(),
            }),
          )
          .max(8),
      }),
    ),
    plans: z.record(id, z.array(id)),
    roles: z.record(id, z.array(id)),
    accounts: z.record(
      id,
      z.object({
        organization: id,
        name: z.string(),
        profile: id,
        enabled: z.boolean(),
        plan: id,
        role: id,
      }),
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
      check(
        !p.speech || s.models[p.speech]?.baseUrl !== 'local:codex',
        'Codex cannot process audio',
      )
      if (p.chat && s.models[p.chat]?.baseUrl === 'local:codex') {
        check(
          process.env.TIMIFI_ENV === 'personal' &&
            name === 'personal' &&
            !p.servers.length &&
            !p.shortcuts.length &&
            Object.keys(s.accounts).length === 1 &&
            s.accounts.owner?.profile === name &&
            s.accounts.owner.organization === 'personal',
          'Codex is limited to the isolated personal owner',
        )
      }
      check(new Set(p.shortcuts.map((x) => x.id)).size === p.shortcuts.length, 'Duplicate shortcut')
      for (const { id, run: r } of p.shortcuts) {
        if (!r) continue
        const tools = p.servers.includes(r.server) ? s.servers[r.server]?.tools : undefined
        const act = r.view.type === 'items' ? r.view.action : undefined
        check(
          tools?.[r.tool]?.mode === 'read' && (!act || tools[act.tool]?.mode === 'confirm'),
          'Shortcut ' + name + '.' + id + ' needs a read tool, and a confirmed tool for its action',
        )
      }
    }
    for (const [name, x] of Object.entries(s.servers))
      check(s.organizations[x.organization], 'Unknown organization for MCP: ' + name)
    for (const [name, a] of Object.entries(s.accounts))
      check(
        s.organizations[a.organization] &&
          s.profiles[a.profile] &&
          s.plans[a.plan] &&
          s.roles[a.role],
        'Unknown organization, role, plan or profile: ' + name,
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
    upgrade(JSON.parse(readFileSync(existsSync(file) ? file : './settings.example.json', 'utf8'))),
  )
  if (
    process.env.TIMIFI_ENV === 'production' &&
    [...Object.keys(result.accounts), ...Object.keys(result.servers)].some((n) =>
      /^(demo|sample)(_|$)/.test(n),
    )
  )
    throw Error('Sample configuration forbidden in production')
  return result
}
export function save(data: unknown) {
  const s = settings.parse(upgrade(data))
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
// Stored conversations carry this fingerprint. It keeps the first names of these
// fields, because a new spelling would hide every existing conversation.
function printed(o: object) {
  const first: Record<string, string> = { organization: 'shop', name: 'store' }
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [first[k] || k, v]))
}
export function context(name: string) {
  const config = load()
  const member = isMemberId(name)
  // Identifiers come from verified Google registrations and server-issued sessions.
  // Members never inherit the owner's role, capabilities or model.
  const account = member
    ? {
        enabled: true,
        organization: name,
        name: 'حساب شخصی',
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
  const allowed = profile.servers.filter(
    (s) => config.servers[s].organization === account.organization,
  )
  const shortcuts = profile.shortcuts.filter((x) => caps.includes(x.capability))
  const chat = profile.chat ? config.models[profile.chat] : null
  const speech = profile.speech && caps.includes('voice') ? config.models[profile.speech] : null
  const generation = hash(
    JSON.stringify([
      printed(account),
      {
        ...profile,
        shortcuts: profile.shortcuts.map((s) => (s.run ? s : { ...s, icon: historyIcon(s.icon) })),
      },
      caps,
      chat,
      speech,
      allowed.map((id) => printed(config.servers[id])),
    ]),
  )
  const scope = hash(JSON.stringify([name, account.organization, account.profile]))
  // The personal product has no organization above the user.
  const organization =
    process.env.TIMIFI_ENV === 'personal' ? null : config.organizations[account.organization]
  const web = organization?.web && config.web ? config.web : null
  const me = {
    ...(member ? { member: true } : {}),
    ...(organization
      ? {
          brand: {
            name: organization.name,
            color: organization.color,
            logo: organization.logo,
            welcome: organization.welcome,
            placeholder: organization.placeholder,
          },
        }
      : {}),
    name: account.name,
    store: organization?.name || account.name, // Read by installed apps until they update.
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
    organization,
    web,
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
