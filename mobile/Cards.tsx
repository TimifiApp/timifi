import React, { useEffect, useState } from 'react'
import { Linking, Pressable, View, TextInput } from 'react-native'
import { T, Btn, Icon, Notice, Sheet, Wide, amber, green, dim, s } from './kit'
import { digits, fa, type Turn, type Job } from './net'
type Item = { name: string; sku: number; available: number; grams: number }
type Props = {
  job: Job
  disabled: boolean
  send: (i: Turn) => Promise<boolean>
  decide: (j: Job, yes: boolean) => void
  reload: (id: string) => void
}
const FIRST = 6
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
    [customer, code] = useState(''),
    [all, expand] = useState(false)
  const normalize = (x: string) => digits(x).replace(/[\s‌]/g, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک')
  const match = items.filter((i) => normalize(i.name + i.sku).includes(normalize(q))),
    list = all || match.length <= FIRST + 1 ? match : match.slice(0, FIRST)
  return (
    <View>
      <View style={[s.row, s.search]}>
        <Icon name="find" color={dim} size={16} />
        <TextInput
          style={[
            s.field,
            {
              borderWidth: 0,
              flex: 1,
              minWidth: 0,
              minHeight: 38,
              paddingHorizontal: 0,
              paddingVertical: 5,
              fontSize: 14,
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
      {list.length < match.length && (
        <Btn
          label={'نمایش ' + fa(match.length - list.length) + ' کالای دیگر'}
          style={[s.ghost, { marginTop: 4 }]}
          go={() => expand(true)}
        />
      )}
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
            <T bold style={{ minWidth: 26, textAlign: 'center' }}>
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
  const [w, width] = useState(300)
  // Few columns share the whole card, many columns scroll.
  const column = Math.max(headers.length === 3 ? 90 : 104, Math.floor(w / headers.length))
  return (
    <View onLayout={(e) => width(e.nativeEvent.layout.width)}>
      <Wide>
        <View>
          {[headers, ...rows].map((line, i) => (
            <View
              key={i}
              style={[
                s.row,
                s.sep,
                { gap: 0, paddingVertical: 7 },
                !i && { backgroundColor: '#f1f6f3', borderRadius: 8 },
              ]}
            >
              {line.map((v, k) => (
                <T key={k} bold={!i} style={{ width: column, paddingHorizontal: 8, fontSize: 13 }}>
                  {fa(v)}
                </T>
              ))}
            </View>
          ))}
        </View>
      </Wide>
    </View>
  )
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
        <Wide>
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
        </Wide>
      )}
      <Btn
        label={asGrid ? 'نمودار' : 'نمایش جدول'}
        icon={asGrid ? 'sales' : 'report'}
        style={[s.ghost, { minHeight: 34, alignSelf: 'center' }]}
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
          <T bold style={{ fontSize: 13.5 }}>
            {f.label}
          </T>
          {f.kind === 'choice' ? (
            <View style={[s.row, { flexWrap: 'wrap' }]}>
              {f.options?.map((v, k) => (
                <Btn
                  key={k}
                  label={v}
                  primary={values[i] === v}
                  style={{ minHeight: 36 }}
                  go={() => set(i, v)}
                />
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
        disabled={
          disabled ||
          values.some(
            (v, i) => !v.trim() || (fields[i].kind === 'number' && !Number.isFinite(Number(v))),
          )
        }
        go={() => {
          mark(true)
          // The answers stay in the form when they could not be delivered.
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
function Deadline({ job, reload }: { job: Job; reload: Props['reload'] }) {
  const [left, tick] = useState(job.left ?? 0)
  useEffect(() => {
    const end = Date.now() + (job.left ?? 0)
    const t = setInterval(() => {
      const rest = Math.max(0, end - Date.now())
      tick(rest)
      if (rest) return
      clearInterval(t)
      late = setTimeout(() => reload(job.id), 1200)
    }, 1000)
    let late: ReturnType<typeof setTimeout>
    return () => {
      clearInterval(t)
      clearTimeout(late)
    }
  }, [job])
  const total = Math.ceil(left / 1000)
  return (
    <T style={[s.sub, { fontSize: 12, textAlign: 'center' }, total < 60 && { color: amber }]}>
      {total
        ? 'مهلت تأیید ' +
          fa(Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0')) +
          ' · تا قبل از تأیید چیزی ثبت نمی‌شود'
        : 'مهلت تأیید تمام شد.'}
    </T>
  )
}
function Sources({ items }: { items: { title: string; url: string }[] }) {
  return (
    <View style={{ gap: 5 }}>
      {items.map((x) => (
        <Pressable
          key={x.url}
          accessibilityRole="link"
          accessibilityLabel={'منبع ' + x.title}
          hitSlop={3}
          onPress={() => void Linking.openURL(x.url).catch(() => {})}
          style={({ pressed }) => [s.row, { gap: 6, opacity: pressed ? 0.5 : 1 }]}
        >
          <Icon name="globe" size={14} color={dim} />
          <T numberOfLines={1} style={{ fontSize: 12.5, color: green, flexShrink: 1 }}>
            {x.title}
          </T>
          <T numberOfLines={1} style={{ fontSize: 11.5, color: dim, writingDirection: 'ltr' }}>
            {/^https?:\/\/(?:www\.)?([^/:?#]+)/.exec(x.url)?.[1]}
          </T>
        </Pressable>
      ))}
    </View>
  )
}
export function Cards({ job, disabled, send, decide, reload }: Props) {
  if (!job.output || job.version !== 1) return null
  const sources = job.output.blocks.find((b) => b.type === 'sources'),
    blocks = job.output.blocks.filter((b) => b !== sources)
  return (
    <>
      {!!blocks.length && <Blocks {...{ job, blocks, disabled, send, decide, reload }} />}
      {sources && <Sources items={sources.items} />}
    </>
  )
}
function Blocks({ job, blocks, disabled, send, decide, reload }: Props & { blocks: any[] }) {
  return (
    <View style={s.card}>
      {blocks.map((b, i) => {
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
                <T bold style={{ fontSize: 14.5, marginBottom: 2 }}>
                  {b.title}
                </T>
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
                <View style={{ gap: 9, marginTop: 6 }}>
                  <View style={s.row}>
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
                  <Deadline job={job} reload={reload} />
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
