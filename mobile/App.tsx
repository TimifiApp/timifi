import { UpdateCheck } from './SiteUpdate'
import { ThreadDrawer, ReplySwipe, QuoteLine, AnswerBubble, complexText } from './ChatMotion'
import { ControlSurface } from './ControlSurface'
import { useTheme, themed, ThemeRoot } from './theme'
import { AppearanceChoice, Language } from './Language'
import { tr, uiRow, uiEnd, uiStart } from './locale.ts'
import { SeenReply } from './SeenReply'
import { RoomModel } from './RoomModel'
import { ConversationTitle } from './ConversationTitle'
import { threadTitle } from './conversationIndex'
import { WorkProgress } from './WorkProgress'
import { Accent, Look, heading, colors, personal, primary, customer } from './identity'
import { RichText, Copy, ReplyFrame } from './RichText'
import { Chips } from './Attachments'
import type { Upload } from './net'
import { NameForm, Welcome } from './Welcome'
import { isFa } from './locale.ts'
import { LiveCall } from './LiveCall'
import { liveSupported } from './liveSound'
import { Composer } from './Composer'
import { GoogleButton, GoogleReturn, type GoogleProof } from './GoogleButton'
import { BrowserWindow } from './Browser'
import { messageAlign } from './chatRules'
import { languageOf } from './markdown'
import { Settings, Preferences as Choices } from './Settings'
import { WatchCenter } from './WatchCenter'
import { activity, type WatchItem } from './activity'
import { Conversations } from './Conversations'
import { ActivityList } from './ActivityList'
import { canUseKey, signInKey, type LoginResult } from './loginKey'
import { useOutstanding, PendingButton } from './Review'
import { reviewBlock } from './permissionRules'
import type { Options, Preferences, McpPage, Shared, SharedSettings } from './net'
import React, { useEffect, useRef, useState, useMemo } from 'react'
import {
  ActivityIndicator,
  Animated,
  AppState,
  BackHandler,
  ToastAndroid,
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
import { T, Hero, Icon, Btn, Notice, Sheet, Backdrop } from './kit'
import {
  api,
  storage,
  personalPath,
  NetworkError,
  uuid,
  digits,
  fa,
  live,
  serverNow,
  type Job,
  type User,
  type Turn,
} from './net'
import { Cards } from './Cards'
import { onContinue } from './assist'
import { phone } from './phone'
import { elsewhere, exitGesture } from './phoneRules'
import { PhoneTask, OtherPhoneReads, WaitingHere } from './PhoneTask'
import { FarPhone } from './FarPhone'
import { away } from './background'
import { Delivery } from './Delivery'
import { keep } from './keep'
import { body, deliver, pause, withParcels, type Parcel } from './outbox'
import { Voice, VoiceGlow } from './Voice'
// The last known conversations open at once, also without a connection.
type Saved = { user: User; jobs: Job[] }
type Account = { token: string; user: User; jobs?: Job[] }
type Dialog =
  | 'name'
  | 'voice'
  | 'realtime'
  | 'history'
  | 'account'
  | 'onboarding'
  | 'settings'
  | 'mcp'
  | 'pending'
  | 'projects'
  | 'watches'
  | 'browser'
  | ''
const errorText = (e: unknown) =>
  e instanceof NetworkError ? e.message : tr('ارتباط با برنامه برقرار نشد. دوباره امتحان کن.')
export default function App() {
  return (
    <ThemeRoot>
      <UpdateCheck>
        {personal && Platform.OS === 'web' && /^#app-google=[a-f0-9]{64}$/.test(location.hash) ? (
          <GoogleReturn returnKey={location.hash.slice(12)} />
        ) : (
          <Application />
        )}
      </UpdateCheck>
    </ThemeRoot>
  )
}
function useExitWarning(atRoot: boolean) {
  useEffect(() => {
    if (Platform.OS !== 'android' || !atRoot) return
    const exit = exitGesture()
    const reset = () => exit.reset()
    const state = AppState.addEventListener('change', reset)
    const blur = AppState.addEventListener('blur', reset)
    const keyboard = Keyboard.addListener('keyboardDidShow', reset)
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      // The floating assistant runs in a separate activity in the same JS runtime.
      if (phone.inPanel()) return false
      if (Keyboard.isVisible()) {
        reset()
        Keyboard.dismiss()
        return true
      }
      if (exit.press(Date.now())) return false
      ToastAndroid.show(
        isFa ? 'برای خروج دوباره برگشت رو بزن' : 'Press back again to exit',
        ToastAndroid.SHORT,
      )
      return true
    })
    return () => {
      back.remove()
      state.remove()
      blur.remove()
      keyboard.remove()
    }
  }, [atRoot])
}
function Application() {
  const theme = useTheme()
  const { green, dim, s, paper } = theme
  const [loaded, fontError] = useFonts({ Regular: Vazirmatn_400Regular, Bold: Vazirmatn_700Bold })
  const [auth, setAuth] = useState<Account | null>(null),
    [pin, setPin] = useState(''),
    [busy, setBusy] = useState(true),
    [ready, open] = useState(false),
    [error, fail] = useState(''),
    [retry, again] = useState(false)
  const [recovery, setRecovery] = useState(false)
  useExitWarning(!auth)
  const keyAvailable = personal && canUseKey()
  const validCode = recovery
    ? pin.length === 20
    : pin.length === 8 || (personal && pin.length === 6)
  async function enter(auto: boolean, passkey = false, google?: GoogleProof) {
    if (!auto && (busy || (!passkey && !google && !validCode))) return
    setBusy(true)
    fail('')
    again(false)
    try {
      if (auto) {
        const token = await storage.get('.token')
        const saved = token ? keep.read<Saved>('session') : null
        if (token && saved) setAuth({ token, ...saved })
        else if (token) setAuth({ token, user: await api<User>('me', token) })
      } else {
        const result = google
          ? await api<LoginResult>(
              'handoff' in google ? 'login/google/app' : 'login/google',
              '',
              google,
            )
          : passkey
            ? await signInKey()
            : pin.length === 8
              ? await api<LoginResult>('pair', '', { pin })
              : await api<LoginResult>('login/code', '', { code: pin })
        phone.signedOut()
        await storage.set('.token', result.token)
        setPin('')
        setRecovery(false)
        setAuth({ token: result.token, user: result.me })
      }
    } catch (e) {
      if (e instanceof NetworkError && e.status === 401) await storage.del('.token')
      else again(auto)
      fail(
        passkey && !(e instanceof NetworkError)
          ? tr('ورود با کلید کامل نشد. دوباره امتحان کن یا کد را وارد کن.')
          : errorText(e),
      )
    } finally {
      setBusy(false)
      open(true)
    }
  }
  async function logout() {
    const previous = auth
    phone.signedOut()
    setAuth(null)
    fail('')
    await storage.del('.token')
    await storage.del('.pending')
    keep.drop('session')
    void away.stop().catch(() => {})
    if (previous) void api('logout', previous.token, {}).catch(() => {})
  }
  useEffect(() => {
    void enter(true)
    if (
      personal &&
      Platform.OS === 'web' &&
      location.pathname.startsWith(personalPath) &&
      !document.querySelector('link[rel="manifest"]')
    ) {
      // Also update the URL for browsers that cached the previous launcher-based favicon.
      const tabIcon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
      if (tabIcon) tabIcon.href = personalPath + 'personal-tab.png'
      for (const [rel, file] of [
        ['manifest', 'timifi.webmanifest'],
        ['apple-touch-icon', 'timifi.png'],
      ]) {
        const link = document.createElement('link')
        link.rel = rel
        link.href = personalPath + file
        document.head.appendChild(link)
      }
    }
  }, [])
  if (!loaded && !fontError) return null
  return (
    <SafeAreaProvider>
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
      <View style={{ flex: 1, direction: 'ltr', backgroundColor: paper }}>
        {auth ? (
          <Home session={auth} logout={logout} />
        ) : !ready ? (
          // A saved session is still being checked. The sign-in form would only flash.
          <>
            <Backdrop />
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <Hero size={56} />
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
                <View style={{ width: '100%', maxWidth: 340, alignItems: 'center', gap: 14 }}>
                  <Hero size={60} />
                  <T bold style={{ fontSize: 21 }}>
                    {personal ? tr('تیمیفی') : tr('ورود به ') + (customer?.name || tr('تیمیفی'))}
                  </T>
                  <View
                    style={{
                      flexDirection: uiRow,
                      flexWrap: 'wrap',
                      justifyContent: 'center',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <AppearanceChoice compact />
                    <Language compact />
                  </View>
                  {personal && !busy && !recovery && (
                    <GoogleButton complete={(proof) => enter(false, false, proof)} />
                  )}
                  {keyAvailable && !recovery && (
                    <Btn
                      primary
                      label={tr('ورود با Passkey')}
                      icon="fingerprint"
                      style={{ width: '100%' }}
                      disabled={busy}
                      go={() => enter(false, true)}
                    />
                  )}
                  <T style={[s.sub, { textAlign: 'center', lineHeight: 23 }]}>
                    {!personal
                      ? tr('کد یک‌بارمصرف حساب را وارد کن.')
                      : recovery
                        ? tr('یکی از کدهای بازیابی ذخیره‌شده را وارد کن.')
                        : tr('کد ۶ رقمی Authenticator یا کد اتصال ۸ رقمی')}
                  </T>
                  <TextInput
                    key={recovery ? 'recovery' : 'pin'}
                    editable={!busy}
                    accessibilityLabel={recovery ? tr('کد بازیابی') : tr('کد ورود')}
                    autoComplete={recovery ? 'off' : 'one-time-code'}
                    autoCapitalize="none"
                    autoCorrect={false}
                    value={recovery ? pin : fa(pin)}
                    maxLength={recovery ? 30 : 10}
                    keyboardType={recovery ? 'default' : 'number-pad'}
                    returnKeyType="go"
                    onSubmitEditing={() => {
                      if (!busy && validCode) void enter(false)
                    }}
                    onChangeText={(v) =>
                      setPin(
                        recovery
                          ? digits(v)
                              .toLowerCase()
                              .replace(/[^a-f0-9]/g, '')
                              .slice(0, 20)
                          : digits(v).replace(/\D/g, '').slice(0, 8),
                      )
                    }
                    placeholder={
                      recovery ? tr('کد بازیابی') : personal ? '— — — — — —' : '— — — — — — — —'
                    }
                    placeholderTextColor={dim}
                    style={[
                      s.field,
                      {
                        width: '100%',
                        fontSize: recovery ? 16 : 22,
                        backgroundColor: theme.surface,
                        textAlign: 'center',
                        letterSpacing: recovery ? 1 : 4,
                        writingDirection: 'ltr',
                      },
                    ]}
                  />
                  {busy ? (
                    <ActivityIndicator color={green} />
                  ) : (
                    <Btn
                      label={
                        recovery
                          ? tr('ورود با کد بازیابی')
                          : keyAvailable
                            ? tr('ورود با کد')
                            : tr('ورود')
                      }
                      primary={!keyAvailable || recovery}
                      style={{ width: '100%' }}
                      disabled={!validCode}
                      go={() => enter(false)}
                    />
                  )}
                  {!!error && (
                    <Notice
                      text={error}
                      {...(retry ? { action: tr('تلاش دوباره'), go: () => void enter(true) } : {})}
                    />
                  )}
                  {personal && !busy && (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        fail('')
                        setPin('')
                        setRecovery(!recovery)
                      }}
                      style={{ minHeight: 44, justifyContent: 'center' }}
                    >
                      <T style={{ color: green, fontSize: 14 }}>
                        {recovery ? tr('بازگشت به ورود') : tr('استفاده از کد بازیابی')}
                      </T>
                    </Pressable>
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
  const theme = useTheme()
  const { ink, dim, s } = theme
  const styles = useStyles()
  const { token } = session
  const [selected, select] = useState<import('./net').Quote>()
  const energy = useRef(new Animated.Value(0)).current
  const [me, user] = useState(session.user),
    // An unsent message opens in its conversation, also when the app starts without a connection.
    [room, setRoom] = useState(
      () =>
        (keep.read<Parcel[]>('outbox') || []).filter((p) => p.scope === session.user.scope).at(-1)
          ?.room || uuid(),
    ),
    [jobs, save] = useState<Job[]>(session.jobs || [])
  const [text, type] = useState(''),
    [dialog, show] = useState<Dialog>(
      session.user.member &&
        session.user.preferences?.revision === 0 &&
        session.user.preferences.values.userProfile !== null
        ? 'onboarding'
        : '',
    ),
    [voiceTitle, setVoiceTitle] = useState(''),
    [error, fail] = useState(''),
    // A lost connection is a state of the screen, not the result of one request.
    [offline, cut] = useState(false),
    [busy, working] = useState(false),
    [kbd, key] = useState(false)
  const [saving, setSaving] = useState(false)
  const [site, setSite] = useState<{ room: string; host: string } | null>(null)
  const [requested, requestSite] = useState<string>()
  const openWeb = () => {
    launchWeb()
  }
  function launchWeb(url?: string) {
    requestSite(url)
    Keyboard.dismiss()
    show('browser')
  }
  const [mcp, setMcp] = useState<McpPage>({ page: 'list' })
  function connections(page: McpPage = { page: 'list' }) {
    setSettingsError('')
    Keyboard.dismiss()
    setMcp(page)
    show('mcp')
  }
  const [settingsError, setSettingsError] = useState('')
  const prefs = me.preferences
  useEffect(() => {
    if (!prefs || dialog || !site || site.room !== room) return
    let disposed = false
    const timer = setInterval(async () => {
      if (AppState.currentState !== 'active') return
      try {
        const result = await api<{ shared: boolean }>('browser', token, { op: 'info', room })
        if (!disposed && !result.shared) setSite(null)
      } catch {}
    }, 60000)
    return () => {
      disposed = true
      clearInterval(timer)
    }
  }, [!!prefs, room, site, dialog, token])
  // An organization decides its look on the server. The app only shows it.
  const { brand, settings: shared } = me
  const options = prefs?.values || shared?.values
  const assistantName =
    (prefs?.values.assistantName === 'تیمیفی' ? tr('تیمیفی') : prefs?.values.assistantName) ||
    (personal ? tr('تیمیفی') : brand?.name || customer?.name || me.name)
  const green = theme.accent(
    options && options.accent !== 'brand' ? colors[options.accent] : brand?.color || primary,
  )
  const enter = options?.enterToSend ?? true
  // Messages of another account on this device are never sent from this one.
  const box = useRef<Parcel[]>([])
  const loadBox = () =>
    (keep.read<Parcel[]>('outbox') || []).filter((p) => p.scope === scope.current)
  const [parcels, showParcels] = useState<Parcel[]>(
    () =>
      (box.current = (keep.read<Parcel[]>('outbox') || []).filter(
        (p) => p.scope === session.user.scope,
      )),
  )
  const [sending, setSending] = useState('')
  function setBox(next: Parcel[]) {
    // A message from the assistant panel may have joined the line on this device.
    const known = new Set([...box.current, ...next].map((p) => p.id))
    const joined = loadBox().filter((p) => !known.has(p.id))
    box.current = [...joined, ...next]
    showParcels(box.current)
    return keep.write('outbox', box.current)
  }
  const savingLock = useRef(false)
  const [uploads, setUploads] = useState<Record<string, Upload[]>>({})
  const files = uploads[room] || []
  const attach = (value: Upload[]) => setUploads((old) => ({ ...old, [room]: value }))
  const drafts = useRef(new Map<string, string>())
  function switchRoom(next: string) {
    if (next !== room) {
      if (text) drafts.current.set(room, text)
      else drafts.current.delete(room)
      pendingTarget.current =
        jobs.find(
          (j) =>
            j.room === next &&
            (j.unreadAt || watches.some((w) => w.id === j.id && !w.active && !w.seen)),
        )?.id || null
      setRoom(next)
      type(drafts.current.get(next) || '')
      void storage.del('.pending').catch(() => {})
    }
    fail('')
    Keyboard.dismiss()
    dismiss()
  }
  function mergePreferences(next: Preferences) {
    user((prev) =>
      (prev.preferences?.revision ?? -1) > next.revision ? prev : { ...prev, preferences: next },
    )
  }
  async function syncPreferences() {
    const info = await apiCall<User>('me')
    if (active.current && info.preferences) mergePreferences(info.preferences)
  }
  async function apply(patch: Partial<Options>, revision = prefs?.revision) {
    if (savingLock.current || revision === undefined) return false
    savingLock.current = true
    setSaving(true)
    setSettingsError('')
    try {
      mergePreferences(await apiCall<Preferences>('preferences', { patch, revision }))
      fail('')
      return true
    } catch (e) {
      if (e instanceof NetworkError && e.status === 401) logout()
      else {
        setSettingsError(errorText(e))
        if (!dialog) fail(errorText(e))
        await syncPreferences().catch(() => {})
      }
      return false
    } finally {
      savingLock.current = false
      setSaving(false)
    }
  }
  async function applyShared(patch: Partial<Shared>) {
    if (savingLock.current || !shared) return false
    savingLock.current = true
    setSaving(true)
    setSettingsError('')
    try {
      const settings = await apiCall<SharedSettings>('preferences', {
        patch,
        revision: shared.revision,
      })
      if (active.current) user((prev) => ({ ...prev, settings }))
      return true
    } catch (e) {
      if (e instanceof NetworkError && e.status === 401) logout()
      else {
        setSettingsError(errorText(e))
        const info = await apiCall<User>('me').catch(() => null)
        if (active.current && info) user(info)
      }
      return false
    } finally {
      savingLock.current = false
      setSaving(false)
    }
  }
  // Choosing to leave also drops what was not sent. An expired session keeps it for the next sign-in.
  function signOut() {
    box.current = loadBox()
    setBox([])
    logout()
  }
  function openSettings() {
    Keyboard.dismiss()
    setSettingsError('')
    show('settings')
  }
  const inSettings =
    !!prefs && ['settings', 'onboarding', 'mcp', 'account', 'pending','projects'].includes(dialog)
  const reviews = useOutstanding(jobs)
  const [watches, report] = useState<WatchItem[]>([])
  const viewWatch = useRef<((item: WatchItem) => Promise<void>) | null>(null)
  const unread = watches.filter((w) => !w.active && !w.seen).length
  useEffect(() => {
    if (!inSettings) return
    void refresh()
    const id = setInterval(() => {
      if (AppState.currentState === 'active' && !lock.current) void refresh()
    }, 18000)
    return () => clearInterval(id)
  }, [inSettings])
  const lock = useRef(false),
    active = useRef(true),
    log = useRef<React.ComponentRef<typeof ScrollView>>(null)
  const position = useRef({ height: 0, y: 0, view: 0 })
  const scope = useRef(me.scope)
  const [collapsed, collapse] = useState(false)
  const [archive, extend] = useState<{ list: Job[]; done: boolean }>({ list: [], done: false })
  const history = useMemo(
    () =>
      withParcels(
        archive.list.length
          ? [...new Map([...archive.list, ...jobs].map((j) => [j.id, j])).values()].sort(
              (a, b) => a.created - b.created,
            )
          : jobs,
        parcels,
        sending,
      ),
    [jobs, archive, parcels, sending],
  )
  const { width: viewportWidth, height } = useWindowDimensions(),
    desktop = viewportWidth >= 980 && height >= 510,
    docked = desktop && !collapsed && dialog !== 'history',
    panelWidth = viewportWidth >= 1280 ? 286 : 256,
    width = viewportWidth - (docked ? panelWidth : 0),
    wide = width >= 720 && height >= 630,
    small = height < 670 || width <= 350,
    landscape = height < 470
  const size =
    heading[options?.fontSize || 'medium'] +
    (width < 590 && (!options?.fontSize || options.fontSize === 'medium') ? 1 : 0)
  const items = history.filter((j) => j.room === room),
    front = !items.length && !busy
  const [watchAck, changedWatch] = useState('')
  const pendingTarget = useRef<string | null>(null)
  const target = items.find((j) => j.id === pendingTarget.current)?.id || items.at(-1)?.id
  function markRead(j: Job) {
    if (j.output?.notification) {
      report((list) => list.map((w) => (w.id === j.id ? { ...w, seen: true } : w)))
      changedWatch(j.id)
    } else {
      const patch = (list: Job[]) =>
        list.map((x) =>
          x.id === j.id && x.unreadAt === j.unreadAt ? { ...x, unreadAt: undefined } : x,
        )
      save(patch)
      extend((old) => ({ ...old, list: patch(old.list) }))
    }
  }
  const otherReviews = reviews.filter((j) => j.id !== items.at(-1)?.id)
  const quote = selected && items.some((j) => j.id === selected.id) ? selected : undefined
  useExitWarning(!dialog)
  const voice = dialog === 'voice'
  const [introHeight, measureIntro] = useState(300)
  const compactIntro = kbd || landscape || introHeight < 200
  const overview = !!prefs && front && !voice && !kbd && !landscape
  const ongoing = overview ? activity(jobs, reviews, watches, room) : []
  useEffect(() => {
    if (!front || !prefs) return
    const timer = setInterval(() => {
      if (AppState.currentState === 'active' && !lock.current) void refresh()
    }, 30000)
    return () => clearInterval(timer)
  }, [front, !!prefs])
  const apiCall = <T,>(path: string, body?: unknown) => api<T>(path, token, body)
  const update = (j: Job) =>
    save((old) => {
      const known = old.find((x) => x.id === j.id)
      if (known && JSON.stringify(known) === JSON.stringify(j)) return old
      return [...old.filter((x) => x.id !== j.id), j].sort((a, b) => a.created - b.created)
    })
  async function organize(id: string, folder: import('./net').Folder) {
    const change = await apiCall<{ folder: import('./net').Folder }>('rooms/' + id + '/folder', {
      folder,
    })
    const patch = (list: Job[]) => list.map((j) => (j.room === id ? { ...j, ...change } : j))
    save(patch)
    extend((prev) => ({ ...prev, list: patch(prev.list) }))
  }
  async function renameRoom(title: string) {
    const change = await apiCall<{ roomTitle: string; titleManual: true }>(
      'rooms/' + room + '/title',
      { title },
    )
    const patch = (list: Job[]) => list.map((j) => (j.room === room ? { ...j, ...change } : j))
    save(patch)
    extend((prev) => ({ ...prev, list: patch(prev.list) }))
  }
  const dismiss = () => show('')
  async function problem(e: unknown) {
    if (e instanceof NetworkError && e.status === 401) {
      logout()
      return
    }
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
        report([])
        drafts.current.clear()
        setUploads({})
        extend({ list: [], done: false })
        setRoom(uuid())
        type('')
        dismiss()
        await storage.del('.pending')
        setBox(loadBox())
      }
      user((prev) =>
        info.scope === prev.scope &&
        (prev.preferences?.revision ?? 0) > (info.preferences?.revision ?? 0)
          ? { ...info, preferences: prev.preferences }
          : info,
      )
      save(list.reverse())
      void flush()
      if (initial) {
        const id = await storage.get('.pending')
        const j = list.find((x) => x.id === id)
        const parcel = box.current.find((x) => x.id === id)
        if (j || parcel) setRoom((j || parcel)!.room)
        if (id && !j && !parcel) {
          try {
            const current = await apiCall<Job>('jobs/' + id)
            update(current)
            setRoom(current.room)
          } catch {
            fail(tr('ارسال قبلی پیدا نشد. پیش از تکرار، سوابق را بررسی کن.'))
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
    setBox(box.current)
    void refresh(true)
    const app = AppState.addEventListener('change', (a) => {
      if (a === 'active') {
        // The background task may have sent some of these.
        setBox(loadBox())
        void away.stop().catch(() => {})
        void refresh()
      } else if (a === 'background') leaving.current()
    })
    const online = () => void refresh()
    if (Platform.OS === 'web') window.addEventListener('online', online)
    const visit = (next: string) => {
      setRoom(next)
      dismiss()
      void refresh()
    }
    const opened = away.onOpen(visit)
    // A browser alert about an answer opens its conversation.
    const alert = (e: MessageEvent) => {
      if (e.data?.topic === 'answer-open' && typeof e.data.room === 'string') visit(e.data.room)
    }
    const alerts = Platform.OS === 'web' && personal ? navigator.serviceWorker : undefined
    alerts?.addEventListener('message', alert)
    const linked = alerts && location.hash.match(/^#room=([a-f0-9-]{36})$/)?.[1]
    if (linked) {
      window.history.replaceState(null, '', location.pathname + location.search)
      setRoom(linked)
    }
    const viewport = Platform.OS === 'web' ? window.visualViewport : null
    const resize = () => {
      if (viewport) key(window.innerHeight - viewport.height > 120 && viewport.scale === 1)
    }
    viewport?.addEventListener('resize', resize)
    const up = Keyboard.addListener('keyboardDidShow', () => key(true)),
      down = Keyboard.addListener('keyboardDidHide', () => key(false))
    return () => {
      active.current = false
      clearTimeout(again.current)
      opened()
      alerts?.removeEventListener('message', alert)
      if (Platform.OS === 'web') window.removeEventListener('online', online)
      viewport?.removeEventListener('resize', resize)
      app.remove()
      up.remove()
      down.remove()
    }
  }, [])
  const awaiting = jobs
    .filter((j) => live(j) || elsewhere(j, serverNow()))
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
        if (stopped) return
        if (list.some((j) => j.output?.openSettings || j.output?.settingsChange))
          await syncPreferences()
        if (stopped) return
        list.forEach(update)
        cut(false)
        misses = 0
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
      if (pendingTarget.current && target === pendingTarget.current) {
        log.current?.scrollTo({ y: Math.max(0, y - 12), animated: false })
        pendingTarget.current = null
        return
      }
      if (view > 0 && height > view - 14)
        log.current?.scrollTo({ y: Math.max(0, y - 10), animated: true })
      else log.current?.scrollToEnd({ animated: true })
    })
  useEffect(() => {
    if (items.length) bottom()
  }, [
    room,
    items.length,
    items.at(-1)?.status,
    items.at(-1)?.progress?.at(-1)?.n,
    items.at(-1)?.progress?.at(-1)?.result,
    kbd,
  ])
  const remember = () => keep.write('session', { user: me, jobs: jobs.slice(-40) } satisfies Saved)
  useEffect(() => {
    const timer = setTimeout(remember, 700)
    return () => clearTimeout(timer)
  }, [me, jobs])
  const leaving = useRef(() => {})
  leaving.current = () => {
    remember()
    const ids = jobs.filter(live).map((j) => j.id)
    if (ids.length || box.current.some((p) => !p.fault)) void away.start(ids).catch(() => {})
  }
  // Without a connection the last state is old, so it does not hold back the next message.
  const disabled = busy || (!offline && items.some(live))
  function dictate() {
    if (disabled) return
    fail('')
    Keyboard.dismiss()
    setVoiceTitle(tr('میکروفون'))
    show('voice')
  }
  // The assistant panel hands over its conversation.
  const resume = useRef((_: string, _step?: string, _go?: string) => {})
  const [approved, approve] = useState('')
  resume.current = (next, step, go) => {
    if (step && go && phone.tapped(step, go)) approve(step)
    switchRoom(next)
    setBox(loadBox())
    void refresh()
  }
  useEffect(() => onContinue((next, step, go) => resume.current(next, step, go)), [])
  useEffect(() => {
    if (!phone.farPossible(me) || !phone.far(me)) return
    const attempt = phone.linkAttempt()
    void away
      .allowed()
      .then((yes) => {
        if (attempt !== phone.linkAttempt()) return
        return yes ? phone.link(token, me, attempt) : phone.unlink(token)
      })
      // Tried again at the next start. The old address usually still works.
      .catch(() => {})
  }, [token, me.phonePush, me.scope])
  // Typed text returns to the composer when it could not be sent. A form keeps its own answers.
  async function send(input: Turn, media: Upload[] = [], typed = false): Promise<boolean> {
    if (lock.current || disabled) return false
    const last = items.at(-1)
    if (
      last &&
      reviewBlock(last)?.browser &&
      last.status === 'review' &&
      (last.until || 0) > serverNow() &&
      input.kind === 'text' &&
      !media.length &&
      /^(?:بله|آره|اره|باشه|تایید|تأیید|اوکی|ادامه بده|انجام بده|ok|yes)(?: دیگه)?[.!،\s]*$/i.test(
        input.text.trim(),
      )
    ) {
      // Free text must never approve a different action or create another request.
      type('')
      drafts.current.delete(room)
      log.current?.scrollToEnd({ animated: true })
      fail(tr('برای همین درخواست، «تأیید و ادامه» را بزن.'))
      return false
    }
    if (
      me.preferences &&
      input.kind === 'text' &&
      /\bBearer\s+(?!token\b)[!-~]{5,}|(?:authorization|x-api-key|access[_-]?token|api[_-]?key|client[_-]?secret|password|token)["']?\s*[:=]\s*["']?[!-~]{5,}|(?:sk-|nsin_|ghp_|github_pat_)[\w-]{12,}|https:\/\/[^\s/]+@|https:\/\/\S+\?[^\s#]*(?:token|auth|key|secret)=/i.test(
        input.text,
      )
    ) {
      type('')
      drafts.current.delete(room)
      fail(tr('پیام فرستاده نشد. کلید رو فقط در فرم اتصال وارد کن.'))
      connections({ page: 'new' })
      return false
    }
    lock.current = true
    working(true)
    fail('')
    if (Platform.OS !== 'web') Keyboard.dismiss()
    const id = uuid()
    if (typed) type('')
    if (media.length) attach([])
    drafts.current.delete(room)
    const replying = quote && input.kind === 'text' && (typed || media.length) ? quote : undefined
    if (replying && input.kind === 'text') {
      input = { ...input, replyTo: { id: replying.id, role: replying.role } }
      select(undefined)
    }
    const kept = setBox([
      ...box.current,
      {
        id,
        room,
        scope: scope.current,
        quote: replying,
        input,
        label:
          input.kind === 'text'
            ? input.text
            : (me.shortcuts.find((x) => x.id === input.key)?.title || '') +
              (input.kind === 'action' ? ' · ' + input.item : ''),
        media,
        created: serverNow(),
        phone: phone.offer(me),
      },
    ])
    setSending(id)
    await storage.set('.pending', id).catch(() => {})
    // A slow connection gives the screen back. The message stays in line and is still on its way.
    await Promise.race([flush(), new Promise((ok) => setTimeout(ok, 3000))])
    setSending('')
    lock.current = false
    working(false)
    const refused = box.current.find((p) => p.id === id && p.fault)
    if (refused) {
      setBox(box.current.filter((p) => p.id !== id))
      if (typed && input.kind === 'text') type((draft) => draft || input.text)
      if (media.length) attach(media)
      if (replying) select(replying)
      fail(refused.fault!)
      return false
    }
    if (!kept && box.current.some((p) => p.id === id))
      fail(tr('این پیام روی دستگاه ذخیره نشد. تا فرستاده شدنش برنامه را نبند.'))
    return true
  }
  const again = useRef<ReturnType<typeof setTimeout>>(undefined)
  const misses = useRef(0)
  const running = useRef<Promise<void> | null>(null)
  function flush() {
    clearTimeout(again.current)
    again.current = undefined
    return (running.current ??= (async () => {
      const outcome = await deliver(
        () => (active.current ? box.current : []),
        (p) => apiCall<Job>('jobs', body(p)),
        {
          sent: (p, job) => {
            misses.current = 0
            cut(false)
            // First the answer of the server, then the line: the message never disappears between them.
            update(job)
            setBox(box.current.filter((x) => x.id !== p.id))
          },
          refused: (p, fault) => {
            cut(false)
            setBox(box.current.map((x) => (x.id === p.id ? { ...x, fault } : x)))
          },
        },
      )
      if (!active.current) return
      if (outcome === 'signin') return logout()
      if (outcome === 'empty') return
      if (outcome === 'offline') cut(true)
      again.current = setTimeout(() => void flush(), pause(misses.current++))
    })().finally(() => {
      running.current = null
      // A message can join in the moment the line was found empty.
      if (active.current && !again.current && box.current.some((p) => !p.fault)) void flush()
    }))
  }
  function takeBack(id: string, restore: boolean) {
    const p = box.current.find((x) => x.id === id)
    if (!p) return
    setBox(box.current.filter((x) => x.id !== id))
    if (!restore || p.input.kind !== 'text') return
    const said = p.input.text
    type((draft) => (draft ? draft + '\n' + said : said))
    if (p.media.length && !files.length) attach(p.media)
  }
  async function stopWork(job: Job) {
    if (lock.current || (!job.browsing && !job.usingTools && !job.answering)) return
    lock.current = true
    try {
      update(
        await apiCall<Job>('jobs/' + job.id + (job.browsing ? '/stop-browser' : '/stop-tools'), {}),
      )
    } catch (e) {
      if (!(e instanceof NetworkError && e.status === 409)) await problem(e)
    } finally {
      lock.current = false
      void refresh()
    }
  }
  async function decide(j: Job, approve: boolean) {
    if (
      busy ||
      lock.current ||
      (!reviewBlock(j) && jobs.some((other) => other.room === j.room && live(other)))
    )
      return
    if (inSettings) switchRoom(j.room)
    lock.current = true
    working(true)
    fail('')
    try {
      await storage.set('.pending', j.id)
      update(await apiCall<Job>('jobs/' + j.id + '/decision', { approve, version: j.version }))
    } catch (e) {
      lock.current = false
      if (!(e instanceof NetworkError && e.status === 401)) await refresh()
      await problem(e)
    } finally {
      lock.current = false
      working(false)
    }
  }
  const shortcuts = !!me.shortcuts.length && (
    <View style={[styles.chips, { maxWidth: front ? 520 : 680 }]}>
      {me.shortcuts.map((x) => (
        <Pressable
          key={x.id}
          accessibilityRole="button"
          accessibilityLabel={x.title}
          accessibilityState={{ disabled }}
          disabled={disabled}
          hitSlop={front ? 0 : { top: 5, bottom: 5 }}
          onPress={() => void send({ kind: 'shortcut', key: x.id })}
          style={({ pressed }) => [
            s.row,
            styles.chip,
            front && styles.tile,
            { opacity: pressed || disabled ? 0.55 : 1 },
          ]}
        >
          <Icon name={x.icon} size={front ? 18 : 16} color={green} />
          <T bold numberOfLines={1} style={{ fontSize: front ? 13.5 : 12.5, flexShrink: 1 }}>
            {x.title}
          </T>
        </Pressable>
      ))}
    </View>
  )
  const composer =
    me.member && !me.chat ? (
      <View style={{ gap: 10, padding: 12, alignItems: 'center' }}>
        <T style={[s.sub, { textAlign: 'center' }]}>
          {tr('دستیار تو ساخته شده. مدل گفتگو هنوز برای این حساب فعال نشده است.')}
        </T>
        <Btn icon="sparkle" label={tr('شخصی‌سازی دستیار')} go={openSettings} />
      </View>
    ) : voice ? (
      <Voice
        enter={enter}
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
          void send({ kind: 'text', text: v.trim() }, files, true)
        }}
      />
    ) : (
      <Composer
        key={room}
        focusQuote={quote}
        model={
          personal && me.modelChoices?.length ? (
            <RoomModel
              room={room}
              models={me.modelChoices}
              token={token}
              revision={prefs?.revision ?? 0}
            />
          ) : undefined
        }
        attach={
          prefs
            ? {
                files,
                change: (next) => {
                  attach(next)
                },
                error: fail,
                browser: openWeb,
                project:me.agents?()=>{Keyboard.dismiss();show('projects')}:undefined,
                disabled,
                active: !dialog,
              }
            : undefined
        }
        value={text}
        placeholder={
          brand?.placeholder || (width < 350 ? (isFa ? 'پیام…' : 'Message…') : undefined)
        }
        change={type}
        enter={enter}
        disabled={disabled}
        dictate={dictate}
        send={() => {
          if (text.trim() || files.length)
            void send(
              { kind: 'text', text: text.trim() || tr('این پیوست‌ها رو بررسی کن.') },
              files,
              !!text.trim(),
            )
        }}
      />
    )
  async function earlier() {
    const bound = archive.list.length ? archive.list.at(-1) : jobs.at(-80)
    if (!bound) return
    const current = scope.current
    try {
      const result = await apiCall<Job[]>(
        'jobs?before=' + bound.created + '&cursor=' + encodeURIComponent(bound.id),
      )
      if (!active.current || current !== scope.current) return
      extend((old) => ({ list: [...old.list, ...result], done: result.length < 80 }))
    } catch (e) {
      if (e instanceof NetworkError && e.status === 401) logout()
      throw e
    }
  }
  const liveHeader = personal && liveSupported && !!me.realtime
  const compactHeader = !desktop && liveHeader
  const conversations = (side: boolean) => (
    <Conversations
      key={me.scope}
      organize={personal ? organize : undefined}
      assistantName={assistantName}
      profile={
        [prefs?.values.userProfile?.given, prefs?.values.userProfile?.family]
          .filter(Boolean)
          .join(' ') || me.name
      }
      settings={compactHeader ? openSettings : undefined}
      tracking={compactHeader ? () => show('watches') : undefined}
      account={() => {
        Keyboard.dismiss()
        show('account')
      }}
      docked={side}
      size={panelWidth}
      disabled={voice || busy}
      open={switchRoom}
      close={side ? () => collapse(true) : dismiss}
      room={room}
      jobs={history}
      watches={watches}
      reviews={reviews}
      more={
        prefs && !archive.done && (jobs.length >= 80 || archive.list.length) ? earlier : undefined
      }
    />
  )
  return (
    <Look avatar={prefs?.values.assistantIcon || 'timifi'} logo={brand?.logo}>
      <Accent.Provider value={green}>
        {dialog === 'realtime' && (
          <LiveCall
            token={token}
            room={room}
            user={me}
            update={update}
            jobs={items}
            decisionError={error}
            decide={decide}
            busy={busy}
            refresh={() => void refresh()}
            close={() => {
              dismiss()
              void refresh()
            }}
          />
        )}
        {me.phone && <OtherPhoneReads jobs={jobs} room={room} token={token} update={update} />}
        <ThreadDrawer
          open={dialog === 'history'}
          enabled={!desktop && (!dialog || dialog === 'history') && !voice && !busy}
          panel={conversations(false)}
          toggle={(open) => {
            Keyboard.dismiss()
            show(open ? 'history' : '')
          }}
        >
          {front && dialog !== 'history' && <Backdrop />}
          <SafeAreaView style={{ flex: 1, flexDirection: uiRow }}>
            {docked && conversations(true)}
            <KeyboardAvoidingView behavior="padding" style={{ flex: 1, minWidth: 0 }}>
              <View
                style={[
                  s.row,
                  styles.head,
                  {
                    flexDirection: desktop ? uiRow : 'row',
                    paddingHorizontal: wide ? 38 : width < 340 ? 9 : 15,
                    paddingVertical: small ? 8 : 13,
                    gap: compactHeader ? 3 : width < 365 ? 5 : 8,
                  },
                ]}
              >
                {!docked && (
                  <Btn
                    round
                    orb
                    disabled={voice || busy}
                    label={tr('گفتگوهای اخیر')}
                    icon="menu"
                    go={() => {
                      Keyboard.dismiss()
                      if (desktop) collapse(false)
                      else show('history')
                    }}
                  />
                )}
                {personal ? (
                  <ConversationTitle
                    key={room}
                    title={threadTitle(items)}
                    editable={
                      !voice &&
                      items.some((j) => !['sending', 'waiting', 'refused'].includes(j.status))
                    }
                    rename={renameRoom}
                  />
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr('حساب من')}
                    disabled={voice}
                    style={[s.row, { flex: 1, minWidth: 0 }]}
                    onPress={() => {
                      Keyboard.dismiss()
                      show('account')
                    }}
                  >
                    <Hero size={29} />
                    <T bold numberOfLines={1} style={{ fontSize: 16, flexShrink: 1 }}>
                      {assistantName}
                    </T>
                  </Pressable>
                )}
                {prefs && (
                  <View
                    style={[
                      s.row,
                      {
                        flexDirection: desktop ? uiRow : 'row',
                        gap: 0,
                        ...(compactHeader && {
                          position: 'absolute',
                          width: 0,
                          height: 0,
                          borderWidth: 0,
                          overflow: 'hidden',
                        }),
                        borderRadius: 22,
                      },
                    ]}
                  >
                    <ControlSurface radius={22} />
                    <WatchCenter
                      hideTrigger={compactHeader}
                      key={me.scope}
                      token={token}
                      open={dialog === 'watches'}
                      disabled={busy || voice}
                      report={report}
                      viewRef={viewWatch}
                      toggle={(v) => {
                        Keyboard.dismiss()
                        show(v ? 'watches' : '')
                      }}
                      reload={refresh}
                      room={switchRoom}
                      changed={
                        (jobs.filter((j) => j.output?.tracking || j.output?.notification).at(-1)
                          ?.id || '') + watchAck
                      }
                    />
                    {!compactHeader && (
                      <Btn
                        round
                        label={tr('تنظیمات')}
                        icon="settings"
                        disabled={voice}
                        go={openSettings}
                        color={ink}
                        style={{ width: 44 }}
                      />
                    )}
                  </View>
                )}
                {liveHeader && (
                  <Btn
                    round
                    orb
                    icon="call"
                    label={isFa ? 'گفت‌وگوی زنده' : 'Live conversation'}
                    disabled={voice || disabled || !!quote}
                    go={() => {
                      Keyboard.dismiss()
                      show('realtime')
                    }}
                  />
                )}
                {!docked && !compactHeader && (!personal || !front || desktop) && (
                  <Btn
                    round
                    orb
                    label={tr('گفتگوی تازه')}
                    disabled={busy || voice}
                    icon="plus"
                    go={() => switchRoom(uuid())}
                  />
                )}
              </View>
              {prefs && !overview && !voice && unread > 0 && (
                <View
                  style={{
                    alignSelf: 'center',
                    width: '100%',
                    maxWidth: 780,
                    paddingHorizontal: 14,
                    paddingBottom: 7,
                  }}
                >
                  <Btn
                    icon="bell"
                    label={fa(unread) + tr(' نتیجهٔ جدید · مشاهدهٔ پیگیری‌ها')}
                    style={{ backgroundColor: green + '10', borderWidth: 0 }}
                    go={() => {
                      Keyboard.dismiss()
                      show('watches')
                    }}
                  />
                </View>
              )}
              {me.phone && !voice && !kbd && phone.farPossible(me) && (
                <FarPhone key={me.scope} me={me} token={token} reminder />
              )}
              {me.phone && !voice && <WaitingHere jobs={jobs} room={room} go={switchRoom} />}
              {prefs && !overview && !voice && otherReviews.length > 0 && (
                <View
                  style={{
                    alignSelf: 'center',
                    width: '100%',
                    maxWidth: 780,
                    paddingHorizontal: 14,
                    paddingBottom: 6,
                  }}
                >
                  <PendingButton
                    count={otherReviews.length}
                    go={() => {
                      Keyboard.dismiss()
                      show('pending')
                    }}
                  />
                </View>
              )}
              {wide && front && <View style={{ flex: 1 }} />}
              {front ? (
                <View
                  onLayout={(e) => {
                    if (!wide) measureIntro(e.nativeEvent.layout.height)
                  }}
                  style={{
                    flex: wide ? undefined : 1,
                    justifyContent: 'center',
                    alignItems: 'center',
                    paddingHorizontal: 14,
                    marginBottom: wide ? 28 : 0,
                  }}
                >
                  {(!landscape || kbd || width < height) && (
                    <>
                      {(!compactIntro || introHeight >= 114 || wide) && (
                        <View style={{ alignItems: 'center', justifyContent: 'center' }}>
                          {voice && (
                            <VoiceGlow
                              energy={energy}
                              size={compactIntro ? 86 : small ? 102 : 124}
                            />
                          )}
                          <Hero
                            paused={!!dialog || voice}
                            size={
                              compactIntro
                                ? 32
                                : ongoing.length
                                  ? small
                                    ? 36
                                    : 42
                                  : small
                                    ? 40
                                    : wide
                                      ? 52
                                      : 46
                            }
                          />
                        </View>
                      )}
                      <T
                        testID="greeting"
                        numberOfLines={2}
                        bold
                        style={{
                          fontSize: voice
                            ? 18
                            : compactIntro
                              ? 18
                              : (wide ? 26 : 21) - ((brand?.welcome?.length || 0) > 45 ? 4 : 0),
                          maxWidth: 520,
                          textAlign: 'center',
                          marginTop: compactIntro ? 4 : voice ? (small ? 15 : 22) : small ? 6 : 12,
                        }}
                      >
                        {voice
                          ? voiceTitle
                          : brand?.welcome ||
                            (prefs ? (
                              <Welcome key={room} given={prefs.values.userProfile?.given} />
                            ) : (
                              tr('چطور کمکت کنم؟')
                            ))}
                      </T>
                      {prefs?.values.userProfile === null && !voice && !compactIntro ? (
                        <Pressable
                          accessibilityRole="button"
                          hitSlop={6}
                          onPress={() => {
                            setSettingsError('')
                            show('name')
                          }}
                          style={{ flexDirection: uiRow, alignItems: 'center', gap: 6, padding: 9 }}
                        >
                          <Icon name="account" size={15} color={green} />
                          <T style={{ fontSize: 14, color: green }}>
                            {isFa ? 'چی صدات کنم؟' : 'What should I call you?'}
                          </T>
                        </Pressable>
                      ) : (
                        personal &&
                        !docked &&
                        !voice &&
                        !compactIntro && (
                          <T numberOfLines={1} style={{ fontSize: 14, color: dim, marginTop: 4 }}>
                            {assistantName}
                          </T>
                        )
                      )}
                      {!!ongoing.length && (
                        <ActivityList
                          items={ongoing}
                          compact={small || height < 740}
                          open={(item) => {
                            if (item.watch && viewWatch.current) void viewWatch.current(item.watch)
                            else switchRoom(item.room)
                          }}
                        />
                      )}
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
                    gap: 20,
                    width: '100%',
                    maxWidth: 774,
                    alignSelf: 'center',
                  }}
                >
                  {items.map((j) => (
                    <View
                      key={j.id}
                      onLayout={(e) => {
                        if (
                          j.id === target ||
                          (!pendingTarget.current && j.id === items.at(-1)?.id)
                        ) {
                          const { height, y } = e.nativeEvent.layout
                          position.current = { ...position.current, height, y }
                          bottom()
                        }
                      }}
                      style={{ gap: 12 }}
                    >
                      {j.output?.notification ? (
                        <View style={[s.row, { paddingVertical: 10 }]}>
                          <Icon name="bell" color={green} size={19} />
                          <T bold style={{ flex: 1, color: green, ...messageAlign(j.input) }}>
                            {j.input}
                          </T>
                        </View>
                      ) : (
                        <ReplySwipe
                          skipDrag={complexText(j.input)}
                          onReply={
                            personal && j.status === 'done' && !voice
                              ? () => select({ id: j.id, role: 'user', text: j.input })
                              : undefined
                          }
                        >
                          <View
                            style={[
                              styles.bubble,
                              { backgroundColor: theme.dark ? '#353538' : green + '13' },
                            ]}
                          >
                            {j.quote && <QuoteLine quote={j.quote} />}
                            {!!j.files?.length && <Chips files={j.files} />}
                            {/^(?:\x60{3}|~~~)/m.test(j.input) || languageOf(j.input) === 'json' ? (
                              <RichText body={j.input} size={size} />
                            ) : (
                              <T
                                style={{
                                  color: ink,
                                  fontSize: size,
                                  lineHeight: Math.round(size * 1.64),
                                  ...messageAlign(j.input),
                                }}
                                selectable
                              >
                                {j.input}
                              </T>
                            )}
                          </View>
                        </ReplySwipe>
                      )}
                      {(!reviewBlock(j) || !!j.progress?.length) && (
                        <SeenReply
                          job={j}
                          active={!!prefs && !dialog}
                          watch={
                            !!j.output?.notification &&
                            watches.some((w) => w.id === j.id && !w.active && !w.seen)
                          }
                          token={token}
                          log={log}
                          seen={markRead}
                        >
                          <WorkProgress
                            key={j.id + '-' + (live(j) ? 'live' : 'past')}
                            job={j}
                            live={live(j) || j.status === 'sending'}
                            stop={() => void stopWork(j)}
                          />
                          <Delivery
                            job={j}
                            token={token}
                            scope={me.scope}
                            current={!dialog && j.id === items.at(-1)?.id}
                            alerts={
                              prefs &&
                              Platform.OS === 'web' &&
                              'Notification' in window &&
                              'serviceWorker' in navigator &&
                              'PushManager' in window &&
                              Notification.permission === 'default'
                                ? () => show('watches')
                                : undefined
                            }
                            edit={() => takeBack(j.id, true)}
                            remove={() => takeBack(j.id, false)}
                          />
                          {!!j.output?.text && !reviewBlock(j) && (
                            <ReplyFrame>
                              {j.status === 'failed' || j.status === 'expired' ? (
                                <View
                                  testID="reply-error"
                                  accessibilityRole="alert"
                                  style={[
                                    s.row,
                                    {
                                      alignSelf: uiEnd,
                                      maxWidth: '100%',
                                      gap: 9,
                                      backgroundColor: theme.danger,
                                      borderRadius: 14,
                                      borderColor: theme.danger,
                                      borderWidth: 1,
                                      paddingVertical: 10,
                                      paddingHorizontal: 13,
                                      alignItems: 'flex-start',
                                    },
                                  ]}
                                >
                                  <View style={{ paddingTop: 2 }}>
                                    <Icon name="alert" size={18} color={theme.red} />
                                  </View>
                                  <View style={{ flexShrink: 1, gap: 2 }}>
                                    <T
                                      bold
                                      style={{ fontSize: 14, lineHeight: 22, color: theme.red }}
                                    >
                                      {j.status === 'expired'
                                        ? tr('مهلت تأیید تمام شد')
                                        : tr('خطا در انجام درخواست')}
                                    </T>
                                    <T
                                      selectable
                                      style={{
                                        fontSize: Math.max(size - 1, 14),
                                        color: theme.red,
                                        lineHeight: 24,
                                      }}
                                    >
                                      {['failed', 'cancelled', 'expired'].includes(j.status) ||
                                      j.output.tracking ||
                                      j.output.browserOpen
                                        ? tr(j.output.text)
                                        : j.output.text}
                                    </T>
                                  </View>
                                </View>
                              ) : (
                                <ReplySwipe
                                  footer
                                  skipDrag={complexText(j.output.text)}
                                  onReply={
                                    personal && j.status === 'done' && !voice
                                      ? () =>
                                          select({
                                            id: j.id,
                                            role: 'assistant',
                                            text: j.output!.text,
                                          })
                                      : undefined
                                  }
                                >
                                  <AnswerBubble body={j.output.text}>
                                    <RichText
                                      body={
                                        ['failed', 'cancelled', 'expired'].includes(j.status) ||
                                        j.output.tracking ||
                                        j.output.browserOpen
                                          ? tr(j.output.text)
                                          : j.output.text
                                      }
                                      size={size}
                                    />
                                  </AnswerBubble>
                                </ReplySwipe>
                              )}
                              <View
                                style={[
                                  s.row,
                                  {
                                    alignSelf: uiStart,
                                    maxWidth: '100%',
                                    flexWrap: 'wrap',
                                    gap: 5,
                                  },
                                ]}
                              >
                                {prefs && j.output.tracking && (
                                  <Btn
                                    label={tr('پیگیری‌ها و اعلان‌ها')}
                                    icon="bell"
                                    go={() => show('watches')}
                                  />
                                )}
                                {prefs &&
                                  j.output.browserOpen &&
                                  (j.output.browserTarget || j === items.at(-1)) && (
                                    <Btn
                                      icon="globe"
                                      label={
                                        j.output.browserTarget
                                          ? tr('باز کردن ') + j.output.browserTarget.split('/')[2]
                                          : tr('مرورگر من')
                                      }
                                      go={() => launchWeb(j.output?.browserTarget)}
                                      style={{
                                        minHeight: 40,
                                        backgroundColor: green + '0D',
                                        borderWidth: 0,
                                      }}
                                    />
                                  )}
                                {prefs && me.agents && j.output.developerSetup && (
                                  <View style={[s.row, {gap: 8, flexWrap: 'wrap'}]}>
                                    <Btn
                                      icon="monitor"
                                      primary
                                      label={isFa ? 'اتصال با Timifi Developer' : 'Connect with Timifi Developer'}
                                      go={() => { Keyboard.dismiss(); show('projects') }}
                                    />
                                  </View>
                                )}
                                {prefs && j.output.mcpOpen && (
                                  <Btn
                                    icon="plug"
                                    label={
                                      j.output.mcpOpen.page === 'new'
                                        ? tr('افزودن اتصال')
                                        : j.output.mcpOpen.page === 'edit'
                                          ? tr('ویرایش اتصال')
                                          : tr('اتصال‌های MCP')
                                    }
                                    go={() => connections(j.output?.mcpOpen)}
                                    style={{
                                      minHeight: 40,
                                      backgroundColor: green + '0D',
                                      borderWidth: 0,
                                    }}
                                  />
                                )}
                                {prefs && j.output.openSettings && (
                                  <Btn
                                    icon="settings"
                                    label={tr('تنظیمات')}
                                    go={openSettings}
                                    style={{
                                      minHeight: 38,
                                      borderWidth: 0,
                                      backgroundColor: green + '0D',
                                    }}
                                  />
                                )}
                                {prefs && j.output.settingsChange?.revision === prefs.revision && (
                                  <Btn
                                    icon="undo"
                                    label={tr('برگردان')}
                                    disabled={saving}
                                    go={() => {
                                      const change = j.output?.settingsChange
                                      if (change) void apply(change.undo, change.revision)
                                    }}
                                    style={{ minHeight: 38, backgroundColor: 'transparent' }}
                                  />
                                )}
                                {(j.retry || (j.status === 'failed' && !!j.files?.length)) && (
                                  <Btn
                                    icon="retry"
                                    style={{
                                      minHeight: 34,
                                      paddingHorizontal: 9,
                                      paddingVertical: 5,
                                      borderWidth: 0,
                                      backgroundColor: 'transparent',
                                    }}
                                    label={
                                      j.files?.length
                                        ? tr('پیوست را دوباره انتخاب کن')
                                        : tr('تلاش دوباره')
                                    }
                                    disabled={disabled || voice}
                                    go={() =>
                                      j.files?.length ? type(j.input) : void send(j.retry!)
                                    }
                                  />
                                )}
                                <Copy
                                  onReply={
                                    personal && j.status === 'done' && !voice
                                      ? () =>
                                          select({
                                            id: j.id,
                                            role: 'assistant',
                                            text: j.output!.text,
                                          })
                                      : undefined
                                  }
                                  value={
                                    ['failed', 'cancelled', 'expired'].includes(j.status) ||
                                    j.output.tracking ||
                                    j.output.browserOpen
                                      ? tr(j.output.text)
                                      : j.output.text
                                  }
                                  completedAt={j.completedAt}
                                  created={j.output.notification ? undefined : j.created}
                                />
                              </View>
                            </ReplyFrame>
                          )}
                        </SeenReply>
                      )}
                      {dialog !== 'realtime' && (
                        <PhoneTask
                          job={j}
                          token={token}
                          update={update}
                          approved={approved === j.id + ':' + j.version}
                        />
                      )}
                      <Cards
                        job={j}
                        disabled={voice || (reviewBlock(j) ? busy : disabled)}
                        send={send}
                        decide={decide}
                      />
                    </View>
                  ))}
                </ScrollView>
              )}
              <View
                style={{
                  alignItems: 'center',
                  paddingHorizontal: 14,
                  paddingBottom: landscape ? 5 : 15,
                  paddingTop: 6,
                  gap: front && !kbd && !landscape && !voice ? (wide ? 22 : 16) : 7,
                }}
              >
                {error ? (
                  <Notice text={error} disabled={disabled} close={() => fail('')} />
                ) : (
                  offline && (
                    <Notice
                      tone="info"
                      text={
                        parcels.some((p) => !p.fault)
                          ? fa(parcels.filter((p) => !p.fault).length) +
                            tr(' پیام منتظر وصل شدن است.')
                          : tr('ارتباط با سرور قطع است. می‌توانی پیامت را بنویسی.')
                      }
                      action={tr('تلاش دوباره')}
                      go={() => void refresh()}
                    />
                  )
                )}
                {!voice && !(wide && front) && !kbd && (!landscape || front) && shortcuts}
                {!voice && site?.room === room && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr('مدیریت مرورگر')}
                    onPress={openWeb}
                    style={[
                      s.row,
                      {
                        backgroundColor: green + '0C',
                        borderRadius: 18,
                        paddingVertical: 6,
                        paddingHorizontal: 13,
                        maxWidth: '95%',
                      },
                    ]}
                  >
                    <Icon name="globe" size={17} />
                    <T numberOfLines={1} style={{ color: green, fontSize: 13, flexShrink: 1 }}>
                      {site.host}
                    </T>
                    <Icon name="sliders" size={15} />
                  </Pressable>
                )}
                {quote && <QuoteLine quote={quote} clear={() => select(undefined)} />}
                {composer}
                {!voice && wide && front && shortcuts}
              </View>
              {wide && front && <View style={{ flex: 1 }} />}
            </KeyboardAvoidingView>
          </SafeAreaView>
        </ThreadDrawer>
        {dialog === 'browser' && prefs && (
          <BrowserWindow
            autoSave={!!me.browserAutoSave}
            token={token}
            room={room}
            requested={requested}
            waiting={items.at(-1)}
            resumed={update}
            days={prefs.values.browserDays || '7'}
            close={dismiss}
            status={(host) => setSite(host ? { room, host } : null)}
          />
        )}
        {inSettings && prefs && (
          <Settings
            models={me.modelChoices}
            room={room}
            revision={prefs.revision}
            status={(host) => setSite(host ? { room, host } : null)}
            token={token}
            initial={dialog === 'mcp' ? mcp : undefined}
            start={
              dialog === 'account' || dialog === 'pending' || dialog==='projects'
                ? dialog
                : dialog === 'onboarding'
                  ? 'identity'
                  : undefined
            }
            values={prefs.values}
            save={apply}
            error={settingsError}
            saving={saving}
            close={dismiss}
            logout={logout}
            signOut={signOut}
            reviews={reviews}
            busy={busy}
            decide={decide}
            name={me.name}
            assistant={me.assistant}
            voice={me.voice}
            realtime={me.realtime}
            handset={!!me.phone}
            me={me}
            refresh={() => {
              dismiss()
              void refresh()
            }}
          />
        )}
        {dialog === 'name' && prefs && (
          <Sheet centered title={isFa ? 'چی صدات کنم؟' : 'What should I call you?'} close={dismiss}>
            <NameForm
              initial={prefs.values.userProfile}
              save={apply}
              saving={saving}
              error={settingsError}
              done={dismiss}
            />
          </Sheet>
        )}
        {dialog === 'account' && !prefs && (
          <Sheet title={assistantName} close={dismiss}>
            <T>{me.name + ' · ' + me.assistant}</T>
            <T style={s.sub}>
              {me.chat ? tr('گفتگو فعال است') : tr('فعلاً میان‌برها فعال‌اند')} ·{' '}
              {me.voice ? tr('گفتار فعال است') : tr('گفتار غیرفعال است')}
            </T>
            {!!shared?.allowed.length && (
              <View style={{ gap: 18, paddingVertical: 8 }}>
                <Choices
                  values={shared.values}
                  allowed={shared.allowed}
                  brand={brand?.color || primary}
                  save={applyShared}
                  saving={saving}
                />
                {!!settingsError && (
                  <Notice text={settingsError} close={() => setSettingsError('')} />
                )}
              </View>
            )}
            <Btn
              icon="retry"
              label={tr('به‌روزرسانی دسترسی')}
              go={() => {
                dismiss()
                void refresh()
              }}
            />
            <Btn label={tr('خروج از حساب')} icon="logout" go={signOut} />
          </Sheet>
        )}
      </Accent.Provider>
    </Look>
  )
}
const useStyles = themed((theme) =>
  StyleSheet.create({
    head: {
      justifyContent: 'space-between',
      gap: 6,
      width: '100%',
      maxWidth: 1320,
      alignSelf: 'center',
    },
    chips: {
      flexDirection: uiRow,
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: 7,
      width: '100%',
      alignSelf: 'center',
    },
    chip: {
      gap: 5,
      minHeight: 34,
      paddingHorizontal: 10,
      borderRadius: 17,
      backgroundColor: theme.surface,
      borderColor: theme.edge,
      borderWidth: 1,
    },
    tile: {
      minHeight: 44,
      borderRadius: 14,
      flexGrow: 1,
      flexBasis: '40%',
      gap: 9,
      paddingHorizontal: 14,
    },
    bubble: {
      alignSelf: uiEnd,
      paddingHorizontal: 16,
      paddingVertical: 11,
      maxWidth: '88%',
      borderRadius: 19,
      ...(isFa ? { borderBottomRightRadius: 7 } : { borderBottomLeftRadius: 7 }),
      borderCurve: 'continuous',
      gap: 6,
    },
  }),
)
