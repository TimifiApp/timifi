import { tr, uiEnd } from './locale.ts'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import { useFonts, Vazirmatn_400Regular, Vazirmatn_700Bold } from '@expo-google-fonts/vazirmatn'
import { Accent, Brand, Look, colors, heading, primary } from './identity'
import { Btn, Icon, Notice, T, dim, s } from './kit'
import { Cards } from './Cards'
import { Composer } from './Composer'
import { PhoneTask } from './PhoneTask'
import { RichText } from './RichText'
import { Voice } from './Voice'
import { WorkProgress } from './WorkProgress'
import { onAgain } from './assist'
import { away } from './background'
import { rtl } from './chatRules'
import { keep } from './keep'
import { api, live, NetworkError, serverNow, storage, uuid, type Job, type User } from './net'
import { body, deliver, pause, type Parcel } from './outbox'
import { reviewBlock } from './permissionRules'
import { phone } from './phone'

type Session = { token: string; user: User }
// What the assist gesture opens: one short conversation over the app that is on the screen.
// It uses the same account, line of messages and history as the app.
export function AssistPanel() {
  const [loaded, fontError] = useFonts({ Regular: Vazirmatn_400Regular, Bold: Vazirmatn_700Bold })
  const [session, set] = useState<Session | null>(),
    [error, fail] = useState('')
  const load = async () => {
    fail('')
    try {
      const token = await storage.get('.token')
      if (!token) return set(null)
      const user = keep.read<{ user: User }>('session')?.user || (await api<User>('me', token))
      set({ token, user })
    } catch (e) {
      if ((e as NetworkError).status === 401) set(null)
      else fail((e as Error).message)
    }
  }
  useEffect(() => void load(), [])
  if (!loaded && !fontError) return null
  return (
    <SafeAreaProvider>
      {session ? (
        <Talk {...session} signedOut={() => set(null)} />
      ) : (
        <Frame title={tr('تیمیفی')}>
          {error ? (
            <Notice text={error} action={tr('تلاش دوباره')} go={() => void load()} />
          ) : session === null ? (
            <View style={{ alignItems: 'center', gap: 12, paddingVertical: 10 }}>
              <T style={{ textAlign: 'center', lineHeight: 26 }}>
                {tr('برای شروع، یک بار وارد تیمیفی شو.')}
              </T>
              <Btn primary icon="expand" label={tr('باز کردن تیمیفی')} go={() => leave('')} />
            </View>
          ) : (
            <ActivityIndicator color={primary} style={{ margin: 18 }} />
          )}
        </Frame>
      )}
    </SafeAreaProvider>
  )
}
function leave(room: string) {
  phone.openApp(room)
  phone.closePanel()
}
function Frame({
  title,
  room,
  energy,
  children,
}: {
  title: string
  room?: string
  energy?: Animated.Value
  children: React.ReactNode
}) {
  const accent = React.useContext(Accent)
  const insets = useSafeAreaInsets()
  const shown = useRef(new Animated.Value(0)).current
  const closing = useRef(false)
  useEffect(() => {
    Animated.timing(shown, {
      toValue: 1,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start()
  }, [])
  function close() {
    if (closing.current) return
    closing.current = true
    Keyboard.dismiss()
    Animated.timing(shown, { toValue: 0, duration: 150, useNativeDriver: true }).start(
      phone.closePanel,
    )
  }
  const bare = { width: 40, height: 40, minHeight: 40 }
  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={{ flex: 1, justifyContent: 'flex-end', direction: 'ltr' }}
    >
      <Pressable
        accessibilityLabel={tr('بستن دستیار')}
        style={StyleSheet.absoluteFill}
        onPress={close}
      />
      <Animated.View
        testID="assist-panel"
        accessibilityViewIsModal
        style={[
          styles.panel,
          {
            marginBottom: Math.max(insets.bottom, 10),
            shadowColor: accent,
            opacity: shown,
            transform: [
              { translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [70, 0] }) },
            ],
          },
        ]}
      >
        <LinearGradient
          pointerEvents="none"
          colors={[accent + '1F', accent + '00']}
          style={styles.glow}
        />
        <View style={[s.row, { gap: 9 }]}>
          <Animated.View
            style={
              energy && {
                transform: [
                  { scale: energy.interpolate({ inputRange: [0, 1], outputRange: [1, 1.22] }) },
                ],
              }
            }
          >
            <Brand size={28} />
          </Animated.View>
          <T
            bold
            numberOfLines={1}
            accessibilityLiveRegion="polite"
            style={{ flex: 1, fontSize: 15 }}
          >
            {title}
          </T>
          {room !== undefined && (
            <Btn
              round
              icon="expand"
              label={tr('ادامه در تیمیفی')}
              color={dim}
              style={bare}
              go={() => leave(room)}
            />
          )}
          <Btn round icon="close" label={tr('بستن')} color={dim} style={bare} go={close} />
        </View>
        {children}
      </Animated.View>
    </KeyboardAvoidingView>
  )
}
function Talk({ token, user: known, signedOut }: Session & { signedOut: () => void }) {
  const [me, user] = useState(known),
    [room, setRoom] = useState(uuid),
    [jobs, save] = useState<Job[]>([]),
    [text, type] = useState(''),
    [speaking, speak] = useState(() => known.voice && phone.canListen()),
    [turn, next] = useState(0),
    [caption, setCaption] = useState(''),
    [error, fail] = useState(''),
    // On this device only, until there is a connection.
    [waiting, hold] = useState<Parcel | null>(null),
    [sending, setSending] = useState(false),
    [said, keepSaid] = useState('')
  const energy = useRef(new Animated.Value(0)).current
  const log = useRef<React.ComponentRef<typeof ScrollView>>(null)
  const { height } = useWindowDimensions()
  const prefs = me.preferences?.values
  const accent = prefs ? colors[prefs.accent] : primary
  const size = heading[prefs?.fontSize || 'medium']
  const alive = useRef(true)
  const lock = useRef(false)
  const update = (j: Job) =>
    save((old) =>
      old.some((x) => x.id === j.id) ? old.map((x) => (x.id === j.id ? j : x)) : [...old, j],
    )
  function problem(e: unknown) {
    if (!alive.current) return
    if ((e as NetworkError).status === 401) signedOut()
    else
      fail(
        e instanceof NetworkError
          ? e.message
          : tr('ارتباط با برنامه برقرار نشد. دوباره امتحان کن.'),
      )
  }
  const last = jobs.at(-1)
  const working = sending || jobs.some(live)
  const busy = working || !!waiting
  const latest = useRef({ busy, jobs })
  latest.current = { busy, jobs }
  useEffect(() => {
    alive.current = true
    void api<User>('me', token).then(
      (u) => alive.current && user(u),
      (e) => {
        if ((e as NetworkError).status === 401) problem(e)
      },
    )
    const again = onAgain(() => {
      if (latest.current.busy) return
      setRoom(uuid())
      save([])
      fail('')
      type('')
      next((n) => n + 1)
      speak(known.voice && phone.canListen())
    })
    // The person left before the answer. The app tells them when it is ready.
    const app = AppState.addEventListener('change', (state) => {
      if (state !== 'background') return
      const ids = latest.current.jobs.filter(live).map((j) => j.id)
      if (ids.length || (keep.read<Parcel[]>('outbox') || []).some((p) => !p.fault))
        void away.start(ids).catch(() => {})
    })
    return () => {
      alive.current = false
      again()
      app.remove()
    }
  }, [])
  const line = () => keep.read<Parcel[]>('outbox') || []
  const drop = (id: string) =>
    keep.write(
      'outbox',
      line().filter((p) => p.id !== id),
    )
  async function push(parcel: Parcel) {
    let outcome: Awaited<ReturnType<typeof deliver>> = 'empty'
    setSending(true)
    outcome = await deliver(
      () => line().filter((p) => p.id === parcel.id),
      (p) => api<Job>('jobs', token, body(p)),
      {
        sent: (p, job) => {
          drop(p.id)
          if (alive.current) update(job)
        },
        refused: (p, reason) => {
          drop(p.id)
          if (!alive.current) return
          fail(reason)
          if (p.input.kind === 'text') type(p.input.text)
        },
      },
    )
    if (!alive.current) return
    setSending(false)
    if (outcome === 'signin') return signedOut()
    if (outcome === 'storage') fail(tr('ذخیرهٔ وضعیت ارسال ممکن نشد. فضای گوشی را بررسی کن.'))
    hold(outcome === 'empty' ? null : parcel)
  }
  async function send(value: string) {
    const message = value.trim()
    if (!message || lock.current || latest.current.busy) return
    lock.current = true
    speak(false)
    fail('')
    type('')
    keepSaid(message)
    Keyboard.dismiss()
    const parcel: Parcel = {
      id: uuid(),
      room,
      scope: me.scope,
      input: { kind: 'text', text: message },
      label: message,
      media: [],
      created: serverNow(),
      phone: phone.offer(me),
    }
    if (keep.write('outbox', [...line(), parcel])) await push(parcel)
    else {
      type(message)
      fail(tr('پیام روی گوشی ذخیره نشد. حافظهٔ گوشی را بررسی کن.'))
    }
    lock.current = false
  }
  const misses = useRef(0)
  useEffect(() => {
    if (!waiting) {
      misses.current = 0
      return
    }
    const timer = setTimeout(() => {
      // The app may have sent it in the meantime, so the server has the last word.
      if (line().some((p) => p.id === waiting.id)) void push({ ...waiting })
      else
        void api<Job>('jobs/' + waiting.id, token).then(
          (j) => {
            update(j)
            hold(null)
          },
          () => alive.current && hold({ ...waiting }),
        )
    }, pause(misses.current++))
    return () => clearTimeout(timer)
  }, [waiting])
  const awaiting = jobs.find(live)?.id
  useEffect(() => {
    if (!awaiting) return
    let stopped = false,
      failures = 0,
      timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const j = await api<Job>('jobs/' + awaiting, token)
        if (stopped) return
        failures = 0
        fail('')
        update(j)
      } catch (e) {
        failures++
        if (!stopped && failures > 1) problem(e)
      }
      if (!stopped) timer = setTimeout(poll, Math.min(8000, 900 * 2 ** failures))
    }
    timer = setTimeout(poll, 500)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [awaiting])
  // An answer that was on the screen is not a new result in the app.
  useEffect(() => {
    if (!last?.unreadAt) return
    const timer = setTimeout(() => {
      if (AppState.currentState === 'active')
        void api('jobs/' + last.id + '/seen', token, { unreadAt: last.unreadAt }).catch(() => {})
    }, 900)
    return () => clearTimeout(timer)
  }, [last?.id, last?.unreadAt])
  async function act(path: string, value: object) {
    if (!last) return
    try {
      update(await api<Job>('jobs/' + last.id + path, token, value))
    } catch (e) {
      problem(e)
    }
  }
  const needsApp =
    !!last?.output &&
    (last.output.browserOpen ||
      last.output.mcpOpen ||
      last.output.openSettings ||
      last.output.tracking)
  const title = speaking
    ? caption || tr('میکروفون')
    : !jobs.length && !busy
      ? tr('چطور کمکت کنم؟')
      : prefs?.assistantName || tr('تیمیفی')
  const answers = useMemo(
    () =>
      jobs.map((j) => (
        <View key={j.id} style={{ gap: 9 }}>
          <T style={[styles.said, { textAlign: rtl(j.input) ? 'right' : 'left' }]}>{j.input}</T>
          {live(j) && (
            <WorkProgress
              job={j}
              live
              stop={() => void act(j.browsing ? '/stop-browser' : '/stop-tools', {})}
            />
          )}
          <PhoneTask job={j} token={token} update={update} />
          {!!j.output?.text &&
            !reviewBlock(j) &&
            (j.status === 'failed' || j.status === 'expired' ? (
              <Notice text={j.output.text} />
            ) : (
              <RichText body={j.output.text} size={size} />
            ))}
          <Cards
            job={j}
            disabled={busy}
            send={async (input) => {
              if (input.kind === 'text') await send(input.text)
              return true
            }}
            decide={(_, approve) => void act('/decision', { approve, version: j.version })}
          />
        </View>
      )),
    [jobs, busy, size],
  )
  return (
    <Look avatar={prefs?.assistantIcon || 'timifi'}>
      <Accent.Provider value={accent}>
        <Frame title={title} room={jobs.length || waiting ? room : ''} energy={energy}>
          {(!!jobs.length || busy) && (
            <ScrollView
              ref={log}
              style={{ maxHeight: Math.round(height * 0.46), flexGrow: 0 }}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 18, paddingVertical: 4, paddingHorizontal: 3 }}
              onContentSizeChange={() =>
                jobs.length > 1 && log.current?.scrollToEnd({ animated: true })
              }
            >
              {answers}
              {(waiting || sending) && (
                <T style={[styles.said, { textAlign: rtl(said) ? 'right' : 'left' }]}>{said}</T>
              )}
              {(waiting || sending) && (
                <View style={[s.row, { gap: 7 }]}>
                  {sending && !waiting ? (
                    <ActivityIndicator size="small" color={accent} />
                  ) : (
                    <Icon name="clock" size={16} color={dim} />
                  )}
                  <T accessibilityLiveRegion="polite" style={[s.sub, { flex: 1, lineHeight: 22 }]}>
                    {waiting
                      ? tr('هنوز نرفته. وصل که شد خودش فرستاده می‌شود و می‌توانی بروی.')
                      : tr('در حال ارسال…')}
                  </T>
                </View>
              )}
              {needsApp && !busy && (
                <Btn
                  icon="expand"
                  label={tr('ادامه در تیمیفی')}
                  style={{
                    alignSelf: uiEnd,
                    minHeight: 40,
                    borderWidth: 0,
                    backgroundColor: accent + '0D',
                  }}
                  go={() => leave(room)}
                />
              )}
            </ScrollView>
          )}
          {!!error && <Notice text={error} close={() => fail('')} />}
          {speaking ? (
            <Voice
              key={turn}
              handsFree
              enter={prefs?.enterToSend ?? true}
              token={token}
              active={me.voice}
              draft={text}
              title={setCaption}
              energy={energy}
              saveDraft={type}
              close={() => speak(false)}
              disabled={busy}
              send={(v) => void send(v)}
            />
          ) : (
            <Composer
              value={text}
              change={type}
              enter={prefs?.enterToSend ?? true}
              disabled={busy}
              dictate={() => {
                if (!me.voice) return fail(tr('تبدیل صدا برای این حساب فعال نیست.'))
                Keyboard.dismiss()
                fail('')
                speak(true)
              }}
              send={() => void send(text)}
            />
          )}
        </Frame>
      </Accent.Provider>
    </Look>
  )
}
const styles = StyleSheet.create({
  said: { color: dim, fontSize: 13.5, lineHeight: 22 },
  panel: {
    alignSelf: 'center',
    width: '96%',
    maxWidth: 560,
    backgroundColor: 'white',
    borderRadius: 30,
    padding: 12,
    gap: 10,
    overflow: 'hidden',
    shadowOpacity: 0.25,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 8 },
    elevation: 16,
  },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 92 },
})
