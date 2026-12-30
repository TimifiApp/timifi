import React, { useState } from 'react'
import { Pressable, View, TextInput, ScrollView } from 'react-native'
import { T, Btn, Icon, Sheet, green, dim, s } from './kit'
import { digits, fa, type Turn, type Job } from './net'
type Item = { name: string; sku: number; available: number; grams: number }
type Props = {
  job: Job
  disabled: boolean
  send: (i: Turn) => void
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
      <View style={[s.row, s.field, { paddingVertical: 0 }]}>
        <Icon name="find" color={dim} size={18} />
        <TextInput
          style={[s.field, { borderWidth: 0, flex: 1, paddingHorizontal: 0 }]}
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
            <T bold>
              {i.name} · {fa(i.sku)}
            </T>
            <T style={s.sub}>
              ۱۸ عیار · {fa(i.grams.toFixed(3))} گرم · {fa(i.available)} عدد
            </T>
          </View>
          {canOrder && i.available > 0 && (
            <View style={{ backgroundColor: '#edf5f1', borderRadius: 14, padding: 12 }}>
              <Icon name="cart" size={20} />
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
            <T bold>{fa(qty)}</T>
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
            icon="back"
            disabled={disabled || !/^[1-9]\d{0,7}$/.test(customer)}
            go={() => {
              select(null)
              send({ kind: 'order', sku: item.sku, customer, qty })
            }}
          />
        </Sheet>
      )}
    </View>
  )
}
function Grid({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator>
      <View style={{ minWidth: 260 }}>
        {[headers, ...rows].map((line, i) => (
          <View
            key={i}
            style={[s.row, s.sep, { gap: 0, backgroundColor: i ? '#fff' : '#f1f6f3', borderRadius: 10 }]}
          >
            {line.map((v, k) => (
              <T
                key={k}
                bold={!i}
                style={{ width: headers.length === 3 ? 90 : 122, paddingHorizontal: 5, fontSize: 13 }}
              >
                {fa(v)}
              </T>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  )
}
function Chart({ points, unit }: { points: { label: string; value: number }[]; unit: string }) {
  const [asGrid, toggle] = useState(false)
  const max = Math.max(...points.map((p) => p.value), 0.001)
  const [w, width] = useState(300)
  const barWidth = Math.max(37, Math.floor(w / points.length))
  return (
    <View style={{ gap: 14 }} onLayout={(e) => width(e.nativeEvent.layout.width)}>
      {asGrid ? (
        <Grid headers={['عنوان', unit]} rows={points.map((x) => [x.label, String(x.value)])} />
      ) : (
        <ScrollView horizontal contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
          <View style={[s.row, { gap: 0, alignItems: 'flex-end', height: 178 }]}>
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
                    width: Math.min(38, barWidth * 0.69),
                    height: Math.max(2, (111 * x.value) / max),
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
  if (sent) return <T style={s.sub}>اطلاعات فرستاده شد.</T>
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
              value={values[i]}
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
        disabled={
          disabled ||
          values.some(
            (v, i) => !v.trim() || (fields[i].kind === 'number' && !Number.isFinite(Number(v))),
          )
        }
        go={() => {
          mark(true)
          send({ kind: 'text', text: fields.map((f, i) => f.label + ' · ' + values[i]).join('\n') })
        }}
      />
    </View>
  )
}
export function Cards({ job, disabled, send, decide }: Props) {
  const { output } = job
  if (!output || !output.blocks.length || job.version !== 1) return null
  return (
    <View style={s.card}>
      {output.blocks.map((b, i) => {
        if (b.type === 'mcpReview')
          return (
            <View key={i} style={{ gap: 10 }}>
              <View style={s.row}>
                <Icon name="plug" />
                <T bold style={{ flex: 1 }}>
                  {b.service}
                </T>
              </View>
              <T
                selectable
                style={[s.sub, { direction: 'ltr', writingDirection: 'ltr', textAlign: 'left' }]}
              >
                {b.url}
              </T>
              <T
                selectable
                bold
                style={
                  b.params ? { direction: 'ltr', writingDirection: 'ltr', textAlign: 'left' } : undefined
                }
              >
                {b.title}
              </T>
              {b.params && (
                <View style={{ borderRadius: 14, backgroundColor: '#F5F5FA', padding: 11 }}>
                  <T
                    selectable
                    style={{
                      fontFamily: 'monospace',
                      fontSize: 14,
                      lineHeight: 22,
                      direction: 'ltr',
                      writingDirection: 'ltr',
                      textAlign: 'left',
                    }}
                  >
                    {JSON.stringify(b.params, null, 2)}
                  </T>
                </View>
              )}
              {job.status === 'review' && (
                <View style={[s.row, { marginTop: 5 }]}>
                  <Btn
                    primary
                    icon="check"
                    label="تأیید و اجرا"
                    disabled={disabled}
                    style={{ flex: 1 }}
                    go={() => decide(job, true)}
                  />
                  <Btn label="لغو" disabled={disabled} go={() => decide(job, false)} />
                </View>
              )}
            </View>
          )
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
                    borderRadius: 17,
                    padding: 12,
                    flex: 1,
                  }}
                >
                  <T style={{ fontSize: 12, color: dim }}>{k}</T>
                  <T bold style={{ fontSize: 17, color: j ? '#935a1c' : green }}>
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
                  {b.type === 'receipt' && <Icon name="check" />}
                  <T bold style={{ flex: 1, fontSize: 17 }}>
                    {b.title}
                  </T>
                </View>
              )}
              {b.rows.map(([k, v]: string[], j: number) => (
                <View key={j} style={[s.row, s.sep]}>
                  <T style={[s.sub, { maxWidth: '45%' }]}>{k}</T>
                  <T bold selectable style={{ flex: 1, textAlign: 'left', fontSize: 14 }}>
                    {fa(v)}
                  </T>
                </View>
              ))}
              {b.type === 'confirmation' && job.status === 'review' && (
                <View style={[s.row, { marginTop: 14 }]}>
                  <Btn
                    primary
                    style={{ flex: 1 }}
                    disabled={disabled}
                    label="تأیید و اجرا"
                    icon="check"
                    go={() => decide(job, true)}
                  />
                  <Btn label="لغو" go={() => decide(job, false)} disabled={disabled} />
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
