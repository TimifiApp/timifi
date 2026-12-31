import { tr } from './locale.ts'
import * as Docs from 'expo-document-picker'
import * as Photos from 'expo-image-picker'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { File, Paths } from 'expo-file-system'
import type { Upload } from './net'
export type Source = 'camera' | 'photo' | 'file'
export async function pickFiles(source: Source, max: number): Promise<Upload[]> {
  if (source === 'file') {
    const result = await Docs.getDocumentAsync({
      type: '*/*',
      copyToCacheDirectory: true,
      multiple: true,
    })
    if (result.canceled) return []
    if (result.assets.length > max) throw Error(tr('برای هر پیام حداکثر ۳ پیوست انتخاب کن.'))
    const list: Upload[] = []
    for (const data of result.assets) {
      const item = new File(data.uri)
      try {
        if (item.size > 4194304) throw Error(tr('حجم فایل بیشتر از ۴ مگابایت است.'))
        list.push({
          kind: /\.pdf$/i.test(data.name) ? 'pdf' : 'text',
          name: data.name,
          data: await item.base64(),
        })
      } finally {
        try {
          if (
            item.uri.startsWith(Paths.cache.uri + '/') ||
            (Paths.cache.uri.endsWith('/') && item.uri.startsWith(Paths.cache.uri))
          )
            item.delete()
        } catch {}
      }
    }
    return list
  }
  const camera = source === 'camera'
  if (camera && !(await Photos.requestCameraPermissionsAsync()).granted)
    throw Error(tr('دسترسی دوربین را فعال کن.'))
  const options: Photos.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 1,
    allowsEditing: false,
    exif: false,
  }
  const result = camera
    ? await Photos.launchCameraAsync(options)
    : await Photos.launchImageLibraryAsync({
        ...options,
        allowsMultipleSelection: max > 1,
        selectionLimit: max,
      })
  if (result.canceled) return []
  if (result.assets.length > max) throw Error(tr('حداکثر ۳ پیوست انتخاب کن.'))
  const list: Upload[] = []
  for (const image of result.assets) {
    async function resize(limit: number, compress: number) {
      const ctx = ImageManipulator.manipulate(image.uri)
      if (Math.max(image.width, image.height) > limit)
        ctx.resize(image.width >= image.height ? { width: limit } : { height: limit })
      const ref = await ctx.renderAsync()
      try {
        const out = await ref.saveAsync({ format: SaveFormat.JPEG, compress, base64: true })
        try {
          new File(out.uri).delete()
        } catch {}
        if (!out.base64) throw Error(tr('عکس خوانده نشد.'))
        return out.base64
      } finally {
        ref.release()
        ctx.release()
      }
    }
    list.push({
      kind: 'image',
      name: (image.fileName || 'photo').replace(/\.[^.]+$/, '') + '.jpg',
      data: await resize(1660, 0.82),
      preview: await resize(128, 0.63),
    })
  }
  return list
}
// Native gallery and file pickers return local URIs. Clipboard files exist only on web.
export async function prepareLocal(_input: globalThis.File[], _max: number): Promise<Upload[]> {
  return []
}
