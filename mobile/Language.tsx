import { useTheme, useMode, type Mode } from './theme'
import React from 'react'
import { View, Pressable, Linking, Alert, useColorScheme } from 'react-native'
import { currentChoice, switchLanguage, type UiChoice } from './boot'
import { isFa } from './locale.ts'
import { T, Icon } from './kit'
import { Choice } from './SettingsUI'

export function AppearanceChoice({ compact = false }: { compact?: boolean }) {
  const { mode, choose } = useMode()
  const { dim, muted } = useTheme()
  const prefersDark = useColorScheme() === 'dark'
  const labels = isFa
    ? { system: 'سیستم', light: 'روشن', dark: 'تیره' }
    : { system: 'System', light: 'Light', dark: 'Dark' }
  const label = isFa ? 'حالت نمایش' : 'Appearance'
  if (compact) {
    const first = prefersDark ? 'light' : 'dark'
    const next =
      mode === 'system' ? first : mode === first ? (prefersDark ? 'dark' : 'light') : 'system'
    const description = [label, labels[mode], '→', labels[next]].join(' ')
    return (
      <Pressable
        style={{
          width: 36,
          height: 36,
          borderRadius: 14,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: muted,
        }}
        accessibilityRole="button"
        accessibilityLabel={description}
        hitSlop={4}
        onPress={() => choose(next)}
      >
        <Icon
          name={mode === 'system' ? 'system' : mode === 'dark' ? 'moon' : 'sun'}
          color={dim}
          size={18}
        />
      </Pressable>
    )
  }
  return (
    <View style={{ gap: 8 }}>
      <T bold>{label}</T>
      <Choice<Mode> label={label} value={mode} labels={labels} change={choose} disabled={false} />
    </View>
  )
}

export function Language({ compact = false }: { compact?: boolean }) {
  const theme = useTheme()
  const { dim, s } = theme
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
          backgroundColor: theme.muted,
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
  const { dim } = useTheme()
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
