import { useTheme, themed, ThemeRoot } from './theme'
import { tr, isFa, uiEnd } from './locale.ts'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Image,
  Modal,
  PanResponder,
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
import { Btn, Icon, Notice, T } from './kit'
import { Cards } from './Cards'
import { Chips } from './Attachments'
import { WorkingMark } from './WorkingMark'
import { startMode } from './phoneRules'
import { LiveCall } from './LiveCall'
import { liveSupported } from './liveSound'
import { Composer } from './Composer'
import { PhoneTask } from './PhoneTask'
import { RichText } from './RichText'
import { AnswerVoice } from './AnswerVoice'
import { Voice } from './Voice'
import { WorkProgress } from './WorkProgress'
import { onAgain } from './assist'
import { away } from './background'
import { messageAlign } from './chatRules'
import { keep } from './keep'
import { api, live, NetworkError, serverNow, storage, uuid, type Job, type User } from './net'
import { body, deliver, pause, type Parcel } from './outbox'
import { reviewBlock } from './permissionRules'
import { ReplySwipe, QuoteLine, complexText } from './ChatMotion'
import { MaterialRoot } from './Glass'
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
    <ThemeRoot>
      <MaterialRoot>
        <SafeAreaProvider>
          {session ? (
            <Talk {...session} signedOut={() => set(null)} />
          ) : (
            <Frame title={tr('تیمیفی')} liveOnly={!error && session === undefined}>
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
                <View style={{ alignItems: 'center', paddingVertical: 18 }}>
                  <WorkingMark size={36} />
                </View>
              )}
            </Frame>
          )}
        </SafeAreaProvider>
      </MaterialRoot>
    </ThemeRoot>
  )
}
function leave(room: string) {
  phone.openApp(room)
  phone.closePanel()
}
function Frame({
  liveOnly,
  title,
  capture,
  room,
  energy,
  messages,
  children,
}: {
  liveOnly?: boolean
  title: string
  capture?: () => void
  room?: string
  energy?: Animated.Value
  messages?: React.ReactNode
  children: React.ReactNode
}) {
  const styles = useStyles()
  const theme = useTheme()
  const { s, dim } = theme
  const accent = React.useContext(Accent)
  const insets = useSafeAreaInsets()
  const shown = useRef(new Animated.Value(0)).current
  const closing = useRef(false)
  const drag = useRef(new Animated.Value(0)).current
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    let mounted = true
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => {
      setReduced(on)
    })
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((on) => {
        if (!mounted || closing.current) return
        setReduced(on)
        if (on) shown.setValue(1)
        else
          Animated.timing(shown, {
            toValue: 1,
            duration: 210,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }).start()
      })
    return () => {
      mounted = false
      motion.remove()
    }
  }, [shown])
  const close = React.useCallback(() => {
    if (closing.current) return
    closing.current = true
    Keyboard.dismiss()
    if (reduced) return phone.closePanel()
    Animated.timing(shown, { toValue: 0, duration: 145, useNativeDriver: true }).start(
      phone.closePanel,
    )
  }, [shown, reduced])
  // Only the handle and title respond to a swipe. Scrolling answers never dismisses the panel.
  const swipe = useMemo(() => {
    function restore() {
      if (reduced) drag.setValue(0)
      else
        Animated.spring(drag, {
          toValue: 0,
          overshootClamping: true,
          useNativeDriver: true,
        }).start()
    }
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 7 && g.dy > Math.abs(g.dx) * 1.4,
      onPanResponderMove: (_, g) => drag.setValue(Math.max(0, Math.min(g.dy, 140))),
      onPanResponderRelease: (_, g) => {
        if (g.dy >= 64 || (g.dy > 24 && g.vy > 0.7)) close()
        else restore()
      },
      onPanResponderTerminate: restore,
    })
  }, [drag, close, reduced])
  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={{
        flex: 1,
        justifyContent: 'flex-end',
        direction: 'ltr',
        paddingTop: insets.top + 6,
        paddingLeft: insets.left + 10,
        paddingRight: insets.right + 10,
      }}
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
            opacity: shown,
            transform: [
              {
                translateY: Animated.add(
                  drag,
                  shown.interpolate({ inputRange: [0, 1], outputRange: [38, 0] }),
                ),
              },
            ],
          },
        ]}
      >
        {messages}
        <View style={styles.dock}>
          <LinearGradient
            pointerEvents="none"
            colors={[accent + '0A', accent + '00']}
            start={{ x: 0, y: 0 }}
            end={{ x: 0.8, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View {...swipe.panHandlers} style={{ paddingTop: 5 }}>
            <View style={styles.handle} />
            {!liveOnly && (
              <View style={[s.row, styles.header]}>
                <Animated.View
                  style={
                    energy &&
                    !reduced && {
                      transform: [
                        {
                          scale: energy.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] }),
                        },
                      ],
                    }
                  }
                >
                  <Brand size={24} />
                </Animated.View>
                <T
                  bold
                  numberOfLines={1}
                  accessibilityLiveRegion="polite"
                  style={{ flex: 1, fontSize: 15 }}
                >
                  {title}
                </T>
                {capture && (
                  <Btn
                    round
                    icon="snapshot"
                    label={isFa ? 'پیوست تصویر صفحه' : 'Share screen snapshot'}
                    color={accent}
                    style={styles.action}
                    go={capture}
                  />
                )}
                {room !== undefined && (
                  <Btn
                    round
                    icon="expand"
                    label={tr('ادامه در تیمیفی')}
                    color={dim}
                    style={styles.action}
                    go={() => leave(room)}
                  />
                )}
                <Btn
                  round
                  icon="close"
                  label={tr('بستن')}
                  color={dim}
                  style={styles.action}
                  go={close}
                />
              </View>
            )}
          </View>
          {children}
        </View>
      </Animated.View>
    </KeyboardAvoidingView>
  )
}
function launch(user: User) {
  return startMode(phone.launchMode, phone.isAssistant(), liveSupported, user.voice)
}

