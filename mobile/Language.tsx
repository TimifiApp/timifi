import React from 'react'
import { View, Pressable, Linking, Alert } from 'react-native'
import { currentChoice, switchLanguage, type UiChoice } from './boot'
import { isFa } from './locale.ts'
import { T, dim, s } from './kit'
import { Choice } from './SettingsUI'

export function Language({ compact = false }: { compact?: boolean }) {
  const select = (lang: UiChoice) =>
    void switchLanguage(lang).catch(() =>
      Alert.alert(isFa ? 'تغییر زبان انجام نشد' : 'Could not switch language'),
    )
  if (compact)
    return (
      <Pressable
        style={{
          paddingHorizontal: 10,
          paddingVertical: 5,
          backgroundColor: '#F1F0F9',
          borderRadius: 12,
        }}
        accessibilityRole="button"
        hitSlop={6}
        onPress={() => select(isFa ? 'en' : 'fa')}
      >
        <T style={{ fontSize: 13, color: dim }}>{isFa ? 'English' : 'فارسی'}</T>
      </Pressable>
    )
  return (
    <View style={{ gap: 8 }}>
      <T bold>{isFa ? 'زبان برنامه' : 'App language'}</T>
      <Choice<UiChoice>
        label={isFa ? 'زبان برنامه' : 'App language'}
        value={currentChoice}
        labels={{ auto: isFa ? 'خودکار' : 'Auto', fa: 'فارسی', en: 'English' }}
        change={select}
        disabled={false}
      />
      <T style={s.sub}>
        {isFa ? 'با تغییر زبان، برنامه دوباره باز می‌شود.' : 'Changing language restarts the app.'}
      </T>
    </View>
  )
}
export function SourceLink() {
  return (
    <Pressable
      accessibilityRole="link"
      hitSlop={6}
      onPress={() => void Linking.openURL('https://github.com/TimifiApp/timifi')}
    >
      <T style={{ color: dim, fontSize: 13 }}>
        {isFa ? 'کد منبع در گیت‌هاب · AGPLv3' : 'Source on GitHub · AGPLv3'} ↗
      </T>
    </Pressable>
  )
}
