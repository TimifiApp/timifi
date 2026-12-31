import { positionAt } from './motion.ts'
import { Glass } from './Glass'
import { useTheme, themed } from './theme'
import { tr } from './locale.ts'
import Svg, { Defs, RadialGradient, Stop, Circle } from 'react-native-svg'
import { MessageField } from './Composer'
import { Accent } from './identity'
import React, { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  AccessibilityInfo,
  Animated,
  AppState,
  BackHandler,
  Linking,
  Platform,
  Keyboard,
  StyleSheet,
  View,
} from 'react-native'
import {
  useAudioRecorder,
  useAudioPlayer,
  useAudioPlayerStatus,
  RecordingPresets,
  setAudioModeAsync,
  requestRecordingPermissionsAsync,
} from 'expo-audio'
import { Btn, T, shadow } from './kit'
import { listener, recordingLimit as LIMIT } from './phoneRules'
import { discard, fa, NetworkError, transcribe } from './net'

const caption = {
  starting: tr('میکروفون'),
  recording: tr('گوش می‌دم…'),
  paused: tr('مکث'),
  stopping: tr('یک لحظه…'),
  converting: tr('دارم می‌نویسم…'),
  ready: tr('متن رو بررسی کن'),
  review: tr('صدای ضبط‌شده'),
  error: tr('میکروفون'),
}
type Stage = keyof typeof caption
type Props = {
  enter: boolean
  token: string
  active: boolean
  draft: string
  disabled: boolean
  title: (v: string) => void
  energy: Animated.Value
  saveDraft: (v: string) => void
  close: () => void
  send: (v: string, manual?: boolean) => void
  // Stops when the person stops talking and sends at once, for the assistant panel.
  handsFree?: boolean
  holdForReview?: boolean
  // Ends the recording and keeps the microphone off until the returned function is called.
  quiet?: React.RefObject<(() => Promise<() => void>) | null>
}
const preset = RecordingPresets.HIGH_QUALITY
const options = {
  ...preset,
  numberOfChannels: 1,
  isMeteringEnabled: true,
  web: {
    ...preset.web,
    mimeType:
      typeof MediaRecorder !== 'undefined' && !MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/mp4'
        : 'audio/webm',
  },
}
const time = (ms: number) => fa('00:' + String(Math.floor(ms / 1000)).padStart(2, '0'))
const resetAudio = () =>
  setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {})

// Keep a rolling window while recording and show the entire clip when listening back.
function Wave({
  data,
  progress,
  live,
  seek,
}: {
  data: number[]
  progress: number
  live: boolean
  seek?: (fraction: number) => void
}) {
  const [scrub, move] = useState<number | null>(null)
  const apply = (fraction: number) => {
    move(null)
    seek?.(positionAt(fraction, 1))
  }
  const styles = useStyles()
  const green = React.useContext(Accent)
  const [width, resize] = useState(100)
  const count = Math.max(1, Math.floor(width / 5))
  const step = data.length / count
  return (
    <View
      accessible={!!seek}
      accessibilityRole={seek ? 'adjustable' : undefined}
      accessibilityLabel={seek ? tr('موقعیت پخش') : undefined}
      accessibilityValue={
        seek ? { min: 0, max: 100, now: Math.round(100 * (scrub ?? progress)) } : undefined
      }
      accessibilityActions={seek ? [{ name: 'increment' }, { name: 'decrement' }] : undefined}
      onAccessibilityAction={(e) =>
        apply(progress + (e.nativeEvent.actionName === 'increment' ? 0.1 : -0.1))
      }
      {...(Platform.OS === 'web' && seek
        ? {
            tabIndex: 0,
            'aria-valuemin': 0,
            'aria-valuemax': 100,
            'aria-valuenow': Math.round(100 * (scrub ?? progress)),
            onKeyDown: (
              e: Parameters<NonNullable<React.ComponentProps<typeof View>['onKeyDown']>>[0],
            ) => {
              const key = (e.nativeEvent as { key?: string }).key
              if (key !== 'ArrowLeft' && key !== 'ArrowRight') return
              e.preventDefault()
              apply(progress + (key === 'ArrowRight' ? 0.05 : -0.05))
            },
          }
        : {})}
      onStartShouldSetResponder={() => !!seek}
      onResponderGrant={(e) => move(positionAt(e.nativeEvent.locationX, width))}
      onResponderMove={(e) => move(positionAt(e.nativeEvent.locationX, width))}
      onResponderRelease={(e) => apply(positionAt(e.nativeEvent.locationX, width))}
      onResponderTerminate={() => move(null)}
      style={[styles.wave, seek && Platform.OS === 'web' && { cursor: 'pointer' }]}
      onLayout={(e) => resize(e.nativeEvent.layout.width)}
    >
      {Array.from({ length: count }, (_, i) => {
        const n = data.length - count + i
        const level = live
          ? data[n] || 0
          : Math.max(0, ...data.slice(Math.floor(i * step), Math.ceil((i + 1) * step)))
        const color = live
          ? n < 0
            ? green + '25'
            : green
          : i < count * (scrub ?? progress)
            ? green
            : green + '55'
        return (
          <View
            key={i}
            pointerEvents="none"
            style={{ height: 4 + level * 25, width: 3, borderRadius: 3, backgroundColor: color }}
          />
        )
      })}
    </View>
  )
}

