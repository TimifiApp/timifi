import React, { useState, useEffect, useContext } from 'react'
import { View, Pressable, Platform } from 'react-native'
import { T, Btn, Icon, s, edge, dim, ink } from './kit'
import { fa, serverNow, type Job } from './net'
import { reviewBlock, outstanding } from './permissionRules'
import { Glyph, amber, ltr, ui } from './SettingsUI'
import { Accent } from './identity'

export function useOutstanding(jobs: Job[]) {
  const [now, set] = useState(serverNow)
  const pending = outstanding(jobs, serverNow())
  const next = pending.reduce((nearest, job) => Math.min(nearest, job.until!), Infinity)
  useEffect(() => {
    if (!Number.isFinite(next)) return
    const timer = setTimeout(() => set(serverNow()), Math.max(50, next - serverNow() + 25))
    return () => clearTimeout(timer)
  }, [next, now])
  return pending
}
export function PendingButton({ count, go }: { count: number; go: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={fa(count) + ' درخواست در انتظار تأیید'}
      onPress={go}
      style={({ pressed }) => [
        s.row,
        {
          backgroundColor: '#FFF5E5',
          padding: 13,
          borderRadius: 16,
          gap: 9,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <Icon name="clock" color={amber} size={21} />
      <T bold style={{ flex: 1, color: amber, fontSize: 14 }}>
        {fa(count)} درخواست در انتظار تأیید
      </T>
      <T style={{ color: amber, fontSize: 13 }}>بررسی</T>
      <Icon name="next" size={16} color={amber} />
    </Pressable>
  )
}
type Props = { job: Job; disabled: boolean; decide: (j: Job, yes: boolean) => void; context?: boolean }
export function Review({ job, disabled, decide, context }: Props) {
  const [time, tick] = useState(serverNow)
  const color = useContext(Accent)
  const block = reviewBlock(job)
  const [raw, toggle] = useState(false)
  const remaining = Math.max(0, Math.ceil(((job.until || 0) - time) / 1000))
  useEffect(() => {
    if (job.status !== 'review' || !remaining) return
    const id = setInterval(() => tick(serverNow()), 1000)
    return () => clearInterval(id)
  }, [job.status, !!remaining])
  if (!block) return null
  const expired = remaining === 0 || job.status !== 'review'
  const call = block.params !== null && /^[a-zA-Z0-9_:.\-]+$/.test(block.title)
  const params = Object.entries(block.params || {})
  const lines = JSON.stringify(block.params, null, 2)
  const batch: string[] | undefined =
    block.access && Array.isArray(block.params?.tools) ? block.params.tools : undefined
  const clock = fa(Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0'))
  return (
    <View
      style={{
        borderRadius: 20,
        borderWidth: 1,
        borderColor: expired ? edge : '#F1D9A6',
        overflow: 'hidden',
        backgroundColor: 'white',
      }}
    >
      <View
        style={[
          s.row,
          {
            paddingVertical: 11,
            paddingHorizontal: 15,
            backgroundColor: expired ? '#F6F7FB' : '#FFF7E9',
          },
        ]}
      >
        <Icon name="clock" size={19} color={expired ? dim : amber} />
        <T bold style={{ flex: 1, color: expired ? dim : amber, fontSize: 14 }}>
          {expired ? 'مهلت تأیید تمام شد' : block.watch ? 'اجازهٔ پیگیری' : 'منتظر تأیید تو'}
        </T>
        {!expired && (
          <T style={{ color: amber, fontSize: 14, fontVariant: ['tabular-nums'] }}>مهلت {clock}</T>
        )}
      </View>
      <View style={{ padding: 16, gap: 12 }}>
        {context && (
          <T style={ui.hint} numberOfLines={3}>
            {job.input}
          </T>
        )}
        <View style={s.row}>
          <Glyph name={block.browser ? 'globe' : 'plug'} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T bold style={ui.title}>
              {block.service}
            </T>
            <T selectable style={[s.sub, ltr, { textAlign: 'right', lineHeight: 21 }]}>
              {block.url}
            </T>
          </View>
        </View>
        <View style={ui.sep} />
        <T bold selectable style={[ui.title, call && ltr]}>
          {block.title}
        </T>
        {block.access?.auto && (
          <T style={[ui.hint, { color: amber }]}>
            {block.access.other > 0
              ? fa(block.access.other) +
                ' ابزار ممکن است بدون تأیید دوبارهٔ تو اطلاعات را تغییر دهد یا حذف کند.'
              : 'دفعات بعد اجرا بدون پرسیدن انجام می‌شود.'}
          </T>
        )}
        {batch ? (
          <View style={{ borderRadius: 14, backgroundColor: '#F6F7FB', padding: 13, gap: 6 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: raw }}
              onPress={() => toggle(!raw)}
              style={[s.row, { minHeight: 40 }]}
            >
              <Icon name="checks" size={19} />
              <T bold style={{ color, fontSize: 14, flex: 1 }}>
                {raw ? 'بستن فهرست' : 'مشاهدهٔ ' + fa(batch.length) + ' ابزار'}
              </T>
              <Icon name={raw ? 'minus' : 'down'} size={16} />
            </Pressable>
            {raw && (
              <T selectable style={[ltr, ui.hint]}>
                {batch.join('\n')}
              </T>
            )}
            {block.access.hidden > 0 && <T style={s.sub}>ابزارهای خاموش تغییری نمی‌کنند.</T>}
          </View>
        ) : (
          params.length > 0 && (
            <View style={{ borderRadius: 14, backgroundColor: '#F6F7FB', gap: 9, padding: 13 }}>
              {raw ? (
                <T
                  selectable
                  style={[
                    ltr,
                    {
                      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
                      fontSize: 14,
                      lineHeight: 22,
                    },
                  ]}
                >
                  {lines}
                </T>
              ) : (
                params.map(([k, v]) => {
                  const text =
                    typeof v === 'string' && v.trim() === v && v.length ? v : JSON.stringify(v)
                  return (
                    <View key={k} style={{ gap: 4 }}>
                      <T selectable style={[s.sub, ltr]}>
                        {k}
                      </T>
                      <T selectable style={[{ color: ink, lineHeight: 23 }, !/[آ-ی]/.test(text) && ltr]}>
                        {text}
                      </T>
                    </View>
                  )
                })
              )}
              <Pressable
                accessibilityRole="button"
                onPress={() => toggle(!raw)}
                style={[s.row, { minHeight: 32 }]}
              >
                <Icon name="sliders" size={16} />
                <T style={{ color, fontSize: 13 }}>{raw ? 'نمای ساده' : 'نمایش JSON'}</T>
              </Pressable>
            </View>
          )
        )}
        <T style={ui.hint}>
          {expired
            ? 'برای ادامه، درخواست را دوباره بفرست.'
            : block.watch
              ? (block.unverified
                  ? 'سرویس فقط‌خواندنی بودن ابزار را اعلام نکرده. فقط اگر مطمئنی اجرای تکراری تغییری ایجاد نمی‌کند، تأیید کن. '
                  : '') + 'فقط همین ابزار و ورودی، هر دقیقه تا ۲۴ ساعت. از بخش زنگ می‌توانی متوقفش کنی.'
              : block.browser
                ? 'با تأیید این مرحله، دستیار بررسی سایت را خودش ادامه می‌دهد.'
                : call
                  ? 'با تأیید، فقط همین درخواست اجرا می‌شود. دفعهٔ بعد دوباره می‌پرسیم.'
                  : 'این تغییر روی دستگاه‌های متصل به حسابت اعمال می‌شود.'}
        </T>
        {!expired && (
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            <Btn
              label={
                block.watch
                  ? 'شروع پیگیری'
                  : block.browser
                    ? 'تأیید و ادامه'
                    : call
                      ? 'تأیید همین اجرا'
                      : 'تأیید تغییر'
              }
              icon="check"
              primary
              style={{ flexGrow: 1, minHeight: 48 }}
              disabled={disabled}
              go={() => {
                if ((job.until || 0) > serverNow()) decide(job, true)
              }}
            />
            <Btn
              label="رد کن"
              color={dim}
              style={{ minWidth: 76, minHeight: 48 }}
              disabled={disabled}
              go={() => decide(job, false)}
            />
          </View>
        )}
      </View>
    </View>
  )
}
