import { useTheme } from './theme'
import { isFa, tr } from './locale.ts'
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
      script.src = 'https://accounts.google.com/gsi/client?hl=en'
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
        text: token ? 'continue_with' : 'signin_with',
        shape: 'pill',
        theme: theme.dark ? 'filled_black' : 'outline',
        size: 'large',
        locale: 'en',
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
      {/* Match the GIS iframe's light color scheme even on the dark page. */}
      <div
        ref={ref}
        lang="en"
        dir="ltr"
        translate="no"
        style={{
          colorScheme: 'only light',
          display: 'flex',
          justifyContent: 'center',
          width: '100%',
          minHeight: 40,
        }}
      />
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

export function GoogleReturn({ returnKey }: { returnKey: string }) {
  const { paper, ink } = useTheme()
  const [back, set] = useState('')
  const [error, fail] = useState(false)
  return (
    <main
      style={{
        minHeight: '100dvh',
        background: paper,
        color: ink,
        display: 'grid',
        placeItems: 'center',
        padding: 20,
      }}
    >
      <section style={{ width: '100%', maxWidth: 360, textAlign: 'center' }}>
        <h1>Timifi</h1>
        {back ? (
          <a
            style={{
              display: 'inline-block',
              background: '#6147d6',
              color: 'white',
              padding: '12px 24px',
              borderRadius: 32,
              textDecoration: 'none',
            }}
            href={back}
          >
            {isFa ? 'بازگشت به اپ تیمیفی' : 'Return to Timifi'}
          </a>
        ) : (
          <>
            <p>
              {isFa
                ? 'برای ورود به اپ روی همین گوشی، حسابت را انتخاب کن.'
                : 'Choose an account for Timifi on this phone.'}
            </p>
            <GoogleButton
              complete={async (proof) => {
                fail(false)
                try {
                  const { handoff } = await api<{ handoff: string }>('login/google', '', {
                    ...proof,
                    returnKey,
                  })
                  if (!/^[a-f0-9]{60}$/.test(handoff)) throw Error()
                  set('timifi://google/finish#' + returnKey + '.' + handoff)
                } catch {
                  fail(true)
                }
              }}
            />
            {error && (
              <p role="alert">
                {isFa ? 'ورود کامل نشد. دوباره امتحان کن.' : 'Sign-in failed. Try again.'}
              </p>
            )}
          </>
        )}
      </section>
    </main>
  )
}
