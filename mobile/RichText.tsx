import { useTheme } from './theme'
import { tr, uiLocale } from './locale.ts'
import { DataTable } from './DataTable'
import React, { useContext, useMemo, useState } from 'react'
import { View, Text, ScrollView, Pressable, Platform, Linking, type TextStyle } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import type { Token, Tokens } from 'marked'
import { T, Icon } from './kit'
import { Accent } from './identity'
import { fa } from './net'
import { rtl, safeHref, replyTime } from './chatRules'
import { lex, highlight, languageOf } from './markdown'

const mono = Platform.select({
  web: 'ui-monospace, SFMono-Regular, Consolas, monospace',
  ios: 'Menlo',
  default: 'monospace',
})
const web = Platform.OS === 'web'
const align = (right: boolean): TextStyle =>
  ({
    writingDirection: right ? 'rtl' : 'ltr',
    direction: right ? 'rtl' : 'ltr',
    textAlign: right ? 'right' : 'left',
    ...(web ? { overflowWrap: 'anywhere' } : {}),
  }) as TextStyle
const ShowCopy = React.createContext(true)
export function ReplyFrame({ children }: { children: React.ReactNode }) {
  const [over, hover] = useState(false)
  const [pointer, detect] = useState(
    () => !!(web && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches),
  )
  return (
    <View
      testID="reply-frame"
      style={{ gap: 5 }}
      {...(web
        ? {
            onPointerEnter: (e: { nativeEvent: { pointerType: string } }) => {
              detect(e.nativeEvent.pointerType === 'mouse')
              hover(true)
            },
            onPointerLeave: () => hover(false),
          }
        : {})}
    >
      <ShowCopy.Provider value={!pointer || over}>{children}</ShowCopy.Provider>
    </View>
  )
}
export function Copy({
  value,
  code = false,
  completedAt,
  onReply,
  created,
}: {
  value: string
  code?: boolean
  onReply?: () => void
  completedAt?: number
  created?: number
}) {
  const { dim } = useTheme()
  const [state, set] = useState<'idle' | 'success' | 'error'>('idle')
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  React.useEffect(() => () => clearTimeout(timer.current), [])
  async function copy() {
    try {
      const ok = await Clipboard.setStringAsync(value)
      set(ok ? 'success' : 'error')
    } catch {
      set('error')
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => set('idle'), 2000)
  }
  const shown = useContext(ShowCopy)
  const [focus, highlight] = useState(false)
  const visible = shown || focus || state !== 'idle'
  const timing = fa(replyTime(completedAt, created))
  const color = code ? '#E3E5F0' : dim
  const message =
    state === 'error'
      ? tr('کپی نشد')
      : state === 'success'
        ? tr('کپی شد')
        : code
          ? tr('کپی کد')
          : tr('کپی پاسخ')
  const button = (
    <Pressable
      accessibilityLabel={message}
      accessibilityRole="button"
      hitSlop={4}
      onPress={copy}
      onFocus={() => highlight(true)}
      onBlur={() => highlight(false)}
      {...(web ? { title: message } : {})}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: 6,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 8,
        minHeight: 36,
        minWidth: 36,
        opacity: visible ? (pressed ? 0.55 : 1) : 0,
        pointerEvents: visible ? 'auto' : 'none',
      })}
    >
      <Icon
        name={state === 'success' ? 'check' : state === 'error' ? 'retry' : 'copy'}
        size={17}
        color={color}
      />
      {(code || state !== 'idle') && (
        <T accessibilityLiveRegion="polite" style={{ fontSize: 12, color }}>
          {message}
        </T>
      )}
    </Pressable>
  )
  if (!timing && !onReply) return button
  return (
    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 3 }}>
      {button}
      {onReply && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('پاسخ به پیام')}
          onPress={onReply}
          onFocus={() => highlight(true)}
          onBlur={() => highlight(false)}
          style={{
            height: 36,
            width: 36,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: visible ? 1 : 0,
          }}
        >
          <Icon name="reply" color={dim} size={17} />
        </Pressable>
      )}
      {!!timing && (
        <View
          testID="reply-time"
          style={{ opacity: visible ? 1 : 0 }}
          {...(web ? { title: new Date(completedAt!).toLocaleString(uiLocale) } : {})}
        >
          <T style={{ color: dim, fontSize: 11, lineHeight: 18 }}>{timing}</T>
        </View>
      )}
    </View>
  )
}
function Code({ code, tag, size }: { code: string; tag?: string; size: number }) {
  const language = languageOf(code, tag)
  const pieces = useMemo(() => highlight(code, language), [code, language])
  return (
    <View
      style={{
        backgroundColor: '#191C29',
        borderRadius: 16,
        overflow: 'hidden',
        direction: 'ltr',
        maxWidth: '100%',
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: '#262A3C',
          paddingLeft: 16,
          paddingRight: 5,
          paddingVertical: 3,
        }}
      >
        <Text style={{ fontFamily: mono, color: '#CAD0E8', fontSize: 13, ...align(false) }}>
          {language}
        </Text>
        <Copy value={code} code />
      </View>
      <ScrollView
        horizontal
        nestedScrollEnabled
        style={{ direction: 'ltr', flexGrow: 0 }}
        contentContainerStyle={{ padding: 16 }}
      >
        <Text
          {...(web ? { dir: 'ltr' } : {})}
          selectable
          style={{
            fontFamily: mono,
            fontSize: size - 2,
            lineHeight: Math.round(size * 1.58),
            color: '#F5F5FE',
            ...align(false),
            ...(web ? ({ whiteSpace: 'pre', unicodeBidi: 'isolate', tabSize: 2 } as any) : {}),
          }}
        >
          {pieces.map((p, i) =>
            p.color ? (
              <Text key={i} style={{ color: p.color }}>
                {p.body}
              </Text>
            ) : (
              p.body
            ),
          )}
        </Text>
      </ScrollView>
    </View>
  )
}

