import React, { useState } from 'react'
import { View, TextInput, Keyboard } from 'react-native'
import { T, Btn } from './kit'
import { isFa, uiAlign, uiRow } from './locale.ts'
import { useTheme } from './theme'
import { cleanName, splitName, validName, greeting } from './welcomeText'
import type { Options } from './net'

let next = Math.floor(Math.random() * 8)
export function Welcome({ given }: { given?: string }) {
  const [index] = useState(() => next++ % 8)
  return <>{greeting(index, isFa, given)}</>
}

type Props = {
  initial: Options['userProfile']
  save: (patch: Partial<Options>) => Promise<boolean>
  saving: boolean
  error: string
  done?: () => void
}
export function NameForm({ initial, save, saving, error, done }: Props) {
  const { ink, dim, edge, muted, red } = useTheme()
  const [full, setFull] = useState('')
  const [parts, edit] = useState(initial || null)
  const { given, family } = parts
    ? { given: cleanName(parts.given), family: cleanName(parts.family) }
    : splitName(full)
  const invalid = (!validName(given) && (!!given || !!family)) || (!!family && !validName(family))
  const same = initial && given === initial.given && family === initial.family
  async function submit(skip = false) {
    if (saving || (!skip && invalid)) return
    Keyboard.dismiss()
    if (await save({ userProfile: skip ? { given: '', family: '' } : { given, family } })) done?.()
  }
  function field(
    title: string,
    value: string,
    onChangeText: (s: string) => void,
    autocomplete: 'given-name' | 'family-name' | 'name',
  ) {
    return (
      <TextInput
        accessibilityLabel={title}
        placeholder={title}
        placeholderTextColor={dim}
        autoComplete={autocomplete}
        autoCorrect={false}
        editable={!saving}
        value={value}
        onChangeText={onChangeText}
        maxLength={autocomplete === 'name' ? 97 : 48}
        style={{
          flex: 1,
          minWidth: 0,
          paddingHorizontal: 12,
          paddingVertical: 10,
          minHeight: 44,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: edge,
          backgroundColor: muted,
          color: ink,
          textAlign: uiAlign,
          fontSize: 15,
        }}
      />
    )
  }
  return (
    <View style={{ gap: 9 }}>
      {!done && <T bold>{isFa ? 'چی صدات کنم؟' : 'What should I call you?'}</T>}
      <View style={{ flexDirection: uiRow, gap: 8 }}>
        {parts ? (
          <>
            {field(
              isFa ? 'نام' : 'First name',
              parts.given,
              (v) => edit({ ...parts, given: v }),
              'given-name',
            )}
            {field(
              isFa ? 'نام خانوادگی' : 'Last name',
              parts.family,
              (v) => edit({ ...parts, family: v }),
              'family-name',
            )}
          </>
        ) : (
          field(isFa ? 'نام یا نام کامل' : 'First or full name', full, setFull, 'name')
        )}
      </View>
      <View style={{ flexDirection: uiRow, alignItems: 'center', gap: 4 }}>
        <T style={{ flex: 1, fontSize: 13, color: invalid ? red : dim }}>
          {invalid
            ? isFa
              ? 'نام و نام خانوادگی را بررسی کن.'
              : 'Check both names.'
            : given
              ? isFa
                ? `صدات می‌کنم «${given}»`
                : `I’ll call you ${given}`
              : isFa
                ? 'نام خانوادگی اختیاریه.'
                : 'Last name is optional.'}
        </T>
        {!parts && !!given && (
          <Btn
            round
            label={isFa ? 'اصلاح نام و نام خانوادگی' : 'Edit first and last names'}
            icon="edit"
            disabled={saving}
            go={() => edit({ given, family })}
          />
        )}
        {done && !given && (
          <Btn label={isFa ? 'رد کردن' : 'Skip'} go={() => void submit(true)} disabled={saving} />
        )}
        {(!same || done) && (
          <Btn
            round
            primary
            label={isFa ? 'ذخیره نام' : 'Save name'}
            icon="check"
            disabled={saving || invalid || (!given && !initial?.given)}
            go={() => void submit()}
          />
        )}
      </View>
      {!!error && <T style={{ color: red }}>{error}</T>}
    </View>
  )
}