// Animate the paint layer only. The avatar and the listening label stay still.
export function VoiceGlow({ energy, size }: { energy: Animated.Value; size: number }) {
  const accent = React.useContext(Accent)
  return (
    <Animated.View
      testID="voice-glow"
      pointerEvents="none"
      style={{
        position: 'absolute',
        width: size,
        height: size,
        opacity: energy.interpolate({ inputRange: [0, 1], outputRange: [0.58, 1] }),
        transform: [{ scale: energy.interpolate({ inputRange: [0, 1], outputRange: [1, 1.22] }) }],
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id="voiceLight" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={accent} stopOpacity={0.46} />
            <Stop offset="0.48" stopColor={accent} stopOpacity={0.19} />
            <Stop offset="1" stopColor={accent} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={50} cy={50} r={50} fill="url(#voiceLight)" />
      </Svg>
    </Animated.View>
  )
}

export function Voice({
  enter,
  token,
  active,
  draft,
  disabled,
  title,
  close,
  send,
  energy,
  saveDraft,
  handsFree,
  holdForReview,
  quiet,
}: Props) {
  const theme = useTheme()
  const { s, dim } = theme
  const styles = useStyles()
  const green = React.useContext(Accent)
  const motion = useRef(false)
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        motion.current = !v
      })
      .catch(() => {})
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => {
      motion.current = !v
    })
    return () => {
      sub.remove()
      energy.setValue(0)
    }
  }, [energy])
  const record = useAudioRecorder(options)
  const player = useAudioPlayer(null, { updateInterval: 150 })
  const playback = useAudioPlayerStatus(player)
  const [stage, set] = useState<Stage>('starting')
  const [error, err] = useState(''),
    [settings, askSettings] = useState(false)
  const [ms, tick] = useState(0),
    [levels, meter] = useState<number[]>([]),
    [value, edit] = useState(draft)
  const state = useRef<Stage>('starting'),
    alive = useRef(false),
    clip = useRef('')
  const request = useRef<AbortController | null>(null),
    foreground = useRef(true)
  const review = useRef(holdForReview)
  review.current = holdForReview
  const hear = useRef(listener())
  const elapsed = useRef(0),
    since = useRef(0),
    taking = useRef(false)
  const change = (next: Stage) => {
    state.current = next
    if (alive.current) {
      if (next !== 'recording') energy.setValue(0)
      set(next)
      title(caption[next])
    }
  }
  const drop = () => {
    request.current?.abort()
    try {
      player.pause()
      player.replace(null)
    } catch {}
    if (clip.current) discard(clip.current)
    clip.current = ''
  }
  function issue(message: string) {
    if (!alive.current) return
    err(message)
    change('error')
  }
  async function abandon() {
    if (!alive.current) return
    alive.current = false
    drop()
    const uri = await release().catch(() => '')
    if (uri) discard(uri)
    close()
  }
  // Android closes the whole app when it pauses a recorder that is just being stopped. A system
  // window over the app does exactly that, so it opens only after the recorder is gone.
  const opening = useRef<Promise<void>>(undefined),
    closing = useRef<Promise<string>>(undefined),
    blocked = useRef(false)
  useEffect(() => {
    if (!quiet) return
    quiet.current = async () => {
      blocked.current = true
      await opening.current
      await finish(false)
      await closing.current?.catch(() => {})
      return () => {
        blocked.current = false
      }
    }
    return () => {
      quiet.current = null
    }
  }, [])
  async function release() {
    if (!taking.current) return ''
    taking.current = false
    closing.current = (async () => {
      try {
        await record.stop()
        return record.uri || ''
      } finally {
        await resetAudio()
      }
    })()
    return closing.current
  }
  const start = () => (opening.current = begin())
  async function begin() {
    if (taking.current || blocked.current || !alive.current) return
    change('starting')
    Keyboard.dismiss()
    drop()
    askSettings(false)
    err('')
    tick(0)
    meter([])
    elapsed.current = 0
    hear.current = listener()
    try {
      const permission = await requestRecordingPermissionsAsync()
      if (!alive.current) return
      if (!permission.granted) {
        askSettings(!permission.canAskAgain && Platform.OS !== 'web')
        issue(
          Platform.OS === 'web'
            ? tr('دسترسی میکروفون را در مرورگر فعال کن.')
            : tr('دسترسی میکروفون را فعال کن.'),
        )
        return
      }
      if (!foreground.current || blocked.current) return issue(tr('برای ضبط دوباره لمس کن.'))
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true })
      if (
        !alive.current ||
        !foreground.current ||
        blocked.current ||
        (handsFree && AppState.currentState === 'background')
      ) {
        await resetAudio()
        return issue(tr('ضبط متوقف شد.'))
      }
      await record.prepareToRecordAsync()
      taking.current = true
      record.record()
      since.current = Date.now()
      if (!alive.current || !foreground.current || blocked.current) {
        const uri = await release()
        if (uri) discard(uri)
        return issue(tr('ضبط متوقف شد.'))
      }
      change('recording')
    } catch {
      const uri = await release().catch(() => '')
      if (uri) discard(uri)
      await resetAudio()
      issue(tr('ضبط شروع نشد. میکروفون را بررسی کن.'))
    }
  }
  async function convert() {
    if (!clip.current || state.current === 'converting' || !alive.current || !active) return
    change('converting')
    err('')
    const controller = new AbortController()
    request.current = controller
    try {
      const result = await transcribe(token, clip.current, controller.signal)
      if (!alive.current || controller.signal.aborted) return
      const text = result.text?.trim()
      if (!text) throw new NetworkError(tr('صدایی نشنیدم. دوباره ضبط کن.'))
      const full = [draft.trimEnd(), text].filter(Boolean).join(' ')
      if (handsFree && !review.current && foreground.current && !disabled && full.length <= 3500) {
        drop()
        send(full)
        return
      }
      edit(full)
      change('ready')
    } catch (e) {
      if (!alive.current || controller.signal.aborted) return
      change('review')
      err(e instanceof NetworkError ? e.message : tr('ارتباط قطع شد. صدا هنوز اینجاست.'))
    }
  }
  const duration = () =>
    Math.min(
      LIMIT,
      elapsed.current +
        (state.current === 'recording' ? Math.max(0, Date.now() - since.current) : 0),
    )
  async function finish(auto = true) {
    if (!taking.current) return
    const length = duration()
    change('stopping')
    tick(length)
    try {
      const uri = await release()
      if (!uri) throw Error()
      if (!alive.current || length < 450) {
        discard(uri)
        return issue(tr('صدا خیلی کوتاه بود.'))
      }
      clip.current = uri
      try {
        player.replace(uri)
      } catch {}
      if (!active || !auto || !foreground.current) {
        change('review')
        err(!active ? tr('تبدیل صدا برای این حساب فعال نیست.') : tr('برای تبدیل صدا، ادامه بده.'))
      } else await convert()
    } catch {
      issue(tr('صدا ذخیره نشد. دوباره ضبط کن.'))
    }
  }
  function pause() {
    try {
      if (state.current === 'recording') {
        elapsed.current = duration()
        tick(elapsed.current)
        record.pause()
        change('paused')
      } else if (state.current === 'paused') {
        record.record()
        since.current = Date.now()
        change('recording')
      }
    } catch {
      void finish(false)
    }
  }
  useEffect(() => {
    alive.current = true
    void start()
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      abandon()
      return true
    })
    const app = AppState.addEventListener('change', (next) => {
      foreground.current = next !== 'background'
      if (!foreground.current) {
        try {
          player.pause()
        } catch {}
        if (state.current === 'recording' || state.current === 'paused') void finish(false)
      }
    })
    return () => {
      alive.current = false
      back.remove()
      app.remove()
      drop()
      void release()
        .then((uri) => {
          if (uri) discard(uri)
        })
        .catch(() => {})
    }
  }, [])
  useEffect(() => {
    if (stage !== 'recording') return
    let interrupted = 0
    const watch = setInterval(() => {
      if (state.current !== 'recording') return
      const length = duration()
      tick(length)
      let db: number | undefined
      try {
        const status = record.getStatus()
        interrupted = status.isRecording ? 0 : interrupted || Date.now()
        if (interrupted && Date.now() - interrupted > 900) {
          void finish(false)
          return
        }
        db = status.metering
      } catch {
        // A missed meter reading alone must not stop a working recorder.
      }
      const next = handsFree ? hear.current(db, length) : length >= LIMIT ? 'finished' : 'go on'
      if (next !== 'go on') {
        void finish(next === 'finished')
        return
      }
      const strength = Math.max(0, Math.min(1, ((db ?? -65) + 58) / 48))
      if (motion.current)
        Animated.timing(energy, {
          toValue: strength ** 1.6,
          duration: 120,
          useNativeDriver: Platform.OS !== 'web',
        }).start()
      meter((prev) => [...prev, strength ** 1.6])
    }, 85)
    return () => clearInterval(watch)
  }, [stage])
  useEffect(() => {
    if (holdForReview && (state.current === 'recording' || state.current === 'paused'))
      void finish(false)
  }, [holdForReview])
  async function play() {
    try {
      if (playback.playing) {
        player.pause()
        return
      }
      if (playback.didJustFinish || playback.currentTime >= ms / 1000 - 0.05) await player.seekTo(0)
      if (alive.current && foreground.current) player.play()
    } catch {
      if (alive.current) err(tr('پخش صدا ممکن نیست.'))
    }
  }

  const paused = stage === 'paused',
    capturing = stage === 'recording' || paused
  const waiting = stage === 'starting' || stage === 'stopping'
  const busy = stage === 'converting'
  const played = Math.min(ms, (playback.currentTime || 0) * 1000)
  const over = value.length > 3500
  const retry = (fn: () => void) => (
    <Btn round primary icon="mic" label={tr('ضبط دوباره')} go={fn} style={styles.action} />
  )
  const trash = (
    <Btn round icon="trash" label={tr('حذف صدا')} color={dim} style={styles.bare} go={abandon} />
  )
  return (
    <View style={[styles.base, handsFree ? styles.panel : shadow]}>
      <Glass radius={handsFree ? 28 : 30} />
      {capturing ? (
        <View style={[s.row, styles.strip]}>
          {trash}
          <View style={styles.clock}>
            <View style={[styles.dot, paused && { backgroundColor: '#c08a36' }]} />
            <T bold style={[styles.time, { color: green }, ms >= 40000 && { color: theme.amber }]}>
              {time(ms)}
            </T>
          </View>
          <Wave live progress={0} data={levels} />
          <Btn
            round
            icon={paused ? 'play' : 'pause'}
            label={paused ? tr('ادامه ضبط') : tr('مکث ضبط')}
            style={styles.bare}
            go={pause}
          />
          <Btn
            round
            primary
            icon="stop"
            color="#FFFFFF"
            label={tr('توقف و تبدیل به متن')}
            style={[styles.action, { backgroundColor: '#CE3646' }]}
            go={() => void finish()}
          />
        </View>
      ) : waiting || stage === 'error' ? (
        <View style={[s.row, styles.strip]}>
          <Btn round icon="close" label={tr('لغو ضبط')} style={styles.bare} go={abandon} />
          <T accessibilityLiveRegion="polite" style={styles.notice}>
            {error || (stage === 'starting' ? tr('آماده‌سازی میکروفون…') : tr('در حال ذخیره…'))}
          </T>
          {waiting ? (
            <View style={styles.action}>
              <ActivityIndicator color={green} />
            </View>
          ) : settings ? (
            <Btn
              label={tr('تنظیمات')}
              go={() => {
                askSettings(false)
                void Linking.openSettings().catch(() => {})
              }}
            />
          ) : (
            retry(start)
          )}
        </View>
      ) : (
        <>
          <View style={[s.row, styles.strip, styles.listen, { backgroundColor: green + '12' }]}>
            {trash}
            <T bold style={[styles.time, { color: green }]}>
              {time(playback.playing || (played > 0 && played < ms) ? played : ms)}
            </T>
            <Wave
              live={false}
              progress={ms ? played / ms : 0}
              data={levels}
              seek={
                playback.isLoaded && ms
                  ? (fraction) => {
                      void player.seekTo(fraction * (playback.duration || ms / 1000)).catch(() => {
                        if (alive.current) err(tr('پخش صدا ممکن نیست.'))
                      })
                    }
                  : undefined
              }
            />
            <Btn
              round
              icon={playback.playing ? 'pause' : 'play'}
              label={playback.playing ? tr('مکث پخش') : tr('پخش صدا')}
              disabled={!playback.isLoaded}
              go={play}
              primary
              style={styles.action}
            />
          </View>
          {busy ? (
            <View style={[s.row, styles.wait]}>
              <ActivityIndicator size="small" color={green} />
              <T accessibilityLiveRegion="polite" style={styles.notice}>
                {tr('تبدیل به متن…')}
              </T>
            </View>
          ) : stage === 'review' ? (
            <View style={[s.row, styles.strip]}>
              <T accessibilityLiveRegion="polite" style={[styles.notice, { marginRight: 10 }]}>
                {error}
              </T>
              <Btn round icon="mic" label={tr('ضبط دوباره')} style={styles.bare} go={start} />
              {active && (
                <Btn
                  round
                  primary
                  icon="retry"
                  label={tr('تلاش دوباره')}
                  style={styles.action}
                  go={convert}
                />
              )}
            </View>
          ) : (
            <>
              <View style={[s.row, styles.strip, { alignItems: 'flex-end' }]}>
                <MessageField
                  value={value}
                  change={edit}
                  enter={enter}
                  disabled={disabled || over}
                  send={() => {
                    drop()
                    send(value, true)
                  }}
                />
                <Btn
                  round
                  icon="mic"
                  label={tr('ادامه با صدا')}
                  style={styles.bare}
                  disabled={over}
                  go={() => {
                    saveDraft(value)
                    void start()
                  }}
                />
                <Btn
                  round
                  primary
                  label={tr('ارسال')}
                  icon="send"
                  disabled={disabled || !value.trim() || over}
                  style={styles.action}
                  go={() => {
                    drop()
                    send(value, true)
                  }}
                />
              </View>
              {(over || !!error) && (
                <T style={styles.warning}>{over ? tr('متن را به ۳۵۰۰ حرف کوتاه کن.') : error}</T>
              )}
            </>
          )}
        </>
      )}
    </View>
  )
}

