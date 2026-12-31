import React, { useEffect, useRef, useState } from 'react'
import { Linking, Platform, Pressable, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import * as Crypto from 'expo-crypto'
import { api, storage } from './net'
import { phone } from './phone'
import { isFa } from './locale'
import { T } from './kit'
import { useTheme } from './theme'

export type GoogleProof =
  | { challenge: string; credential: string; platform?: 'android' }
  | { handoff: string; verifier: string }
export type GoogleProps = { token?: string; complete: (proof: GoogleProof) => Promise<void> }
export function GoogleReturn(_props: { returnKey: string }) {
  return null
}
const pending = '.google-app'
const digest = (value: string) =>
  Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value)
export function GoogleButton({ token, complete }: GoogleProps) {
  const { s, edge, ink, dark } = useTheme()
  const [error, fail] = useState(false)
  const [busy, wait] = useState(false)
  const callback = useRef(complete)
  callback.current = complete
  useEffect(() => {
    if (token || Platform.OS === 'android') return
    let active = true,
      redeeming = false
    async function receive(url: string | null | undefined) {
      const match = url?.match(/^timifi:\/\/google\/finish#([a-f0-9]{64})\.([a-f0-9]{60})$/)
      if (!match || redeeming) return
      redeeming = true
      try {
        const stored = await storage.get(pending)
        if (!stored) return
        const { verifier, until } = JSON.parse(stored)
        if (!active || Date.now() >= until || (await digest(verifier)) !== match[1]) return
        await storage.del(pending)
        if (active) await callback.current({ handoff: match[2], verifier })
      } catch {
        if (active) fail(true)
      } finally {
        redeeming = false
      }
    }
    void Linking.getInitialURL()
      .then(receive)
      .catch(() => {})
    const sub = Linking.addEventListener('url', ({ url }) => void receive(url))
    return () => {
      active = false
      sub.remove()
    }
  }, [token])
  if (token) return null
  async function begin() {
    wait(true)
    fail(false)
    try {
      if (Platform.OS === 'android') {
        const { clientId, challenge } = await api<{ clientId: string; challenge: string }>(
          'login/google/options',
          '',
          { platform: 'android' },
        )
        if (!clientId || !challenge) throw Error()
        const credential = await phone.googleSignIn(clientId, challenge)
        if (credential) await callback.current({ credential, challenge, platform: 'android' })
        return
      }
      const verifier = Array.from(await Crypto.getRandomBytesAsync(32), (v) =>
        v.toString(16).padStart(2, '0'),
      ).join('')
      await storage.set(pending, JSON.stringify({ verifier, until: Date.now() + 600000 }))
      await Linking.openURL('https://timifi.ir/personal/#app-google=' + (await digest(verifier)))
    } catch {
      fail(true)
    } finally {
      wait(false)
    }
  }
  return (
    <View style={{ alignItems: 'center', gap: 6, width: '100%' }}>
      <Pressable
        disabled={busy}
        accessibilityLabel="Sign in with Google"
        accessibilityState={{ busy, disabled: busy }}
        accessibilityRole="button"
        onPress={() => void begin()}
        style={({ pressed }) => [
          s.row,
          {
            direction: 'ltr',
            width: '100%',
            minHeight: 44,
            justifyContent: 'center',
            flexDirection: 'row',
            backgroundColor: dark ? '#131314' : '#fff',
            borderRadius: 22,
            borderColor: edge,
            borderWidth: 1,
            paddingHorizontal: 22,
            gap: 11,
            opacity: pressed ? 0.65 : 1,
          },
        ]}
      >
        <View style={{ backgroundColor: '#fff', padding: 4, borderRadius: 14 }}>
          <Svg width={18} height={18} viewBox="0 0 48 48">
            <Path
              fill="#4285F4"
              d="M46.5 24.55c0-1.64-.15-3.22-.42-4.75H24v9h12.63a10.8 10.8 0 0 1-4.68 7.08v5.85h7.58c4.44-4.09 6.97-10.11 6.97-17.18Z"
            />
            <Path
              fill="#34A853"
              d="M24 47c6.34 0 11.67-2.1 15.53-5.27l-7.58-5.85c-2.1 1.41-4.77 2.23-7.95 2.23-6.1 0-11.3-4.14-13.16-9.69H3v6.04A23 23 0 0 0 24 47Z"
            />
            <Path
              fill="#FBBC04"
              d="M10.84 28.42a14.2 14.2 0 0 1 0-8.84V13.54H3a23 23 0 0 0 0 20.92Z"
            />
            <Path
              fill="#EA4335"
              d="M24 9.89c3.45 0 6.53 1.19 8.97 3.52l6.72-6.72A22.68 22.68 0 0 0 24 1 23 23 0 0 0 3 13.54l7.84 6.04C12.7 14.03 17.9 9.89 24 9.89Z"
            />
          </Svg>
        </View>
        <T bold style={{ color: ink, fontSize: 15, writingDirection: 'ltr', textAlign: 'center' }}>
          Sign in with Google
        </T>
      </Pressable>
      {error && (
        <T style={s.sub}>
          {isFa
            ? 'ورود با گوگل در دسترس نیست. دوباره امتحان کن.'
            : 'Google sign-in unavailable. Please retry.'}
        </T>
      )}
    </View>
  )
}
