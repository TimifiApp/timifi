import React, { useState, useEffect, useContext } from 'react'
import { View, ActivityIndicator } from 'react-native'
import { Accent } from './identity'
import { api, NetworkError } from './net'
import { Btn, T, s, dim } from './kit'
import { Choice, Pane, Surface, ui } from './SettingsUI'
type Counts = {
  calls: number
  measured: number
  input: number
  output: number
  cached: number
  reasoning: number
}
type Report = {
  today: number
  since: number | null
  lifetime: Counts
  entries: (Counts & { date: number; model: string })[]
}
const periods = { day: 'امروز', week: '۷ روز', month: '۳۰ روز', all: 'کل' }
const format = (n: number) => n.toLocaleString('fa-IR')
function sum(entries: Counts[]) {
  const counts = { calls: 0, measured: 0, input: 0, output: 0, cached: 0, reasoning: 0 }
  for (const e of entries) for (const k of Object.keys(counts) as (keyof Counts)[]) counts[k] += e[k]
  return counts
}
export function Usage({
  token,
  back,
  logout,
}: {
  token: string
  back?: () => void
  logout: () => void
}) {
  const accent = useContext(Accent)
  const [period, select] = useState<keyof typeof periods>('week')
  const [report, set] = useState<Report>()
  const [error, fail] = useState('')
  const [reload, refresh] = useState(0)
  useEffect(() => {
    let live = true
    api<Report>('usage', token)
      .then((v) => {
        if (live) set(v)
      })
      .catch((err) => {
        if (!live) return
        if (err instanceof NetworkError && err.status === 401) return logout()
        fail('دریافت گزارش ممکن نشد.')
      })
    return () => {
      live = false
    }
  }, [token, reload])
  if (!report)
    return (
      <Pane title="مصرف · Usage" back={back} error={error}>
        {error ? (
          <Btn
            icon="retry"
            label="دوباره تلاش کن"
            go={() => {
              fail('')
              refresh((n) => n + 1)
            }}
          />
        ) : (
          <ActivityIndicator color={accent} />
        )}
      </Pane>
    )
  const day = 86400000
  const first = report.today - { day: 0, week: 6, month: 29, all: 29 }[period] * day
  const entries = report.entries.filter((e) => e.date >= first)
  const stats = period === 'all' ? report.lifetime : sum(entries)
  const total = stats.input + stats.output
  const row = (label: string, n: number, color?: string) => (
    <View style={[s.row, { gap: 8 }]}>
      {color && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />}
      <T style={[ui.hint, { flex: 1 }]}>{label}</T>
      <T bold>{format(n)}</T>
    </View>
  )
  const models = [...new Set(entries.map((x) => x.model))]
  return (
    <Pane title="مصرف · Usage" back={back}>
      <Choice label="بازهٔ مصرف" labels={periods} value={period} change={select} disabled={false} />
      <View style={[ui.panel, { backgroundColor: accent + '0C', borderRadius: 22, gap: 10 }]}>
        <T style={ui.hint}>مجموع توکن‌ها</T>
        <T bold style={{ fontSize: 31, lineHeight: 46, color: accent }}>
          {stats.calls && !stats.measured ? '—' : format(total)}
        </T>
        <View
          style={{
            flexDirection: 'row-reverse',
            height: 9,
            overflow: 'hidden',
            backgroundColor: accent + '14',
            borderRadius: 9,
          }}
        >
          {!!total && (
            <>
              <View style={{ flex: stats.input, backgroundColor: accent }} />
              <View style={{ flex: stats.output, backgroundColor: '#11A797' }} />
            </>
          )}
        </View>
        {row('ورودی', stats.input, accent)}
        {row('خروجی', stats.output, '#11A797')}
      </View>
      {stats.calls ? (
        <Surface>
          <View style={ui.panel}>
            {row('فراخوانی مدل', stats.calls)}
            {row('از ورودی، کش‌شده', stats.cached)}
            {!!stats.reasoning && row('از خروجی، استدلال', stats.reasoning)}
            {stats.measured < stats.calls && (
              <T style={ui.hint}>
                برای {format(stats.calls - stats.measured)} فراخوانی، مدل تعداد توکن گزارش نکرده است.
              </T>
            )}
          </View>
        </Surface>
      ) : (
        <T style={ui.hint}>در این بازه هنوز مصرفی ثبت نشده.</T>
      )}
      {period !== 'all' && models.length > 0 && (
        <View style={{ gap: 9 }}>
          <T bold style={ui.title}>
            مصرف هر مدل
          </T>
          {models.map((model) => {
            const tally = sum(entries.filter((x) => x.model === model))
            return (
              <View key={model} style={s.row}>
                <T style={{ color: dim, flex: 1, writingDirection: 'ltr', textAlign: 'right' }}>
                  {model}
                </T>
                <T bold>{format(tally.input + tally.output)}</T>
              </View>
            )
          })}
        </View>
      )}
      <T style={ui.hint}>
        ساعت تهران · ورودی شامل دستورها و سابقهٔ ارسالی است. کش و استدلال در جمع دوباره حساب نمی‌شوند. هر
        پیام ممکن است چند بار مدل را فراخوانی کند.
      </T>
      {report.since !== null && (
        <T style={ui.hint}>
          شروع ثبت مصرف {new Date(report.since).toLocaleDateString('fa-IR', { timeZone: 'Asia/Tehran' })}
        </T>
      )}
    </Pane>
  )
}
