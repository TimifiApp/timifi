import React, { useEffect, useRef, useState } from 'react'
import { AppState, Platform, Linking, Pressable, View, AccessibilityInfo } from 'react-native'
import { Icon, T } from './kit'
import { phone } from './phone'
import { isFa } from './locale'
import { rtl } from './chatRules'
import { spoken } from './releaseRules'
import { useTheme } from './theme'

export function AnswerVoice({ body, auto }: { body: string; auto: boolean }) {
  const { s, muted, dim, ink } = useTheme()
  const text = spoken(body)
  const [playing, set] = useState(false)
  const [missing, warn] = useState(false)
  const ticket = useRef(0)
  function stop() {
    ticket.current++
    phone.stopAnswer()
    set(false)
  }
  async function play() {
    const id = ++ticket.current
    if (!text || AppState.currentState !== 'active') return
    set(true)
    warn(false)
    const result = await phone.readAnswer(text, rtl(text) ? 'fa' : 'en').catch(() => 'error')
    if (id !== ticket.current) return
    set(false)
    warn(result === 'missing' || result === 'error')
  }
  useEffect(() => {
    if (auto && phone.readAloud) {
      const id = ticket.current
      void AccessibilityInfo.isScreenReaderEnabled()
        .then((on) => {
          if (!on && id === ticket.current) void play()
        })
        .catch(() => {})
    }
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') stop()
    })
    const blur = Platform.OS === 'android' ? AppState.addEventListener('blur', stop) : undefined
    return () => {
      ticket.current++
      phone.stopAnswer()
      sub.remove()
      blur?.remove()
    }
  }, [body])
  if (!text) return null
  const label = playing ? (isFa ? 'توقف صدا' : 'Stop reading') : isFa ? 'خواندن پاسخ' : 'Read aloud'
  return (
    <View style={[s.row, { gap: 8 }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={5}
        onPress={() => (playing ? stop() : void play())}
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          backgroundColor: muted,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={playing ? 'stop' : 'speaker'} size={17} color={ink} />
      </Pressable>
      {missing && (
        <Pressable
          style={{ flex: 1 }}
          accessibilityRole="button"
          onPress={() =>
            void Linking.sendIntent('com.android.settings.TTS_SETTINGS')
              .catch(() => Linking.sendIntent('android.settings.ACCESSIBILITY_SETTINGS'))
              .catch(() => {})
          }
        >
          <T style={{ color: dim, fontSize: 12 }}>
            {isFa
              ? 'صدای آفلاین در دسترس نیست · تنظیمات صدا'
              : 'No offline voice · Speech settings'}
          </T>
        </Pressable>
      )}
    </View>
  )
}
