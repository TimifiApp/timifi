import Constants, { ExecutionEnvironment } from 'expo-constants'
import { Linking, Platform } from 'react-native'

// Present only in an installed Android build that was made with assistant.plugin.js.
export const assistReady =
  Platform.OS === 'android' &&
  !!Constants.expoConfig?.extra?.assist &&
  Constants.executionEnvironment !== ExecutionEnvironment.StoreClient
const started = (url?: string | null) => !!url && url.startsWith('timifi-assist://')
let opened = false
export function onAssist(run: () => void) {
  if (!assistReady) return () => {}
  let alive = true
  const open = (url?: string | null) => {
    if (alive && started(url)) run()
  }
  // The first address stays the same for the life of the app, so it counts once.
  if (!opened)
    void Linking.getInitialURL().then((url) => {
      if (!alive || opened) return
      opened = true
      open(url)
    })
  const listener = Linking.addEventListener('url', ({ url }) => open(url))
  return () => {
    alive = false
    listener.remove()
  }
}
// The person chooses the assistant in the system screen. An app cannot choose itself.
export async function chooseAssistant() {
  for (const screen of [
    'android.settings.VOICE_INPUT_SETTINGS',
    'android.settings.MANAGE_DEFAULT_APPS_SETTINGS',
  ])
    try {
      await Linking.sendIntent(screen)
      return true
    } catch {}
  return false
}
