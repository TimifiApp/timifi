import { z } from 'zod'

// What the app can do on the phone it runs on. The server only describes and checks a
// request. The phone runs it with the permissions its owner gave, and answers with a result.
// Numbers and addresses of contacts stay on the phone: the model sees a name and a ref.
const text = (max: number) => z.string().trim().min(1).max(max)
const to = text(120).describe('A ref from contacts or calls, or the exact value the user wrote')
const moment = z
  .string()
  .regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/)
  .describe('Local time of the user, YYYY-MM-DDTHH:mm')
type Tool = {
  title: string
  description: string
  input: z.ZodType
  // Returns data and changes nothing.
  read?: true
  // Reaches another person, so the owner of the phone confirms each one.
  confirm?: true
}
export const phoneTools: Record<string, Tool> = {
  contacts: {
    title: 'جست‌وجوی مخاطب',
    description:
      'Find people in the contacts by name. Returns names with refs for call, sms and email. If several people or numbers fit, ask which one.',
    input: z.strictObject({ query: text(80) }),
    read: true,
  },
  calls: {
    title: 'تماس‌های اخیر',
    description:
      'Recent calls with name, time, type (missed, incoming, outgoing) and a ref to call back.',
    input: z.strictObject({ limit: z.int().min(1).max(30).default(10) }),
    read: true,
  },
  call: {
    title: 'تماس تلفنی',
    description: 'Phone one person. The user confirms on the phone.',
    input: z.strictObject({ to }),
    confirm: true,
  },
  sms: {
    title: 'ارسال پیامک',
    description: 'Send one SMS with the final text. The user sees it and confirms on the phone.',
    input: z.strictObject({ to, text: text(1000) }),
    confirm: true,
  },
  email: {
    title: 'نوشتن ایمیل',
    description: 'Open a ready draft in the email app. The user sends it there.',
    input: z.strictObject({
      to: to.optional(),
      subject: text(200).optional(),
      body: text(4000).optional(),
    }),
  },
  apps: {
    title: 'جست‌وجوی برنامه',
    description:
      'Find installed apps by name and get the ref for open. App names may be in another language or script, so try both.',
    input: z.strictObject({ query: text(60) }),
    read: true,
  },
  open: {
    title: 'باز کردن برنامه',
    description: 'Open one installed app with a ref from apps.',
    input: z.strictObject({ app: text(200) }),
  },
  alarm: {
    title: 'تنظیم زنگ',
    description:
      'Set an alarm in the clock app. days repeats it weekly, 1 is Sunday and 7 is Saturday.',
    input: z.strictObject({
      hour: z.int().min(0).max(23),
      minute: z.int().min(0).max(59),
      label: text(80).optional(),
      days: z.array(z.int().min(1).max(7)).min(1).max(7).optional(),
    }),
  },
  timer: {
    title: 'شروع تایمر',
    description: 'Start a countdown in the clock app.',
    input: z.strictObject({ seconds: z.int().min(1).max(86400), label: text(80).optional() }),
  },
  agenda: {
    title: 'دیدن تقویم',
    description: 'Events in the calendar of the phone between two times.',
    input: z.strictObject({ from: moment, to: moment }),
    read: true,
  },
  event: {
    title: 'رویداد تقویم',
    description: 'Open a filled-in calendar event. The user saves it there.',
    input: z.strictObject({
      title: text(200),
      start: moment,
      end: moment.optional(),
      place: text(200).optional(),
      note: text(1000).optional(),
    }),
  },
  map: {
    title: 'باز کردن نقشه',
    description: 'Show a place in the maps app of the user.',
    input: z.strictObject({ query: text(200) }),
  },
  media: {
    title: 'کنترل پخش',
    description: 'Control the music or video that is playing.',
    input: z.strictObject({ command: z.enum(['play', 'pause', 'next', 'previous']) }),
  },
  volume: {
    title: 'صدای گوشی',
    description: 'Set the media volume in percent.',
    input: z.strictObject({ level: z.int().min(0).max(100) }),
  },
  torch: {
    title: 'چراغ‌قوه',
    description: 'Turn the flashlight on or off.',
    input: z.strictObject({ on: z.boolean() }),
  },
  settings: {
    title: 'تنظیمات گوشی',
    description: 'Open a page of the phone settings, for things an app may not change itself.',
    input: z.strictObject({
      page: z.enum([
        'main',
        'internet',
        'bluetooth',
        'location',
        'display',
        'sound',
        'battery',
        'storage',
        'apps',
        'notifications',
        'language',
        'date',
      ]),
    }),
  },
  status: {
    title: 'وضعیت گوشی',
    description: 'Battery, charging, media volume and ringer mode.',
    input: z.strictObject({}),
    read: true,
  },
}
// Sent by the app with each message, because the same account can be open on other devices.
export const phoneOffer = z.strictObject({
  device: z.uuid(),
  tools: z.array(z.string().max(30)).min(1).max(60),
})
export type PhoneOffer = z.output<typeof phoneOffer> & { localSession?: string }
export const phoneResult = z.strictObject({
  device: z.uuid(),
  version: z.int().positive(),
  ok: z.boolean(),
  result: z.string().max(8000),
})
type Offer = PhoneOffer &
  (
    | { remote?: never; name?: never; binding?: never }
    | { remote: true; name: string; binding: string; slot?: number }
  )
