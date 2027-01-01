import { useTheme } from './theme'
import { tr, uiLocale } from './locale.ts'
import React, { useContext, useState, useEffect, useRef } from 'react'
import { AppState, Platform, View, Pressable } from 'react-native'
import { Accent } from './identity'
import { api, NetworkError, fa, personalPath } from './net'
import { Btn, T, Icon, Sheet } from './kit'
import { Glyph, Notice, Surface } from './SettingsUI'

import type { WatchItem as Item } from './activity'
type Info = { key: string | null; items: Item[]; subscribed: boolean }
const web = Platform.OS === 'web'
const supports = () =>
  web &&
  typeof Notification !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in window
const welcome = tr(
  'در چت بگو چه چیزی رو پیگیری کنم و چه زمانی خبرت کنم. بررسی حتی با بسته بودن برنامه ادامه داره.',
)
const clock = (v: number) =>
  new Date(v).toLocaleTimeString(uiLocale, { hour: '2-digit', minute: '2-digit' })
type Props = {
  hideTrigger?: boolean
  token: string
  disabled: boolean
  open: boolean
  toggle: (v: boolean) => void
  room: (id: string) => void
  reload: () => Promise<void>
  changed: string
  report: (v: Item[]) => void
  viewRef: React.MutableRefObject<((item: Item) => Promise<void>) | null>
}

