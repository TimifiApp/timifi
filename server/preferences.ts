import { z } from 'zod'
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
    .refine((v) => !/[\p{Cc}\p{Cs}\u061C\u200B\u200E\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/u.test(v))
    .transform((v) => v.trim().normalize('NFC') || fallback)
    .pipe(
      z
        .string()
        .max(limit)
        .regex(/[\p{L}\p{N}\p{Extended_Pictographic}]/u),
    )
}
const schema = z.strictObject({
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
export const defaults: Values = {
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
        values: schema.parse({ ...identity, browserDays: '7', ...JSON.parse(row.body) }),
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
  const checked = patch.safeParse(changes)
  if (
    !checked.success &&
    checked.error.issues.some((i) => i.path[0] === 'assistantName' || i.path[0] === 'assistantTitle')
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
