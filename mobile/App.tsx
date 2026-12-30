import React, { useEffect, useRef, useState } from 'react'
import {
  Animated,
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
  useWindowDimensions,
  StyleSheet,
} from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { useFonts, Vazirmatn_400Regular, Vazirmatn_700Bold } from '@expo-google-fonts/vazirmatn'
import {
  T,
  Hero,
  Icon,
  Btn,
  Busy,
  Notice,
  Sheet,
  Wide,
  Backdrop,
  green,
  ink,
  dim,
  red,
  s,
  shadow,
  paper,
} from './kit'
import {
  api,
  storage,
  NetworkError,
  uuid,
  digits,
  fa,
  live,
  stoppable,
  type Job,
  type User,
  type Turn,
} from './net'
import { Bubble, Message, Progress } from './Messages'
import { Voice } from './Voice'
const palette: Record<string, string> = {
  stock: '#09735f',
  sales: '#416bb5',
  clients: '#95588a',
  bag: '#b27621',
}
type Account = { token: string; user: User }
type Draft = { id: string; room: string; input: Turn }
type Dialog = 'voice' | 'history' | 'account' | ''
const errorText = (e: unknown) =>
  e instanceof NetworkError ? e.message : 'ارتباط با برنامه برقرار نشد. دوباره امتحان کن.'
