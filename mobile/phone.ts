import { requireOptionalNativeModule } from 'expo'
import { PermissionsAndroid, type Permission } from 'react-native'
import { assistReady } from './assist'
import { keep } from './keep'
import { api, NetworkError, uuid, type Job, type User } from './net'
import { onlyOnce, type Outcome, type PhoneBlock } from './phoneRules'

type Native = {
  run: (tool: string, input: string, allowed: boolean) => Promise<string>
  who: (ref: string) => Promise<{ name?: string; number?: string; error?: string }>
  isAssistant: () => boolean
  openApp: (room: string) => void
  closePanel: () => void
}
const native = assistReady ? requireOptionalNativeModule<Native>('TimifiPhone') : null
// Asked by the system at the first use, never all at once.
const needs: Record<string, string> = {
  contacts: 'READ_CONTACTS',
  calls: 'READ_CALL_LOG',
  agenda: 'READ_CALENDAR',
  call: 'CALL_PHONE',
  sms: 'SEND_SMS',
}
const tools = [
  ...Object.keys(needs),
  ...['email', 'apps', 'open', 'alarm', 'timer', 'event', 'map', 'media', 'volume', 'torch'],
  ...['settings', 'status'],
]
type Own = { device: string; off?: boolean }
function own(): Own {
  const saved = keep.read<Own>('phone')
  if (saved?.device) return saved
  const made = { device: uuid() }
  keep.write('phone', made)
  return made
}
const once = onlyOnce(
  () => keep.read<Record<string, Outcome | null>>('phone-steps') || {},
  (r) => keep.write('phone-steps', r),
)
export const phone = {
  possible: !!native,
  get on() {
    return !!native && !own().off
  },
  set on(value: boolean) {
    keep.write('phone', { ...own(), off: !value })
  },
  isThis: (block: PhoneBlock) => !!native && own().device === block.device,
  // Goes with a message, so the assistant knows what this phone can do for it.
  offer: (me: User) => (me.phone && phone.on ? { device: own().device, tools } : undefined),
  who: (ref: string) => native!.who(ref),
  isAssistant: () => !!native?.isAssistant(),
  openApp: (room: string) => native?.openApp(room),
  closePanel: () => native?.closePanel(),
  async perform(token: string, job: Job, block: PhoneBlock): Promise<Job> {
    const outcome = await once(job.id + ':' + job.version, async () => {
      const permission = needs[block.tool]
      const allowed =
        !permission ||
        (await PermissionsAndroid.request(('android.permission.' + permission) as Permission)) ===
          PermissionsAndroid.RESULTS.GRANTED
      const result = await native!.run(block.tool, JSON.stringify(block.args), allowed)
      return { ok: !('error' in JSON.parse(result)), result }
    })
    for (let attempt = 1; ; attempt++)
      try {
        return await api<Job>('jobs/' + job.id + '/phone', token, {
          device: block.device,
          version: job.version,
          ok: outcome.ok,
          result: outcome.result.slice(0, 8000),
        })
      } catch (e) {
        const { status } = e as NetworkError
        // The first try may have arrived although its answer did not.
        if (status === 409) return api<Job>('jobs/' + job.id, token)
        if (status || attempt === 3) throw e
        await new Promise((ok) => setTimeout(ok, 1500 * attempt))
      }
  },
}
