import React, { useState, useEffect, useRef, useContext } from 'react'
import { AppState, View, Pressable, useWindowDimensions, Keyboard } from 'react-native'
import { isFa } from './locale'
import { useTheme } from './theme'
import { Accent } from './identity'
import { Sheet, T, Icon, Btn } from './kit'
import { Choice } from './SettingsUI'
import { api, type Options } from './net'

type Id = NonNullable<Options['modelChoice']>
type Effort = NonNullable<Options['effort']>
type Pair = { modelChoice: Id; effort: Effort }
type Data = { choice: Pair | null; revision: number; base: Pair }
const names: Record<Id, string> = {
  'gpt-6.1-terra': 'Terra 6.1',
  'gpt-6.2-sol': 'Sol 6.2',
  'gpt-6.3-astra': 'Astra 6.3',
}
const levels = isFa
  ? { low: 'کم', medium: 'متوسط', high: 'زیاد' }
  : { low: 'Low', medium: 'Medium', high: 'High' }
const label = isFa ? 'مدل این گفتگو' : 'Chat model'
export function RoomModel({
  room,
  token,
  models,
  revision,
}: {
  room: string
  token: string
  models: Id[]
  revision: number
}) {
  const { s, dim, ui, muted, red } = useTheme()
  const color = useContext(Accent)
  const { width } = useWindowDimensions()
  const [data, show] = useState<Data>()
  const [draft, choose] = useState<Pair | null>()
  const [open, setOpen] = useState(false)
  const [busy, wait] = useState(false)
  const [error, fail] = useState(false)
  const seq = useRef(0)
  const url = 'rooms/' + room + '/model'
  async function load(edit = false) {
    const next = ++seq.current
    fail(false)
    if (edit) choose(undefined)
    try {
      const res = await api<Data>(url, token)
      if (next === seq.current) {
        show(res)
        if (edit) choose(res.choice)
      }
    } catch {
      if (next === seq.current) fail(true)
    }
  }
  useEffect(() => {
    void load(open)
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && !open) void load()
    })
    return () => {
      seq.current++
      sub.remove()
    }
  }, [room, token, revision, open])
  const active = data?.choice ?? data?.base
  const pair = draft ?? data?.base
  const close = () => {
    if (!busy) setOpen(false)
  }
  async function save() {
    if (busy || !data || draft === undefined) return
    wait(true)
    fail(false)
    try {
      const updated = await api<Data>(url, token, { revision: data.revision, choice: draft })
      show(updated)
      setOpen(false)
    } catch {
      fail(true)
    } finally {
      wait(false)
    }
  }
  const reset = isFa ? 'پیش‌فرض حساب' : 'Account default'
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => {
          Keyboard.dismiss()
          setOpen(true)
          choose(undefined)
        }}
        hitSlop={3}
        style={({ pressed }) => [
          s.row,
          {
            paddingHorizontal: 8,
            gap: 4,
            minHeight: 40,
            backgroundColor: pressed ? muted : 'transparent',
            borderRadius: 20,
          },
        ]}
      >
        <Icon name="sparkle" size={16} color={data?.choice ? color : dim} />
        {active && width >= 560 && (
          <T style={{ color: dim, fontSize: 12 }}>
            {names[active.modelChoice]} · {levels[active.effort]}
          </T>
        )}
        <Icon name="down" size={12} color={dim} />
      </Pressable>
      {open && (
        <Sheet centered={width >= 580} title={label} close={close}>
          {error ? (
            <Btn
              icon="retry"
              label={isFa ? 'تنظیمات را دوباره بخوان' : 'Reload settings'}
              color={red}
              go={() => void load(true)}
            />
          ) : !data || !pair || draft === undefined ? (
            <T style={s.sub}>…</T>
          ) : (
            <>
              <View style={{ gap: 3 }}>
                {[null, ...models].map((id) => {
                  const selected = id === null ? draft === null : draft?.modelChoice === id
                  const text = id ? names[id] : reset
                  return (
                    <Pressable
                      key={text}
                      accessibilityRole="radio"
                      accessibilityLabel={text}
                      aria-checked={selected}
                      disabled={busy}
                      onPress={() => choose(id ? { ...pair, modelChoice: id } : null)}
                      style={[
                        s.row,
                        {
                          minHeight: 46,
                          borderRadius: 15,
                          paddingHorizontal: 13,
                          backgroundColor: selected ? muted : 'transparent',
                        },
                      ]}
                    >
                      <T bold={selected} style={{ flex: 1 }}>
                        {text}
                      </T>
                      {id === null && (
                        <T style={ui.hint}>
                          {names[data.base.modelChoice]} · {levels[data.base.effort]}
                        </T>
                      )}
                      {selected && <Icon name="check" size={17} color={color} />}
                    </Pressable>
                  )
                })}
              </View>
              <T style={ui.title}>{isFa ? 'میزان تلاش' : 'Reasoning effort'}</T>
              <Choice
                label={isFa ? 'تلاش گفتگو' : 'Chat effort'}
                labels={levels}
                value={pair.effort}
                change={(effort) => choose({ ...pair, effort })}
                disabled={busy}
              />
              <View style={[s.row, { gap: 12 }]}>
                <T style={[s.sub, { flex: 1 }]}>
                  {isFa
                    ? 'از پیام بعدی اعمال می‌شود. پاسخ در حال اجرا تغییر نمی‌کند.'
                    : 'Applies to the next message. Work in progress keeps its settings.'}
                </T>
                <Btn
                  round
                  primary
                  icon="check"
                  disabled={busy}
                  label={isFa ? 'ذخیره مدل گفتگو' : 'Save chat model'}
                  go={() => void save()}
                />
              </View>
            </>
          )}
        </Sheet>
      )}
    </>
  )
}
