import { tr } from './locale.ts'
import type { Upload } from './net'
import type { Source } from './pickFiles'
function encoded(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(Error(tr('فایل خوانده نشد.')))
    reader.readAsDataURL(file)
  })
}
export async function prepareLocal(files: File[], max: number) {
  if (files.length > max) throw Error(tr('برای هر پیام حداکثر ۳ پیوست انتخاب کن.'))
  const list: Upload[] = []
  for (const file of files) {
    if (!file.size) throw Error(tr('فایل خالی است.'))
    if (file.type.startsWith('image/')) {
      if (!/^image\/(jpeg|png|webp|heic|heif|avif)$/i.test(file.type))
        throw Error(tr('عکس JPG، PNG یا WebP انتخاب کن.'))
      if (file.size > 20 * 1024 * 1024) throw Error(tr('عکس کوچک‌تری انتخاب کن.'))
      const pic = new Image(),
        url = URL.createObjectURL(file)
      try {
        pic.src = url
        await pic.decode()
        function render(limit: number, quality: number) {
          const canvas = document.createElement('canvas')
          const scale = Math.min(1, limit / Math.max(pic.naturalWidth, pic.naturalHeight))
          canvas.width = Math.max(1, Math.round(pic.naturalWidth * scale))
          canvas.height = Math.max(1, Math.round(pic.naturalHeight * scale))
          const ctx = canvas.getContext('2d')!
          ctx.fillStyle = '#FFFFFF'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          ctx.drawImage(pic, 0, 0, canvas.width, canvas.height)
          return canvas.toDataURL('image/jpeg', quality).split(',')[1]
        }
        list.push({
          name: file.name.replace(/\.[^.]+$/, '') + '.jpg',
          kind: 'image',
          data: render(1660, 0.82),
          preview: render(128, 0.63),
        })
      } catch {
        throw Error(tr('عکس باز نشد. یک عکس JPG یا PNG انتخاب کن.'))
      } finally {
        URL.revokeObjectURL(url)
      }
    } else {
      if (file.size > 4194304) throw Error(tr('حداکثر حجم ۴ مگابایت است.'))
      list.push({
        name: file.name,
        kind: /\.pdf$/i.test(file.name) ? 'pdf' : 'text',
        data: await encoded(file),
      })
    }
  }
  return list
}
export async function pickFiles(source: Source, max: number): Promise<Upload[]> {
  const input = document.createElement('input')
  input.type = 'file'
  input.multiple = max > 1 && source !== 'camera'
  input.accept =
    source === 'file'
      ? '.pdf,.txt,.md,.json,.csv,.xml,.yaml,.yml,.py,.js,.jsx,.ts,.tsx,.sql,.css,.html,.java,.go,.rs,.cpp,.h,.c,.srt,.log'
      : 'image/*'
  if (source === 'camera') input.setAttribute('capture', 'environment')
  return new Promise((resolve, reject) => {
    input.onchange = () => {
      prepareLocal(Array.from(input.files || []), max).then(resolve, reject)
    }
    input.oncancel = () => resolve([])
    input.click()
  })
}