const useStyles = themed((theme) =>
  StyleSheet.create({
    base: {
      width: '100%',
      maxWidth: 750,
      backgroundColor: theme.surface,
      borderColor: theme.edge,
      borderWidth: 1,
      padding: 7,
      borderRadius: 31,
      gap: 6,
    },
    panel: { backgroundColor: theme.inset, borderColor: theme.fine, padding: 5, borderRadius: 29 },
    strip: { minHeight: 46, gap: 4 },
    action: {
      height: 46,
      width: 46,
      minHeight: 46,
      borderRadius: 23,
      justifyContent: 'center',
      alignItems: 'center',
    },
    bare: { borderWidth: 0, backgroundColor: 'transparent', width: 44, borderRadius: 22 },
    clock: { flexDirection: 'row', alignItems: 'center', gap: 5, marginHorizontal: 3 },
    time: {
      writingDirection: 'ltr',
      fontVariant: ['tabular-nums'],
      fontSize: 14,
      textAlign: 'center',
      minWidth: 39,
    },
    dot: { width: 7, height: 7, borderRadius: 5, backgroundColor: '#d65c46' },
    wave: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      height: 44,
      direction: 'ltr',
      justifyContent: 'space-around',
      overflow: 'hidden',
      marginHorizontal: 4,
    },
    listen: { backgroundColor: '#edf6f1', borderRadius: 27, paddingHorizontal: 3 },
    wait: { minHeight: 49, paddingHorizontal: 10 },
    notice: { color: theme.dim, fontSize: 13, flex: 1 },
    warning: { color: theme.red, fontSize: 13, paddingHorizontal: 12, paddingBottom: 5 },
  }),
)
