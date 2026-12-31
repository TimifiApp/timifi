import { Glass } from './Glass'
import { useTheme } from './theme'
import { tr, uiDir, uiAlign, uiEnd } from './locale.ts'
import React, { useContext, useState } from 'react'
import { Keyboard, Platform, Pressable, TextInput, View, useWindowDimensions } from 'react-native'
import { T, Btn, Icon, Sheet, Hero } from './kit'
import { Accent } from './identity'

export function ConversationTitle({
  title,
  editable,
  rename,
  model,
}: {
  model?: React.ReactNode
  title: string
  editable: boolean
  rename: (title: string) => Promise<void>
}) {
  const theme = useTheme()
  const { s, dim, ink } = theme
  const { width } = useWindowDimensions()
  const narrow = width < 590
  const accent = useContext(Accent)
  const [draft, edit] = useState<string | null>(null)
  const [busy, save] = useState(false)
  const [error, fail] = useState(false)
  const close = () => {
    if (!busy) edit(null)
  }
  async function submit() {
    const next = draft?.trim()
    if (!next || busy) return
    save(true)
    try {
      await rename(next)
      edit(null)
    } catch {
      fail(true)
    } finally {
      save(false)
    }
  }
  return (
    <View style={{ flex: 1, minWidth: 0, alignItems: narrow ? 'flex-start' : uiEnd }}>
      <View style={[s.row, { maxWidth: '100%', gap: 1 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('ویرایش عنوان گفتگو')}
          disabled={!editable}
          onPress={() => {
            Keyboard.dismiss()
            fail(false)
            edit(title.slice(0, 72))
          }}
          {...(Platform.OS === 'web' ? { title } : {})}
          style={(v) => [
            s.row,
            {
              minHeight: 44,
              flexShrink: 1,
              maxWidth: '100%',
              gap: narrow ? 5 : 7,
              borderRadius: 22,
              borderWidth: 1,
              borderColor: theme.edge,
              paddingHorizontal: narrow ? 10 : 13,
              backgroundColor:
                v.pressed || (v as { hovered?: boolean }).hovered ? accent + '0C' : 'transparent',
            },
          ]}
        >
          <Glass radius={21} />
          {width >= 350 && !(model && width < 430) && (
            <View pointerEvents="none" style={{ zIndex: 1 }}>
              <Hero size={21} />
            </View>
          )}
          <T
            bold
            numberOfLines={1}
            style={{ flexShrink: 1, fontSize: narrow ? 15 : 16, lineHeight: narrow ? 21 : 26 }}
          >
            {title}
          </T>
          {editable && !narrow && <Icon name="pencil" size={14} color={dim} />}
        </Pressable>
        {model}
      </View>
      {draft !== null && (
        <Sheet centered={!narrow} title={tr('عنوان گفتگو')} close={close}>
          <View style={[s.row, { gap: 8 }]}>
            <TextInput
              autoFocus
              selectTextOnFocus
              maxLength={72}
              value={draft}
              editable={!busy}
              accessibilityLabel={tr('عنوان جدید گفتگو')}
              onChangeText={(text) => {
                edit(text)
                fail(false)
              }}
              placeholder={tr('عنوان گفتگو')}
              returnKeyType="done"
              onSubmitEditing={() => void submit()}
              onKeyPress={(e) => {
                if (e.nativeEvent.key === 'Escape') close()
              }}
              style={{
                flex: 1,
                minWidth: 0,
                ...(Platform.OS === 'web' ? { outlineColor: accent } : {}),
                color: ink,
                fontSize: 16,
                writingDirection: uiDir,
                textAlign: uiAlign,
                paddingHorizontal: narrow ? 10 : 13,
                borderRadius: 14,
                height: 46,
                backgroundColor: theme.muted,
                borderWidth: 1,
                borderColor: accent + '40',
              }}
            />
            <Btn
              round
              primary
              icon="check"
              label={tr('ذخیره عنوان')}
              disabled={!draft.trim() || busy}
              go={() => void submit()}
            />
          </View>
          <T style={[s.sub, error && { color: theme.red }]}>
            {error
              ? tr('ذخیره نشد. دوباره امتحان کن.')
              : tr('بعد از ذخیره، فقط خودت می‌تونی عنوان رو عوض کنی.')}
          </T>
        </Sheet>
      )}
    </View>
  )
}
