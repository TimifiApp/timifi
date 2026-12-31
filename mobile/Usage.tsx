import { useTheme } from './theme'
import { tr, uiLocale, uiAlign, isFa } from './locale.ts'
import React, { useState, useEffect, useContext } from 'react'
import { View, Pressable, ActivityIndicator, Platform } from 'react-native'
import { Accent } from './identity'
import { api, NetworkError } from './net'
import { Btn, T, Icon } from './kit'
import { Choice, Pane, Surface } from './SettingsUI'
type Counts = {
  calls: number
  measured: number
  input: number
  output: number
  cached: number
  reasoning: number
}
type Bin = Counts & { date: number }
type Call = {
  id: string
  request: string | null
  title: string | null
  date: number
  model: string
  effort: 'low' | 'medium' | 'high' | null
  source: string | null
  input: number | null
  output: number | null
  cached: number | null
  reasoning: number | null
}
type Report = {
  recent?: Call[]
  now: number
  hourly: Bin[]
  daily: Bin[]
  weekly: Bin[]
  monthly: Bin[]
  today: number
  since: number | null
  lifetime: Counts
  entries: (Counts & { date: number; model: string })[]
}
const periods = { day: tr('امروز'), week: tr('۷ روز'), month: tr('۳۰ روز'), all: tr('کل') }
const format = (n: number) => n.toLocaleString(uiLocale)
function sum(entries: Counts[]) {
  const counts = { calls: 0, measured: 0, input: 0, output: 0, cached: 0, reasoning: 0 }
  for (const e of entries)
    for (const k of Object.keys(counts) as (keyof Counts)[]) counts[k] += e[k]
  return counts
}
const groupLabels = { weekly: tr('هفتگی'), monthly: tr('ماهانه') }
type Period = keyof typeof periods
type Interval = 'hourly' | 'daily' | keyof typeof groupLabels
const calendar = (date: number, opts: Intl.DateTimeFormatOptions) =>
  new Date(date).toLocaleDateString(uiLocale, { timeZone: 'Asia/Tehran', ...opts })
