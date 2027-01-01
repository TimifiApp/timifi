import { Glass } from './Glass'
import { useTheme } from './theme'
import { tr, uiDir, isFa } from './locale.ts'
import React, { useContext, useLayoutEffect, useRef, useState } from 'react'
import { Platform, TextInput, View } from 'react-native'
import { Accent } from './identity'
import { Btn, shadow } from './kit'
import { AttachMenu, Chips, type Attach } from './Attachments'
import { fieldHeight, rtl, submitKey } from './chatRules'

const web = Platform.OS === 'web'
type InputProps = {
  value: string
  change: (v: string) => void
  send: () => void
  enter: boolean
  disabled: boolean
  focusQuote?: object
  ready?: boolean
  limit?: number
  placeholder?: string
  focus?: (value: boolean) => void
}
export function MessageField({
  value,
  change,
  send,
  enter,
  disabled,
  focus,
  limit,
  ready,
  focusQuote,
  placeholder,
}: InputProps) {
  const { dim, ink } = useTheme()
  const accent = useContext(Accent)
  const ref = useRef<React.ComponentRef<typeof TextInput>>(null)
  useLayoutEffect(() => {
    if (focusQuote && !disabled) ref.current?.focus()
  }, [focusQuote])
  const [height, resize] = useState(46)
  const dir = !value ? uiDir : rtl(value, uiDir === 'rtl') ? 'rtl' : 'ltr'
  const submit = () => {
    if (!disabled && (ready || value.trim())) send()
  }
  useLayoutEffect(() => {
    if (!web || !ref.current) return
    const el = ref.current as unknown as HTMLTextAreaElement
    const onKey = (e: KeyboardEvent) => {
      if (!submitKey(e, enter)) return
      e.preventDefault()
      if (!e.repeat) submit()
    }
    el.addEventListener('keydown', onKey)
    return () => el.removeEventListener('keydown', onKey)
  })
  useLayoutEffect(() => {
    if (!web || !ref.current) return
    const el = ref.current as unknown as HTMLTextAreaElement
    el.dir = dir
    el.style.direction = dir
    el.style.resize = 'none'
    el.style.outline = 'none'
    const fit = () => {
      el.style.height = 'auto'
      const h = el.scrollHeight
      el.style.height = fieldHeight(h) + 'px'
      el.style.overflowY = h > 154 ? 'auto' : 'hidden'
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    let width = el.clientWidth
    const observer = new ResizeObserver(() => {
      if (width !== el.clientWidth) {
        width = el.clientWidth
        fit()
      }
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [value, dir])
  return (
    <TextInput
      ref={ref}
      value={value}
      accessibilityLabel={tr('متن پیام')}
      multiline
      numberOfLines={web ? 1 : undefined}
      maxLength={limit}
      onChangeText={change}
      placeholder={ready ? tr('دربارهٔ پیوست بپرس…') : placeholder || tr('پیامت رو بنویس…')}
      placeholderTextColor={dim}
      onFocus={() => focus?.(true)}
      onBlur={() => focus?.(false)}
      selectionColor={accent}
      textAlignVertical="top"
      submitBehavior={web || !enter ? 'newline' : 'submit'}
      onSubmitEditing={web || !enter ? undefined : submit}
      onContentSizeChange={
        web ? undefined : (e) => resize(fieldHeight(e.nativeEvent.contentSize.height))
      }
      scrollEnabled={web || height >= 154}
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 46,
        maxHeight: 154,
        height: web ? undefined : height,
        ...(Platform.OS === 'android' && { direction: 'ltr' }),
        writingDirection: dir,
        textAlign: dir === 'rtl' ? 'right' : 'left',
        color: ink,
        fontFamily: 'Regular',
        fontSize: 16,
        lineHeight: 26,
        paddingVertical: 10,
        paddingHorizontal: 11,
        borderWidth: 0,
      }}
    />
  )
}
export function Composer(
  props: InputProps & {
    dictate: () => void
    call?: () => void
    model?: React.ReactNode
    attach?: Attach
    inPanel?: boolean
    preview?: React.ReactNode
    leading?: React.ReactNode
    sendLabel?: string
  },
) {
  const theme = useTheme()
  const { edge, ink, s } = theme
  const [focus, setFocus] = useState(false)
  const accent = useContext(Accent)
  const [loading, wait] = useState(false)
  const hasText = !!props.preview || !!props.value.trim() || !!props.attach?.files.length
  const attached = props.attach?.files.length || 0
  return (
    <View
      style={[
        !props.inPanel && shadow,
        {
          alignItems: 'stretch',
          width: '100%',
          maxWidth: 750,
          backgroundColor: theme.control,
          padding: 3,
          gap: 2,
          borderRadius: props.preview ? 24 : 27,
          borderWidth: 1,
          borderColor: focus ? accent + '95' : theme.controlEdge,
          shadowColor: focus ? accent : ink,
          shadowOpacity: focus ? 0.07 : 0.035,
        },
      ]}
    >
      <Glass radius={props.preview ? 23 : 26} />
      {props.preview}
      {!!props.attach && !!attached && (
        <View style={{ paddingHorizontal: 6 }}>
          <Chips
            files={props.attach.files}
            remove={
              props.disabled || loading
                ? undefined
                : (i) => {
                    props.attach!.change(props.attach!.files.filter((_, idx) => idx !== i))
                    props.attach!.error('')
                  }
            }
          />
        </View>
      )}
      <View style={[s.row, { gap: 3, alignItems: 'flex-end' }]}>
        {props.leading}
        {props.preview && !props.value.trim() && (
          <Btn
            round
            icon="mic"
            label={tr('پیام صوتی')}
            color={accent}
            style={{ backgroundColor: 'transparent', borderWidth: 0, margin: 1 }}
            disabled={props.disabled}
            go={props.dictate}
          />
        )}
        {props.attach && <AttachMenu attach={props.attach} loading={loading} wait={wait} />}
        <MessageField
          {...props}
          disabled={props.disabled || loading}
          ready={!!attached || !!props.preview}
          focus={setFocus}
          limit={3500}
        />
        {props.model}
        {!hasText && props.call && (
          <Btn
            round
            icon="mic"
            label={tr('پیام صوتی')}
            disabled={props.disabled || loading}
            color={theme.dim}
            go={props.dictate}
          />
        )}
        <Btn
          round
          primary={hasText || !!props.call}
          color={!hasText && !props.call ? theme.ink : undefined}
          label={
            hasText
              ? props.sendLabel || tr('ارسال')
              : props.call
                ? isFa
                  ? 'گفت‌وگوی زنده'
                  : 'Live conversation'
                : tr('پیام صوتی')
          }
          icon={hasText ? 'send' : props.call ? 'waveLive' : 'mic'}
          disabled={props.disabled || loading}
          go={hasText ? props.send : props.call || props.dictate}
          style={{
            width: 38,
            height: 38,
            minHeight: 38,
            borderRadius: 19,
            margin: 4,
            ...(!hasText && !props.call && { backgroundColor: theme.controlFill }),
          }}
        />
      </View>
    </View>
  )
}
