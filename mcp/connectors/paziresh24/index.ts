import { parse, type DefaultTreeAdapterTypes as DOM } from 'parse5'
import { z } from 'zod'
import { html } from '../../core/html.ts'
import { reader, PublicError, type Connector } from '../../sdk/index.ts'

const origin = 'https://www.paziresh24.com'
const clean = (s: string) => s.replace(/\s+/gu, ' ').trim()
function profile(raw: string) {
  try {
    const u = new URL(raw, origin)
    if (u.origin !== origin || u.username || u.password) return
    const path = decodeURIComponent(u.pathname)
    if (!/^\/dr\/[\p{L}\p{M}\p{N}_ .‌-]{1,180}\/?$/u.test(path)) return
    return new URL(u.pathname.replace(/\/?$/, '/'), origin)
  } catch {
    return
  }
}

const changed = () =>
  new PublicError(
    'ساختار یا محتوای صفحه با درخواست مطابقت ندارد. نتیجه را مستقیماً در پذیرش۲۴ بررسی کنید.',
  )

// Only read the public page model. Never evaluate page scripts or forward the full payload.
function page(source: string) {
  const stack: DOM.Node[] = [parse(source)]
  while (stack.length) {
    const n = stack.pop()!
    if (
      'tagName' in n &&
      n.tagName === 'script' &&
      n.attrs.some((a) => a.name === 'id' && a.value === '__NEXT_DATA__')
    ) {
      const child = n.childNodes[0]
      if (child && 'value' in child) {
        try {
          return JSON.parse(child.value)?.props?.pageProps as unknown
        } catch {
          throw changed()
        }
      }
    }
    if ('childNodes' in n) for (const child of n.childNodes) stack.push(child)
  }
  throw changed()
}

const field = z.string().transform(clean).catch('')
const doctor = z.object({
  type: z.literal('doctor'),
  title: field,
  url: z.string(),
  display_expertise: field,
  display_address: field,
})
const searchQuery = z.object({
  queryKey: z.tuple([
    z.literal('search'),
    z.object({ route: z.string(), query: z.object({ text: z.string() }) }),
  ]),
  state: z.object({
    data: z.object({
      search: z.object({
        result: z.array(z.unknown()),
        total: z.number().int().nonnegative(),
        is_landing: z.literal(false),
        degraded: z.literal(false),
      }),
    }),
  }),
})

export function doctors(source: string, query: string, limit: number, city = '') {
  const props = z
    .object({ dehydratedState: z.object({ queries: z.array(z.unknown()) }) })
    .safeParse(page(source))
  if (!props.success) throw changed()
  for (const item of props.data.dehydratedState.queries) {
    const parsed = searchQuery.safeParse(item)
    if (!parsed.success) continue
    const { queryKey, state } = parsed.data
    if (queryKey[1].route !== city || queryKey[1].query.text !== query) continue
    const { total, result } = state.data.search
    const found = new Map<string, { url: string; label: string; specialty: string; address: string }>()
    for (const row of result) {
      const match = doctor.safeParse(row)
      if (!match.success) continue
      const d = match.data
      const url = profile(d.url)
      if (!url || !d.title) continue
      found.set(url.href, {
        url: url.href,
        label: d.title.slice(0, 100),
        specialty: d.display_expertise.slice(0, 160),
        address: d.display_address.slice(0, 180),
      })
      if (found.size >= limit) break
    }
    if (!found.size && (total !== 0 || result.length)) throw changed()
    return [...found.values()]
  }
  throw changed()
}

const bio = z.object({
  slug: z.string(),
  information: z.object({
    display_name: field,
    councilMedicalCode: z.union([z.string(), z.number()]).optional().nullable(),
  }),
  expertises: z.object({ expertises: z.array(z.object({ degree_name: field, expertise_name: field })) }),
  centers: z.array(z.object({ address: field, is_active: z.boolean().optional() })),
})
export function details(source: string, target: URL) {
  const parsed = bio.safeParse(page(source))
  if (!parsed.success) throw changed()
  const { slug, information, expertises, centers } = parsed.data
  if (!information.display_name || decodeURIComponent(target.pathname).split('/')[2] !== slug)
    throw changed()
  const specialties = expertises.expertises
    .map((e) => clean(e.degree_name + ' ' + e.expertise_name).slice(0, 160))
    .filter(Boolean)
  const addresses = centers
    .filter((c) => c.is_active !== false)
    .map((c) => c.address.slice(0, 400))
    .filter(Boolean)
  return {
    heading: information.display_name.slice(0, 100),
    medicalCode: String(information.councilMedicalCode ?? '').slice(0, 40),
    specialties: [...new Set(specialties)].slice(0, 8),
    addresses: [...new Set(addresses)].slice(0, 6),
  }
}
export function paziresh24(load = html): Connector {
  return {
    id: 'paziresh24',
    title: 'پذیرش۲۴ (غیررسمی)',
    register(server, signal) {
      reader(
        server,
        'paziresh24_search_doctors',
        'جست‌وجوی عمومی پزشک با نام یا تخصص به ترتیب پیشنهاد سایت. تطابق نام و تخصص را بررسی کنید. اطلاعات بیمار را وارد نکنید.',
        {
          query: z
            .string()
            .trim()
            .min(2)
            .max(80)
            .regex(/[\p{L}]/u),
          city: z
            .string()
            .regex(/^[a-z][a-z0-9-]{0,49}$/)
            .optional()
            .describe('شناسهٔ انگلیسی شهر در مسیر سایت مانند tehran'),
          limit: z.int().min(1).max(10).optional(),
        },
        async ({ query, city, limit }) => {
          const url = new URL(city ? '/s/' + city + '/' : '/s/', origin)
          url.searchParams.set('text', query)
          const results = doctors(await load(url, signal), query, limit ?? 5, city)
          return { source: url.href, results }
        },
      )
      reader(
        server,
        'paziresh24_get_profile',
        'نمایش اطلاعات عمومی صفحهٔ پزشک از لینک پذیرش۲۴. نوبت و ظرفیت را تأیید نمی‌کند.',
        {
          url: z.string().max(1500).describe('لینک پروفایل /dr/ از نتایج جست‌وجو'),
        },
        async ({ url }) => {
          const target = profile(url)
          if (!target) throw new PublicError('فقط لینک پروفایل عمومی پزشک در پذیرش۲۴ مجاز است.')
          return { source: target.href, ...details(await load(target, signal), target) }
        },
      )
    },
  }
}