function Talk({ token, user: known, signedOut }: Session & { signedOut: () => void }) {
  const theme = useTheme()
  const { dim, s } = theme
  const styles = useStyles()
  const [photo, attach] = useState<import('./net').Upload>()
  const [capturing, capture] = useState(false)
  const sharing = useRef(false)
  const [quote, select] = useState<import('./net').Quote>()
  const [me, user] = useState(known),
    [room, setRoom] = useState(uuid),
    [jobs, save] = useState<Job[]>([]),
    [text, type] = useState(''),
    [mode, setMode] = useState(() => launch(known)),
    [turn, next] = useState(0),
    [caption, setCaption] = useState(''),
    [error, fail] = useState(''),
    // On this device only, until there is a connection.
    [waiting, hold] = useState<Parcel | null>(null),
    [sending, setSending] = useState(false),
    [said, keepSaid] = useState('')
  const calling = mode === 'live'
  const speaking = mode === 'voice'
  const energy = useRef(new Animated.Value(0)).current
  const { height } = useWindowDimensions()
  const prefs = me.preferences?.values
  const accent = theme.accent((prefs && colors[prefs.accent]) || primary)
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
  const readId = useRef('')
  // Keep the full queue for delivery and polling. Only the latest turn belongs on the overlay.
  const last = sending || waiting ? undefined : jobs.at(-1)
  const working = sending || jobs.some(live)
  const busy = working || !!waiting
  const quiet = useRef<(() => Promise<() => void>) | null>(null)
  async function screenshot() {
    if (busy || sharing.current || lock.current || !me.chat) return
    sharing.current = true
    capture(true)
    fail('')
    Keyboard.dismiss()
    phone.stopAnswer()
    let resume: (() => void) | undefined
    try {
      resume = await quiet.current?.()
      if (!alive.current) return
      const result = await phone.screenPhoto()
      if (alive.current && result) attach({ ...result, kind: 'image', name: 'screen.jpg' })
    } catch (e) {
      const focus = (e as { code?: string })?.code === 'SCREEN_FOCUS'
      if (alive.current)
        fail(
          focus
            ? isFa
              ? 'به دستیار برگرد و دوباره روی تصویر صفحه بزن.'
              : 'Return to the assistant and tap screenshot again.'
            : isFa
              ? 'تصویر گرفته نشد. دوباره امتحان کن. بعضی برنامه‌ها اجازهٔ عکس گرفتن نمی‌دن.'
              : 'Could not take a screenshot. Try again. Some apps restrict capture.',
        )
    } finally {
      resume?.()
      sharing.current = false
      if (alive.current) capture(false)
    }
  }
  const latest = useRef({ busy, jobs, me, mode })
  latest.current = { busy, jobs, me, mode }
  useEffect(() => {
    alive.current = true
    if (latest.current.mode === 'live') phone.stopAnswer()
    void api<User>('me', token).then(
      (u) => alive.current && user(u),
      (e) => {
        if ((e as NetworkError).status === 401) problem(e)
      },
    )
    const again = onAgain(() => {
      if (latest.current.busy || sharing.current || latest.current.mode !== 'manual') return
      attach(undefined)
      select(undefined)
      setRoom(uuid())
      save([])
      fail('')
      type('')
      next((n) => n + 1)
      readId.current = ''
      phone.stopAnswer()
      setMode(launch(latest.current.me))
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
          if (p.media.length) attach(p.media[0])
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
  async function send(value: string, voice = false, includePhoto = false) {
    if (sharing.current || (voice && photo && !includePhoto)) {
      if (voice) {
        type(value)
        setMode('manual')
      }
      return
    }
    const image = includePhoto ? photo : undefined
    const message = value.trim() || (image ? tr('این پیوست‌ها رو بررسی کن.') : '')
    if (!message || lock.current || latest.current.busy) return
    phone.stopAnswer()
    lock.current = true
    setMode('manual')
    fail('')
    type('')
    keepSaid(message)
    Keyboard.dismiss()
    const parcel: Parcel = {
      id: uuid(),
      room,
      scope: me.scope,
      quote,
      input: {
        kind: 'text',
        text: message,
        ...(quote && { replyTo: { id: quote.id, role: quote.role } }),
      },
      label: message,
      media: image ? [image] : [],
      created: serverNow(),
      phone: phone.offer(me),
    }
    readId.current = voice ? parcel.id : ''
    if (keep.write('outbox', [...line(), parcel])) {
      if (image) attach(undefined)
      select(undefined)
      await push(parcel)
    } else {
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
  async function act(path: string, value: object, job = last) {
    if (!job) return
    fail('')
    try {
      update(await api<Job>('jobs/' + job.id + path, token, value))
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
  const title = speaking ? caption || tr('میکروفون') : prefs?.assistantName || tr('تیمیفی')
  const snapshot = photo ? (
    <Snapshot
      photo={photo}
      remove={() => attach(undefined)}
      sendPhoto={speaking && !busy ? () => void send('', false, true) : undefined}
    />
  ) : null
  const answers = last && (
    <View key={last.id} style={{ gap: 9 }}>
      <ReplySwipe
        skipDrag={complexText(last.input)}
        onReply={
          last.status === 'done'
            ? () => select({ id: last.id, role: 'user', text: last.input })
            : undefined
        }
      >
        <View style={styles.said}>
          {last.quote && <QuoteLine quote={last.quote} />}
          {!!last.files?.length && <Chips files={last.files} />}
          <T style={[styles.question, messageAlign(last.input)]}>{last.input}</T>
        </View>
      </ReplySwipe>
      {live(last) && (
        <View style={styles.answer}>
          <WorkProgress
            job={last}
            live
            stop={() => void act(last.browsing ? '/stop-browser' : '/stop-tools', {})}
          />
        </View>
      )}
      <PhoneTask job={last} token={token} update={update} />
      {!!last.output?.text &&
        !reviewBlock(last) &&
        (last.status === 'failed' || last.status === 'expired' ? (
          <Notice text={last.output.text} />
        ) : (
          <ReplySwipe
            skipDrag={complexText(last.output.text)}
            onReply={
              last.status === 'done'
                ? () => select({ id: last.id, role: 'assistant', text: last.output!.text })
                : undefined
            }
          >
            <View style={styles.answer}>
              <RichText body={last.output.text} size={size} />
              {!speaking && !busy && last.status === 'done' && (
                <AnswerVoice
                  key={last.id}
                  body={last.output.text}
                  auto={last.id === readId.current}
                />
              )}
            </View>
          </ReplySwipe>
        ))}
      <Cards
        job={last}
        disabled={busy}
        send={async (input) => {
          if (input.kind === 'text') await send(input.text)
          return true
        }}
        decide={(_, approve) => void act('/decision', { approve, version: last.version })}
      />
    </View>
  )
  return (
    <Look avatar={prefs?.assistantIcon || 'timifi'}>
      <Accent.Provider value={accent}>
        <Frame
          liveOnly={calling}
          title={title}
          capture={
            speaking && me.chat && !busy && !photo && !capturing
              ? () => void screenshot()
              : undefined
          }
          room={jobs.length || waiting ? room : ''}
          energy={energy}
          messages={
            !calling &&
            (last || busy) && (
              <ScrollView
                key={last?.id ?? 'pending'}
                style={{ maxHeight: Math.round(height * 0.46), flexGrow: 0, flexShrink: 1 }}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ gap: 9, paddingHorizontal: 3 }}
              >
                {answers}
                {(waiting || sending) && (
                  <View style={styles.said}>
                    <T style={[styles.question, messageAlign(said)]}>{said}</T>
                  </View>
                )}
                {(waiting || sending) && (
                  <View style={[s.row, styles.answer]}>
                    {sending && !waiting ? (
                      <WorkingMark />
                    ) : (
                      <Icon name="clock" size={16} color={dim} />
                    )}
                    <T
                      accessibilityLiveRegion="polite"
                      style={[s.sub, { flex: 1, lineHeight: 22 }]}
                    >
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
                      backgroundColor: theme.surface,
                    }}
                    go={() => leave(room)}
                  />
                )}
              </ScrollView>
            )
          }
        >
          {!calling && !!error && <Notice text={error} close={() => fail('')} />}
          {!calling && quote && <QuoteLine quote={quote} clear={() => select(undefined)} />}
          {capturing && <ActivityIndicator size="small" color={accent} />}
          {speaking && snapshot}
          {calling ? (
            <LiveCall
              key={turn}
              compact
              jobs={jobs}
              decisionError={error}
              busy={busy}
              decide={(j, approve) => act('/decision', { approve, version: j.version }, j)}
              token={token}
              room={room}
              user={me}
              update={update}
              close={() => phone.closePanel()}
              toChat={() => setMode('manual')}
            />
          ) : speaking ? (
            <Voice
              key={turn}
              handsFree
              holdForReview={!!photo || capturing}
              quiet={quiet}
              enter={prefs?.enterToSend ?? true}
              token={token}
              active={me.voice}
              draft={text}
              title={setCaption}
              energy={energy}
              saveDraft={type}
              close={() => setMode('manual')}
              disabled={busy}
              send={(v, manual) => void send(v, true, !!manual)}
            />
          ) : (
            <Composer
              call={
                me.realtime && liveSupported && !quote && !photo && !capturing
                  ? () => {
                      Keyboard.dismiss()
                      phone.stopAnswer()
                      readId.current = ''
                      setMode('live')
                    }
                  : undefined
              }
              placeholder={me.realtime ? (isFa ? 'پیام…' : 'Message…') : undefined}
              focusQuote={quote}
              inPanel
              preview={snapshot}
              leading={
                !photo && me.chat && !capturing ? (
                  <Btn
                    round
                    icon="snapshot"
                    style={styles.action}
                    label={isFa ? 'پیوست تصویر صفحه' : 'Share screen snapshot'}
                    disabled={busy}
                    color={accent}
                    go={() => void screenshot()}
                  />
                ) : undefined
              }
              sendLabel={
                photo && !text.trim() ? (isFa ? 'ارسال تصویر' : 'Send screenshot') : undefined
              }
              value={text}
              change={type}
              enter={prefs?.enterToSend ?? true}
              disabled={busy}
              dictate={() => {
                if (!me.voice) return fail(tr('تبدیل صدا برای این حساب فعال نیست.'))
                Keyboard.dismiss()
                fail('')
                readId.current = ''
                setMode('voice')
              }}
              send={() => void send(text, false, true)}
            />
          )}
        </Frame>
      </Accent.Provider>
    </Look>
  )
}
function Snapshot({
  photo,
  remove,
  sendPhoto,
}: {
  photo: import('./net').Upload
  remove: () => void
  sendPhoto?: () => void
}) {
  const { dim, ink, s, fine } = useTheme()
  const [open, show] = useState(false)
  const label = isFa ? 'تصویر صفحه' : 'Screenshot'
  const uri = 'data:image/jpeg;base64,'
  return (
    <View
      style={[
        s.row,
        {
          paddingHorizontal: 6,
          paddingTop: 4,
          paddingBottom: 8,
          marginHorizontal: 4,
          borderBottomWidth: 1,
          borderBottomColor: fine,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isFa ? 'پیش‌نمایش تصویر' : 'Preview screenshot'}
        onPress={() => show(true)}
        style={({ pressed }) => [
          s.row,
          { gap: 11, flex: 1, minHeight: 44, opacity: pressed ? 0.6 : 1 },
        ]}
      >
        <Image
          source={{ uri: uri + (photo.preview || photo.data) }}
          resizeMode="cover"
          style={{ width: 34, height: 42, borderRadius: 9, borderWidth: 1, borderColor: fine }}
        />
        <View style={{ flex: 1 }}>
          <T bold style={{ fontSize: 13, color: ink }}>
            {label}
          </T>
          <T style={{ fontSize: 11, color: dim }}>{isFa ? 'هنوز ارسال نشده' : 'Not sent yet'}</T>
        </View>
      </Pressable>
      <Btn
        round
        icon="close"
        label={isFa ? 'حذف تصویر' : 'Remove screenshot'}
        color={dim}
        go={remove}
        style={{ backgroundColor: 'transparent', borderWidth: 0 }}
      />
      {sendPhoto && (
        <Btn
          round
          primary
          icon="send"
          label={isFa ? 'ارسال فقط تصویر' : 'Send screenshot only'}
          go={sendPhoto}
        />
      )}
      {open && (
        <Modal visible transparent onRequestClose={() => show(false)} animationType="fade">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('بستن')}
            onPress={() => show(false)}
            style={{
              flex: 1,
              padding: 18,
              backgroundColor: '#090A0EF5',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Image
              source={{ uri: uri + photo.data }}
              style={{ height: '88%', width: '100%' }}
              resizeMode="contain"
            />
            <Icon name="close" color="white" size={21} />
          </Pressable>
        </Modal>
      )}
    </View>
  )
}
const useStyles = themed((theme) =>
  StyleSheet.create({
    question: { color: theme.ink, fontSize: 14, lineHeight: 23 },
    said: {
      gap: 6,
      paddingHorizontal: 13,
      paddingVertical: 8,
      backgroundColor: theme.muted,
      alignSelf: uiEnd,
      borderRadius: 18,
      overflow: 'hidden',
      maxWidth: '90%',
      ...(isFa ? { borderBottomRightRadius: 6 } : { borderBottomLeftRadius: 6 }),
    },
    answer: {
      alignSelf: isFa ? 'flex-start' : 'flex-end',
      maxWidth: '96%',
      gap: 7,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderRadius: 20,
      ...(isFa ? { borderBottomLeftRadius: 6 } : { borderBottomRightRadius: 6 }),
      backgroundColor: theme.surface,
    },
    panel: { alignSelf: 'center', width: '100%', maxWidth: 490, flexShrink: 1, gap: 10 },
    dock: {
      backgroundColor: theme.dark ? '#000000' : theme.surface,
      borderRadius: 32,
      borderColor: theme.dark ? '#353539' : '#DEDFE8',
      borderWidth: 1,
      paddingHorizontal: 12,
      paddingBottom: 12,
      gap: 9,
      overflow: 'hidden',
      shadowColor: '#242B40',
      elevation: 5,
    },
    handle: {
      alignSelf: 'center',
      marginTop: 1,
      marginBottom: 1,
      width: 32,
      height: 4,
      borderRadius: 2,
      backgroundColor: theme.dim + '55',
    },
    header: { gap: 7, paddingHorizontal: 5, marginTop: 3 },
    action: {
      width: 40,
      height: 40,
      minHeight: 40,
      borderRadius: 20,
      borderWidth: 0,
      backgroundColor: 'transparent',
    },
  }),
)
