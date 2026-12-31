import { execFile } from 'node:child_process'
import { z } from 'zod'
import { hash, one, rows } from './db.ts'
import { hasCredential } from './personalLinks.ts'
export const uploads = z
  .array(
    z.strictObject({
      name: z
        .string()
        .trim()
        .min(1)
        .max(140)
        .regex(/^[^/\\\p{Cc}\u202a-\u202e\u2066-\u2069]+$/u),
      kind: z.enum(['image', 'pdf', 'text']),
      data: z.string().min(4).max(5600000),
      preview: z.string().max(18000).optional(),
    }),
  )
  .min(1)
  .max(3)
export type Part = { name: string; kind: 'text' | 'pdf' | 'image'; text?: string; image?: string }
export class FileIssue extends Error {}
function decode(s: string) {
  const b = Buffer.from(s, 'base64')
  if (!b.length || b.toString('base64') !== s) throw new FileIssue('دادهٔ فایل ناقص است.')
  return b
}
function checkPhoto(bytes: Buffer, limit: number) {
  if (bytes[0] === 255 && bytes[1] === 216 && bytes.at(-2) === 255 && bytes.at(-1) === 217) {
    for (let p = 2; p + 9 < bytes.length && bytes[p] === 255;) {
      const marker = bytes[p + 1],
        n = bytes.readUInt16BE(p + 2)
      if (n < 2 || p + 2 + n > bytes.length || marker === 218) break
      if ([192, 193, 194].includes(marker) && n >= 8) {
        const h = bytes.readUInt16BE(p + 5),
          w = bytes.readUInt16BE(p + 7)
        if (w && h && w <= limit && h <= limit) return
        break
      }
      p += 2 + n
    }
  }
  throw new FileIssue('عکس را دوباره از گالری انتخاب کن.')
}
let extracting = 0
async function pdfText(pdf: Buffer) {
  if (pdf.subarray(0, 5).toString() !== '%PDF-') throw new FileIssue('این PDF معتبر نیست.')
  if (extracting >= 2) throw new FileIssue('دو فایل در حال بررسی‌اند. چند ثانیه بعد دوباره بفرست.')
  extracting++
  try {
    return await new Promise<string>((resolve, reject) => {
      const child = execFile(
        '/usr/bin/prlimit',
        [
          '--cpu=6',
          '--as=402653184',
          '--',
          '/usr/bin/pdftotext',
          '-q',
          '-l',
          '31',
          '-enc',
          'UTF-8',
          '-',
          '-',
        ],
        { encoding: 'utf8', timeout: 8000, maxBuffer: 320000, env: { LANG: 'C.UTF-8' }, cwd: '/tmp' },
        (error, stdout) => {
          if (error)
            return reject(new FileIssue('PDF خوانده نشد. فایل متنی، بدون رمز و کوتاه‌تر بفرست.'))
          if (stdout.split('\f').length > 31)
            return reject(new FileIssue('حداکثر ۳۰ صفحهٔ PDF در هر فایل بفرست.'))
          const content = stdout.replace(/\f/g, '\n').trim()
          if (!content)
            return reject(new FileIssue('متنی پیدا نشد. برای PDF اسکن‌شده، عکس صفحه را بفرست.'))
          resolve(content)
        },
      )
      child.stdin?.on('error', () => {}).end(pdf)
    })
  } finally {
    extracting--
  }
}
export async function prepareFiles(input: z.infer<typeof uploads>) {
  let size = 0,
    characters = 0
  const parts: Part[] = [],
    files = []
  for (const f of input) {
    const bytes = decode(f.data)
    size += bytes.length
    if (size > 4 * 1024 * 1024) throw new FileIssue('مجموع فایل‌ها باید حداکثر ۴ مگابایت باشد.')
    if (hasCredential(f.name)) throw new FileIssue('اطلاعات محرمانه را از نام فایل حذف کن.')
    if (f.kind === 'image') {
      checkPhoto(bytes, 2048)
      if (f.preview) checkPhoto(decode(f.preview), 192)
      parts.push({ kind: f.kind, name: f.name, image: f.data })
    } else {
      let text = ''
      if (f.kind === 'pdf') text = await pdfText(bytes)
      else {
        if (
          !/\.(txt|md|csv|json|yaml|yml|log|ts|tsx|js|jsx|py|xml|html|css|sql|go|rs|java|c|cpp|h|srt)$/i.test(
            f.name,
          )
        )
          throw new FileIssue('این نوع فایل پشتیبانی نمی‌شود.')
        try {
          text = new TextDecoder('utf8', { fatal: true }).decode(bytes).trim()
        } catch {}
      }
      if (!text || /[\x00-\x08\x0b\x0e-\x1f]/.test(text))
        throw new FileIssue('فایل متنی خالی است یا با UTF-8 خوانده نمی‌شود.')
      characters += text.length
      if (characters > 40000) throw new FileIssue('مجموع متن فایل‌ها باید حداکثر ۴۰ هزار نویسه باشد.')
      if (hasCredential(text) || text.includes('PRIVATE KEY-----'))
        throw new FileIssue('فایل احتمالاً کلید یا رمز دارد. اول اطلاعات محرمانه را پاک کن.')
      parts.push({ kind: f.kind, name: f.name, text })
    }
    files.push({
      name: f.name,
      kind: f.kind,
      size: bytes.length,
      ...(f.kind === 'image' && f.preview ? { preview: f.preview } : {}),
    })
  }
  const body = JSON.stringify(parts)
  return { files, body, digest: hash(body) }
}

export async function loadParts(account: string, id: string, digest: string) {
  const row = await one(
    'SELECT body FROM personal_files WHERE account=? AND job=? AND digest=?',
    account,
    id,
    digest,
  )
  if (!row || hash(row.body) !== digest) throw Error('ATTACHMENT_EXPIRED')
  return JSON.parse(row.body) as Part[]
}
export async function cleanFiles() {
  await rows(
    "DELETE FROM personal_files WHERE created<? OR EXISTS (SELECT 1 FROM jobs WHERE jobs.account=personal_files.account AND jobs.id=personal_files.job AND jobs.status NOT IN ('queued','running','writing'))",
    Date.now() - 86400000,
  )
}
