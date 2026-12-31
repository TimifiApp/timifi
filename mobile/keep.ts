import { File, Paths } from 'expo-file-system'
import { Platform } from 'react-native'
import { storageKey } from './net'

// Larger state than the secure store can hold, in the private folder of the app.
// On the web it lives as long as the tab, like the sign-in itself.
const web = Platform.OS === 'web'
const file = (name: string) => new File(Paths.document, storageKey + '.' + name + '.json')
export const keep = {
  read<T>(name: string): T | null {
    try {
      const text = web ? sessionStorage.getItem(storageKey + '.' + name) : file(name).textSync()
      return text ? JSON.parse(text) : null
    } catch {
      return null
    }
  },
  write(name: string, value: unknown) {
    try {
      const text = JSON.stringify(value)
      if (web) sessionStorage.setItem(storageKey + '.' + name, text)
      else {
        const f = file(name)
        // A crash in the middle of a write must not lose the messages that wait here.
        const next = file(name + '.next')
        next.create({ overwrite: true })
        next.writeSync(text)
        next.moveSync(f, { overwrite: true })
      }
      return true
    } catch {
      return false
    }
  },
  drop(name: string) {
    try {
      if (web) sessionStorage.removeItem(storageKey + '.' + name)
      else if (file(name).exists) file(name).delete()
    } catch {}
  },
}
