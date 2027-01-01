import { useTheme } from './theme'
import { tr, uiRow } from './locale.ts'
import React, { useContext, useState, useRef, useEffect } from 'react'
import {
  View,
  ScrollView,
  Image,
  Pressable,
  Modal,
  Keyboard,
  Platform,
  ActivityIndicator,
  StyleSheet,
  useWindowDimensions,
} from 'react-native'
import { Accent } from './identity'
import { Btn, T, Icon, shadow } from './kit'
import { fa, type Upload, type FileLabel } from './net'
import { pickFiles, prepareLocal, type Source } from './pickFiles'

export type Attach = {
  files: Upload[]
  change: (f: Upload[]) => void
  error: (msg: string) => void
  browser: () => void
  disabled: boolean
  active: boolean
}
export function fileLabels(files: Upload[]): FileLabel[] {
  return files.map(({ data, ...meta }) => ({
    ...meta,
    size: Math.floor((data.length * 3) / 4) - (data.match(/=+$/) || [''])[0].length,
  }))
}
const jpeg = 'data:image/jpeg;base64,'
export function Chips({
  files,
  remove,
}: {
  files: (Upload | FileLabel)[]
  remove?: (i: number) => void
}) {
  const theme = useTheme()
  const { s, edge, ink, dim } = theme
  const accent = useContext(Accent)
  const [photo, preview] = useState('')
  const { width, height } = useWindowDimensions()
  const compact = width < 720 || (Platform.OS !== 'web' && Math.min(width, height) < 600)
  const photoCount = files.filter((f) => !!f.preview).length
  const maxNameWidth = Math.min(
    112,
    Math.max(
      42,
      Math.floor(
        (width - 68 - photoCount * (remove ? 62 : 36)) / Math.max(1, files.length - photoCount),
      ) - (remove ? 57 : 30),
    ),
  )
  if (!files.length) return null
  return (
    <View style={{ maxWidth: '100%', flexShrink: 1 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
        contentContainerStyle={{
          flexDirection: uiRow,
          gap: compact ? 5 : 7,
          paddingVertical: compact ? 2 : 4,
          flexGrow: 1,
        }}
      >
        {files.map((f, i) => (
          <View
            key={i + f.name}
            style={[
              s.row,
              {
                height: compact ? 34 : 62,
                padding: compact ? 3 : 6,
                paddingRight: compact && !f.preview ? 7 : compact ? 3 : 6,
                gap: compact ? 4 : 7,
                borderRadius: compact ? 11 : 16,
                backgroundColor: theme.surface,
                borderWidth: 1,
                borderColor: edge,
              },
            ]}
          >
            {f.preview ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr('پیش‌نمایش ') + f.name}
                hitSlop={compact ? { top: 5, bottom: 5, left: 1, right: 1 } : undefined}
                onPress={() => preview(jpeg + ('data' in f ? f.data : f.preview))}
              >
                <Image
                  source={{ uri: jpeg + f.preview }}
                  style={
                    compact
                      ? { width: 26, height: 26, borderRadius: 7 }
                      : { width: 48, height: 48, borderRadius: 11 }
                  }
                  resizeMode="cover"
                />
              </Pressable>
            ) : compact ? (
              <>
                <Icon name="document" size={15} color={f.kind === 'pdf' ? theme.red : accent} />
                <T
                  accessibilityLabel={f.name}
                  numberOfLines={1}
                  ellipsizeMode="middle"
                  style={{
                    maxWidth: maxNameWidth,
                    fontSize: 12,
                    lineHeight: 19,
                    color: ink,
                    writingDirection: 'auto',
                  }}
                >
                  {f.name.length > Math.floor(maxNameWidth / 7) + 1
                    ? f.name.slice(0, Math.max(1, Math.floor(maxNameWidth / 7) - 5)) +
                      '…' +
                      f.name.slice(-4)
                    : f.name}
                </T>
              </>
            ) : (
              <>
                <View
                  style={{
                    backgroundColor: f.kind === 'pdf' ? theme.danger : accent + '12',
                    height: 43,
                    width: 38,
                    borderRadius: 11,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name="document" size={22} color={f.kind === 'pdf' ? theme.red : accent} />
                </View>
                <View style={{ maxWidth: 106, gap: 2 }}>
                  <T numberOfLines={1} ellipsizeMode="middle" style={{ fontSize: 12, color: ink }}>
                    {f.name}
                  </T>
                  <T style={{ fontSize: 11, color: dim }}>
                    {f.kind === 'pdf' ? 'PDF' : tr('متن')} ·{' '}
                    {fa(Math.ceil(('size' in f ? f.size : f.data.length * 0.75) / 1024))}{' '}
                    {tr('کیلوبایت')}
                  </T>
                </View>
              </>
            )}
            {remove && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr('حذف ') + f.name}
                hitSlop={compact ? { top: 7, bottom: 7, left: 4, right: 2 } : 6}
                onPress={() => remove(i)}
                style={{
                  alignSelf: compact ? 'center' : 'flex-start',
                  backgroundColor: compact ? 'transparent' : theme.muted,
                  borderRadius: 15,
                  padding: 5,
                }}
              >
                <Icon name="close" size={14} color={dim} />
              </Pressable>
            )}
          </View>
        ))}
      </ScrollView>
      {!!photo && (
        <Modal transparent animationType="fade" onRequestClose={() => preview('')}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('بستن عکس')}
            onPress={() => preview('')}
            style={{
              flex: 1,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: '#0D1029CC',
            }}
          >
            <Image
              source={{ uri: photo }}
              resizeMode="contain"
              style={{ width: '92%', height: '78%' }}
            />
            <Icon name="close" size={28} color="white" />
          </Pressable>
        </Modal>
      )}
    </View>
  )
}
export function AttachMenu({
  attach: a,
  loading,
  wait,
}: {
  attach: Attach
  loading: boolean
  wait: (v: boolean) => void
}) {
  const theme = useTheme()
  const { s, edge, dim } = theme
  const accent = useContext(Accent),
    { width, height } = useWindowDimensions()
  const [position, show] = useState<{ x: number; y: number }>()
  const button = useRef<React.ComponentRef<typeof View>>(null)
  const alive = useRef(false)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  async function pick(fn: () => Promise<Upload[]>) {
    show(undefined)
    if (a.disabled || loading) return
    if (a.files.length >= 3) {
      a.error(tr('در هر پیام حداکثر سه پیوست بفرست.'))
      return
    }
    a.error('')
    wait(true)
    try {
      const files = await fn()
      if (!files.length || !alive.current) return
      for (const f of files) {
        f.name = f.name.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069/\\]/g, '_').slice(-128)
        if (
          f.kind === 'text' &&
          !/\.(txt|md|csv|json|yaml|yml|log|ts|tsx|js|jsx|py|xml|html|css|sql|go|rs|java|c|cpp|h|srt)$/i.test(
            f.name,
          )
        )
          throw Error(tr('یک PDF متنی، متن، جدول CSV یا فایل کد انتخاب کن.'))
      }
      const next = [...a.files, ...files]
      if (next.length > 3 || fileLabels(next).reduce((sum, f) => sum + f.size, 0) > 4194304)
        throw Error(tr('حداکثر ۳ پیوست و در مجموع ۴ مگابایت بفرست.'))
      a.change(next)
    } catch (e) {
      if (alive.current)
        a.error(
          e instanceof Error && /[\u0600-\u06ff]/.test(e.message)
            ? e.message
            : tr('پیوست آماده نشد. دوباره امتحان کن.'),
        )
    } finally {
      if (alive.current) wait(false)
    }
  }
  useEffect(() => {
    if (Platform.OS !== 'web' || !a.active || a.disabled || loading) return
    function paste(e: ClipboardEvent) {
      if (!e.clipboardData?.files.length || !(e.target instanceof HTMLTextAreaElement)) return
      e.preventDefault()
      const files = Array.from(e.clipboardData.files)
      void pick(() => prepareLocal(files, 3 - a.files.length))
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') show(undefined)
    }
    document.addEventListener('paste', paste)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('paste', paste)
      document.removeEventListener('keydown', escape)
    }
  }, [a, loading])
  const row = (source: Source | 'browser', icon: string, label: string, tint: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        if (source === 'browser') {
          show(undefined)
          a.browser()
        } else void pick(() => pickFiles(source, 3 - a.files.length))
      }}
      style={(state) => [
        s.row,
        {
          borderRadius: 13,
          paddingHorizontal: 9,
          height: 49,
          backgroundColor:
            state.pressed || (state as { hovered?: boolean }).hovered ? theme.muted : 'transparent',
        },
      ]}
    >
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 12,
          backgroundColor: tint + '10',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} color={tint} size={19} />
      </View>
      <T style={{ fontSize: 14 }}>{label}</T>
    </Pressable>
  )
  const mobile = width < 620
  return (
    <View ref={button} collapsable={false}>
      {loading ? (
        <View style={{ width: 44, height: 46, justifyContent: 'center' }}>
          <ActivityIndicator color={accent} />
        </View>
      ) : (
        <Btn
          label={tr('افزودن پیوست و ابزارها')}
          icon="plus"
          round
          color={theme.ink}
          disabled={a.disabled}
          style={{
            borderWidth: 0,
            backgroundColor: theme.controlFill,
            width: 38,
            height: 38,
            minHeight: 38,
            borderRadius: 19,
            margin: 4,
          }}
          go={() => {
            Keyboard.dismiss()
            button.current?.measureInWindow((x, y) => show({ x, y }))
          }}
        />
      )}
      {!!position && (
        <Modal transparent visible animationType="fade" onRequestClose={() => show(undefined)}>
          <View
            style={{
              flex: 1,
              ...(mobile
                ? theme.veil
                : { backgroundColor: theme.dark ? '#03040A70' : '#12162A20' }),
              direction: 'ltr',
            }}
          >
            <Pressable
              accessibilityLabel={tr('بستن منوی پیوست')}
              onPress={() => show(undefined)}
              style={StyleSheet.absoluteFill}
            />
            <View
              style={[
                shadow,
                {
                  position: 'absolute',
                  ...theme.floating,
                  borderRadius: 23,
                  padding: 10,
                  maxHeight: height - 16,
                },
                mobile
                  ? { bottom: 16, left: 10, right: 10 }
                  : {
                      width: 274,
                      left: Math.max(12, Math.min(width - 290, position.x - 10)),
                      bottom: Math.max(12, Math.min(height - 263, height - position.y + 6)),
                    },
              ]}
            >
              <ScrollView keyboardShouldPersistTaps="always" bounces={false}>
                {row('photo', 'picture', tr('انتخاب عکس'), accent)}
                {mobile && row('camera', 'camera', tr('دوربین'), '#157572')}
                {row('file', 'document', tr('انتخاب فایل'), '#3370D0')}
                <T
                  style={{
                    color: dim,
                    fontSize: 11,
                    paddingHorizontal: 13,
                    paddingBottom: 8,
                    lineHeight: 21,
                  }}
                >
                  {tr('PDF متنی، متن، CSV و کد · ۳ پیوست تا ۴ مگابایت')}
                </T>
                <View
                  style={{
                    backgroundColor: edge,
                    height: 1,
                    marginHorizontal: 9,
                    marginVertical: 4,
                  }}
                />
                {row('browser', 'globe', tr('مرورگر من'), '#137B87')}
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </View>
  )
}
