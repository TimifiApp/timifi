import { z } from 'zod'

// Everything here is described by the settings of an organization. A shortcut names
// a tool and how its result looks. Nothing in this file knows a profession.
const key = z.string().min(1).max(60)
const text = z.string().trim().min(1).max(80)
const field = z
  .strictObject({
    name: key,
    label: text,
    kind: z.enum(['text', 'code', 'number', 'count', 'choice']),
    options: z.array(z.string().min(1).max(55)).max(12).optional(),
    optional: z.boolean().optional(),
  })
  .refine((f) => f.kind !== 'choice' || !!f.options?.length, 'A choice needs options')
const action = z.strictObject({
  tool: z.string().min(1).max(128),
  label: z.string().trim().min(1).max(24),
  // The tool input that receives the identifier of the chosen row.
  item: key,
  fields: z.array(field).max(6).default([]),
})
export const view = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('table'),
    columns: z
      .array(z.strictObject({ key, label: text }))
      .min(1)
      .max(9)
      .optional(),
  }),
  z.strictObject({
    type: z.literal('chart'),
    x: key,
    y: key,
    unit: text.optional(),
    total: text.optional(),
    top: text.optional(),
  }),
  z.strictObject({
    type: z.literal('items'),
    id: key,
    title: key,
    details: z
      .array(z.strictObject({ key, label: text.optional(), unit: text.optional() }))
      .max(4)
      .default([]),
    // A number that says how much is left. Rows with nothing left cannot be chosen.
    left: z.strictObject({ key, unit: text.optional(), none: text }).optional(),
    search: text.optional(),
    empty: text.optional(),
    action: action.optional(),
  }),
])
export const run = z.strictObject({
  server: z.string(),
  tool: z.string().min(1).max(128),
  args: z.record(z.string(), z.unknown()).default({}),
  view,
})
export const chosen = z.object({
  kind: z.literal('action'),
  key: z.string().max(30),
  item: z.string().min(1).max(120),
  values: z.record(z.string().max(60), z.union([z.string().max(500), z.number()])).default({}),
})