function inlines(tokens: Token[], accent: string, depth = 0): React.ReactNode {
  return tokens.map((t, i) => {
    if (depth > 12) return t.raw
    const inside = () => inlines(('tokens' in t && t.tokens) || [], accent, depth + 1)
    switch (t.type) {
      case 'strong':
        return (
          <Text key={i} style={{ fontFamily: 'Bold' }}>
            {inside()}
          </Text>
        )
      case 'em':
        return (
          <Text key={i} style={{ fontStyle: 'italic' }}>
            {inside()}
          </Text>
        )
      case 'del':
        return (
          <Text key={i} style={{ textDecorationLine: 'line-through' }}>
            {inside()}
          </Text>
        )
      case 'br':
        return '\n'
      case 'checkbox':
        return t.checked ? '☑ ' : '☐ '
      case 'codespan':
        return (
          <Text
            key={i}
            style={{
              fontFamily: mono,
              backgroundColor: accent + '11',
              color: accent,
              writingDirection: 'ltr',
            }}
          >
            {'\u2066' + t.text + '\u2069'}
          </Text>
        )
      case 'link':
        return safeHref(t.href) ? (
          <Text
            key={i}
            accessibilityRole="link"
            onPress={() => {
              void Linking.openURL(t.href).catch(() => {})
            }}
            style={{ color: accent, textDecorationLine: 'underline' }}
          >
            {inside()}
          </Text>
        ) : (
          inside()
        )
      case 'image':
        return t.text || tr('تصویر')
      default:
        return 'text' in t ? t.text : t.raw
    }
  })
}
function Blocks({ tokens, size, depth = 0 }: { tokens: Token[]; size: number; depth?: number }) {
  const { ink, edge } = useTheme()
  const accent = useContext(Accent)
  const base = { fontSize: size, lineHeight: Math.round(size * 1.64) }
  return (
    <View style={{ gap: depth ? 6 : 13, minWidth: 0 }}>
      {tokens.map((t, i) => {
        if (depth > 7)
          return (
            <T key={i} selectable style={[base, align(rtl(t.raw))]}>
              {t.raw}
            </T>
          )
        switch (t.type) {
          case 'space':
          case 'def':
            return null
          case 'hr':
            return <View key={i} style={{ height: 1, backgroundColor: edge }} />
          case 'code':
            return <Code key={i} code={t.text} tag={t.lang} size={size} />
          case 'blockquote':
            return (
              <View
                key={i}
                style={{
                  ...(rtl(t.raw) ? { borderRightWidth: 3 } : { borderLeftWidth: 3 }),
                  borderColor: accent + '60',
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  backgroundColor: accent + '06',
                }}
              >
                <Blocks tokens={t.tokens || []} size={size} depth={depth + 1} />
              </View>
            )
          case 'list': {
            return (
              <View key={i} style={{ gap: 7 }}>
                {t.items.map((li: Tokens.ListItem, n: number) => {
                  const right = rtl(li.text)
                  return (
                    <View
                      key={n}
                      style={{
                        flexDirection: right ? 'row-reverse' : 'row',
                        gap: 9,
                        alignItems: 'flex-start',
                      }}
                    >
                      <T bold style={[base, align(false), { color: accent }]}>
                        {t.ordered
                          ? (right ? fa(Number(t.start) + n) : Number(t.start) + n) + '.'
                          : '•'}
                      </T>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Blocks size={size} tokens={li.tokens} depth={depth + 1} />
                      </View>
                    </View>
                  )
                })}
              </View>
            )
          }
          case 'table': {
            const right = rtl(t.header.map((cell: Tokens.TableCell) => cell.text).join(' '))
            const table = [t.header, ...t.rows] as Tokens.TableCell[][]
            return (
              <DataTable
                key={i}
                rows={table.map((row) => row.map((c) => inlines(c.tokens, accent)))}
                labels={table.map((row) => row.map((c) => c.text))}
                rtl={right}
                size={size - 1}
              />
            )
          }
          default: {
            const header = t.type === 'heading'
            const fontSize = header ? size + Math.max(1, 8 - t.depth * 2) : size
            const raw = 'text' in t ? t.text : t.raw
            const children = 'tokens' in t ? t.tokens : null
            const lines: Token[][] = [[]]
            for (const token of children || []) {
              if (token.type === 'br') lines.push([])
              else lines[lines.length - 1].push(token)
            }
            return (
              <View key={i}>
                {lines.map((line, n) => {
                  const text = children?.length ? line.map((part) => part.raw).join('') : raw
                  return (
                    <T
                      key={n}
                      bold={header}
                      selectable
                      style={[
                        align(rtl(text)),
                        {
                          color: ink,
                          fontSize,
                          lineHeight: Math.round(fontSize * 1.9),
                          alignSelf: 'stretch',
                        },
                      ]}
                    >
                      {children?.length ? inlines(line, accent) : raw}
                    </T>
                  )
                })}
              </View>
            )
          }
        }
      })}
    </View>
  )
}
export const RichText = React.memo(function RichText({
  body,
  size,
}: {
  body: string
  size: number
}) {
  const tokens = useMemo(() => lex(body), [body])
  return <Blocks tokens={tokens} size={size} />
})
