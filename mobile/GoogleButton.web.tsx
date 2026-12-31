import { useTheme } from './theme'
import { tr, uiLang } from './locale.ts'
import React, { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { T, Btn } from './kit'
import { api } from './net'
import type { GoogleProps } from './GoogleButton'
export type { GoogleProof } from './GoogleButton'

type Identity = {
  initialize: (options: {
    client_id: string
    nonce: string
    auto_select: false
    callback: (input: { credential: string }) => void
  }) => void
  renderButton: (element: HTMLElement, opts: Record<string, unknown>) => void
}
function identity() {
  return (window as Window & { google?: { accounts?: { id?: Identity } } }).google?.accounts?.id
}
let loading: Promise<void> | undefined
function load() {
  if (identity()) return Promise.resolve()
  if (!loading)
    loading = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      const stop = () => {
        clearTimeout(timer)
        script.remove()
        loading = undefined
        reject(Error('GIS'))
      }
      const timer = setTimeout(stop, 12000)
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.onerror = stop
      script.onload = () => {
        if (!identity()) return stop()
        clearTimeout(timer)
        resolve()
      }
      document.head.appendChild(script)
    })
  return loading
}
export function GoogleButton({ token = '', complete }: GoogleProps) {
  const theme = useTheme()
  const { s } = theme
  const ref = useRef<HTMLDivElement>(null),
    cb = useRef(complete)
  cb.current = complete
  const [mode, show] = useState<'hidden' | 'ready' | 'error'>('hidden')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let active = true,
      used = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const node = ref.current
    async function render() {
      const options = await api<{ clientId: string | null; challenge: string }>(
        (token ? 'access' : 'login') + '/google/options',
        token,
        {},
      )
      if (!active || !options.clientId || !node) return
      await load()
      if (!active) return
      const id = identity()!
      id.initialize({
        client_id: options.clientId,
        nonce: options.challenge,
        auto_select: false,
        callback: ({ credential }) => {
          if (!active || used || !credential) return
          used = true
          void cb.current({ challenge: options.challenge, credential }).finally(() => {
            if (active) retry((n) => n + 1)
          })
        },
      })
      show('ready')
      id.renderButton(node, {
        type: 'standard',
        text: 'continue_with',
        shape: 'pill',
        theme: theme.dark ? 'filled_black' : 'outline',
        size: 'large',
        locale: uiLang,
        width: Math.max(200, Math.min(320, node.clientWidth || window.innerWidth - 90)),
      })
      timer = setTimeout(() => {
        if (active && !used) retry((n) => n + 1)
      }, 540000)
    }
    void render().catch(() => {
      if (active) show('error')
    })
    return () => {
      active = false
      clearTimeout(timer)
      node?.replaceChildren()
    }
  }, [token, attempt, theme.dark])
  return (
    <View
      style={{
        width: '100%',
        alignItems: 'center',
        gap: 6,
        ...(mode === 'hidden' ? { height: 0, position: 'absolute', overflow: 'hidden' } : {}),
      }}
    >
      <div ref={ref} style={{ display: 'flex', justifyContent: 'center', width: '100%' }} />
      {mode === 'ready' && !token && (
        <T style={[s.sub, { textAlign: 'center' }]}>
          {tr('با اولین ورود گوگل، حساب شخصی‌ات ساخته می‌شود.')}
        </T>
      )}
      {mode === 'error' && (
        <Btn
          label={tr('تلاش دوباره برای ورود با گوگل')}
          icon="retry"
          go={() => {
            show('hidden')
            retry((n) => n + 1)
          }}
        />
      )}
    </View>
  )
}
