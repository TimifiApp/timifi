import React, { memo, useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Busy, Hero, Icon, Notice, T, dim, green, red, s } from './kit'
import { fa, live, type Job, type Step, type Turn } from './net'
import { Cards } from './Cards'

export const Bubble = ({ text }: { text: string }) => (
  <View style={styles.bubble}>
    <T style={{ color: 'white', lineHeight: 24 }} selectable>
      {fa(text)}
    </T>
  </View>
)
// The assistant writes plain text. Bold marks and list dashes are the only format it slips in.
function Rich({ text }: { text: string }) {
  return (
    <View style={{ flex: 1, gap: 4 }}>
      {text.split(/\n+/).map((line, i) => {
        const item = /^\s*[-*•]\s+/.exec(line)
        return (
          <T key={i} selectable style={{ lineHeight: 26, paddingRight: item ? 10 : 0 }}>
            {(item ? '• ' + line.slice(item[0].length) : line).split(/\*\*(.+?)\*\*/).map((part, k) =>
              k % 2 ? (
                <T key={k} bold>
                  {part}
                </T>
              ) : (
                part
              ),
            )}
          </T>
        )
      })}
    </View>
  )
}
export function Progress({ steps = [], title }: { steps?: Step[]; title?: string }) {
  const [seconds, tick] = useState(0)
  useEffect(() => {
    const from = Date.now()
    const t = setInterval(() => tick(Math.floor((Date.now() - from) / 1000)), 1000)
    return () => clearInterval(t)
  }, [])
  const past = steps.filter((x) => x.state !== 'run').slice(-4),
    now = steps.filter((x) => x.state === 'run')
  const current = now.length
    ? now.map((x) => x.title).join(' و ')
    : title || (steps.length ? 'جمع‌بندی پاسخ' : 'در حال بررسی')
  return (
    <View style={{ flex: 1, gap: 5 }}>
      {past.map((x, i) => (
        <View key={i} style={[s.row, { gap: 7 }]}>
          <View style={styles.mark}>
            <Icon
              name={x.state === 'ok' ? 'check' : 'close'}
              size={13}
              color={x.state === 'ok' ? green : red}
            />
          </View>
          <T numberOfLines={1} style={[s.sub, { flex: 1 }]}>
            {fa(x.title)}
          </T>
        </View>
      ))}
      <View style={[s.row, { gap: 7, minHeight: 24 }]}>
        <View style={styles.mark}>
          <Busy size={14} />
        </View>
        <T accessibilityLiveRegion="polite" numberOfLines={2} style={{ flexShrink: 1, fontSize: 13.5 }}>
          {fa(current)}…
        </T>
        {seconds >= 5 && <T style={{ fontSize: 12, color: dim }}>{fa(seconds)} ثانیه</T>}
      </View>
    </View>
  )
}
type Props = {
  job: Job
  last: boolean
  disabled: boolean
  send: (i: Turn) => Promise<boolean>
  decide: (j: Job, yes: boolean) => void
  reload: (id: string) => void
}
const writing = (j: Job) => (['approved', 'writing'].includes(j.status) ? 'در حال ثبت' : undefined)
// Typing in the composer redraws the screen. Finished answers stay as they are.
export const Message = memo(function Message({ job, last, disabled, send, decide, reload }: Props) {
  const text = job.output?.text || ''
  const receipt = job.status === 'done' && job.output?.blocks.some((b) => b.type === 'receipt')
  const again =
    last && job.retry ? { action: 'دوباره بفرست', go: () => void send(job.retry!), disabled } : {}
  return (
    <>
      <Bubble text={job.input} />
      {live(job) ? (
        <View style={styles.answer}>
          <Hero size={22} />
          <Progress steps={job.steps} title={writing(job)} />
        </View>
      ) : job.status === 'failed' ? (
        <Notice tone="error" text={text} {...again} />
      ) : ['cancelled', 'expired'].includes(job.status) ? (
        <Notice tone="info" text={text} {...again} />
      ) : receipt ? (
        <Notice tone="ok" text={text} />
      ) : (
        <View style={styles.answer}>
          <Hero size={22} />
          <Rich text={text} />
        </View>
      )}
      <Cards job={job} disabled={disabled} send={send} decide={decide} reload={reload} />
    </>
  )
})
const styles = StyleSheet.create({
  answer: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 8 },
  mark: { width: 16, alignItems: 'center' },
  bubble: {
    alignSelf: 'flex-start',
    backgroundColor: green,
    paddingHorizontal: 14,
    paddingVertical: 8,
    maxWidth: '86%',
    borderRadius: 18,
    borderBottomLeftRadius: 5,
  },
})
