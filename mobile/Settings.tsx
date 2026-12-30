import React, { useContext } from 'react'
import { View, Pressable, Switch, ActivityIndicator } from 'react-native'
import { Accent, colors } from './identity'
import { Sheet, T, s, Icon, dim, edge } from './kit'
import type { Options } from './net'
const labels = { iris: 'بنفش', blue: 'آبی', jade: 'یشمی', rose: 'صورتی', graphite: 'ذغالی' }
type Props = {
  mcp: () => void
  values: Options
  close: () => void
  save: (patch: Partial<Options>) => void
  saving: boolean
  error: string
}
export function Settings({ values, close, save, saving, error, mcp }: Props) {
  const color = useContext(Accent)
  function group<K extends 'language' | 'replyStyle' | 'tone' | 'fontSize'>(
    key: K,
    title: string,
    choices: Record<Options[K], string>,
  ) {
    return (
      <View style={{ gap: 7 }}>
        <T bold style={{ fontSize: 14 }}>
          {title}
        </T>
        <View style={[s.row, { padding: 4, gap: 4, borderRadius: 15, backgroundColor: '#F5F5F9' }]}>
          {(Object.keys(choices) as Options[K][]).map((value) => {
            const selected = values[key] === value
            return (
              <Pressable
                key={value}
                disabled={saving}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={title + '، ' + choices[value]}
                onPress={() => !selected && save({ [key]: value })}
                style={({ pressed }) => ({
                  flex: 1,
                  minHeight: 40,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 12,
                  opacity: pressed ? 0.62 : 1,
                  backgroundColor: selected ? 'white' : 'transparent',
                })}
              >
                <T bold={selected} style={{ fontSize: 14, color: selected ? color : dim }}>
                  {choices[value]}
                </T>
              </Pressable>
            )
          })}
        </View>
      </View>
    )
  }
  function toggle(key: 'enterToSend' | 'context', title: string, hint: string) {
    return (
      <View style={[s.row, { paddingVertical: 4 }]}>
        <View style={{ flex: 1 }}>
          <T bold style={{ fontSize: 14 }}>
            {title}
          </T>
          <T style={s.sub}>{hint}</T>
        </View>
        <Switch
          accessibilityLabel={title}
          disabled={saving}
          value={values[key]}
          onValueChange={(v) => save({ [key]: v })}
          trackColor={{ true: color, false: edge }}
          thumbColor="#fff"
        />
      </View>
    )
  }
  return (
    <Sheet title="تنظیمات شخصی" close={close}>
      <View style={{ gap: 16 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="اتصال‌های MCP"
          onPress={mcp}
          style={({ pressed }) => [
            s.row,
            { backgroundColor: color + '0D', padding: 14, borderRadius: 16, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Icon name="plug" />
          <T bold style={{ flex: 1, color }}>
            اتصال‌های MCP
          </T>
          <Icon name="next" size={18} />
        </Pressable>
        <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
          <T bold style={{ fontSize: 14 }}>
            رنگ دستیار
          </T>
          <View style={[s.row, { gap: 1 }]}>
            {(Object.keys(colors) as Options['accent'][]).map((key) => (
              <Pressable
                key={key}
                disabled={saving}
                accessibilityRole="radio"
                accessibilityLabel={labels[key]}
                accessibilityState={{ checked: values.accent === key }}
                onPress={() => values.accent !== key && save({ accent: key })}
                style={{ width: 43, height: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                <View
                  style={{
                    width: 32,
                    height: 32,
                    backgroundColor: colors[key],
                    borderRadius: 18,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {values.accent === key && <Icon name="check" size={19} color="white" />}
                </View>
              </Pressable>
            ))}
          </View>
        </View>
        {group('fontSize', 'اندازهٔ متن', { small: 'کوچک', medium: 'معمولی', large: 'بزرگ' })}
        {toggle(
          'enterToSend',
          'ارسال با Enter',
          values.enterToSend
            ? 'برای سطر بعدی از Shift + Enter استفاده کن.'
            : 'با Enter به سطر بعدی برو.',
        )}
        <View style={{ height: 1, backgroundColor: edge }} />
        {group('replyStyle', 'طول پاسخ', { concise: 'کوتاه', balanced: 'متعادل', detailed: 'مفصل' })}
        {group('tone', 'لحن دستیار', { friendly: 'صمیمی', formal: 'رسمی' })}
        {group('language', 'زبان پاسخ', { auto: 'خودکار', fa: 'فارسی', en: 'انگلیسی' })}
        {toggle('context', 'ادامهٔ گفتگو', 'تا ۶ پرسش و پاسخ قبلی همین گفتگو برای دستیار فرستاده می‌شه.')}
        {saving && <ActivityIndicator color={color} />}
        {!!error && <T style={{ color: '#B33745' }}>{error}</T>}
      </View>
    </Sheet>
  )
}
