import { z } from 'zod'
import type { Ctx } from './config.ts'
import { one } from './db.ts'

// Chat and the settings panel share the same closed set of owner preferences.
// No settings in this document can select a tool, provider or account.
const identity = {
  assistantName: 'تیمیفی',
  assistantTitle: 'دستیار شخصی',
  assistantIcon: 'timifi' as const,
}
// Empty text restores a default. A missing patch field leaves that label untouched.
function label(limit: number, fallback: string) {
  return z
    .string()
    .refine(
      (v) => !/[\p{Cc}\p{Cs}\u061C\u200B\u200E\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/u.test(v),
    )
    .transform((v) => v.trim().normalize('NFC') || fallback)
    .pipe(
      z
        .string()
        .max(limit)
        .regex(/[\p{L}\p{N}\p{Extended_Pictographic}]/u),
    )
}
export const models = ['gpt-6.1-terra', 'gpt-6.2-sol', 'gpt-6.3-astra'] as const
export function availableModels(ctx: Ctx) {
  return !ctx.member && ctx.chat?.baseUrl === 'local:codex' && ctx.name === 'owner' ? models : []
}
// null means never asked. Empty names explicitly opt out across devices.
const namePart = z.union([
  z.literal(''),
  label(48, '').refine((v) => /^[\p{L}\p{M} .’'\-\u200C]+$/u.test(v)),
])
const schema = z.strictObject({
  userProfile: z
    .strictObject({ given: namePart, family: namePart })
    .refine((p) => !!p.given || !p.family)
    .nullable(),
  modelChoice: z.enum(models),
  effort: z.enum(['low', 'medium', 'high']),
  assistantIcon: z.enum(['timifi', 'robot', 'orbit', 'spark', 'pixel', 'echo', 'nova', 'pilot']),
  browserDays: z.enum(['1', '7', '30']),
  assistantName: label(32, identity.assistantName),
  assistantTitle: label(64, identity.assistantTitle),
  accent: z.enum(['iris', 'blue', 'jade', 'rose', 'graphite']),
  fontSize: z.enum(['small', 'medium', 'large']),
  enterToSend: z.boolean(),
  replyStyle: z.enum(['concise', 'balanced', 'detailed']),
  tone: z.enum(['friendly', 'formal']),
  language: z.enum(['auto', 'fa', 'en']),
  context: z.boolean(),
})
type Values = z.infer<typeof schema>
// The part of the same choices that an organization can preset or open to its people.
const shared = schema
  .omit({
    userProfile: true,
    modelChoice: true,
    effort: true,
    assistantIcon: true,
    browserDays: true,
    assistantName: true,
    assistantTitle: true,
  })
  .extend({ accent: z.enum(['brand', ...schema.shape.accent.options]) })
export const personalizable = shared.keyof()
export const organizationDefaults = shared.partial()
type Shared = z.infer<typeof shared>
export const defaults: Values = {
  userProfile: null,
  modelChoice: 'gpt-6.2-sol',
  effort: 'medium',
  browserDays: '7',
  ...identity,
  accent: 'iris',
  fontSize: 'medium',
  enterToSend: true,
  replyStyle: 'balanced',
  tone: 'friendly',
  language: 'auto',
  context: true,
}
export const patch = schema.partial().refine((p) => Object.keys(p).length > 0)
export const update = z.strictObject({ revision: z.int().min(0).max(2147483646), patch })
export type Snapshot = { revision: number; values: Values }
export async function settingsFor(account: string): Promise<Snapshot> {
  const row = await one('SELECT revision, body FROM personal_preferences WHERE account=?', account)
  return row
    ? {
        revision: row.revision,
        values: schema.parse({ ...defaults, ...JSON.parse(row.body) }),
      }
    : { revision: 0, values: { ...defaults } }
}
export async function change(account: string, input: z.infer<typeof update>) {
  const current = await settingsFor(account)
  const { revision, patch: delta } = update.parse(input)
  if (revision !== current.revision) return null
  const values = { ...current.values, ...delta }
  const body = JSON.stringify(values)
  const saved =
    revision === 0
      ? await one(
          'INSERT INTO personal_preferences(account,revision,body) VALUES(?,1,?) ON CONFLICT(account) DO NOTHING RETURNING revision',
          account,
          body,
        )
      : await one(
          'UPDATE personal_preferences SET body=?, revision=revision+1 WHERE account=? AND revision=? RETURNING revision',
          body,
          account,
          revision,
        )
  return saved ? { revision: saved.revision as number, values } : null
}
export async function applySuggestion(
  account: string,
  before: Snapshot,
  result: { text: string; changes: unknown; openSettings: boolean },
) {
  const { text, changes, openSettings } = result
  if (changes === null) return { text, openSettings }
  if (typeof changes === 'object' && 'userProfile' in changes)
    return { text: 'نام خودت را در «حساب من» تنظیم کن.', openSettings: true }
  // Cost-affecting changes always come from the account controls.
  if (typeof changes === 'object' && ('modelChoice' in changes || 'effort' in changes))
    return { text: 'مدل و میزان تلاش را در تنظیمات گفتگو انتخاب کن.', openSettings: true }
  const checked = patch.safeParse(changes)
  if (
    !checked.success &&
    checked.error.issues.some(
      (i) => i.path[0] === 'assistantName' || i.path[0] === 'assistantTitle',
    )
  )
    return {
      text: 'تغییری انجام نشد. نام دستیار تا ۳۲ و عنوانش تا ۶۴ نویسه و هر دو در یک خط باشند.',
      openSettings: true,
    }
  if (!checked.success)
    return { text: 'تغییری انجام نشد. از تنظیمات، گزینه‌های موجود رو ببین.', openSettings: true }
  const keys = (Object.keys(checked.data) as (keyof Values)[]).filter(
    (k) => checked.data[k] !== before.values[k],
  )
  if (!keys.length) return { text, openSettings: true }
  const saved = await change(account, { revision: before.revision, patch: checked.data })
  if (!saved)
    return { text: 'تنظیمات در این فاصله تغییر کرد. درخواستت رو دوباره بفرست.', openSettings: true }
  const undo = Object.fromEntries(keys.map((k) => [k, before.values[k]]))
  return { text, openSettings: true, settingsChange: { revision: saved.revision, undo } }
}

// People of an organization start from its choices and can change only what it opened.
// A saved choice stops applying as soon as the organization closes it.
export async function organizationSettings(ctx: Ctx) {
  const { defaults: preset, personalize } = ctx.organization!
  const row = await one('SELECT revision,body FROM account_settings WHERE account=?', ctx.name)
  const own = organizationDefaults.parse(row ? JSON.parse(row.body) : {})
  const { accent, fontSize, enterToSend, replyStyle, tone, language, context } = defaults
  const values: Shared = {
    ...{ accent, fontSize, enterToSend, replyStyle, tone, language, context },
    accent: 'brand',
    ...preset,
    ...Object.fromEntries(personalize.filter((k) => own[k] !== undefined).map((k) => [k, own[k]])),
  }
  return { revision: Number(row?.revision || 0), values, allowed: personalize, own }
}
export const organizationUpdate = z.strictObject({
  revision: z.int().min(0).max(2147483646),
  patch: z.strictObject(organizationDefaults.shape).refine((p) => Object.keys(p).length > 0),
})
export async function changeOrganizationSettings(ctx: Ctx, input: unknown) {
  const { revision, patch } = organizationUpdate.parse(input)
  const now = await organizationSettings(ctx)
  if (Object.keys(patch).some((k) => !now.allowed.includes(k as keyof Shared)))
    throw Error('DENIED')
  if (revision !== now.revision) return null
  const body = JSON.stringify({ ...now.own, ...patch })
  const saved = revision
    ? await one(
        'UPDATE account_settings SET body=?,revision=revision+1 WHERE account=? AND revision=? RETURNING revision',
        body,
        ctx.name,
        revision,
      )
    : await one(
        'INSERT INTO account_settings(account,revision,body) VALUES(?,1,?) ON CONFLICT(account) DO NOTHING RETURNING revision',
        ctx.name,
        body,
      )
  if (!saved) return null
  const { own, ...rest } = await organizationSettings(ctx)
  return rest
}
