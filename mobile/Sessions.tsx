import React, { useContext, useEffect, useRef, useState } from 'react'
import { View, Pressable, AppState } from 'react-native'
import { T, Btn, s, dim, edge, Icon } from './kit'
import { Accent } from './identity'
import { Pane, Choice, Surface, Glyph, SmallButton, ui, red, ok, amber } from './SettingsUI'
import { api, fa, NetworkError, type Options } from './net'

type Device = {
  id: string
  label: string
  current: boolean
  mobile: boolean
  created: number
  seen: number | null
  expires: number
}
type Sites = {
  id: string
  live: boolean
  shared: boolean
  locked: boolean
  origin: string
  pages: { origin: string; active: boolean; hint: 'login' | 'logout' | 'unknown' }[]
  saved: { origin: string; until: number }[]
}
type Change = { label: string; detail: string; run: () => Promise<unknown> }
type Props = {
  token: string
  room: string
  back?: () => void
  values: Options
  status: (s: string) => void
  save: (options: Partial<Options>) => Promise<boolean>
  saving: boolean
  error: string
  logout: () => void
}
const host = (s: string) => s.replace(/^https:\/\//, '')
const format = (v: number) =>
  new Date(v).toLocaleString('fa-IR', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
function Tag({ text, color = dim }: { text: string; color?: string }) {
  return (
    <View
      style={{
        backgroundColor: color + '10',
        borderRadius: 10,
        paddingHorizontal: 9,
        paddingVertical: 3,
      }}
    >
      <T bold style={{ fontSize: 12, color }}>
        {text}
      </T>
    </View>
  )
}
export function Sessions({ token, room, back, values, status, save, saving, error, logout }: Props) {
  const [tab, select] = useState<'devices' | 'sites'>('devices')
  const [list, devices] = useState<Device[]>([]),
    [web, sites] = useState<Sites>()
  const [prompt, confirm] = useState<Change>(),
    [notice, note] = useState(''),
    [failure, fail] = useState('')
  const [busy, wait] = useState(false)
  const color = useContext(Accent),
    lock = useRef(false)
  const scroll = useRef<React.ComponentRef<typeof import('react-native').ScrollView>>(null)
  async function refresh(action?: Change) {
    if (lock.current) return
    lock.current = true
    wait(true)
    fail('')
    note('')
    confirm(undefined)
    try {
      if (action) await action.run()
      if (tab === 'devices') devices((await api<{ items: Device[] }>('sessions', token)).items)
      else {
        const data = await api<Sites>('browser', token, { op: 'sites', room })
        sites(data)
        status(data.shared ? host(data.origin) : '')
      }
      if (action) note('تغییر انجام شد.')
    } catch (e) {
      if (e instanceof NetworkError && e.status === 401) logout()
      else fail(e instanceof Error ? e.message : 'دریافت اطلاعات نشست‌ها ممکن نشد.')
    } finally {
      lock.current = false
      wait(false)
    }
  }
  useEffect(() => {
    void refresh()
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && !prompt) void refresh()
    })
    return () => sub.remove()
  }, [tab])
  const ask = (action: Change) => {
    note('')
    fail('')
    confirm(action)
    scroll.current?.scrollTo({ y: 0, animated: true })
  }
  const revoke = (id: string, label: string) =>
    ask({
      label: id === 'others' ? 'خروج از سایر دستگاه‌ها' : 'خروج از این نشست',
      detail: label,
      run: () => api('sessions/revoke', token, { id }),
    })
  const others = list.filter((v) => !v.current)
  return (
    <Pane
      title="مدیریت نشست‌ها"
      busy={busy || saving}
      back={back}
      error={failure || error}
      notice={notice}
      scrollRef={scroll}
    >
      <Choice
        value={tab}
        labels={{ devices: 'دستگاه‌های من', sites: 'سایت‌های مرورگر' }}
        label="نشست‌ها"
        disabled={busy}
        change={(key) => {
          confirm(undefined)
          select(key)
        }}
      />
      {!!prompt && (
        <View style={[ui.panel, { borderRadius: 19, backgroundColor: red + '09' }]}>
          <T bold style={ui.title}>
            {prompt.label}؟
          </T>
          <T style={ui.hint}>{prompt.detail}</T>
          <View style={s.row}>
            <Btn
              label="تأیید"
              color={red}
              disabled={busy}
              go={() => void refresh(prompt)}
              style={{ flex: 1 }}
            />
            <Btn label="انصراف" go={() => confirm(undefined)} style={{ flex: 1 }} />
          </View>
        </View>
      )}
      <View style={s.row}>
        <T bold style={{ flex: 1, fontSize: 16 }}>
          {tab === 'devices' ? 'ورودهای فعال تیمیفی' : 'نشست مرورگر'}
        </T>
        <SmallButton label="تازه‌سازی نشست‌ها" name="retry" disabled={busy} go={() => void refresh()} />
      </View>
      {tab === 'devices' ? (
        <>
          {!!list.length && (
            <Surface>
              {list.map((d, i) => (
                <View
                  key={d.id}
                  style={[s.row, ui.panel, { borderTopWidth: i ? 1 : 0, borderColor: edge }]}
                >
                  <Glyph
                    name={d.mobile ? 'phone' : 'monitor'}
                    color={d.current ? color : dim}
                    size={43}
                  />
                  <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
                    <View style={[s.row, { flexWrap: 'wrap', gap: 7 }]}>
                      <T bold style={{ fontSize: 15, writingDirection: 'ltr' }}>
                        {d.label}
                      </T>
                      {d.current && <Tag text="این دستگاه" color={ok} />}
                    </View>
                    <T style={s.sub}>
                      {d.seen ? 'آخرین فعالیت ' + format(d.seen) : 'ورود در ' + format(d.created)}
                    </T>
                    <T style={s.sub}>اعتبار تا {format(d.expires)}</T>
                  </View>
                  {!d.current && (
                    <Pressable
                      disabled={busy}
                      accessibilityRole="button"
                      accessibilityLabel={'خروج از ' + d.label}
                      hitSlop={7}
                      onPress={() => revoke(d.id, d.label + ' · ورود در ' + format(d.created))}
                    >
                      <Icon name="logout" color={red} />
                    </Pressable>
                  )}
                </View>
              ))}
            </Surface>
          )}
          {!!others.length && (
            <Btn
              label={'خروج از ' + fa(others.length) + ' نشست دیگر'}
              icon="logout"
              color={red}
              disabled={busy}
              go={() =>
                revoke(
                  'others',
                  'این نشست فعال می‌ماند. برای استفاده از تیمیفی در بقیهٔ نشست‌ها باید دوباره وارد شوی.',
                )
              }
            />
          )}
          <T style={ui.hint}>
            هر ورود یک نشست جداست. نام دستگاه تقریبی است و ممکن است برای ورودهای قدیمی نمایش داده نشود.
          </T>
        </>
      ) : (
        <>
          {web && (
            <Surface>
              {web.live ? (
                <View style={ui.panel}>
                  {web.pages.map((p, i) => (
                    <View key={i} style={[s.row, { alignItems: 'center' }]}>
                      <Glyph name="globe" size={38} />
                      <View style={{ flex: 1, gap: 5 }}>
                        <T bold style={{ writingDirection: 'ltr' }}>
                          {host(p.origin)}
                        </T>
                        <View style={[s.row, { flexWrap: 'wrap', gap: 6 }]}>
                          <Tag
                            text={
                              p.active
                                ? web.locked
                                  ? 'دستگاه دیگر'
                                  : web.shared
                                    ? 'متصل به گفتگو'
                                    : 'صفحهٔ فعلی'
                                : 'باز'
                            }
                          />
                          <Tag
                            text={
                              p.hint === 'login'
                                ? 'صفحهٔ ورود'
                                : p.hint === 'logout'
                                  ? 'نشانهٔ ورود دیده شد'
                                  : 'وضعیت ورود نامشخص'
                            }
                            color={p.hint === 'login' ? amber : p.hint === 'logout' ? ok : dim}
                          />
                        </View>
                      </View>
                    </View>
                  ))}
                  <Btn
                    label="پایان نشست مرورگر"
                    icon="off"
                    color={red}
                    disabled={busy}
                    go={() =>
                      ask({
                        label: 'پایان نشست مرورگر',
                        detail: 'همهٔ صفحه‌ها بسته می‌شوند. ورودهای ذخیره‌شده باقی می‌مانند.',
                        run: () => api('browser', token, { op: 'stop', room, id: web.id }),
                      })
                    }
                  />
                </View>
              ) : (
                <View style={[s.row, ui.panel]}>
                  <Glyph name="globe" color={dim} />
                  <T style={[ui.hint, { flex: 1 }]}>
                    مرورگر بسته است. برای باز کردن سایت، در چت روی آیکن کرهٔ زمین بزن.
                  </T>
                </View>
              )}
            </Surface>
          )}
          <View style={ui.section}>
            <T bold style={ui.title}>
              مدت نگهداری ورود سایت‌ها
            </T>
            <Choice
              value={values.browserDays || '7'}
              label="مدت نگهداری"
              labels={{ '1': '۱ روز', '7': '۷ روز', '30': '۳۰ روز' }}
              disabled={saving || busy}
              change={(v) => {
                note('')
                void save({ browserDays: v }).then((done) => {
                  if (done) note('مدت نگهداری برای ذخیره‌های بعدی تغییر کرد.')
                })
              }}
            />
            <T style={ui.hint}>
              فقط وقتی خودت «ذخیرهٔ ورود» را روشن کنی، این مدت برای ذخیرهٔ جدید اعمال می‌شود.
            </T>
          </View>
          {web && (
            <View style={ui.section}>
              <T bold style={ui.title}>
                ورودهای ذخیره‌شده{web.saved.length ? ' · ' + fa(web.saved.length) : ''}
              </T>
              {web.saved.length ? (
                <Surface>
                  {web.saved.map((v, i) => (
                    <View
                      key={v.origin}
                      style={[s.row, ui.panel, { borderTopWidth: i ? 1 : 0, borderColor: edge }]}
                    >
                      <Icon name="lock" />
                      <View style={{ flex: 1, gap: 4 }}>
                        <T bold style={{ writingDirection: 'ltr' }}>
                          {host(v.origin)}
                        </T>
                        <T style={s.sub}>نگهداری تا {format(v.until)}</T>
                      </View>
                      <SmallButton
                        name="trash"
                        label={'حذف ورود ' + host(v.origin)}
                        disabled={busy}
                        go={() =>
                          ask({
                            label: 'حذف ورود ذخیره‌شده',
                            detail:
                              host(v.origin) +
                              ' · این کار نسخهٔ ذخیره‌شده را حذف می‌کند. نشست باز سایت جداست.',
                            run: () => api('browser', token, { op: 'forget', room, origin: v.origin }),
                          })
                        }
                      />
                    </View>
                  ))}
                </Surface>
              ) : (
                <T style={ui.hint}>هنوز ورودی ذخیره نشده است.</T>
              )}
              <T style={ui.hint}>
                نشانهٔ ورود از دکمهٔ خروج در صفحه تشخیص داده می‌شود. اعتبار ورود را خود سایت تعیین می‌کند و
                ممکن است زودتر تمام شود.
              </T>
            </View>
          )}
        </>
      )}
    </Pane>
  )
}
