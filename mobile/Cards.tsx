import { DataTable } from './DataTable'
import { Review } from './Review'
import { reviewBlock } from './permissionRules'
import React, { useEffect, useState } from 'react'
import { Pressable, View, TextInput, ScrollView } from 'react-native'
import { T, Btn, Icon, Notice, Sheet, edge, green, dim, s } from './kit'
import { digits, fa, serverNow, type Turn, type Job } from './net'
type Item = { name: string; sku: number; available: number; grams: number }
type Props = {
  job: Job
  disabled: boolean
  send: (i: Turn) => Promise<boolean>
  decide: (j: Job, yes: boolean) => void
}
function Inventory({
  items,
  canOrder,
  send,
  disabled,
}: {
  items: Item[]
  canOrder: boolean
  send: Props['send']
  disabled: boolean
}) {
  const [q, query] = useState(''),
    [item, select] = useState<Item | null>(null),
    [qty, count] = useState(1),
    [customer, code] = useState('')
  const normalize = (x: string) => digits(x).replace(/[\s‌]/g, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک')
  const list = items.filter((i) => normalize(i.name + i.sku).includes(normalize(q)))
  return (
    <View>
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
              writingDirection: 'rtl',
              backgroundColor: 'transparent',
            },
          ]}
          value={q}
          onChangeText={query}
          placeholderTextColor={dim}
          placeholder="نام یا کد کالا"
          accessibilityLabel="جست‌وجوی کالا"
        />
      </View>
      {!list.length && <T style={s.sub}>کالایی پیدا نشد.</T>}
      {list.map((i) => (
        <Pressable
          key={i.sku}
          accessibilityRole="button"
          accessibilityLabel={'انتخاب ' + i.name}
          disabled={disabled || !canOrder || !i.available}
          onPress={() => {
            select(i)
            count(1)
            code('')
          }}
          style={({ pressed }) => [s.row, s.sep, { opacity: pressed ? 0.6 : 1 }]}
        >
          <View style={{ flex: 1 }}>
            <T bold style={{ fontSize: 14 }}>
              {i.name} · {fa(i.sku)}
            </T>
            <T style={s.sub}>
              ۱۸ عیار · {fa(i.grams.toFixed(3))} گرم ·{' '}
              {i.available > 0 ? fa(i.available) + ' عدد' : 'ناموجود'}
            </T>
          </View>
          {canOrder && i.available > 0 && (
            <View style={{ backgroundColor: '#edf5f1', borderRadius: 11, padding: 8 }}>
              <Icon name="cart" size={17} />
            </View>
          )}
        </Pressable>
      ))}
      {item && (
        <Sheet title="جزئیات سفارش" close={() => select(null)}>
          <T bold>
            {item.name} · {fa(item.sku)}
          </T>
          <T style={s.sub}>
            هر عدد {fa(item.grams)} گرم · موجودی {fa(item.available)} عدد
          </T>
          <TextInput
            accessibilityLabel="کد مشتری"
            placeholder="کد مشتری"
            placeholderTextColor={dim}
            keyboardType="number-pad"
            value={fa(customer)}
            maxLength={8}
            onChangeText={(v) => code(digits(v).replace(/\D/g, ''))}
            style={s.field}
          />
          <View style={s.row}>
            <T style={{ flex: 1 }}>تعداد</T>
            <Btn round icon="minus" label="کم کردن" disabled={qty <= 1} go={() => count(qty - 1)} />
            <T bold style={{ minWidth: 24, textAlign: 'center' }}>
              {fa(qty)}
            </T>
            <Btn
              round
              icon="plus"
              label="زیاد کردن"
              disabled={qty >= item.available}
              go={() => count(qty + 1)}
            />
          </View>
          <Btn
            label="پیش‌نمایش سفارش"
            primary
            style={{ alignSelf: 'flex-end' }}
            icon="back"
            disabled={disabled || !/^[1-9]\d{0,7}$/.test(customer)}
            go={() => {
              select(null)
              void send({ kind: 'order', sku: item.sku, customer, qty })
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
function Chart({ points, unit }: { points: { label: string; value: number }[]; unit: string }) {
  const [asGrid, toggle] = useState(false)
  const max = Math.max(...points.map((p) => p.value), 0.001)
  const [w, width] = useState(300)
  const barWidth = Math.max(37, Math.floor(w / points.length))
  return (
    <View style={{ gap: 8 }} onLayout={(e) => width(e.nativeEvent.layout.width)}>
      {asGrid ? (
        <Grid headers={['عنوان', unit]} rows={points.map((x) => [x.label, String(x.value)])} />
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
                    backgroundColor: x.value === max ? '#c59247' : '#358671',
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
        label={asGrid ? 'نمودار' : 'نمایش جدول'}
        icon={asGrid ? 'sales' : 'report'}
        style={{ alignSelf: 'center', minHeight: 36, borderWidth: 0, backgroundColor: 'transparent' }}
        go={() => toggle(!asGrid)}
      />
    </View>
  )
}
type Field = { label: string; kind: 'text' | 'number' | 'choice'; options?: string[] }
function Form({ fields, send, disabled }: { fields: Field[]; send: Props['send']; disabled: boolean }) {
  const [values, fill] = useState<string[]>(fields.map(() => '')),
    [sent, mark] = useState(false)
  const set = (index: number, value: string) => fill((a) => a.map((v, i) => (i === index ? value : v)))
  if (sent) return <Notice tone="ok" text="اطلاعات فرستاده شد." />
  return (
    <View style={{ gap: 12 }}>
      {fields.map((f, i) => (
        <View key={i} style={{ gap: 5 }}>
          <T bold>{f.label}</T>
          {f.kind === 'choice' ? (
            <View style={[s.row, { flexWrap: 'wrap' }]}>
              {f.options?.map((v, k) => (
                <Btn key={k} label={v} primary={values[i] === v} go={() => set(i, v)} />
              ))}
            </View>
          ) : (
            <TextInput
              style={s.field}
              maxLength={280}
              value={f.kind === 'number' ? fa(values[i]) : values[i]}
              keyboardType={f.kind === 'number' ? 'decimal-pad' : 'default'}
              accessibilityLabel={f.label}
              onChangeText={(v) =>
                set(
                  i,
                  f.kind === 'number'
                    ? digits(v)
                        .replace('٫', '.')
                        .replace(/[^0-9.-]/g, '')
                    : v,
                )
              }
            />
          )}
        </View>
      ))}
      <T style={s.sub}>رمز و کد ورود را در گفتگو ننویس.</T>
      <Btn
        primary
        label="ارسال پاسخ"
        icon="send"
        style={{ alignSelf: 'flex-end' }}
        disabled={
          disabled ||
          values.some(
            (v, i) => !v.trim() || (fields[i].kind === 'number' && !Number.isFinite(Number(v))),
          )
        }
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
        ? 'مهلت تأیید ' + fa(Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'))
        : 'مهلت تأیید تمام شد. درخواست را دوباره بفرست.'}
    </T>
  )
}
export function Cards({ job, disabled, send, decide }: Props) {
  const { output } = job
  if (reviewBlock(job)) return <Review job={job} disabled={disabled} decide={decide} />
  if (!output || !output.blocks.length || job.version !== 1) return null
  return (
    <View style={s.card}>
      {output.blocks.map((b, i) => {
        if (b.type === 'mcpReceipt' && !b.result && job.progress?.length) return null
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
        if (b.type === 'list')
          return (
            <Inventory key={i} items={b.items} canOrder={b.canOrder} disabled={disabled} send={send} />
          )
        if (b.type === 'table') return <Grid key={i} headers={b.headers} rows={b.rows} />
        if (b.type === 'form') return <Form key={i} fields={b.fields} send={send} disabled={disabled} />
        if (b.type === 'chart') return <Chart key={i} points={b.points} unit={b.unit} />
        if (b.type === 'metric')
          return (
            <View key={i} style={s.row}>
              {b.rows.map(([k, v]: string[], j: number) => (
                <View
                  key={j}
                  style={{
                    backgroundColor: j ? '#fbf5e9' : '#eaf4ef',
                    borderRadius: 13,
                    paddingHorizontal: 11,
                    paddingVertical: 8,
                    flex: 1,
                  }}
                >
                  <T style={{ fontSize: 12, color: dim }}>{k}</T>
                  <T bold style={{ fontSize: 15, color: j ? '#935a1c' : green }}>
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
                  {b.type === 'receipt' && <Icon name="check" size={17} color={green} />}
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
                    label="تأیید و اجرا"
                    icon="check"
                    go={() => decide(job, true)}
                  />
                  <Btn label="لغو" go={() => decide(job, false)} disabled={disabled} />
                  {!!job.until && <Deadline until={job.until} />}
                </View>
              )}
            </View>
          )
        return (
          <T key={i} style={s.sub}>
            برای این بخش، نسخهٔ تازهٔ اپ لازم است.
          </T>
        )
      })}
    </View>
  )
}