// One line per conversation, the latest first.
function talks(jobs: Job[]) {
  const rooms = new Map<string, Job[]>()
  for (const j of jobs) rooms.set(j.room, [...(rooms.get(j.room) || []), j])
  return [...rooms.values()]
    .map((x) => ({ first: x[0], last: x.at(-1)!, count: x.length }))
    .sort((a, b) => b.last.created - a.last.created)
}
function when(at: number) {
  const d = new Date(at)
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('fa-IR', { month: 'long', day: 'numeric' })
}
export default function App() {
  const [loaded, fontError] = useFonts({ Regular: Vazirmatn_400Regular, Bold: Vazirmatn_700Bold })
  const [auth, setAuth] = useState<Account | null>(null),
    [pin, setPin] = useState(''),
    [busy, setBusy] = useState(true),
    [ready, open] = useState(false),
    [error, fail] = useState(''),
    [retry, again] = useState(false)
  async function enter(auto: boolean) {
    setBusy(true)
    fail('')
    again(false)
    try {
      if (auto) {
        const token = await storage.get('.token')
        if (token) setAuth({ token, user: await api<User>('me', token) })
      } else {
        const result = await api<{ token: string; me: User }>('pair', '', { pin })
        await storage.set('.token', result.token)
        setPin('')
        setAuth({ token: result.token, user: result.me })
      }
    } catch (e) {
      if (e instanceof NetworkError && e.status === 401) await storage.del('.token')
      else again(auto)
      fail(errorText(e))
    } finally {
      setBusy(false)
      open(true)
    }
  }
  async function logout() {
    const previous = auth
    setAuth(null)
    fail('')
    await storage.del('.token')
    await storage.del('.pending')
    if (previous) void api('logout', previous.token, {}).catch(() => {})
  }
  useEffect(() => {
    void enter(true)
  }, [])
  if (!loaded && !fontError) return null
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <View style={{ flex: 1, direction: 'ltr', backgroundColor: paper }}>
        {auth ? (
          <Home session={auth} logout={logout} />
        ) : !ready ? (
          <>
            <Backdrop />
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18 }}>
              <Hero size={84} />
              <Busy />
            </View>
          </>
        ) : (
          <>
            <Backdrop />
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              style={{ flex: 1 }}
            >
              <ScrollView
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{
                  flexGrow: 1,
                  justifyContent: 'center',
                  alignItems: 'center',
                  padding: 25,
                }}
              >
                <View style={{ width: '100%', maxWidth: 320, alignItems: 'center', gap: 12 }}>
                  <Hero size={84} />
                  <T bold style={{ fontSize: 20 }}>
                    ورود به تی می فی
                  </T>
                  <T style={[s.sub, { marginBottom: 6 }]}>کد هشت‌رقمی حساب را وارد کن.</T>
                  <TextInput
                    accessibilityLabel="کد ورود"
                    autoComplete="one-time-code"
                    value={fa(pin)}
                    maxLength={16}
                    keyboardType="number-pad"
                    editable={!busy}
                    onChangeText={(v) => {
                      setPin(digits(v).replace(/\D/g, '').slice(0, 8))
                      fail('')
                    }}
                    returnKeyType="go"
                    onSubmitEditing={() => {
                      if (pin.length === 8 && !busy) void enter(false)
                    }}
                    placeholder="––––––––"
                    placeholderTextColor="#7b9187"
                    style={[
                      s.field,
                      {
                        width: '100%',
                        fontSize: 20,
                        backgroundColor: 'white',
                        textAlign: 'center',
                        letterSpacing: 4,
                        writingDirection: 'ltr',
                      },
                    ]}
                  />
                  <Btn
                    label={busy ? 'در حال ورود…' : 'ورود'}
                    primary
                    style={{ width: '100%' }}
                    disabled={busy || pin.length !== 8}
                    go={() => enter(false)}
                  />
                  {!!error && (
                    <Notice
                      tone="error"
                      text={error}
                      {...(retry ? { action: 'تلاش دوباره', go: () => void enter(true) } : {})}
                    />
                  )}
                </View>
              </ScrollView>
            </KeyboardAvoidingView>
          </>
        )}
      </View>
    </SafeAreaProvider>
  )
}
function Home({ session, logout }: { session: Account; logout: () => void }) {
  const { token } = session
  const energy = useRef(new Animated.Value(0)).current
  const [me, user] = useState(session.user),
    [room, setRoom] = useState(uuid),
    [jobs, save] = useState<Job[]>([])
  const [text, type] = useState(''),
    [dialog, show] = useState<Dialog>(''),
    [voiceTitle, setVoiceTitle] = useState(''),
    [error, fail] = useState(''),
    [offline, cut] = useState(false),
    [leaving, leave] = useState(false),
    [busy, working] = useState(false),
    [sending, preview] = useState(''),
    [kbd, key] = useState(false)
  const lock = useRef(false),
    active = useRef(true),
    log = useRef<React.ComponentRef<typeof ScrollView>>(null)
  const position = useRef({ height: 0, y: 0, view: 0 })
  const scope = useRef(me.scope)
  const unsent = useRef<Draft | null>(null)
  const { width, height } = useWindowDimensions(),
    wide = width >= 720 && height >= 630,
    small = height < 670 || width <= 350,
    landscape = height < 470
  const items = jobs.filter((j) => j.room === room),
    front = !items.length && !busy
  const apiCall = <T,>(path: string, body?: unknown) => api<T>(path, token, body)
  const update = (j: Job) =>
    save((old) => {
      const known = old.find((x) => x.id === j.id)
      if (known && JSON.stringify(known) === JSON.stringify(j)) return old
      return [...old.filter((x) => x.id !== j.id), j].sort((a, b) => a.created - b.created)
    })
  const dismiss = () => {
    show('')
    leave(false)
  }
  async function problem(e: unknown) {
    if (e instanceof NetworkError && e.status === 401) {
      logout()
      return
    }
    // A lost connection is a state of the screen, not a message for one request.
    if (e instanceof NetworkError && !e.status) cut(true)
    else fail(errorText(e))
  }
  async function refresh(initial = false) {
    if (lock.current) return
    try {
      const [info, list] = await Promise.all([apiCall<User>('me'), apiCall<Job[]>('jobs')])
      if (!active.current || lock.current) return
      cut(false)
      if (info.scope !== scope.current) {
        scope.current = info.scope
        setRoom(uuid())
        type('')
        dismiss()
        await storage.del('.pending')
      }
      user(info)
      save(list.reverse())
      if (initial) {
        const id = await storage.get('.pending')
        const j = list.find((x) => x.id === id)
        if (j) setRoom(j.room)
        if (id && !j) {
          try {
            const current = await apiCall<Job>('jobs/' + id)
            update(current)
            setRoom(current.room)
          } catch {
            fail('ارسال قبلی پیدا نشد. پیش از تکرار، سوابق را بررسی کن.')
          }
        }
        await storage.del('.pending')
      }
    } catch (e) {
      await problem(e)
    }
  }
  useEffect(() => {
    active.current = true
    void refresh(true)
    const app = AppState.addEventListener('change', (a) => {
      if (a === 'active') void refresh()
    })
    const up = Keyboard.addListener('keyboardDidShow', () => key(true)),
      down = Keyboard.addListener('keyboardDidHide', () => key(false))
    return () => {
      active.current = false
      app.remove()
      up.remove()
      down.remove()
    }
  }, [])
  const awaiting = jobs
    .filter(live)
    .slice(-4)
    .map((x) => x.id)
    .join(',')
  useEffect(() => {
    if (!awaiting) return
    let stopped = false,
      misses = 0,
      t: ReturnType<typeof setTimeout>
    async function poll() {
      try {
        const list = await Promise.all(awaiting.split(',').map((id) => apiCall<Job>('jobs/' + id)))
        if (!stopped) {
          list.forEach(update)
          cut(false)
          misses = 0
        }
      } catch (e) {
        if (e instanceof NetworkError && e.status === 404) {
          await refresh()
          return
        }
        misses++
        if (!stopped) await problem(e)
      }
      if (!stopped) t = setTimeout(poll, Math.min(8000, 1000 * 2 ** misses))
    }
    t = setTimeout(poll, 500)
    return () => {
      stopped = true
      clearTimeout(t)
    }
  }, [awaiting])
  const bottom = () =>
    requestAnimationFrame(() => {
      const { height, y, view } = position.current
      if (view > 0 && height > view - 14)
        log.current?.scrollTo({ y: Math.max(0, y - 10), animated: true })
      else log.current?.scrollToEnd({ animated: true })
    })
  useEffect(() => {
    if (items.length) bottom()
  }, [room, items.length, items.at(-1)?.status, kbd])
  const voice = dialog === 'voice'
  const pending = items.findLast(live),
    disabled = busy || !!pending
  function dictate() {
    if (disabled) return
    fail('')
    Keyboard.dismiss()
    setVoiceTitle('میکروفون')
    show('voice')
  }
  async function send(input: Turn, typed = false) {
    if (lock.current || disabled) return false
    lock.current = true
    working(true)
    fail('')
    Keyboard.dismiss()
    // The same request keeps its id, so sending it again can never run it twice.
    const before = unsent.current
    const body: Draft =
      before?.room === room && JSON.stringify(before.input) === JSON.stringify(input)
        ? before
        : { id: uuid(), room, input }
    preview(
      input.kind === 'text'
        ? input.text
        : input.kind === 'order'
          ? 'سفارش کد ' + input.sku
          : me.shortcuts.find((x) => x.id === input.key)?.title || '',
    )
    if (typed) type('')
    try {
      await storage.set('.pending', body.id)
      let job: Job
      try {
        job = await apiCall<Job>('jobs', body)
      } catch (e) {
        if (!(e instanceof NetworkError) || e.status) throw e
        job = await apiCall<Job>('jobs', body)
      }
      unsent.current = null
      cut(false)
      update(job)
      return true
    } catch (e) {
      const lost = e instanceof NetworkError && (!e.status || e.status >= 500)
      unsent.current = lost ? body : null
      if (typed && input.kind === 'text') type((now) => now || input.text)
      if (lost && !e.status) fail('فرستاده نشد. ' + e.message)
      else await problem(e)
      return false
    } finally {
      lock.current = false
      working(false)
      preview('')
    }
  }
  const resend = (input: Turn) => void send(input, input.kind === 'text' && input.text === text.trim())
  async function halt(j: Job) {
    try {
      update(await apiCall<Job>('jobs/' + j.id + '/cancel', {}))
    } catch (e) {
      // It may have finished a moment earlier, then the answer is what matters.
      if (e instanceof NetworkError && e.status === 409) await reload(j.id)
      else await problem(e)
    }
  }
  async function reload(id: string) {
    try {
      update(await apiCall<Job>('jobs/' + id))
    } catch (e) {
      await problem(e)
    }
  }
  async function decide(j: Job, approve: boolean) {
    if (disabled || lock.current) return
    lock.current = true
    working(true)
    fail('')
    try {
      await storage.set('.pending', j.id)
      update(await apiCall<Job>('jobs/' + j.id + '/decision', { approve, version: 1 }))
    } catch (e) {
      await problem(e)
      lock.current = false
      await refresh()
    } finally {
      lock.current = false
      working(false)
    }
  }
  const latest = useRef({ send, decide, reload })
  latest.current = { send, decide, reload }
  const act = useRef({
    send: (i: Turn) => latest.current.send(i),
    decide: (j: Job, yes: boolean) => void latest.current.decide(j, yes),
    reload: (id: string) => void latest.current.reload(id),
  }).current
  const chips = me.shortcuts.map((x) => (
    <Pressable
      key={x.id}
      accessibilityRole="button"
      accessibilityLabel={x.title}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={{ top: 5, bottom: 5 }}
      onPress={() => void send({ kind: 'shortcut', key: x.id })}
      style={({ pressed }) => [
        s.row,
        styles.chip,
        front && styles.tile,
        { opacity: pressed || disabled ? 0.5 : 1 },
      ]}
    >
      <Icon name={x.icon} size={front ? 19 : 16} color={palette[x.icon] || green} />
      <T bold numberOfLines={1} style={{ fontSize: front ? 13.5 : 12.5, flexShrink: 1 }}>
        {x.title}
      </T>
    </Pressable>
  ))
  const shortcuts = !chips.length ? null : front ? (
    <View style={styles.tiles}>{chips}</View>
  ) : (
    <View style={{ width: '100%', maxWidth: 680 }}>
      <Wide>
        <View style={[s.row, { gap: 6 }]}>{chips}</View>
      </Wide>
    </View>
  )
  const composer = voice ? (
    <Voice
      token={token}
      active={me.voice}
      draft={text}
      title={setVoiceTitle}
      energy={energy}
      saveDraft={type}
      close={dismiss}
      disabled={disabled}
      send={(v) => {
        type(v)
        dismiss()
        void send({ kind: 'text', text: v.trim() }, true)
      }}
    />
  ) : (
    <View style={[s.row, styles.composer, shadow]}>
      <TextInput
        accessibilityLabel="متن درخواست"
        value={text}
        placeholder="پیامت رو بنویس…"
        placeholderTextColor="#718279"
        onChangeText={type}
        multiline
        maxLength={3500}
        style={styles.input}
      />
      {!!text.trim() && (
        <Btn round icon="mic" disabled={disabled} label="ضبط صدا" style={s.ghost} go={dictate} />
      )}
      {pending && stoppable(pending) ? (
        <Btn round icon="stop" label="توقف پاسخ" color={red} go={() => void halt(pending)} />
      ) : (
        <Btn
          round
          primary
          disabled={disabled}
          icon={text.trim() ? 'send' : 'mic'}
          label={text.trim() ? 'ارسال' : 'پیام صوتی'}
          go={() => (text.trim() ? void send({ kind: 'text', text: text.trim() }, true) : dictate())}
        />
      )}
    </View>
  )
  return (
    <>
      {front && <Backdrop />}
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <View
            style={[
              s.row,
              styles.head,
              { paddingHorizontal: wide ? 38 : 14, paddingVertical: small ? 5 : 8 },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="حساب من"
              disabled={voice}
              style={[s.row, { flex: 1 }]}
              onPress={() => show('account')}
            >
              <View style={styles.mark}>
                <Icon name="gem" size={20} color="#ffe2ab" />
              </View>
              <View style={{ flex: 1 }}>
                <T bold numberOfLines={1} style={{ fontSize: 14.5 }}>
                  {me.store}
                </T>
                <T numberOfLines={1} style={{ color: dim, fontSize: 11.5 }}>
                  {me.assistant}
                </T>
              </View>
            </Pressable>
            <Btn
              round
              disabled={voice}
              label="گفتگوهای اخیر"
              icon="history"
              style={s.ghost}
              go={() => show('history')}
            />
            <Btn
              round
              label="گفتگوی تازه"
              disabled={busy || voice}
              icon="edit"
              style={s.ghost}
              go={() => {
                setRoom(uuid())
                type('')
                fail('')
                Keyboard.dismiss()
              }}
            />
          </View>
          {wide && front && <View style={{ flex: 1 }} />}
          {front ? (
            <View
              style={{
                flex: wide ? undefined : 1,
                justifyContent: 'center',
                alignItems: 'center',
                paddingHorizontal: 14,
                marginBottom: wide ? 28 : 0,
              }}
            >
              {!landscape && !kbd && (
                <>
                  <View style={{ alignItems: 'center', justifyContent: 'center' }}>
                    {voice && (
                      <>
                        <Animated.View
                          style={[
                            styles.halo,
                            {
                              width: '119%',
                              height: '119%',
                              transform: [
                                {
                                  scale: energy.interpolate({
                                    inputRange: [0, 1],
                                    outputRange: [1, 1.07],
                                  }),
                                },
                              ],
                            },
                          ]}
                        />
                        <Animated.View
                          style={[
                            styles.halo,
                            {
                              width: '143%',
                              height: '143%',
                              backgroundColor: 'transparent',
                              transform: [
                                {
                                  scale: energy.interpolate({
                                    inputRange: [0, 1],
                                    outputRange: [1, 1.11],
                                  }),
                                },
                              ],
                            },
                          ]}
                        />
                      </>
                    )}
                    <Hero size={wide ? 124 : small ? 76 : 96} />
                  </View>
                  <T
                    bold
                    style={{
                      fontSize: voice ? 18 : wide ? 26 : 21,
                      marginTop: voice ? (small ? 28 : 36) : 12,
                    }}
                  >
                    {voice ? voiceTitle : 'چطور کمکت کنم؟'}
                  </T>
                </>
              )}
            </View>
          ) : (
            <ScrollView
              ref={log}
              onLayout={(e) => {
                position.current.view = e.nativeEvent.layout.height
              }}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{
                padding: 14,
                gap: 22,
                width: '100%',
                maxWidth: 708,
                alignSelf: 'center',
              }}
            >
              {items.map((j) => (
                <View
                  key={j.id}
                  onLayout={(e) => {
                    if (j.id === items.at(-1)?.id) {
                      const { height, y } = e.nativeEvent.layout
                      position.current = { ...position.current, height, y }
                      bottom()
                    }
                  }}
                  style={{ gap: 10 }}
                >
                  <Message
                    job={j}
                    last={j === items.at(-1)}
                    disabled={disabled || voice}
                    send={act.send}
                    decide={act.decide}
                    reload={act.reload}
                  />
                </View>
              ))}
              {!!sending && (
                <View style={{ gap: 10 }}>
                  <Bubble text={sending} />
                  <View style={styles.pending}>
                    <Hero size={22} />
                    <Progress title="در حال فرستادن" />
                  </View>
                </View>
              )}
            </ScrollView>
          )}
          <View
            style={{
              alignItems: 'center',
              paddingHorizontal: 14,
              paddingBottom: landscape || kbd ? 6 : 12,
              paddingTop: 6,
              gap: front && !kbd && !landscape && !voice ? (wide ? 24 : 16) : 8,
            }}
          >
            {(!!error || offline) && (
              <View style={{ width: '100%', maxWidth: 680 }}>
                {error ? (
                  <Notice
                    tone="error"
                    text={error}
                    disabled={disabled}
                    close={() => fail('')}
                    {...(unsent.current?.room === room
                      ? { action: 'دوباره بفرست', go: () => resend(unsent.current!.input) }
                      : {})}
                  />
                ) : (
                  <Notice
                    tone="info"
                    text="ارتباط با سرور قطع است."
                    action="تلاش دوباره"
                    go={() => void refresh()}
                  />
                )}
              </View>
            )}
            {!voice && !(wide && front) && !kbd && (!landscape || front) && shortcuts}
            {composer}
            {!voice && wide && front && shortcuts}
          </View>
          {wide && front && <View style={{ flex: 1 }} />}
        </KeyboardAvoidingView>
      </SafeAreaView>
      {dialog === 'account' && (
        <Sheet title={me.store} close={dismiss}>
          <T style={s.sub}>
            {me.assistant} · {me.chat ? 'گفتگو فعال است' : 'فعلاً میان‌برها فعال‌اند'} ·{' '}
            {me.voice ? 'گفتار فعال است' : 'گفتار غیرفعال است'}
          </T>
          <Btn
            icon="retry"
            label="به‌روزرسانی دسترسی"
            go={() => {
              dismiss()
              void refresh()
            }}
          />
          {leaving ? (
            <View style={{ gap: 8 }}>
              <T style={s.sub}>برای ورود دوباره کد تازه لازم است. خارج می‌شوی؟</T>
              <View style={s.row}>
                <Btn label="بله، خارج شو" color={red} style={{ flex: 1 }} go={logout} />
                <Btn label="انصراف" style={{ flex: 1 }} go={() => leave(false)} />
              </View>
            </View>
          ) : (
            <Btn label="خروج از حساب" icon="logout" color={red} go={() => leave(true)} />
          )}
        </Sheet>
      )}
      {dialog === 'history' && (
        <Sheet title="گفتگوهای اخیر" close={dismiss}>
          {!jobs.length && <T style={s.sub}>هنوز گفتگویی نداری.</T>}
          <View>
            {talks(jobs).map(({ first, last, count }) => (
              <Pressable
                accessibilityRole="button"
                key={first.room}
                onPress={() => {
                  setRoom(first.room)
                  dismiss()
                  type('')
                  fail('')
                }}
                style={({ pressed }) => [
                  s.row,
                  s.sep,
                  { opacity: pressed ? 0.6 : 1 },
                  first.room === room && styles.current,
                ]}
              >
                <View style={{ flex: 1 }}>
                  <T bold numberOfLines={1} style={{ fontSize: 14 }}>
                    {fa(first.input)}
                  </T>
                  <T
                    numberOfLines={1}
                    style={[s.sub, { fontSize: 12.5 }, last.status === 'failed' && { color: red }]}
                  >
                    {live(last)
                      ? 'در حال انجام'
                      : last.status === 'review'
                        ? 'منتظر تأیید'
                        : fa(last.output?.text || '')}
                  </T>
                </View>
                <T style={[s.sub, { fontSize: 11.5 }]}>
                  {when(last.created)}
                  {count > 1 ? ' · ' + fa(count) + ' پیام' : ''}
                </T>
              </Pressable>
            ))}
          </View>
        </Sheet>
      )}
    </>
  )
}
const styles = StyleSheet.create({
  head: { justifyContent: 'space-between', gap: 8 },
  mark: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: green,
    borderRadius: 12,
  },
  chip: {
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 17,
    backgroundColor: 'white',
    borderColor: '#e7eee9',
    borderWidth: 1,
  },
  tiles: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
    maxWidth: 520,
  },
  tile: {
    minHeight: 46,
    borderRadius: 14,
    flexGrow: 1,
    flexBasis: '40%',
    gap: 9,
    paddingHorizontal: 14,
  },
  pending: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 8 },
  current: { backgroundColor: '#f3f8f5', borderRadius: 10, paddingHorizontal: 8 },
  halo: {
    position: 'absolute',
    borderRadius: 200,
    borderWidth: 1,
    borderColor: 'rgba(21,122,89,.10)',
    backgroundColor: 'rgba(21,122,89,.035)',
  },
  composer: {
    maxWidth: 680,
    width: '100%',
    padding: 5,
    backgroundColor: 'white',
    borderRadius: 26,
    borderWidth: 1,
    borderColor: '#e5efe8',
    gap: 4,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 125,
    textAlign: 'right',
    writingDirection: 'rtl',
    fontSize: 15,
    color: ink,
    fontFamily: 'Regular',
    paddingHorizontal: 12,
    paddingVertical: 9,
    ...Platform.select({ web: { height: 42, outlineColor: '#8abdad', borderRadius: 21 } }),
  },
})
