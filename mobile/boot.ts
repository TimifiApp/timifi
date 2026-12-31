import { Platform } from 'react-native'
import { File, Paths } from 'expo-file-system'
import { reloadAppAsync } from 'expo'
const key = 'timifi.ui.language'
const web = Platform.OS === 'web'
const file = () => new File(Paths.document, key)
export type UiChoice = 'fa' | 'en' | 'auto'
const load = (): UiChoice => {
  try {
    const requested = web ? new URLSearchParams(location.search).get('lang') : null
    if (requested === 'fa' || requested === 'en') {
      const url = new URL(location.href)
      url.searchParams.delete('lang')
      history.replaceState(history.state, '', url.href)
      return requested
    }
    const v = web ? localStorage.getItem(key) : file().textSync()
    if (v === 'fa' || v === 'en') return v
  } catch {}
  return 'auto'
}
export const currentChoice = load()
;(globalThis as { timifiLanguage?: UiChoice }).timifiLanguage = currentChoice
export async function switchLanguage(v: UiChoice) {
  if (web) {
    localStorage.setItem(key, v)
    window.location.reload()
  } else {
    const f = file()
    f.create({ overwrite: true })
    f.writeSync(v)
    await reloadAppAsync()
  }
}
