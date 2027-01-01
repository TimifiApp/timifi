import React, { useContext, useEffect, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Modal,
  Platform,
  Pressable,
  View,
} from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { Accent, Brand } from './identity'
import { Icon, T } from './kit'
import { isFa } from './locale.ts'
import { api, url } from './net'
import { useTheme } from './theme'
import { microphone, sound } from './liveSound'

type Phase = 'connecting' | 'ready' | 'hearing' | 'thinking' | 'reply' | 'error' | 'mic'
const messages: Record<Phase, string> = isFa
  ? {
      connecting: 'دارم وصل می‌شم…',
      ready: 'گوش می‌دم',
      hearing: 'صدات رو می‌شنوم',
      thinking: 'یه لحظه…',
      reply: 'در حال پاسخ',
      error: 'ارتباط زنده برقرار نشد',
      mic: 'میکروفون در دسترس نیست',
    }
  : {
      connecting: 'Connecting…',
      ready: 'Listening',
      hearing: 'I hear you',
      thinking: 'One moment…',
      reply: 'Speaking',
      error: 'Live connection unavailable',
      mic: 'Microphone unavailable',
    }
function Pulse({ active }: { active: boolean }) {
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
  const theme = useTheme(),
    accent = useContext(Accent)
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
  close,
  compact = false,
}: {
  token: string
  close: () => void
  compact?: boolean
}) {
  const theme = useTheme(),
    accent = useContext(Accent)
  const [attempt, retry] = useState(0)
  const [phase, status] = useState<Phase>('connecting')
  const [caption, subtitle] = useState('')
  const [muted, setMute] = useState(false)
  const control = useRef<(value: boolean) => void>(() => {})
  const leave = useRef(close)
  leave.current = close
  useEffect(() => {
    let done = false,
      quiet = false,
      ready = false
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
  }, [attempt, token])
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
        <Pulse active={!muted && !failed && phase !== 'connecting'} />
        <T bold accessibilityLiveRegion="polite" style={{ fontSize: 18, textAlign: 'center' }}>
          {muted && !failed && phase !== 'reply'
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
      </View>
      <View style={[theme.s.row, { justifyContent: 'center', gap: 16 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          disabled={phase === 'connecting'}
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
              backgroundColor: failed || muted ? accent : theme.muted,
              opacity: pressed || phase === 'connecting' ? 0.6 : 1,
            },
          ]}
        >
          <Icon
            name={failed ? 'waveLive' : muted ? 'micOff' : 'mic'}
            color={failed || muted ? theme.onAccent : theme.ink}
          />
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
