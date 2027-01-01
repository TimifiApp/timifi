import { requireOptionalNativeModule } from 'expo'
import { AppState, PermissionsAndroid, Platform, type Permission } from 'react-native'
import { assistReady } from './assist'
import { keep } from './keep'
import { api, NetworkError, serverNow, url, uuid, type Job, type User } from './net'
import { isFa, tr } from './locale.ts'
import {
  assistMode,
  type AssistMode,
  phoneBlock,
  passiveRead,
  onlyOnce,
  phoneConsent,
  phonePrompt,
  reminderScopes,
  type Outcome,
  type PhoneBlock,
} from './phoneRules'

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
  canInstallUpdate: () => boolean
  updatePermission: () => Promise<boolean>
  cancelUpdate: () => void
  addListener: (
    name: 'onUpdateProgress',
    read: (event: { code: number; attempt: number; percent: number }) => void,
  ) => { remove(): void }
  inPanel?: () => boolean
  closePanel: () => void
  // Missing in a build from before requests could come from other devices.
  link?: (server: string, api: string, words: string) => Promise<string>
  unlink?: () => void
  tapped?: (step: string, go: string) => boolean
  dismiss?: (job: string) => void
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
type Own = {
  device: string
  off?: boolean
  handsFree?: boolean
  realtime?: boolean
  readAloud?: boolean
  farScope?: string
}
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
// The notification is shown while the app is closed, so its words are kept on the phone.
const words = () =>
  JSON.stringify({
    channel: isFa ? 'درخواست از دستگاه‌های دیگر' : 'Requests from other devices',
    hidden: isFa ? 'تیمیفی یک درخواست دارد' : 'Timifi has a request',
    call: isFa ? 'تماس با {name}؟' : 'Call {name}?',
    sms: isFa ? 'پیامک به {name}؟' : 'Text {name}?',
    callNow: tr('تماس بگیر'),
    send: tr('بفرست'),
    run: tr('انجام بده'),
    no: tr('نه'),
    titles: Object.fromEntries(titles.map((t) => [t, tr(t)])),
  })
const titles = [
  ...['جست‌وجوی مخاطب', 'تماس‌های اخیر', 'تماس تلفنی', 'ارسال پیامک', 'نوشتن ایمیل'],
  ...['جست‌وجوی برنامه', 'باز کردن برنامه', 'تنظیم زنگ', 'شروع تایمر', 'دیدن تقویم'],
  ...['رویداد تقویم', 'باز کردن نقشه', 'کنترل پخش', 'صدای گوشی', 'چراغ‌قوه'],
  ...['تنظیمات گوشی', 'وضعیت گوشی'],
]
const consent = phoneConsent()
const reminders = () => keep.read<string[]>('phone-reminders') || []
function remember(scope: string | undefined, enabled: boolean) {
  if (scope) keep.write('phone-reminders', reminderScopes(reminders(), scope, enabled))
}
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
  // Requests that the same account makes on the web or another device.
  farPossible: (me: User) => !!native?.link && !!me.phonePush,
  remind: (me: User) =>
    phone.on && phone.farPossible(me) && !phone.far(me) && reminders().includes(me.scope),
  dismissReminder: (me: User) => remember(me.scope, false),
  far: (me: User) => phone.on && consent.allowed(own().farScope, me.scope),
  linkAttempt: consent.start,
  allowContacts: () =>
    phonePrompt
      .request(() => PermissionsAndroid.request('android.permission.READ_CONTACTS' as Permission))
      .catch(() => {}),
  // Also runs at every start, because Google may change the address of the phone.
  async link(token: string, me: User, attempt: number) {
    if (!consent.current(attempt) || !phone.on || !me.scope) return
    const device = own().device
    const { Manufacturer = '', Model = '' } = Platform.constants as {
      Manufacturer?: string
      Model?: string
    }
    const sub = await native!.link!(me.phonePush!, url, words())
    if (!consent.current(attempt) || !phone.on) return
    await api('phone', token, {
      device,
      name: (Model.toLowerCase().startsWith(Manufacturer.toLowerCase())
        ? Model
        : Manufacturer + ' ' + Model
      )
        .trim()
        .slice(0, 60),
      tools,
      sub: JSON.parse(sub),
    })
    if (!consent.current(attempt)) {
      await api('phone', token, { device, sub: null }).catch(() => {})
      return
    }
    if (keep.write('phone', { ...own(), farScope: me.scope })) remember(me.scope, false)
  },
  // Without its keys the phone cannot read a request, even when the server is out of reach.
  async unlink(token: string) {
    const device = own().device
    phone.signedOut(false)
    await api('phone', token, { device, sub: null })
  },
  signedOut(remind = true) {
    if (!native?.link) return
    consent.revoke()
    const { off, handsFree, realtime, readAloud, farScope } = own()
    remember(farScope, remind && !off)
    if (!keep.write('phone', { device: uuid(), off, handsFree, realtime, readAloud }))
      keep.drop('phone')
    native.unlink?.()
  },
  tapped: (step: string, go: string) => !!native?.tapped?.(step, go),
  dismiss: (job: string) => native?.dismiss?.(job),
  get launchMode() {
    return assistMode(own())
  },
  set launchMode(mode: AssistMode) {
    keep.write('phone', { ...own(), handsFree: mode !== 'manual', realtime: mode === 'live' })
  },
  get readAloud() {
    return own().readAloud !== false
  },
  set readAloud(value: boolean) {
    keep.write('phone', { ...own(), readAloud: value })
  },
  readAnswer: (text: string, lang: string) => native!.readAnswer(text, lang),
  stopAnswer: () => native?.stopAnswer(),
  canInstallUpdate: () => native!.canInstallUpdate(),
  updatePermission: () => native!.updatePermission(),
  cancelUpdate: () => native?.cancelUpdate(),
  async installUpdate(
    code: number,
    sha: string,
    bytes: number,
    progress: (attempt: number, percent: number) => void,
  ) {
    const sub = native!.addListener('onUpdateProgress', (event) => {
      if (code === event.code) progress(event.attempt, event.percent)
    })
    try {
      return await native!.installUpdate(code, sha, bytes)
    } finally {
      sub.remove()
    }
  },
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
    phone.dismiss(job.id)
    // Off-screen checks may be interrupted by an app switch or revoked permission.
    // Do not save such a cancellation as a completed phone action.
    const execute = async () => {
      const active = () => phone.on && phone.isThis(block) && job.version > serverNow()
      if (!active()) throw Error('inactive')
      const permission = needs[block.tool]
      const allowed = passive
        ? await phone.readyToRead(block)
        : !permission ||
          (await phonePrompt.request(() =>
            PermissionsAndroid.request(('android.permission.' + permission) as Permission),
          )) === PermissionsAndroid.RESULTS.GRANTED
      // The cached card may have been cancelled elsewhere while permission was open.
      const current = await api<Job>('jobs/' + job.id + (block.remote ? '?onPhone=1' : ''), token)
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