const hourOf = (date: number) => Math.floor((date + 12600000) / 3600000) % 24
function timeLabel(date: number, unit: Interval, long = false) {
  if (unit === 'hourly')
    return (
      (long ? tr('ساعت ') : '') +
      String(hourOf(date))
        .padStart(2, '0')
        .replace(/[0-9]/g, (n) => format(+n)) +
      (long ? ':۰۰' : '')
    )
  if (unit === 'monthly')
    return calendar(date, { month: 'short', year: long ? 'numeric' : undefined })
  if (unit === 'weekly' && long)
    return tr('هفتهٔ ') + calendar(date, { day: 'numeric', month: 'long', year: 'numeric' })
  return calendar(
    date,
    long
      ? { day: 'numeric', month: 'long', weekday: 'long' }
      : { month: 'numeric', day: 'numeric' },
  )
}
function axis(n: number) {
  if (n < 10000) return format(n)
  const base = n >= 1e6 ? 1e6 : 1000
  return format(Math.round((n / base) * 10) / 10) + (base === 1000 ? 'K' : 'M')
}
const value = (v: Counts) => (v.calls > 0 && !v.measured ? '—' : format(v.input + v.output))
function Chart({
  report,
  period,
  group,
  change,
  stats,
}: {
  report: Report
  period: Period
  group: keyof typeof groupLabels
  change: (g: keyof typeof groupLabels) => void
  stats: Counts
}) {
  const theme = useTheme()
  const { ink, edge, s, dim } = theme
  const accent = useContext(Accent)
  const second = accent.toUpperCase() === '#087667' ? '#E79B3A' : '#16AE9E'
  const unit: Interval = period === 'all' ? group : period === 'day' ? 'hourly' : 'daily'
  const [index, pick] = useState<number | null>(null)
  const [offset, move] = useState(0)
  const bins = report[unit] ?? []
  const count = period === 'all' ? 12 : period === 'week' ? 7 : period === 'day' ? 24 : 30
  const end = bins.length - offset,
    items = bins.slice(Math.max(0, end - count), end)
  const peak = Math.max(1, ...items.map((b) => b.input + b.output))
  const base = 10 ** Math.floor(Math.log10(peak))
  const ceiling = Math.max(2, (Math.ceil((peak / base) * 2) / 2) * base)
  const selected = index === null ? undefined : items[index]
  const shown = selected || stats
  const height = 135
  const page = (by: number) => {
    move(offset + by)
    pick(null)
  }
  const arrows = period === 'all' && bins.length > count
  const arrow = (by: number, label: string, enable: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={!enable}
      onPress={() => page(by)}
      style={{ height: 36, width: 34, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon name={by > 0 ? 'next' : 'prev'} color={enable ? ink : edge} size={17} />
    </Pressable>
  )
  const ticks =
    items.length <= 7
      ? items.map((_, i) => i)
      : Array.from({ length: 5 }, (_, i) => Math.round(((items.length - 1) * i) / 4))
  return (
    <View
      style={{
        borderRadius: 22,
        borderWidth: 1,
        borderColor: edge,
        padding: 15,
        gap: 8,
        backgroundColor: theme.surface,
      }}
    >
      <View style={[s.row, { alignItems: 'flex-start' }]}>
        <View style={{ flex: 1, gap: 3 }}>
          <T style={{ color: dim, fontSize: 13 }}>
            {selected ? timeLabel(selected.date, unit, true) : tr('مجموع توکن‌ها')}
          </T>
          <T
            bold
            style={{ color: ink, fontSize: 27, lineHeight: 39 }}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {value(shown)}
          </T>
        </View>
        {selected ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('نمایش مجموع بازه')}
            onPress={() => pick(null)}
            style={[
              s.row,
              { padding: 7, gap: 5, backgroundColor: accent + '0D', borderRadius: 11 },
            ]}
          >
            <Icon name="undo" size={15} color={accent} />
            <T style={{ color: accent, fontSize: 12 }}>{tr('مجموع')}</T>
          </Pressable>
        ) : period === 'all' ? (
          <View
            style={[s.row, { borderRadius: 11, gap: 2, padding: 3, backgroundColor: theme.muted }]}
          >
            {(Object.keys(groupLabels) as (keyof typeof groupLabels)[]).map((g) => (
              <Pressable
                key={g}
                accessibilityRole="radio"
                accessibilityState={{ checked: g === group }}
                accessibilityLabel={groupLabels[g]}
                onPress={() => change(g)}
                style={{
                  paddingHorizontal: 9,
                  paddingVertical: 6,
                  borderRadius: 9,
                  backgroundColor: g === group ? theme.surface : 'transparent',
                }}
              >
                <T bold={g === group} style={{ fontSize: 12, color: g === group ? accent : dim }}>
                  {groupLabels[g]}
                </T>
              </Pressable>
            ))}
          </View>
        ) : (
          <T style={{ fontSize: 12, color: dim, paddingTop: 3 }}>
            {unit === 'hourly' ? tr('ساعتی') : tr('روزانه')}
          </T>
        )}
      </View>
      {arrows && (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {arrow(count, tr('بازهٔ قدیمی‌تر'), end > count)}
          <T style={{ flex: 1, textAlign: 'center', fontSize: 12, color: dim }}>
            {calendar(items[0].date, { year: 'numeric', month: 'long' })} {tr('تا')}{' '}
            {calendar(items.at(-1)!.date, { year: 'numeric', month: 'long' })}
          </T>
          {arrow(-count, tr('بازهٔ جدیدتر'), offset > 0)}
        </View>
      )}
      {items.length > 0 && (
        <View style={{ paddingLeft: 38, marginTop: 7, direction: 'ltr' }}>
          <View style={{ height }}>
            {[1, 0.5, 0].map((r) => (
              <View
                key={r}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: height * r,
                  borderBottomWidth: 1,
                  borderColor: theme.edge,
                }}
              >
                <T
                  style={{
                    position: 'absolute',
                    fontSize: 10,
                    color: dim,
                    textAlign: 'left',
                    writingDirection: 'ltr',
                    width: 37,
                    left: -38,
                    top: -9,
                  }}
                >
                  {axis(ceiling * r)}
                </T>
              </View>
            ))}
            <View style={{ flexDirection: 'row', height }}>
              {items.map((b, i) => {
                const total = b.input + b.output
                const label = timeLabel(b.date, unit, true)
                const future = b.date > report.now
                const barH = total ? Math.max(3, (height * total) / ceiling) : 0
                const missing = b.calls > 0 && !b.measured
                const active = index === i
                return (
                  <Pressable
                    key={b.date}
                    disabled={future}
                    accessibilityRole="button"
                    accessibilityLabel={
                      label + '، ' + (missing ? tr('بدون گزارش') : value(b) + tr(' توکن'))
                    }
                    accessibilityState={{ selected: active, disabled: future }}
                    onPress={() => pick(active ? null : i)}
                    {...(Platform.OS === 'web' ? { title: label + ' · ' + value(b) } : {})}
                    style={(v) => ({
                      flex: 1,
                      height,
                      justifyContent: 'flex-end',
                      alignItems: 'center',
                      borderRadius: 7,
                      backgroundColor: active
                        ? accent + '0E'
                        : (v as { hovered?: boolean }).hovered && !future
                          ? theme.muted
                          : 'transparent',
                      opacity: index === null || active ? 1 : 0.38,
                    })}
                  >
                    {total > 0 ? (
                      <View
                        style={{
                          borderRadius: items.length > 12 ? 3 : 6,
                          width: items.length > 12 ? '70%' : '56%',
                          maxWidth: 30,
                          height: barH,
                          overflow: 'hidden',
                          backgroundColor: accent,
                        }}
                      >
                        <View
                          style={{ height: (barH * b.output) / total, backgroundColor: second }}
                        />
                      </View>
                    ) : (
                      <View
                        style={{
                          width: missing ? 6 : 4,
                          height: missing ? 6 : 3,
                          borderRadius: 3,
                          backgroundColor: future
                            ? theme.edge
                            : missing
                              ? '#E7A132'
                              : active
                                ? accent
                                : theme.edge,
                        }}
                      />
                    )}
                  </Pressable>
                )
              })}
            </View>
          </View>
          <View style={{ height: 24, flexDirection: 'row', marginTop: 5 }}>
            {ticks.map((i, j) => (
              <T
                key={i}
                numberOfLines={1}
                style={{
                  position: 'absolute',
                  fontSize: 10,
                  color: dim,
                  width: 48,
                  textAlign: 'center',
                  left: (((i + 0.5) / items.length) * 100 + '%') as `${number}%`,
                  marginLeft: items.length > 8 && j === ticks.length - 1 ? -32 : -24,
                }}
              >
                {timeLabel(items[i].date, unit)}
              </T>
            ))}
          </View>
        </View>
      )}
      <View style={[s.row, { gap: 16, borderTopWidth: 1, borderColor: edge, paddingTop: 11 }]}>
        {(
          [
            [tr('ورودی'), shown.input, accent],
            [tr('خروجی'), shown.output, second],
          ] as const
        ).map(([label, n, tint]) => (
          <View key={label} style={[s.row, { gap: 6, flex: 1 }]}>
            <View style={{ width: 8, height: 8, borderRadius: 3, backgroundColor: tint }} />
            <T style={{ color: dim, fontSize: 13 }}>{label}</T>
            <T bold numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1, fontSize: 14 }}>
              {shown.calls && !shown.measured ? '—' : format(n)}
            </T>
          </View>
        ))}
      </View>
      {selected && (
        <T style={{ color: dim, fontSize: 12 }}>
          {format(selected.calls)} {tr('فراخوانی')}
          {selected.measured < selected.calls
            ? ' · ' + format(selected.calls - selected.measured) + tr(' بدون گزارش')
            : ''}
        </T>
      )}
    </View>
  )
}
function RecentCalls({ items }: { items: Call[] }) {
  const { s, ui, dim } = useTheme()
  const [detail, open] = useState('')
  const [limit, more] = useState(5)
  const levels = isFa
    ? { low: 'کم', medium: 'متوسط', high: 'زیاد' }
    : { low: 'Low', medium: 'Medium', high: 'High' }
  if (!items.length) return null
  return (
    <View style={{ gap: 9 }}>
      <T bold style={ui.title}>
        {isFa ? 'آخرین فراخوانی‌ها' : 'Recent calls'}
      </T>
      <Surface>
        {items.slice(0, limit).map((item) => {
          const selected = detail === item.id
          const time = new Date(item.date).toLocaleString(uiLocale, {
            timeZone: 'Asia/Tehran',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
          const effort = item.effort
            ? levels[item.effort]
            : isFa
              ? 'تلاش ثبت نشده'
              : 'Effort unknown'
          const total =
            item.input === null || item.output === null ? '—' : format(item.input + item.output)
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityState={{ expanded: selected }}
              onPress={() => open(selected ? '' : item.id)}
              style={{ paddingVertical: 11, paddingHorizontal: 14, gap: 4 }}
            >
              <View style={s.row}>
                <T style={{ flex: 1, fontSize: 13, writingDirection: 'ltr', textAlign: uiAlign }}>
                  {item.model}
                </T>
                <T style={{ fontSize: 12, color: dim }}>{effort}</T>
                <T bold style={{ fontSize: 13 }}>
                  {total}
                </T>
              </View>
              <View style={s.row}>
                <T numberOfLines={1} style={[ui.hint, { flex: 1 }]}>
                  {item.title || item.request?.slice(0, 8) || '—'}
                </T>
                <T style={ui.hint}>{time}</T>
              </View>
              {selected && (
                <>
                  <T style={ui.hint}>
                    {item.input === null
                      ? isFa
                        ? 'تعداد توکن گزارش نشد.'
                        : 'Tokens unavailable.'
                      : [
                          isFa ? 'ورودی' : 'Input',
                          format(item.input),
                          isFa ? '· خروجی' : '· Output',
                          format(item.output ?? 0),
                          isFa ? '· کش' : '· Cached',
                          format(item.cached ?? 0),
                          isFa ? '· استدلال' : '· Reasoning',
                          format(item.reasoning ?? 0),
                        ].join(' ')}
                  </T>
                  {!!item.source && (
                    <T style={ui.hint}>
                      {item.source === 'room'
                        ? isFa
                          ? 'انتخاب گفتگو'
                          : 'Chat override'
                        : isFa
                          ? 'پیش‌فرض حساب'
                          : 'Account default'}{' '}
                      · {item.request?.slice(0, 8)}
                    </T>
                  )}
                </>
              )}
            </Pressable>
          )
        })}
      </Surface>
      {limit < items.length && (
        <Pressable
          accessibilityRole="button"
          onPress={() => more((n) => n + 10)}
          style={{ alignSelf: 'center', padding: 10 }}
        >
          <T style={ui.hint}>{isFa ? 'نمایش بیشتر' : 'Show more'}</T>
        </Pressable>
      )}
    </View>
  )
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
  const { s, ui, dim } = useTheme()
  const accent = useContext(Accent)
  const [period, select] = useState<keyof typeof periods>('week')
  const [group, change] = useState<keyof typeof groupLabels>('monthly')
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
        fail(tr('دریافت گزارش ممکن نشد.'))
      })
    return () => {
      live = false
    }
  }, [token, reload])
  if (!report)
    return (
      <Pane title={tr('مصرف · Usage')} back={back} error={error}>
        {error ? (
          <Btn
            icon="retry"
            label={tr('دوباره تلاش کن')}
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
    <Pane title={tr('مصرف · Usage')} back={back}>
      <Choice
        label={tr('بازهٔ مصرف')}
        labels={periods}
        value={period}
        change={select}
        disabled={false}
      />
      <Chart
        key={period + group}
        stats={stats}
        report={report}
        period={period}
        group={group}
        change={change}
      />
      {stats.calls ? (
        <Surface>
          <View style={ui.panel}>
            {row(tr('فراخوانی مدل'), stats.calls)}
            {row(tr('از ورودی، کش‌شده'), stats.cached)}
            {!!stats.reasoning && row(tr('از خروجی، استدلال'), stats.reasoning)}
            {stats.measured < stats.calls && (
              <T style={ui.hint}>
                {tr('برای ')}
                {format(stats.calls - stats.measured)}{' '}
                {tr('فراخوانی، مدل تعداد توکن گزارش نکرده است.')}
              </T>
            )}
          </View>
        </Surface>
      ) : (
        <T style={ui.hint}>{tr('در این بازه هنوز مصرفی ثبت نشده.')}</T>
      )}
      {period !== 'all' && models.length > 0 && (
        <View style={{ gap: 9 }}>
          <T bold style={ui.title}>
            {tr('مصرف هر مدل در بازه')}
          </T>
          {models.map((model) => {
            const tally = sum(entries.filter((x) => x.model === model))
            return (
              <View key={model} style={s.row}>
                <T style={{ color: dim, flex: 1, writingDirection: 'ltr', textAlign: uiAlign }}>
                  {model}
                </T>
                <T bold>{value(tally)}</T>
              </View>
            )
          })}
        </View>
      )}
      <RecentCalls
        key={period}
        items={(report.recent ?? []).filter((item) => period === 'all' || item.date >= first)}
      />
      <T style={ui.hint}>{tr('زمان تهران · کش و استدلال در جمع دوباره حساب نمی‌شوند.')}</T>
      {report.since !== null && (
        <T style={ui.hint}>
          {tr('شروع ثبت مصرف ')}
          {new Date(report.since).toLocaleDateString(uiLocale, { timeZone: 'Asia/Tehran' })}
        </T>
      )}
    </Pane>
  )
}
