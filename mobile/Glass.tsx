import React, { useEffect, useState } from 'react'
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native'
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect'
import { LinearGradient } from 'expo-linear-gradient'
import { useTheme } from './theme'

const nativeGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable() && isLiquidGlassAvailable()
const Material = React.createContext(false)
export function MaterialRoot({ children }: { children: React.ReactNode }) {
  const [solid, setSolid] = useState(Platform.OS === 'ios')
  useEffect(() => {
    if (Platform.OS === 'web') {
      const query = window.matchMedia(
        '(forced-colors: active), (prefers-reduced-transparency: reduce)',
      )
      const sync = () => setSolid(query.matches)
      sync()
      query.addEventListener?.('change', sync)
      return () => query.removeEventListener?.('change', sync)
    }
    if (Platform.OS === 'ios') {
      void AccessibilityInfo.isReduceTransparencyEnabled().then(setSolid)
      const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setSolid)
      return () => sub.remove()
    }
    void AccessibilityInfo.isHighTextContrastEnabled?.().then(setSolid)
    const sub = AccessibilityInfo.addEventListener('highTextContrastChanged', setSolid)
    return () => sub.remove()
  }, [])
  return <Material.Provider value={solid}>{children}</Material.Provider>
}

// A background layer only. Preserve hit areas, text selection and native input focus.
export function Glass({ radius, raised = false }: { radius: number; raised?: boolean }) {
  const theme = useTheme()
  const solid = React.useContext(Material)
  const frame = [StyleSheet.absoluteFill, { borderRadius: radius }]
  if (solid)
    return raised ? null : (
      <View pointerEvents="none" style={[frame, { backgroundColor: theme.surface }]} />
    )
  if (nativeGlass && !raised)
    return (
      <GlassView
        pointerEvents="none"
        style={frame}
        glassEffectStyle="regular"
        colorScheme={theme.dark ? 'dark' : 'light'}
      />
    )
  const blur =
    Platform.OS === 'web' && !raised
      ? {
          backdropFilter: 'blur(18px) saturate(138%)',
          WebkitBackdropFilter: 'blur(18px) saturate(138%)',
        }
      : {}
  return (
    <View
      pointerEvents="none"
      style={[
        frame,
        {
          ...blur,
          overflow: 'hidden',
          backgroundColor: raised ? 'transparent' : theme.dark ? '#19191BEC' : '#FCFDFFEA',
        },
      ]}
    >
      <LinearGradient
        style={StyleSheet.absoluteFill}
        start={{ x: 0.18, y: 0 }}
        end={{ x: 0.28, y: 1 }}
        colors={
          raised
            ? ['#FFFFFF35', '#FFFFFF05', '#0000000A']
            : theme.dark
              ? ['#FFFFFF0A', '#FFFFFF01', '#00000005']
              : ['#FFFFFFF0', '#FFFFFF50', '#7E96C30C']
        }
      />
      <View
        style={[
          frame,
          {
            borderWidth: 1,
            borderColor: '#FFFFFF09',
            borderTopColor: raised ? '#FFFFFF50' : theme.rim,
            borderBottomColor: '#00000009',
          },
        ]}
      />
    </View>
  )
}