export function WatchCenter({
  hideTrigger,
  token,
  disabled,
  open,
  toggle,
  room,
  reload,
  changed,
  report,
  viewRef,
}: Props) {
  const theme = useTheme()
  const { s, dim, ui, red, ok, amber } = theme
  const accent = useContext(Accent)
  const [info, set] = useState<Info>()
  const [error, fail] = useState('')
  const [busy, lock] = useState(false)
  const [local, on] = useState(false)
  const [loading, load] = useState(false)
  const state = useRef({ seq: 0, seen: '', live: true })
  const callback = useRef({ toggle, room, reload })
  callback.current = { toggle, room, reload }
  const active = info?.items.filter((i) => i.active).length || 0
  const unseen = info?.items.filter((i) => !i.active && !i.seen) || []
  const badge = unseen.length || active
  useEffect(() => {
    if (info) report(info.items)
  }, [info, report])
  React.useImperativeHandle(viewRef, () => view)
  const pushOn = local && info?.subscribed
  async function update(explicit = false) {
    const stamp = ++state.current.seq
    try {
      const value = await api<Info>('watches', token)
      if (!state.current.live || stamp !== state.current.seq) return
      set(value)
      const key = value.items
        .filter((i) => !i.active && !i.seen)
        .map((i) => i.id)
        .join(',')
      if (key && state.current.seen !== key) await callback.current.reload()
      state.current.seen = key
      if (explicit) fail('')
      return value
    } catch {
      if (explicit) fail(tr('فهرست پیگیری‌ها به‌روز نشد. دوباره امتحان کن.'))
    }
  }
  async function view(item: Item) {
    if (busy) return
    lock(true)
    try {
      await callback.current.reload()
      callback.current.room(item.room)
      await update()
    } catch {
      callback.current.toggle(true)
      fail(tr('گفتگو باز نشد. دوباره امتحان کن.'))
    } finally {
      lock(false)
    }
  }
  useEffect(() => {
    state.current.live = true
    async function refresh(id?: string) {
      const data = await update()
      if (id && data) {
        const item = data.items.find((i) => i.id === id)
        if (item) await view(item)
        else callback.current.toggle(true)
      }
    }
    let fromPush = ''
    if (web) {
      const fragment = location.hash.match(/^#watch=([a-f0-9-]+)$/i)
      if (fragment) {
        fromPush = fragment[1]
        history.replaceState(null, '', location.pathname + location.search)
      }
      if (supports())
        navigator.serviceWorker
          .getRegistration(personalPath)
          .then(async (r) =>
            on(!!(await r?.pushManager.getSubscription()) && Notification.permission === 'granted'),
          )
          .catch(() => {})
    }
    const receive = (event: MessageEvent) => {
      if (event.data?.topic === 'watch-open') void refresh(event.data.id)
      if (event.data?.topic === 'watch-updated') void refresh()
    }
    if (supports()) navigator.serviceWorker.addEventListener('message', receive)
    void refresh(fromPush)
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void update()
    })
    return () => {
      state.current.live = false
      sub.remove()
      if (supports()) navigator.serviceWorker.removeEventListener('message', receive)
    }
  }, [token])
  useEffect(() => {
    const timer = setInterval(
      () => {
        if (AppState.currentState === 'active') void update()
      },
      open || active ? 12000 : 45000,
    )
    return () => clearInterval(timer)
  }, [active, open])
  useEffect(() => {
    if (open || changed) {
      if (open) fail('')
      void update(open)
    }
  }, [open, changed])
  async function push() {
    if (busy || !info?.key || !supports()) return
    lock(true)
    fail('')
    try {
      if (!pushOn && (await Notification.requestPermission()) !== 'granted') {
        fail(tr('اجازهٔ اعلان این سایت را از تنظیمات مرورگر فعال کن.'))
        return
      }
      const registration = await navigator.serviceWorker.register(personalPath + 'alerts.js', {
        scope: personalPath,
      })
      await navigator.serviceWorker.ready
      const current = await registration.pushManager.getSubscription()
      if (pushOn) {
        await api('push', token, { sub: null })
        await current?.unsubscribe()
        on(false)
      } else {
        const key = info.key.replace(/-/g, '+').replace(/_/g, '/')
        const bytes = Uint8Array.from(atob(key.padEnd(Math.ceil(key.length / 4) * 4, '=')), (ch) =>
          ch.charCodeAt(0),
        )
        const sub =
          current ||
          (await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: bytes,
          }))
        await api('push', token, { sub: sub.toJSON() })
        on(true)
      }
      await update()
    } catch (e) {
      fail(
        e instanceof NetworkError
          ? e.message
          : tr('اعلان مرورگر فعال نشد. اتصال و مجوز اعلان را بررسی کن.'),
      )
    } finally {
      lock(false)
    }
  }
  async function cancel(item: Item) {
    if (busy) return
    lock(true)
    fail('')
    try {
      await api('watches', token, { id: item.id, action: 'cancel' })
      await update(true)
    } catch {
      fail(tr('توقف ثبت نشد. دوباره امتحان کن.'))
    } finally {
      lock(false)
    }
  }
  return (
    <>
      {!hideTrigger && (
        <View>
          <Btn
            round
            color={theme.ink}
            icon="bell"
            label={tr('پیگیری‌ها') + (badge ? ' · ' + fa(badge) : '')}
            disabled={disabled}
            go={() => toggle(true)}
            style={{ width: 44, height: 44 }}
          />
          {!!badge && (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: -3,
                right: 0,
                borderRadius: 11,
                minWidth: 18,
                backgroundColor: unseen.length ? red : accent,
                paddingHorizontal: 4,
              }}
            >
              <T bold style={{ fontSize: 11, color: theme.onAccent, textAlign: 'center' }}>
                {fa(badge)}
              </T>
            </View>
          )}
        </View>
      )}
      {open && (
        <Sheet title={tr('پیگیری‌ها')} close={() => toggle(false)}>
          {!!error && <Notice body={error} color={red} />}
          {info?.items.map((item) => (
            <Surface key={item.id}>
              <View style={{ padding: 14, gap: 10 }}>
                <View style={s.row}>
                  <Glyph name={item.active ? 'clock' : 'bell'} color={item.active ? amber : ok} />
                  <View style={{ flex: 1 }}>
                    <T bold>{item.service}</T>
                    <T style={[s.sub, { color: item.active ? amber : ok }]}>
                      {item.active
                        ? tr('در حال پیگیری · تا ') + clock(item.until)
                        : item.seen
                          ? tr('دیده شده')
                          : tr('نتیجهٔ جدید')}{' '}
                      · {clock(item.changed)}
                    </T>
                  </View>
                </View>
                <T style={ui.hint} numberOfLines={3}>
                  {item.title}
                </T>
                <View style={s.row}>
                  <Btn
                    label={item.active ? tr('مشاهدهٔ گفتگو') : tr('مشاهدهٔ نتیجه')}
                    primary={!item.active && !item.seen}
                    disabled={busy}
                    style={{ flex: 1 }}
                    go={() => view(item)}
                  />
                  {item.active && (
                    <Btn
                      label={tr('توقف')}
                      icon="stop"
                      color={red}
                      disabled={busy}
                      go={() => cancel(item)}
                    />
                  )}
                </View>
              </View>
            </Surface>
          ))}
          {info && !info.items.length && (
            <Notice icon="clock" title={tr('هنوز پیگیری نداری')} body={welcome} />
          )}
          <View style={[s.row, { paddingVertical: 5 }]}>
            <T bold style={[ui.title, { flex: 1 }]}>
              {tr('اعلان این دستگاه')}
            </T>
            <Pressable
              accessibilityLabel={tr('به‌روزرسانی')}
              accessibilityRole="button"
              disabled={loading}
              onPress={async () => {
                load(true)
                await update(true)
                load(false)
              }}
              style={{ padding: 10 }}
            >
              <Icon name="retry" color={dim} size={18} />
            </Pressable>
          </View>
          {supports() && info?.key ? (
            <Btn
              label={pushOn ? tr('خاموش کردن اعلان مرورگر') : tr('فعال کردن اعلان مرورگر')}
              primary={!pushOn}
              icon="bell"
              disabled={busy}
              go={push}
            />
          ) : (
            <T style={ui.hint}>
              {web
                ? tr(
                    'برای اعلان بیرون از برنامه از مرورگر سازگار استفاده کن. روی آیفون، تیمیفی را به صفحهٔ اصلی اضافه و از همان‌جا باز کن.',
                  )
                : tr(
                    'در این نسخه نتیجه در گفتگو می‌آید. برای اعلان بیرون از برنامه، نسخهٔ وب را روی گوشی فعال کن.',
                  )}
            </T>
          )}
        </Sheet>
      )}
    </>
  )
}
