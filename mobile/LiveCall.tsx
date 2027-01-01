import React, { useContext, useEffect, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { Accent, Brand } from './identity'
import { Icon, T } from './kit'
import { ControlSurface } from './ControlSurface'
import { isFa } from './locale.ts'
import { api, url, type Job, type User } from './net'
import { Review } from './Review'
import { reviewBlock } from './permissionRules'
import { PhoneTask } from './PhoneTask'
import { WorkingMark } from './WorkingMark'
import { phone } from './phone'
import { useTheme } from './theme'
import { microphone, sound } from './liveSound'

type Phase = 'connecting' | 'ready' | 'hearing' | 'thinking' | 'working' | 'reply' | 'error' | 'mic'
const messages: Record<Phase, string> = isFa
  ? {
      connecting: 'دارم وصل می‌شم…',
      ready: 'گوش می‌دم',
      hearing: 'صدات رو می‌شنوم',
      thinking: 'یه لحظه…',
      working: 'دارم بررسی می‌کنم…',
      reply: 'در حال پاسخ',
      error: 'ارتباط زنده برقرار نشد',
      mic: 'میکروفون در دسترس نیست',
    }
  : {
      connecting: 'Connecting…',
      ready: 'Listening',
      hearing: 'I hear you',
      thinking: 'One moment…',
      working: 'Working on it…',
      reply: 'Speaking',
      error: 'Live connection unavailable',
      mic: 'Microphone unavailable',
    }
function Pulse({ active, connecting }: { active: boolean; connecting: boolean }) {
  const hop = useRef(new Animated.Value(0)).current
  const scale = useRef(new Animated.Value(0)).current
  const [still, reduce] = useState(true)
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(reduce)
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', reduce)
    return () => listener.remove()
  }, [])
  useEffect(() => {
    if (!active || still) {
      scale.setValue(0)
      return
    }
    const loop = Animated.loop(
      Animated.sequence(
        [1, 0].map((toValue) =>
          Animated.timing(scale, {
            toValue,
            duration: 780,
            useNativeDriver: Platform.OS !== 'web',
            isInteraction: false,
          }),
        ),
      ),
    )
    loop.start()
    return () => loop.stop()
  }, [active, still, scale])
  useEffect(() => {
    hop.setValue(0)
    if (!connecting || still) return
    const jump = Animated.loop(
      Animated.timing(hop, {
        toValue: 1,
        duration: 1560,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== 'web',
        isInteraction: false,
      }),
    )
    jump.start()
    return () => jump.stop()
  }, [connecting, still, hop])
  const theme = useTheme(),
    accent = useContext(Accent)
  if (connecting) {
    const inputRange = [0, 0.09, 0.19, 0.27, 0.35, 0.45, 0.51, 0.58, 0.65, 0.73, 0.81, 1]
    const frame = (outputRange: number[]) => hop.interpolate({ inputRange, outputRange })
    const lift = frame([0, 3, -10, -14, -10, 3, 0, -6, -8, 2, 0, 0])
    const squash = frame([1, 0.85, 1.08, 1, 1.06, 0.82, 1, 1.03, 1, 0.91, 1, 1])
    return (
      <View
        testID="live-connecting"
        style={{ width: 66, height: 66, alignItems: 'center', justifyContent: 'center' }}
      >
        <Animated.View
          style={{
            position: 'absolute',
            bottom: 3,
            height: 5,
            width: 30,
            borderRadius: 20,
            backgroundColor: accent,
            opacity: lift.interpolate({ inputRange: [-14, 3], outputRange: [0.09, 0.32] }),
            transform: [
              { scaleX: lift.interpolate({ inputRange: [-14, 3], outputRange: [0.55, 1.1] }) },
            ],
          }}
        />
        <Animated.View
          style={{
            transform: [
              { translateY: lift },
              {
                rotate: hop.interpolate({
                  inputRange: [0, 0.09, 0.27, 0.45, 0.65, 0.81, 1],
                  outputRange: ['0deg', '-4deg', '10deg', '0deg', '-8deg', '0deg', '0deg'],
                }),
              },
              { scaleY: squash },
              {
                scaleX: squash.interpolate({
                  inputRange: [0.82, 1, 1.08],
                  outputRange: [1.12, 1, 0.95],
                }),
              },
            ],
          }}
        >
          <Brand size={44} paused />
        </Animated.View>
      </View>
    )
  }
  return (
    <View style={{ width: 66, height: 66, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={{
          position: 'absolute',
          width: 56,
          height: 56,
          borderRadius: 28,
          backgroundColor: accent + '25',
          transform: [{ scale: scale.interpolate({ inputRange: [0, 1], outputRange: [1, 1.24] }) }],
        }}
      />
      <LinearGradient
        colors={[accent + '44', theme.surface]}
        style={{
          borderRadius: 25,
          width: 50,
          height: 50,
          borderColor: accent + '44',
          borderWidth: 1,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Brand size={29} />
      </LinearGradient>
    </View>
  )
}
export function LiveCall({
  token,
  room,
  jobs,
  decisionError,
  decide,
  busy,
  user,
  update,
  refresh,
  close,
  toChat,
  compact = false,
}: {
  token: string
  room: string
  jobs: Job[]
  decisionError?: string
  decide: (j: Job, approve: boolean) => Promise<void>
  busy: boolean
  user: User
  update: (job: Job) => void
  refresh?: () => void
  close: () => void
  toChat?: () => void
  compact?: boolean
}) {
  const theme = useTheme(),
    accent = useContext(Accent)
  const { height } = useWindowDimensions()
  const [id, selectJob] = useState('')
  const [submitting, submit] = useState(false)
  const review = jobs.find((j) => j.room === room && j.id === id && j.status === 'review')
  const [attempt, retry] = useState(0)
  const [phase, status] = useState<Phase>('connecting')
  const [caption, subtitle] = useState('')
  const [muted, setMute] = useState(false)
  const control = useRef<(value: boolean) => void>(() => {})
  const leave = useRef(close)
  leave.current = close
  const callbacks = useRef({ update, refresh, toChat })
  callbacks.current = { update, refresh, toChat }
  useEffect(() => {
    let done = false,
      quiet = false,
      ready = false
    let jobRequest = 0
    let socket: WebSocket | undefined, audio: Awaited<ReturnType<typeof sound>> | undefined
    // Hold a short opening phrase locally while the authenticated socket connects.
    const pending: string[] = []
    const timeout = setTimeout(() => fail('error'), 18000)
    const listener = AppState.addEventListener('change', (s) => {
      if (s === 'background') {
        stop()
        leave.current()
      }
    })
    function stop() {
      if (done) return
      done = true
      clearTimeout(timeout)
      listener.remove()
      pending.length = 0
      audio?.close()
      socket?.close()
      control.current = () => {}
    }
    function fail(problem: Phase) {
      if (done) return
      stop()
      status(problem)
    }
    status('connecting')
    setMute(false)
    subtitle('')
    async function start() {
      try {
        await microphone()
        if (done) return
        const device = await sound((data) => {
          if (done) return
          if (!data) return fail('mic')
          if (quiet) return
          if (!ready) {
            if (pending.length === 40) pending.shift()
            pending.push(data)
            return
          }
          if (socket?.readyState !== 1) return
          if (socket.bufferedAmount > 144000) return fail('error')
          socket.send(data)
        })
        if (done) {
          device.close()
          return
        }
        audio = device
      } catch {
        return fail('mic')
      }
      try {
        const { ticket } = await api<{ ticket: string }>('live', token, {
          language: isFa ? 'fa' : 'en',
          room,
          phone: phone.offer(user),
          inlineReview: true,
        })
        if (done) return
        const ws = new WebSocket(url.replace(/^http/, 'ws') + '/v1/live')
        socket = ws
        ws.onopen = () => {
          if (!done) ws.send(ticket)
        }
        control.current = (value) => {
          if (done || !ready) return
          quiet = value
          audio?.mute(value)
          setMute(value)
          if (value && ws.readyState === 1) ws.send('mute')
        }
        ws.onclose = ws.onerror = () => fail('error')
        ws.onmessage = (e) => {
          if (done) return
          try {
            const m = JSON.parse(e.data)
            switch (m.type) {
              case 'working':
                subtitle('')
                status('working')
                break
              case 'saved':
                callbacks.current.refresh?.()
                break
              case 'job':
              case 'review':
                if (typeof m.data !== 'string' || !/^[0-9a-f-]{36}$/.test(m.data)) break
                const request = ++jobRequest
                selectJob(m.data)
                void api<Job>('jobs/' + m.data, token)
                  .then((job) => {
                    if (done || request !== jobRequest || job.room !== room || job.id !== m.data)
                      return
                    callbacks.current.update(job)
                  })
                  .catch(() => {
                    if (done || request !== jobRequest) return
                    callbacks.current.refresh?.()
                    if (m.type === 'review') {
                      stop()
                      ;(callbacks.current.toChat || leave.current)()
                    }
                  })
                break
              case 'ready':
                ready = true
                for (const chunk of pending.splice(0)) ws.send(chunk)
                clearTimeout(timeout)
                status('ready')
                break
              case 'speech':
                audio?.cut()
                subtitle('')
                status('hearing')
                break
              case 'wait':
                status('thinking')
                break
              case 'audio':
                status('reply')
                audio?.play(m.data)
                break
              case 'caption':
                subtitle((text) => (text + m.data).slice(-380))
                break
              case 'end':
                status('ready')
                break
              case 'error':
                fail('error')
            }
          } catch {
            fail('error')
          }
        }
      } catch {
        fail('error')
      }
    }
    void start()
    return stop
  }, [attempt, token, room])
  const failed = phase === 'error' || phase === 'mic'
  const label = failed
    ? isFa
      ? 'تلاش دوباره'
      : 'Retry'
    : muted
      ? isFa
        ? 'روشن کردن میکروفون'
        : 'Unmute'
      : isFa
        ? 'قطع میکروفون'
        : 'Mute'
  const content = (
    <View
      style={{
        alignSelf: 'center',
        width: '100%',
        maxWidth: 420,
        backgroundColor: compact ? 'transparent' : theme.surface,
        borderColor: theme.edge,
        borderWidth: compact ? 0 : 1,
        borderRadius: 30,
        padding: compact ? 6 : 22,
        gap: 14,
        overflow: 'hidden',
      }}
    >
      <LinearGradient
        pointerEvents="none"
        colors={[accent + (compact ? '00' : '16'), accent + '00']}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 160 }}
      />
      <View style={{ alignItems: 'center', gap: 7 }}>
        {review ? (
          <ScrollView
            testID="live-approval"
            style={{ width: '100%', maxHeight: height * 0.46 }}
            contentContainerStyle={{ gap: 8 }}
            keyboardShouldPersistTaps="handled"
          >
            {!!decisionError && <T style={{ color: theme.red }}>{decisionError}</T>}
            <PhoneTask job={review} token={token} update={update} />
            {reviewBlock(review) && (
              <Review
                job={review}
                disabled={busy || submitting}
                decide={(job, approve) => {
                  submit(true)
                  void decide(job, approve).finally(() => submit(false))
                }}
              />
            )}
          </ScrollView>
        ) : (
          <>
            {phase === 'working' || phase === 'thinking' ? (
              <WorkingMark size={44} />
            ) : (
              <Pulse
                connecting={phase === 'connecting'}
                active={!muted && !failed && phase !== 'connecting'}
              />
            )}
            <T bold accessibilityLiveRegion="polite" style={{ fontSize: 18, textAlign: 'center' }}>
              {muted && !failed && phase !== 'reply' && phase !== 'working'
                ? isFa
                  ? 'میکروفون خاموشه'
                  : 'Microphone muted'
                : messages[phase]}
            </T>
            {(caption || failed) && (
              <T
                numberOfLines={compact ? 3 : 6}
                ellipsizeMode="head"
                style={{ fontSize: 14, lineHeight: 23, color: theme.dim, textAlign: 'center' }}
              >
                {failed
                  ? isFa
                    ? 'می‌تونی به پیام صوتی معمولی برگردی.'
                    : 'You can still send a voice message.'
                  : caption}
              </T>
            )}
          </>
        )}
      </View>
      <View style={[theme.s.row, { justifyContent: 'center', gap: 16 }]}>
        {toChat && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isFa ? 'ادامه با متن' : 'Continue in chat'}
            onPress={toChat}
            style={({ pressed }) => ({
              width: 50,
              height: 50,
              borderRadius: 25,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.65 : 1,
            })}
          >
            <ControlSurface radius={25} />
            <View pointerEvents="none" style={{ zIndex: 1 }}>
              <Icon name="chat" color={theme.ink} />
            </View>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          disabled={!!review || phase === 'working' || phase === 'connecting'}
          onPress={() => {
            if (failed) {
              retry((n) => n + 1)
            } else control.current(!muted)
          }}
          style={({ pressed }) => [
            theme.s.row,
            {
              minWidth: 50,
              height: 50,
              borderRadius: 25,
              paddingHorizontal: failed ? 20 : 0,
              justifyContent: 'center',
              backgroundColor: failed || muted ? accent : 'transparent',
              opacity: pressed || phase === 'connecting' ? 0.6 : 1,
            },
          ]}
        >
          {!failed && !muted && <ControlSurface radius={25} />}
          <View pointerEvents="none" style={{ zIndex: 1 }}>
            <Icon
              name={failed ? 'waveLive' : muted ? 'micOff' : 'mic'}
              color={failed || muted ? theme.onAccent : theme.ink}
            />
          </View>
          {failed && (
            <T bold style={{ color: theme.onAccent }}>
              {label}
            </T>
          )}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isFa ? 'بستن گفت‌وگوی زنده' : 'End live conversation'}
          onPress={close}
          style={({ pressed }) => ({
            width: 50,
            height: 50,
            borderRadius: 25,
            backgroundColor: failed ? theme.muted : '#E34552',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Icon name={failed ? 'close' : 'hangUp'} color={failed ? theme.ink : '#FFFFFF'} />
        </Pressable>
      </View>
    </View>
  )
  return compact ? (
    content
  ) : (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <View style={[theme.veil, { flex: 1, padding: 16, justifyContent: 'center' }]}>
        {content}
      </View>
    </Modal>
  )
}
