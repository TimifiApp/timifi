import { z } from 'zod'
import { reader, PublicError, type Connector } from '../../sdk/index.ts'

const base = 'https://www.aparat.com'
const id = /^[a-zA-Z0-9]{4,16}$/
const invalid = () => new PublicError('اطلاعات عمومی ویدئو در دسترس نیست.')
const label = (text: string) => text.replace(/\s+/gu, ' ').trim()
const count = z.number().int().nonnegative().optional()
const video = z.object({
  uid: z.string().regex(id),
  title: z.string().transform(label).pipe(z.string().min(1)),
  process: z.literal('done'),
  isHidden: z.literal(false).nullish(),
  sender_name: z.string().nullish(),
  username: z.string().nullish(),
  duration: count,
  visit_cnt: count,
  create_date: z.string().nullish(),
  cat_name: z.string().nullish(),
  description: z.string().nullish(),
})
function item(v: z.infer<typeof video>) {
  return {
    title: v.title.slice(0, 250),
    url: base + '/v/' + v.uid,
    channel: label(v.sender_name || v.username || '').slice(0, 100),
    durationSeconds: v.duration,
    views: v.visit_cnt,
    published: v.create_date?.slice(0, 19),
  }
}
function videoId(raw: string) {
  if (id.test(raw)) return raw
  const key = raw.match(/^https:\/\/(?:www\.)?aparat\.com\/v\/([a-zA-Z0-9]{4,16})\/?(?:[?#]\S*)?$/)?.[1]
  if (!key) throw new PublicError('لینک عمومی ویدئو در آپارات یا شناسهٔ ویدئو را وارد کن.')
  return key
}
async function load(url: URL, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(8500)]),
    headers: { Accept: 'application/json', 'User-Agent': 'Timifi-MCP/0.1 (+https://mcp.timifi.ir)' },
  })
  if (!res.ok || !res.body || !/^application\/json\b/i.test(res.headers.get('content-type') || '')) {
    await res.body?.cancel()
    throw invalid()
  }
  const parts = []
  let size = 0
  for await (const chunk of res.body) {
    size += chunk.length
    if (size > 1024 * 1024) throw invalid()
    parts.push(chunk)
  }
  return JSON.parse(Buffer.concat(parts).toString())
}

export function aparat(get = load): Connector {
  return {
    id: 'aparat',
    title: 'آپارات',
    register(server, signal) {
      reader(
        server,
        'aparat_search_videos',
        'جست‌وجوی ویدئوهای عمومی آپارات و دریافت عنوان، کانال، مدت و لینک تماشای هر نتیجه.',
        {
          query: z
            .string()
            .trim()
            .min(2)
            .max(100)
            .regex(/[\p{L}\p{N}]/u)
            .regex(/^[^/\\%\p{Cc}]+$/u),
          limit: z.int().min(1).max(10).optional(),
        },
        async ({ query, limit }) => {
          const data = await get(
            new URL('/etc/api/videobysearch/text/' + encodeURIComponent(label(query)), base),
            signal,
          )
          const parsed = z.object({ videobysearch: z.array(z.unknown()).nullable() }).safeParse(data)
          if (!parsed.success) throw invalid()
          const unique = new Map<string, ReturnType<typeof item>>()
          const list = parsed.data.videobysearch || []
          for (const candidate of list) {
            const v = video.safeParse(candidate)
            if (v.success) unique.set(v.data.uid, item(v.data))
          }
          if (list.length && !unique.size) throw invalid()
          return { results: [...unique.values()].slice(0, limit ?? 5) }
        },
      )
      reader(
        server,
        'aparat_get_video',
        'اطلاعات عمومی و توضیح منتشرشدهٔ ویدئو از لینک یا شناسهٔ آپارات. محتوای ویدئو یا گفتار آن خوانده نمی‌شود.',
        {
          url: z.string().trim().min(4).max(1200).describe('https://www.aparat.com/v/… or video ID'),
        },
        async ({ url }) => {
          const uid = videoId(url)
          const parsed = z
            .object({ video })
            .safeParse(await get(new URL('/etc/api/video/videohash/' + uid, base), signal))
          if (!parsed.success || parsed.data.video.uid !== uid) throw invalid()
          const v = parsed.data.video
          return {
            ...item(v),
            category: label(v.cat_name || '').slice(0, 80),
            description: label(v.description || '').slice(0, 1200),
          }
        },
      )
    },
  }
}
