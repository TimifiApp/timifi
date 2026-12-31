import React, { useEffect, useRef, useState } from 'react'
import { Linking, Platform, Pressable, View } from 'react-native'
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
  const { s, edge, ink } = useTheme()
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
    <View style={{ alignItems: 'center', gap: 6 }}>
      <Pressable
        disabled={busy}
        accessibilityRole="button"
        onPress={() => void begin()}
        style={({ pressed }) => [
          s.row,
          {
            direction: 'ltr',
            minHeight: 46,
            borderRadius: 23,
            borderColor: edge,
            borderWidth: 1,
            paddingHorizontal: 22,
            gap: 11,
            opacity: pressed ? 0.65 : 1,
          },
        ]}
      >
        <T bold style={{ color: ink, fontSize: 15 }}>
          {isFa ? 'ورود با Google' : 'Sign in with Google'}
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
