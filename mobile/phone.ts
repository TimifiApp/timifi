import { requireOptionalNativeModule } from 'expo'
import { AppState, PermissionsAndroid, type Permission } from 'react-native'
import { assistReady } from './assist'
import { keep } from './keep'
import { api, NetworkError, serverNow, uuid, type Job, type User } from './net'
import { phoneBlock, passiveRead, onlyOnce, type Outcome, type PhoneBlock } from './phoneRules'

type Native = {
  screenPhoto: () => Promise<{ data: string; preview: string } | null>
  googleSignIn: (audience: string, nonce: string) => Promise<string | null>
  run: (tool: string, input: string, allowed: boolean) => Promise<string>
  who: (ref: string) => Promise<{ name?: string; number?: string; error?: string }>
  isAssistant: () => boolean
  openApp: (room: string) => void
  readAnswer: (text: string, language: string) => Promise<string>
  stopAnswer: () => void
  installUpdate: (code: number, sha: string, bytes: number) => Promise<string>
  inPanel?: () => boolean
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
type Own = { device: string; off?: boolean; handsFree?: boolean; readAloud?: boolean }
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
  serverNow,
)
export const phone = {
  possible: !!native,
  screenPhoto: () => native!.screenPhoto(),
  googleSignIn: (audience: string, nonce: string) => native!.googleSignIn(audience, nonce),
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
  get handsFree() {
    return own().handsFree !== false
  },
  set handsFree(value: boolean) {
    keep.write('phone', { ...own(), handsFree: value })
  },
  get readAloud() {
    return own().readAloud !== false
  },
  set readAloud(value: boolean) {
    keep.write('phone', { ...own(), readAloud: value })
  },
  readAnswer: (text: string, lang: string) => native!.readAnswer(text, lang),
  stopAnswer: () => native?.stopAnswer(),
  installUpdate: (code: number, sha: string, bytes: number) =>
    native!.installUpdate(code, sha, bytes),
  canListen: () => !!native && own().handsFree !== false && native.isAssistant(),
  isAssistant: () => !!native?.isAssistant(),
  openApp: (room: string) => native?.openApp(room),
  inPanel: () => native?.inPanel?.() ?? false,
  closePanel: () => native?.closePanel(),
  async readyToRead(block: PhoneBlock) {
    const permission = needs[block.tool]
    const granted =
      !permission ||
      (await PermissionsAndroid.check(('android.permission.' + permission) as Permission))
    return granted && AppState.currentState === 'active' && phone.on && phone.isThis(block)
  },
  async perform(token: string, job: Job, block: PhoneBlock, passive = false): Promise<Job> {
    // Off-screen checks may be interrupted by an app switch or revoked permission.
    // Do not save such a cancellation as a completed phone action.
    const execute = async () => {
      const active = () => phone.on && phone.isThis(block) && job.version > serverNow()
      if (!active()) throw Error('inactive')
      const permission = needs[block.tool]
      const allowed = passive
        ? await phone.readyToRead(block)
        : !permission ||
          (await PermissionsAndroid.request(('android.permission.' + permission) as Permission)) ===
            PermissionsAndroid.RESULTS.GRANTED
      // The cached card may have been cancelled elsewhere while permission was open.
      const current = await api<Job>('jobs/' + job.id, token)
      const pending = phoneBlock(current, serverNow())
      if (
        !active() ||
        (passive &&
          (!allowed || !pending || !passiveRead(pending) || AppState.currentState !== 'active')) ||
        current.version !== job.version ||
        !pending ||
        pending.device !== block.device ||
        pending.tool !== block.tool ||
        pending.confirm !== block.confirm ||
        JSON.stringify(pending.args) !== JSON.stringify(block.args)
      )
        throw Error('inactive')
      const result = await native!.run(block.tool, JSON.stringify(block.args), allowed)
      return { ok: !('error' in JSON.parse(result)), result }
    }
    const outcome = passive ? await execute() : await once(job.id + ':' + job.version, execute)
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