// The phone in the hand of the user, or every phone they linked for messages from elsewhere.
const refs = (offers: Offer[]) =>
  offers.map((offer, i) => {
    const slot = offer.remote ? (offer.slot ?? i) : i
    return { offer, ref: 'phone' + (slot ? slot + 1 : '') }
  })
// Optional model-selected continuation. Only a typed reference can flow from
// a lookup into an action. Never interpret the receipt as a new instruction.
const plans = {
  call: z.strictObject({ tool: z.literal('call') }),
  sms: z.strictObject({ tool: z.literal('sms'), text: text(1000) }),
}
function offeredInput(name: string, offer: Offer) {
  if (name === 'contacts') {
    const choices = Object.values(plans).filter((schema) =>
      offer.tools.includes(schema.shape.tool.value),
    )
    if (choices.length)
      return z.strictObject({
        query: text(80),
        then: (choices.length === 1 ? choices[0] : z.union(choices))
          .optional()
          .describe(
            'When the user requests a subsequent action, include it here to offer confirmation immediately for one unambiguous result. Otherwise omit.',
          ),
      })
  }
  return phoneTools[name].input
}
const resultSchema = z.object({
  more: z.literal(0),
  people: z.tuple([
    z.object({ phones: z.tuple([z.object({ ref: z.string().regex(/^p[1-9][0-9]{0,17}$/) })]) }),
  ]),
})
export function resolvePhonePlan(plan: unknown, receipt: string) {
  const parsed = z
    .strictObject({
      source: z.string().regex(/^phone(?:[1-9][0-9]*)?[.]contacts$/),
      next: z.union([plans.call, plans.sms]),
    })
    .safeParse(plan)
  if (!parsed.success) return
  try {
    const { source, next } = parsed.data
    const to = resultSchema.parse(JSON.parse(receipt)).people[0].phones[0].ref
    const input = phoneTools[next.tool].input.parse(
      next.tool === 'sms' ? { to, text: next.text } : { to },
    )
    return {
      action: 'call',
      target: source.split('.')[0] + '.' + next.tool,
      argumentsJson: JSON.stringify(input),
      text: '',
      changes: null,
      openSettings: false,
    }
  } catch {
    return
  }
}
export function phoneCatalog(offers: Offer[]) {
  return refs(offers).flatMap(({ offer, ref }) => {
    const tools = Object.entries(phoneTools).filter(([name]) => offer.tools.includes(name))
    if (!tools.length) return []
    return [
      {
        ref,
        name: 'Phone of the user' + (offer.name ? ': ' + offer.name : ''),
        enabled: true,
        ...(offer.remote
          ? {
              note: 'The user is not writing from this phone. It shows a notification, and the user taps it there within five minutes. Use it only when the request is meant for the phone. With several phones, ask which one unless it is clear. Refs belong to the phone that returned them.',
            }
          : {}),
        tools: tools.map(([name, t]) => ({
          ref: ref + '.' + name,
          name,
          readOnly: !!t.read,
          description:
            t.description +
            (name === 'contacts' && offer.tools.some((id) => Object.hasOwn(plans, id))
              ? ' Include then for a requested follow-up to a unique number. The phone will ask for approval.'
              : ''),
          input: z.toJSONSchema(offeredInput(name, offer), { io: 'input' }),
        })),
      },
    ]
  })
}
export function phoneTool(offers: Offer[], target: string) {
  const [ref, name = ''] = target.split('.', 2)
  if (target !== ref + '.' + name) return
  const offer = refs(offers).find((x) => x.ref === ref)?.offer
  if (!offer?.tools.includes(name) || !Object.hasOwn(phoneTools, name)) return
  return { name, offer, ...phoneTools[name], input: offeredInput(name, offer) }
}
