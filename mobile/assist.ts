import Constants, { ExecutionEnvironment } from 'expo-constants'
import { Linking, Platform } from 'react-native'
import { farStep } from './phoneRules'

// Present only in an installed Android build that was made with assistant.plugin.js.
export const assistReady =
  Platform.OS === 'android' &&
  !!Constants.expoConfig?.extra?.assist &&
  Constants.executionEnvironment !== ExecutionEnvironment.StoreClient
const scheme = 'timifi-assist://'
let last = ''
// The panel hands its conversation to the app with a private address. A notification about a
// step for this phone also names the step, and a word that proves the tap.
export function onContinue(open: (room: string, step?: string, go?: string) => void) {
  if (!assistReady) return () => {}
  let alive = true
  const use = (url?: string | null) => {
    // The first address stays the same for the life of the screen, so it counts once.
    if (!alive || !url || url === last) return
    const far = farStep(url)
    const room = far?.room || (url.startsWith(scheme) && url.match(/room\/([a-f0-9-]{36})/)?.[1])
    if (!room) return
    last = url
    open(room, far?.step, far?.go)
  }
  void Linking.getInitialURL().then(use)
  const listener = Linking.addEventListener('url', ({ url }) => use(url))
  return () => {
    alive = false
    listener.remove()
  }
}
// The gesture was used again while the panel is open.
export function onAgain(run: () => void) {
  const listener = Linking.addEventListener('url', ({ url }) => {
    if (url.startsWith(scheme + 'again')) run()
  })
  return () => listener.remove()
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
