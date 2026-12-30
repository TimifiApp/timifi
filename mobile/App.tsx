import React, { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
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
import { T, Hero, Icon, Btn, Sheet, Backdrop, green, ink, dim, s, shadow, paper } from './kit'
import {
  api,
  storage,
  NetworkError,
  uuid,
  digits,
  fa,
  live,
  type Job,
  type User,
  type Turn,
} from './net'
import { Cards } from './Cards'
import { Voice } from './Voice'
const palette: Record<string, string> = {
  stock: '#09735f',
  sales: '#416bb5',
  clients: '#95588a',
  bag: '#b27621',
}
type Account = { token: string; user: User }
type Dialog = 'voice' | 'history' | 'account' | ''
const errorText = (e: unknown) =>
  e instanceof NetworkError ? e.message : 'ارتباط با برنامه برقرار نشد. دوباره امتحان کن.'
export default function App() {
  const [loaded, fontError] = useFonts({ Regular: Vazirmatn_400Regular, Bold: Vazirmatn_700Bold })
  const [auth, setAuth] = useState<Account | null>(null),
    [pin, setPin] = useState(''),
    [busy, setBusy] = useState(true),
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
                <View style={{ width: '100%', maxWidth: 360, alignItems: 'center', gap: 16 }}>
                  <Hero size={121} />
                  <T bold style={{ fontSize: 26 }}>
                    {process.env.EXPO_PUBLIC_PERSONAL === '1' ? 'تیمیفی شخصی' : 'ورود به تی می فی'}
                  </T>
                  <T style={s.sub}>کد یک‌بارمصرف حساب را وارد کن.</T>
                  <TextInput
                    accessibilityLabel="کد ورود"
                    autoComplete="one-time-code"
                    value={fa(pin)}
                    maxLength={8}
                    keyboardType="number-pad"
                    onChangeText={(v) => setPin(digits(v).replace(/\D/g, ''))}
                    placeholder="— — — — — — — —"
                    placeholderTextColor="#7b9187"
                    style={[
                      s.field,
                      {
                        width: '100%',
                        fontSize: 22,
                        backgroundColor: 'white',
                        textAlign: 'center',
                        letterSpacing: 4,
                        writingDirection: 'ltr',
                      },
                    ]}
                  />
                  {busy ? (
                    <ActivityIndicator color={green} />
                  ) : (
                    <Btn
                      label="ورود"
                      primary
                      style={{ width: '100%' }}
                      disabled={pin.length !== 8}
                      go={() => enter(false)}
                    />
                  )}
                  {!!error && <T style={{ color: '#934835' }}>{error}</T>}
                  {retry && <Btn label="تلاش دوباره" icon="retry" go={() => enter(true)} />}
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
    [busy, working] = useState(false),
    [kbd, key] = useState(false)
  const lock = useRef(false),
    active = useRef(true),
    log = useRef<React.ComponentRef<typeof ScrollView>>(null)
  const position = useRef({ height: 0, y: 0, view: 0 })
  const scope = useRef(me.scope)
  const { width, height } = useWindowDimensions(),
    wide = width >= 720 && height >= 630,
    small = height < 670 || width <= 350,
    landscape = height < 470
  const items = jobs.filter((j) => j.room === room),
    front = !items.length && !busy
  const apiCall = <T,>(path: string, body?: unknown) => api<T>(path, token, body)
  const update = (j: Job) =>
    save((old) => [...old.filter((x) => x.id !== j.id), j].sort((a, b) => a.created - b.created))
  const dismiss = () => show('')
  async function problem(e: unknown) {
    if (e instanceof NetworkError && e.status === 401) {
      logout()
      return
    }
    fail(errorText(e))
  }
  async function refresh(initial = false) {
    if (lock.current) return
    try {
      const info = await apiCall<User>('me')
      const list = await apiCall<Job[]>('jobs')
      if (!active.current || lock.current) return
      if (info.scope !== scope.current) {
        scope.current = info.scope
        setRoom(uuid())
        type('')
        dismiss()
        await storage.del('.pending')
      }
      user(info)
      save(list.reverse())
      fail('')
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
      t: ReturnType<typeof setTimeout>
    async function poll() {
      try {
        for (const id of awaiting.split(',')) {
          const j = await apiCall<Job>('jobs/' + id)
          if (!stopped) {
            update(j)
            fail('')
          }
        }
      } catch (e) {
        if (e instanceof NetworkError && e.status === 404) {
          await refresh()
          return
        }
        if (!stopped) await problem(e)
      }
      if (!stopped) t = setTimeout(poll, 1250)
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
  const disabled = busy || items.some(live)
  function dictate() {
    if (disabled) return
    fail('')
    Keyboard.dismiss()
    setVoiceTitle('میکروفون')
    show('voice')
  }
  async function send(input: Turn) {
    if (lock.current || disabled) return
    lock.current = true
    working(true)
    fail('')
    Keyboard.dismiss()
    const id = uuid(),
      body = { id, room, input }
    try {
      await storage.set('.pending', id)
      let job: Job
      try {
        job = await apiCall<Job>('jobs', body)
      } catch (e) {
        if (!(e instanceof NetworkError) || e.status) throw e
        job = await apiCall<Job>('jobs', body)
      }
      if (input.kind === 'text') type('')
      update(job)
    } catch (e) {
      await problem(e)
    } finally {
      lock.current = false
      working(false)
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
  const shortcuts = (
    <View
      style={[
        s.row,
        {
          gap: small ? 5 : 9,
          justifyContent: 'center',
          flexWrap: 'wrap',
          width: '100%',
          maxWidth: 680,
          alignSelf: 'center',
        },
      ]}
    >
      {me.shortcuts.map((x) => (
        <Pressable
          key={x.id}
          accessibilityRole="button"
          accessibilityLabel={x.title}
          disabled={disabled}
          onPress={() => send({ kind: 'shortcut', key: x.id })}
          style={({ pressed }) => [
            front ? styles.tile : styles.tool,
            front && shadow,
            front && { minHeight: wide ? 106 : small ? 77 : 90, maxWidth: wide ? 118 : 106 },
            !front && wide && { maxWidth: 125 },
            { opacity: pressed || disabled ? 0.55 : 1 },
          ]}
        >
          <Icon name={x.icon} size={front ? (wide ? 34 : 27) : 19} color={palette[x.icon] || green} />
          <T
            bold
            style={{ fontSize: front ? (wide ? 15 : 13) : small ? 11 : 12, textAlign: 'center' }}
            numberOfLines={2}
          >
            {x.title}
          </T>
        </Pressable>
      ))}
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
        void send({ kind: 'text', text: v.trim() })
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
        <Btn
          round
          icon="mic"
          disabled={disabled}
          label="ضبط صدا"
          style={{ borderWidth: 0 }}
          go={dictate}
        />
      )}
      <Btn
        round
        primary
        disabled={disabled}
        style={{ height: 49, width: 49 }}
        icon={text.trim() ? 'send' : 'mic'}
        label={text.trim() ? 'ارسال' : 'پیام صوتی'}
        go={() => (text.trim() ? send({ kind: 'text', text: text.trim() }) : dictate())}
      />
    </View>
  )
  return (
    <>
      {front && <Backdrop />}
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1 }}
        >
          <View
            style={[
              s.row,
              styles.head,
              { paddingHorizontal: wide ? 38 : 14, paddingVertical: small ? 8 : 13 },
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
                <Icon name="gem" size={25} color="#ffe2ab" />
              </View>
              <View style={{ flex: 1 }}>
                <T bold numberOfLines={1} style={{ fontSize: 16 }}>
                  {me.store}
                </T>
                <T numberOfLines={1} style={{ color: dim, fontSize: 12 }}>
                  {me.assistant}
                </T>
              </View>
            </Pressable>
            <Btn
              round
              disabled={voice}
              label="درخواست‌های اخیر"
              icon="history"
              go={() => show('history')}
            />
            <Btn
              round
              label="گفتگوی تازه"
              disabled={busy || voice}
              icon="edit"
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
                    <Hero size={wide ? 178 : small ? 106 : 147} />
                  </View>
                  <T
                    bold
                    style={{
                      fontSize: voice ? (small ? 21 : 24) : wide ? 36 : small ? 23 : 28,
                      marginTop: voice ? (small ? 34 : 50) : small ? 6 : 16,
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
                  style={{ gap: 12 }}
                >
                  <View style={styles.bubble}>
                    <T style={{ color: 'white' }} selectable>
                      {fa(j.input)}
                    </T>
                  </View>
                  <View style={s.row}>
                    <Hero size={24} />
                    {live(j) ? (
                      <ActivityIndicator color={green} />
                    ) : (
                      <T bold selectable style={{ flex: 1, lineHeight: 26, fontSize: 15 }}>
                        {j.output?.text}
                      </T>
                    )}
                  </View>
                  <Cards job={j} disabled={disabled || voice} send={send} decide={decide} />
                </View>
              ))}
              {busy && <ActivityIndicator color={green} />}
            </ScrollView>
          )}
          <View
            style={{
              alignItems: 'center',
              paddingHorizontal: 14,
              paddingBottom: landscape ? 5 : 15,
              paddingTop: 6,
              gap: front && !kbd && !landscape && !voice ? (wide ? 24 : small ? 20 : 38) : 6,
            }}
          >
            {!!error && (
              <Pressable onPress={() => refresh()} style={s.row}>
                <Icon name="retry" size={18} />
                <T style={[s.sub, { flexShrink: 1, color: '#964330' }]}>{error}</T>
              </Pressable>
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
          <T>{me.assistant}</T>
          <T style={s.sub}>
            {me.chat ? 'گفتگو فعال است' : 'فعلاً میان‌برها فعال‌اند'} ·{' '}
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
          <Btn label="خروج از حساب" icon="logout" go={logout} />
        </Sheet>
      )}
      {dialog === 'history' && (
        <Sheet title="درخواست‌های اخیر" close={dismiss}>
          {!jobs.length && <T style={s.sub}>هنوز درخواستی نداری.</T>}
          {[...jobs].reverse().map((j) => (
            <Pressable
              accessibilityRole="button"
              key={j.id}
              onPress={() => {
                setRoom(j.room)
                dismiss()
                type('')
              }}
              style={[s.row, s.sep]}
            >
              <View style={{ flex: 1 }}>
                <T bold numberOfLines={1}>
                  {fa(j.input)}
                </T>
                <T numberOfLines={1} style={s.sub}>
                  {live(j) ? 'در حال انجام' : j.status === 'review' ? 'منتظر تأیید' : j.output?.text}
                </T>
              </View>
              <T style={s.sub}>{new Date(j.created).toLocaleDateString('fa-IR')}</T>
              <Icon name="back" size={18} />
            </Pressable>
          ))}
        </Sheet>
      )}
    </>
  )
}
const styles = StyleSheet.create({
  head: { justifyContent: 'space-between', gap: 8 },
  mark: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: green,
    borderRadius: 15,
  },
  tile: {
    flexGrow: 1,
    flexBasis: '21%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    padding: 6,
    backgroundColor: '#ffffffde',
    borderRadius: 21,
    borderColor: 'white',
    borderWidth: 1,
  },
  tool: {
    flexBasis: '21%',
    flexGrow: 1,
    minHeight: 45,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    flexDirection: 'row-reverse',
  },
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
    padding: 7,
    backgroundColor: 'white',
    borderRadius: 33,
    borderWidth: 1,
    borderColor: '#e5efe8',
    gap: 4,
  },
  input: {
    flex: 1,
    minHeight: 46,
    maxHeight: 125,
    textAlign: 'right',
    fontSize: 16,
    color: ink,
    fontFamily: 'Regular',
    paddingHorizontal: 12,
    paddingVertical: 9,
    ...Platform.select({ web: { height: 48, outlineColor: '#8abdad', borderRadius: 21 } }),
  },
  bubble: {
    alignSelf: 'flex-start',
    backgroundColor: green,
    paddingHorizontal: 17,
    paddingVertical: 11,
    maxWidth: '90%',
    borderRadius: 21,
    borderBottomLeftRadius: 5,
  },
})
