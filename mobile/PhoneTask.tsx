import { useTheme } from './theme'
import { isFa, tr, uiAlign, uiEnd } from './locale.ts'
import React, { useContext, useEffect, useRef, useState } from 'react'
import { AppState, ActivityIndicator, View } from 'react-native'
import { Btn, Icon, Notice, T } from './kit'
import { Accent } from './identity'
import { api, NetworkError, serverNow, type Job } from './net'
import { phone } from './phone'
import { passiveRead, phoneBlock, type PhoneBlock } from './phoneRules'
import { Glyph, ltr } from './SettingsUI'

type Props = {
  job: Job
  token: string
  update: (job: Job) => void
  // The user already tapped yes for this step on its notification.
  approved?: boolean
}
export function PhoneTask(props: Props) {
  const { s, surface } = useTheme()
  const block = phoneBlock(props.job, serverNow())
  if (!block) return null
  if (!phone.isThis(block) && block.remote) return <Elsewhere {...props} block={block} />
  if (!phone.isThis(block))
    return (
      <T style={[s.sub, { backgroundColor: surface, padding: 9, borderRadius: 12 }]}>
        {tr('این کار روی گوشی‌ای انجام می‌شود که پیام را از آن فرستادی: ')}
        {tr(block.title)}
      </T>
    )
  // Every step has its own version, and starts with a clean state.
  return <Step key={props.job.version + (props.approved ? '-go' : '')} {...props} block={block} />
}
// Asked for here, done on the phone.
function Elsewhere({ job, token, update, block }: Props & { block: PhoneBlock }) {
  const theme = useTheme()
  const { s, dim } = theme
  const color = useContext(Accent)
  const [busy, set] = useState(false),
    [error, fail] = useState('')
  const name = block.phone || (isFa ? 'گوشی' : 'your phone')
  const text = block.confirm
    ? isFa
      ? 'اعلان را روی ' + name + ' بزن'
      : 'Tap the notification on ' + name
    : isFa
      ? 'در حال پرسیدن از ' + name
      : 'Asking ' + name
  async function cancel() {
    set(true)
    fail('')
    try {
      update(
        await api<Job>('jobs/' + job.id + '/decision', token, {
          approve: false,
          version: job.version,
        }),
      )
    } catch (e) {
      // The phone may have answered at the same moment.
      if ((e as NetworkError).status === 409)
        await api<Job>('jobs/' + job.id, token).then(update, () => {})
      else fail((e as Error).message)
      set(false)
    }
  }
  return (
    <View
      testID="phone-elsewhere"
      accessibilityLiveRegion="polite"
      style={{ gap: 8, backgroundColor: theme.surface, padding: 11, borderRadius: 14 }}
    >
      <View style={[s.row, { gap: 9 }]}>
        <ActivityIndicator size="small" color={color} style={{ transform: [{ scale: 0.75 }] }} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T style={{ fontSize: 14 }}>{text}</T>
          <T style={s.sub}>{tr(block.title)}</T>
        </View>
        <Btn
          label={tr('لغو')}
          color={dim}
          disabled={busy}
          style={{ minHeight: 36, paddingVertical: 4, borderWidth: 0 }}
          go={() => void cancel()}
        />
      </View>
      {!!error && <T style={{ fontSize: 13, color: theme.red }}>{error}</T>}
    </View>
  )
}
// Google may deliver the notification late. The open app shows the same request.
export function WaitingHere({
  jobs,
  room,
  go,
}: {
  jobs: Job[]
  room: string
  go: (room: string) => void
}) {
  const job = jobs.find((j) => {
    const block = j.room !== room && phoneBlock(j, serverNow())
    return block && block.remote && block.confirm && phone.isThis(block)
  })
  if (!job) return null
  return (
    <Btn
      icon="phone"
      label={
        (isFa ? 'درخواست برای این گوشی: ' : 'For this phone: ') + tr(phoneBlock(job, 0)!.title)
      }
      go={() => go(job.room)}
    />
  )
}
// Keep an already authorized read moving when its conversation is not mounted.
// A permission dialog, confirmation or write always stays in the visible thread.
export function OtherPhoneReads({
  jobs,
  room,
  token,
  update,
}: Omit<Props, 'job'> & { jobs: Job[]; room: string }) {
  const attempted = useRef(new Set<string>())
  const latest = useRef(jobs)
  latest.current = jobs
  useEffect(() => {
    if (!phone.on) return
    let disposed = false
    const resume = async () => {
      for (const job of jobs) {
        if (disposed || AppState.currentState !== 'active') return
        const block = phoneBlock(job, serverNow())
        if (!block || job.room === room || !passiveRead(block) || !phone.isThis(block)) continue
        const key = job.id + ':' + job.version
        if (attempted.current.has(key)) continue
        try {
          attempted.current.add(key)
          if (!(await phone.readyToRead(block)) || disposed) continue
          const next = await phone.perform(token, job, block, true)
          if (latest.current.some((j) => j.id === job.id && j.version === job.version)) update(next)
        } catch {
          // The visible step can retry delivery. Never open a permission dialog here.
        } finally {
          attempted.current.delete(key)
        }
      }
    }
    void resume()
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void resume()
    })
    return () => {
      disposed = true
      subscription.remove()
    }
  }, [jobs, room, token])
  return null
}
const words: Record<string, { icon: string; go: string }> = {
  call: { icon: 'call', go: tr('تماس بگیر') },
  sms: { icon: 'chat', go: tr('بفرست') },
}
function Step({ job, token, update, block, approved }: Props & { block: PhoneBlock }) {
  const theme = useTheme()
  const { dim, edge, ink, s } = theme
  const color = useContext(Accent)
  const [state, set] = useState<'ask' | 'busy'>(block.confirm && !approved ? 'ask' : 'busy'),
    [error, fail] = useState(''),
    [person, find] = useState<{ name?: string; number?: string; error?: string }>()
  const alive = useRef(true)
  // Trying again repeats the same choice, so a refusal can never turn into a call.
  const again = useRef<(() => void) | undefined>(undefined)
  const personal = block.tool === 'call' || block.tool === 'sms'
  async function act(run: () => Promise<Job>) {
    again.current = () => void act(run)
    set('busy')
    fail('')
    try {
      const next = await run()
      if (alive.current) update(next)
    } catch (e) {
      if (alive.current)
        fail(e instanceof NetworkError ? e.message : tr('نتیجه به دستیار نرسید. دوباره امتحان کن.'))
    }
  }
  const start = () => act(() => phone.perform(token, job, block))
  const refuse = () => {
    phone.dismiss(job.id)
    return act(() =>
      api<Job>('jobs/' + job.id + '/decision', token, { approve: false, version: job.version }),
    )
  }
  useEffect(() => {
    alive.current = true
    if (!block.confirm || approved) void start()
    else if (personal)
      void phone.who(String(block.args.to)).then(
        (p) => alive.current && find(p),
        () => alive.current && find({ error: tr('شمارهٔ این مخاطب پیدا نشد.') }),
      )
    return () => {
      alive.current = false
    }
  }, [])
  if (error)
    return (
      <Notice
        text={error}
        {...(again.current ? { action: tr('تلاش دوباره'), go: again.current } : {})}
      />
    )
  if (state === 'busy')
    return (
      <View
        style={[s.row, { gap: 7, backgroundColor: theme.surface, padding: 9, borderRadius: 12 }]}
        accessibilityLiveRegion="polite"
      >
        <ActivityIndicator size="small" color={color} style={{ transform: [{ scale: 0.75 }] }} />
        <T style={s.sub}>{tr(block.title)}…</T>
      </View>
    )
  const { icon, go } = words[block.tool] || { icon: 'phone', go: tr('انجام بده') }
  const name = person?.name || (person?.number ? '' : '…')
  const title = !personal
    ? tr(block.title)
    : block.tool === 'call'
      ? tr('تماس با ') + (name || tr('این شماره'))
      : tr('پیامک به ') + (name || tr('این شماره'))
  const lines = personal
    ? block.tool === 'sms'
      ? [String(block.args.text)]
      : []
    : Object.values(block.args).map(String)
  return (
    <View
      testID="phone-card"
      style={{
        alignSelf: uiEnd,
        width: '100%',
        maxWidth: 480,
        gap: 10,
        padding: 12,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: color + '28',
        backgroundColor: theme.surface,
      }}
    >
      <View style={[s.row, { gap: 10 }]}>
        <Glyph name={icon} size={38} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T bold style={{ fontSize: 15 }}>
            {title}
          </T>
          {!!person?.number && (
            <T selectable style={[ltr, { fontSize: 13, color: dim, textAlign: uiAlign }]}>
              {person.number}
            </T>
          )}
          {!!person?.error && <T style={{ fontSize: 13, color: theme.red }}>{person.error}</T>}
        </View>
      </View>
      {lines.map((line, i) => (
        <T
          key={i}
          selectable
          style={{
            backgroundColor: theme.soft,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: edge,
            paddingHorizontal: 11,
            paddingVertical: 8,
            fontSize: 14,
            lineHeight: 24,
            color: ink,
          }}
        >
          {line}
        </T>
      ))}
      <View style={[s.row, { gap: 6 }]}>
        <Btn
          primary
          icon={block.tool === 'sms' ? 'send' : block.tool === 'call' ? 'call' : 'check'}
          label={go}
          disabled={personal && !person?.number}
          style={{ minHeight: 40, paddingVertical: 5 }}
          go={() => {
            if ((job.until || 0) > serverNow()) void start()
            else fail(tr('مهلت این درخواست تمام شده است.'))
          }}
        />
        <Btn
          label={tr('نه')}
          color={dim}
          style={{
            minHeight: 40,
            paddingVertical: 5,
            borderWidth: 0,
            backgroundColor: theme.muted,
          }}
          go={() => void refuse()}
        />
      </View>
    </View>
  )
}
