import { tr, uiAlign, uiEnd } from './locale.ts'
import React, { useContext, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { Btn, Icon, Notice, T, dim, edge, ink, s } from './kit'
import { Accent } from './identity'
import { api, NetworkError, serverNow, type Job } from './net'
import { phone } from './phone'
import { phoneBlock, type PhoneBlock } from './phoneRules'
import { Glyph, ltr } from './SettingsUI'

type Props = { job: Job; token: string; update: (job: Job) => void }
export function PhoneTask(props: Props) {
  const block = phoneBlock(props.job, serverNow())
  if (!block) return null
  if (!phone.isThis(block))
    return (
      <T style={s.sub}>
        {tr('این کار روی گوشی‌ای انجام می‌شود که پیام را از آن فرستادی: ')}
        {tr(block.title)}
      </T>
    )
  // Every step has its own version, and starts with a clean state.
  return <Step key={props.job.version} {...props} block={block} />
}
const words: Record<string, { icon: string; go: string }> = {
  call: { icon: 'call', go: tr('تماس بگیر') },
  sms: { icon: 'chat', go: tr('بفرست') },
}
function Step({ job, token, update, block }: Props & { block: PhoneBlock }) {
  const color = useContext(Accent)
  const [state, set] = useState<'ask' | 'busy'>(block.confirm ? 'ask' : 'busy'),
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
  const refuse = () =>
    act(() =>
      api<Job>('jobs/' + job.id + '/decision', token, { approve: false, version: job.version }),
    )
  useEffect(() => {
    alive.current = true
    if (!block.confirm) void start()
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
      <View style={[s.row, { gap: 7 }]} accessibilityLiveRegion="polite">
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
        backgroundColor: 'white',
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
          {!!person?.error && <T style={{ fontSize: 13, color: '#A9362F' }}>{person.error}</T>}
        </View>
      </View>
      {lines.map((line, i) => (
        <T
          key={i}
          selectable
          style={{
            backgroundColor: '#F7F8FB',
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
          style={{ minHeight: 40, paddingVertical: 5, borderWidth: 0, backgroundColor: '#F4F5F9' }}
          go={() => void refuse()}
        />
      </View>
    </View>
  )
}
