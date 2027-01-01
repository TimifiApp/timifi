import { requireOptionalNativeModule } from 'expo'
import { PermissionsAndroid, Platform } from 'react-native'
import { uuid } from './net'
import { phonePrompt } from './phoneRules'

type Port = {
  startLive(id: string): void
  stopLive(id: string): void
  muteLive(id: string, muted: boolean): void
  cutLive(id: string): void
  playLive(id: string, chunk: string): void
  addListener(name: string, read: (frame: { id: string; data: string }) => void): { remove(): void }
}
const native = Platform.OS === 'android' ? requireOptionalNativeModule<Port>('TimifiPhone') : null
export const liveSupported = !!native?.startLive
export async function microphone() {
  if (
    !native ||
    (await phonePrompt.request(() =>
      PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO),
    )) !== 'granted'
  )
    throw Error('mic')
}
export async function sound(send: (pcm: string) => void) {
  const id = uuid()
  const port = native!
  const listener = port.addListener('onLiveAudio', (frame) => {
    if (frame.id === id) send(frame.data)
  })
  try {
    port.startLive(id)
  } catch (err) {
    listener.remove()
    throw err
  }
  return {
    mute: (value: boolean) => port.muteLive(id, value),
    play: (data: string) => port.playLive(id, data),
    cut: () => port.cutLive(id),
    close: () => {
      listener.remove()
      port.stopLive(id)
    },
  }
}
