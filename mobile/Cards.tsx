import { useTheme } from './theme'
import { tr, uiDir, uiEnd } from './locale.ts'
import { visibleCards } from './chatRules'
import { DataTable } from './DataTable'
import { Review } from './Review'
import { reviewBlock } from './permissionRules'
import { Accent } from './identity'
import React, { useContext, useEffect, useState } from 'react'
import { Linking, Pressable, View, TextInput, ScrollView } from 'react-native'
import { T, Btn, Icon, Notice, Sheet } from './kit'
import { digits, fa, serverNow, type Turn, type Job } from './net'
type Item = { id: string; title: string; details: string[]; left?: number }
type Field = {
  // Set by a shortcut action. A form written by the assistant has only labels.
  name?: string
  label: string
  kind: 'text' | 'code' | 'number' | 'count' | 'choice'
  options?: string[]
  optional?: boolean
}
type Action = { key: string; label: string; fields: Field[] }
type Props = {
  job: Job
  disabled: boolean
  send: (i: Turn) => Promise<boolean>
  decide: (j: Job, yes: boolean) => void
}
const complete = (f: Field, v: string) =>
  v.trim() ? f.kind !== 'number' || Number.isFinite(Number(v)) : !!f.optional
function Entry({
  field: f,
  value,
  set,
  max = 99,
}: {
  field: Field
  value: string
  set: (v: string) => void
  max?: number
}) {
  const { s } = useTheme()
  if (f.kind === 'count') {
    const n = Number(value) || 1
    return (
      <View style={s.row}>
        <T style={{ flex: 1 }}>{f.label}</T>
        <Btn
          round
          icon="minus"
          label={tr('کم کردن')}
          disabled={n <= 1}
          go={() => set(String(n - 1))}
        />
        <T bold style={{ minWidth: 24, textAlign: 'center' }}>
          {fa(n)}
        </T>
        <Btn
          round
          icon="plus"
          label={tr('زیاد کردن')}
          disabled={n >= max}
          go={() => set(String(n + 1))}
        />
      </View>
    )
  }
  const numeric = f.kind === 'number' || f.kind === 'code'
  return (
    <View style={{ gap: 5 }}>
      <T bold style={{ fontSize: 14 }}>
        {f.label}
        {f.optional ? tr(' (اختیاری)') : ''}
      </T>
      {f.kind === 'choice' ? (
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {f.options?.map((v, k) => (
            <Btn key={k} label={v} primary={value === v} go={() => set(v)} />
          ))}
        </View>
      ) : (
        <TextInput
          style={s.field}
          maxLength={f.kind === 'code' ? 20 : 280}
          value={numeric ? fa(value) : value}
          keyboardType={
            f.kind === 'number' ? 'decimal-pad' : f.kind === 'code' ? 'number-pad' : 'default'
          }
          accessibilityLabel={f.label}
          onChangeText={(v) =>
            set(
              f.kind === 'number'
                ? digits(v)
                    .replace('٫', '.')
                    .replace(/[^0-9.-]/g, '')
                : f.kind === 'code'
                  ? digits(v).replace(/\D/g, '')
                  : v,
            )
          }
        />
      )}
    </View>
  )
}
function Items({
  items,
  search,
  empty,
  action,
  send,
  disabled,
}: {
  items: Item[]
  search?: string
  empty?: string
  action?: Action
  send: Props['send']
  disabled: boolean
}) {
  const { s, edge, dim } = useTheme()
  const accent = useContext(Accent)
  const [q, query] = useState(''),
    [item, select] = useState<Item | null>(null),
    [values, fill] = useState<string[]>([])
  const normalize = (x: string) =>
    digits(x).replace(/[\s‌]/g, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک')
  const list = items.filter((i) =>
    normalize([i.id, i.title, ...i.details].join(' ')).includes(normalize(q)),
  )
  return (
    <View>
      {!!search && (
        <View
          style={[
            s.row,
            {
              borderWidth: 1,
              borderColor: edge,
              borderRadius: 12,
              paddingHorizontal: 11,
              marginBottom: 3,
            },
          ]}
        >
          <Icon name="find" color={dim} size={16} />
          <TextInput
            style={[
              s.field,
              {
                borderWidth: 0,
                flex: 1,
                minWidth: 0,
                minHeight: 40,
                paddingHorizontal: 0,
                paddingVertical: 6,
                fontSize: 14,
                writingDirection: uiDir,
                backgroundColor: 'transparent',
              },
            ]}
            value={q}
            onChangeText={query}
            placeholderTextColor={dim}
            placeholder={search}
            accessibilityLabel={search}
          />
        </View>
      )}
      {!list.length && <T style={s.sub}>{empty || tr('موردی پیدا نشد.')}</T>}
      {list.map((i, n) => {
        const open = !!action && i.left !== 0
        return (
          <Pressable
            key={i.id}
            accessibilityRole={open ? 'button' : undefined}
            accessibilityLabel={open ? action.label + '، ' + i.title : undefined}
            disabled={disabled || !open}
            onPress={() => {
              select(i)
              fill(action!.fields.map((f) => (f.kind === 'count' ? '1' : '')))
            }}
            style={({ pressed }) => [
              s.row,
              s.sep,
              n === list.length - 1 && { borderBottomWidth: 0 },
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <View style={{ flex: 1 }}>
              <T bold style={{ fontSize: 14, color: i.left === 0 ? dim : undefined }}>
                {fa(i.title)}
              </T>
              <T style={s.sub}>{fa(i.details.join(' · '))}</T>
            </View>
            {open && <Icon name="next" size={17} color={accent} />}
          </Pressable>
        )
      })}
      {item && action && (
        <Sheet title={action.label} close={() => select(null)}>
          <View>
            <T bold>{fa(item.title)}</T>
            <T style={s.sub}>{fa(item.details.join(' · '))}</T>
          </View>
          {action.fields.map((f, k) => (
            <Entry
              key={k}
              field={f}
              value={values[k]}
              max={item.left}
              set={(v) => fill((a) => a.map((old, x) => (x === k ? v : old)))}
            />
          ))}
          <Btn
            label={tr('ادامه و بازبینی')}
            primary
            style={{ alignSelf: uiEnd }}
            icon="back"
            disabled={disabled || !action.fields.every((f, k) => complete(f, values[k]))}
            go={() => {
              select(null)
              void send({
                kind: 'action',
                key: action.key,
                item: item.id,
                values: Object.fromEntries(action.fields.map((f, k) => [f.name!, values[k]])),
              })
            }}
          />
        </Sheet>
      )}
    </View>
  )
}
function Grid({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return <DataTable rows={[headers, ...rows].map((row) => row.map(fa))} size={13} compact />
}
function Sources({ items }: { items: { url: string; title: string }[] }) {
  const { dim, s } = useTheme()
  return (
    <View style={{ gap: 4 }}>
      {items.map((x) => (
        <Pressable
          key={x.url}
          accessibilityRole="link"
          accessibilityLabel={x.title}
          hitSlop={4}
          onPress={() => void Linking.openURL(x.url).catch(() => {})}
          style={({ pressed }) => [s.row, { minHeight: 32, gap: 7, opacity: pressed ? 0.6 : 1 }]}
        >
          <Icon name="globe" size={15} color={dim} />
          <T numberOfLines={1} style={[s.sub, { flexShrink: 1 }]}>
            {x.title}
          </T>
          <T numberOfLines={1} style={{ fontSize: 12, color: dim, writingDirection: 'ltr' }}>
            {x.url.split('/')[2].replace(/^www\./, '')}
          </T>
        </Pressable>
      ))}
    </View>
  )
}
function Chart({ points, unit }: { points: { label: string; value: number }[]; unit: string }) {
  const { dim, s } = useTheme()
  const [asGrid, toggle] = useState(false)
  const accent = useContext(Accent)
  const max = Math.max(...points.map((p) => p.value), 0.001)
  const [w, width] = useState(300)
  const barWidth = Math.max(37, Math.floor(w / points.length))
  return (
    <View style={{ gap: 8 }} onLayout={(e) => width(e.nativeEvent.layout.width)}>
      {asGrid ? (
        <Grid headers={[tr('عنوان'), unit]} rows={points.map((x) => [x.label, String(x.value)])} />
      ) : (
        <ScrollView horizontal contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
          <View style={[s.row, { gap: 0, alignItems: 'flex-end', height: 150 }]}>
            {points.map((x, k) => (
              <View
                key={k}
                accessibilityLabel={x.label + ' ' + fa(x.value) + ' ' + unit}
                style={{ width: barWidth, alignItems: 'center', gap: 5 }}
              >
                <T style={{ fontSize: 11 }} numberOfLines={1}>
                  {fa(x.value)}
                </T>
                <View
                  style={{
                    width: Math.min(26, barWidth * 0.55),
                    height: Math.max(2, (96 * x.value) / max),
                    borderRadius: 6,
                    backgroundColor: x.value === max ? accent : accent + '80',
                  }}
                />
                <T style={{ color: dim, fontSize: 10.5 }} numberOfLines={1}>
                  {barWidth < 42 && x.label.length > 5 ? x.label[0] : fa(x.label)}
                </T>
              </View>
            ))}
          </View>
        </ScrollView>
      )}
      <Btn
        label={asGrid ? tr('نمودار') : tr('نمایش جدول')}
        icon={asGrid ? 'chart' : 'report'}
        style={{
          alignSelf: 'center',
          minHeight: 36,
          borderWidth: 0,
          backgroundColor: 'transparent',
        }}
        go={() => toggle(!asGrid)}
      />
    </View>
  )
}
function Form({
  fields,
  send,
  disabled,
}: {
  fields: Field[]
  send: Props['send']
  disabled: boolean
}) {
  const { s } = useTheme()
  const [values, fill] = useState<string[]>(fields.map(() => '')),
    [sent, mark] = useState(false)
  const set = (index: number, value: string) =>
    fill((a) => a.map((v, i) => (i === index ? value : v)))
  if (sent) return <Notice tone="ok" text={tr('اطلاعات فرستاده شد.')} />
  return (
    <View style={{ gap: 12 }}>
      {fields.map((f, i) => (
        <Entry key={i} field={f} value={values[i]} set={(v) => set(i, v)} />
      ))}
      <T style={s.sub}>{tr('رمز و کد ورود را در گفتگو ننویس.')}</T>
      <Btn
        primary
        label={tr('ارسال پاسخ')}
        icon="send"
        style={{ alignSelf: uiEnd }}
        disabled={disabled || !fields.every((f, i) => complete(f, values[i]))}
        go={() => {
          mark(true)
          void send({
            kind: 'text',
            text: fields.map((f, i) => f.label + ' · ' + values[i]).join('\n'),
          }).then((ok) => {
            if (!ok) mark(false)
          })
        }}
      />
    </View>
  )
}
function Deadline({ until }: { until: number }) {
  const { s } = useTheme()
  const [now, tick] = useState(serverNow)
  const left = Math.max(0, Math.ceil((until - now) / 1000))
  useEffect(() => {
    if (!left) return
    const timer = setInterval(() => tick(serverNow()), 1000)
    return () => clearInterval(timer)
  }, [!!left])
  return (
    <T style={[s.sub, { fontSize: 12 }]}>
      {left
        ? tr('مهلت تأیید ') + fa(Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'))
        : tr('مهلت تأیید تمام شد. درخواست را دوباره بفرست.')}
    </T>
  )
}
export function Cards({ job, disabled, send, decide }: Props) {
  const { dim, s } = useTheme()
  const accent = useContext(Accent)
  if (reviewBlock(job)) return <Review job={job} disabled={disabled} decide={decide} />
  const cards = visibleCards(job)
  if (!cards.length) return null
  return (
    <View style={s.card}>
      {cards.map((b, i) => {
        if (b.type === 'mcpReceipt')
          return (
            <View key={i} style={{ gap: 6 }}>
              <View style={s.row}>
                <Icon name="check" size={18} />
                <T bold>{b.service}</T>
                <T
                  selectable
                  style={[
                    s.sub,
                    { flex: 1, textAlign: 'left', direction: 'ltr', writingDirection: 'ltr' },
                  ]}
                >
                  {b.tool}
                </T>
              </View>
              {!!b.result && (
                <T selectable style={{ fontSize: 14, lineHeight: 24 }}>
                  {b.result}
                </T>
              )}
            </View>
          )
        if (b.type === 'items') return <Items key={i} {...b} disabled={disabled} send={send} />
        if (b.type === 'sources') return <Sources key={i} items={b.items} />
        if (b.type === 'table') return <Grid key={i} headers={b.headers} rows={b.rows} />
        if (b.type === 'form')
          return <Form key={i} fields={b.fields} send={send} disabled={disabled} />
        if (b.type === 'chart') return <Chart key={i} points={b.points} unit={b.unit} />
        if (b.type === 'metric')
          return (
            <View key={i} style={s.row}>
              {b.rows.map(([k, v]: string[], j: number) => (
                <View
                  key={j}
                  style={{
                    backgroundColor: accent + '10',
                    borderRadius: 13,
                    paddingHorizontal: 11,
                    paddingVertical: 8,
                    flex: 1,
                  }}
                >
                  <T style={{ fontSize: 12, color: dim }}>{k}</T>
                  <T bold style={{ fontSize: 15, color: accent }}>
                    {fa(v)}
                  </T>
                </View>
              ))}
            </View>
          )
        if (['summary', 'confirmation', 'receipt'].includes(b.type))
          return (
            <View key={i}>
              {b.title && (
                <View style={s.row}>
                  {b.type === 'receipt' && <Icon name="check" size={17} color={accent} />}
                  <T bold style={{ flex: 1, fontSize: 15 }}>
                    {b.title}
                  </T>
                </View>
              )}
              {b.rows.map(([k, v]: string[], j: number) => (
                <View
                  key={j}
                  style={[
                    s.row,
                    s.sep,
                    { paddingVertical: 7 },
                    j === b.rows.length - 1 && { borderBottomWidth: 0 },
                  ]}
                >
                  <T style={[s.sub, { maxWidth: '45%' }]}>{k}</T>
                  <T bold selectable style={{ flex: 1, textAlign: 'left', fontSize: 14 }}>
                    {fa(v)}
                  </T>
                </View>
              ))}
              {b.type === 'confirmation' && job.status === 'review' && (
                <View style={[s.row, { marginTop: 8, flexWrap: 'wrap' }]}>
                  <Btn
                    primary
                    disabled={disabled}
                    label={tr('تأیید و اجرا')}
                    icon="check"
                    go={() => decide(job, true)}
                  />
                  <Btn label={tr('لغو')} go={() => decide(job, false)} disabled={disabled} />
                  {!!job.until && <Deadline until={job.until} />}
                </View>
              )}
            </View>
          )
        return (
          <T key={i} style={s.sub}>
            {tr('برای این بخش، نسخهٔ تازهٔ اپ لازم است.')}
          </T>
        )
      })}
    </View>
  )
}
