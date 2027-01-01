import React, { useEffect, useState } from 'react'
import { Platform, StyleSheet, useColorScheme } from 'react-native'
import { File, Paths } from 'expo-file-system'
import { uiAlign, uiRow } from './locale.ts'
import { Accent, primary } from './identity'

export type Mode = 'system' | 'light' | 'dark'
const key = 'timifi.ui.theme'
const web = Platform.OS === 'web'
const file = () => new File(Paths.document, key)
function read(): Mode {
  try {
    const v = web ? localStorage.getItem(key) : file().textSync()
    if (v === 'light' || v === 'dark') return v
  } catch {}
  return 'system'
}

function palette(dark: boolean) {
  const ink = dark ? '#EFF0F8' : '#222332'
  const dim = dark ? '#B4B4BD' : '#616376'
  const edge = dark ? '#2D2D32' : '#E6E6EE'
  const paper = dark ? '#000000' : '#FCFCFE'
  const surface = dark ? '#151518' : '#FFFFFF'
  const muted = dark ? '#222226' : '#F6F7FB'
  const soft = dark ? '#0C0C0E' : '#F8F8FC'

  const red = dark ? '#FF9F9D' : '#AE3643'
  const ok = dark ? '#72D9B8' : '#10735F'
  const amber = dark ? '#FFCA79' : '#99600B'
  const danger = dark ? '#392328' : '#FFF3F2'
  const warning = dark ? '#392F22' : '#FFF5E5'
  const onAccent = dark ? '#121322' : '#FFFFFF'
  const glass = dark ? 'rgba(20,20,23,0.96)' : 'rgba(250,251,255,0.94)'
  const rim = dark ? '#FFFFFF24' : '#FFFFFFCC'
  const inset = dark ? '#FFFFFF0A' : '#FFFFFFCC'
  const fine = dark ? '#FFFFFF16' : '#27294112'
  const hint = dark ? '#767B94' : '#C1C4D3'
  // Keep the selected accent hue. Lift dark brand colors against dark surfaces.
  function accent(color: string) {
    if (!dark || !/^#[a-f0-9]{6}$/i.test(color)) return color
    return color.replace(/[a-f0-9]{2}/gi, (pair) =>
      Math.round(124 + parseInt(pair, 16) * 0.5137)
        .toString(16)
        .padStart(2, '0'),
    )
  }
  const green = accent(primary)
  const tones = {
    error: { icon: 'alert', color: red, back: danger },
    ok: { icon: 'check', color: ok, back: dark ? '#17342E' : '#EDF6F1' },
    info: { icon: 'clock', color: dim, back: muted },
  }
  const fieldFinish = {
    backgroundColor: dark ? '#FFFFFF0D' : '#F5F7FBDF',
    borderTopColor: dark ? '#FFFFFF2C' : '#DDE2ED',
    boxShadow: dark ? 'inset 0 1px 1px #FFFFFF08' : 'inset 0 1px 1px #FFFFFFEE',
  }
  const veil = {
    backgroundColor: dark ? 'rgba(3,4,10,0.76)' : 'rgba(18,22,42,0.41)',
    ...(web && { backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' }),
  }
  const floating = {
    borderColor: dark ? '#515159' : '#D6D8E3',
    borderWidth: 1,
    backgroundColor: surface,
    ...(web
      ? { boxShadow: dark ? '0 20px 64px #00000088' : '0 16px 52px #15193235' }
      : {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 9 },
          shadowOpacity: 0.25,
          shadowRadius: 20,
          elevation: 14,
        }),
  }
  const s = StyleSheet.create({
    row: { flexDirection: uiRow, alignItems: 'center', gap: 9 },
    btn: {
      flexDirection: uiRow,
      gap: 7,
      minHeight: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderColor: edge,
      borderWidth: 1,
      paddingHorizontal: 13,
      paddingVertical: 8,
      borderRadius: 19,
      backgroundColor: surface,
    },
    round: {
      borderWidth: 0,
      backgroundColor: 'transparent',
      borderRadius: 13,
      width: 42,
      height: 44,
      minHeight: 44,
      paddingHorizontal: 0,
      paddingVertical: 0,
    },
    field: {
      borderWidth: 1,
      borderColor: edge,
      ...fieldFinish,
      borderRadius: 17,
      padding: 12,
      textAlign: uiAlign,
      fontFamily: 'Regular',
      fontSize: 16,
      color: ink,
      minHeight: 48,
    },
    card: {
      backgroundColor: surface,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: edge,
      padding: 13,
      gap: 11,
    },
    sub: { color: dim, fontSize: 13 },
    sep: { borderBottomWidth: 1, borderColor: edge, paddingVertical: 9 },
    sheet: {
      ...floating,
      maxWidth: 590,
      alignSelf: 'center',
      width: '100%',
      maxHeight: '87%',
      backgroundColor: surface,
      padding: 20,
      borderTopRightRadius: 27,
      borderTopLeftRadius: 27,
    },
  })
  const ui = StyleSheet.create({
    title: { fontSize: 16, lineHeight: 26 },
    hint: { fontSize: 14, lineHeight: 23, color: dim },
    section: { gap: 11 },
    panel: { padding: 16, gap: 13 },
    sep: { height: 1, backgroundColor: edge },
    field: {
      fontFamily: 'Regular',
      fontSize: 16,
      color: ink,
      textAlign: uiAlign,
      borderRadius: 15,
      borderWidth: 1,
      borderColor: edge,
      minHeight: 51,
      paddingHorizontal: 14,
      paddingVertical: 11,
      ...fieldFinish,
    },
  })

  return {
    dark,
    rail: dark ? '#0B0B0C' : '#F5F6FA',
    control: dark ? '#2A2A2D' : '#FFFFFF',
    controlEdge: dark ? '#47474C' : '#DCDDE5',
    controlFill: dark ? '#404044' : '#ECEEF4',
    ink,
    dim,
    edge,
    paper,
    surface,
    soft,
    muted,
    red,
    ok,
    amber,
    danger,
    warning,
    onAccent,
    glass,
    veil,
    floating,
    rim,
    inset,
    fine,
    hint,
    accent,
    green,
    tones,
    s,
    ui,
  }
}
const light = palette(false)
const night = palette(true)
type Palette = typeof light
const Theme = React.createContext(light)
export const useTheme = () => React.useContext(Theme)
export function themed<T>(build: (p: Palette) => T) {
  const dayStyles = build(light),
    nightStyles = build(night)
  return function useStyles() {
    return useTheme().dark ? nightStyles : dayStyles
  }
}

const Preference = React.createContext<{ mode: Mode; choose: (mode: Mode) => void }>({
  mode: 'system',
  choose: () => {},
})
export const useMode = () => React.useContext(Preference)
const listeners = new Set<(mode: Mode) => void>()
export function ThemeRoot({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState(read)
  const system = useColorScheme()
  const selected = (mode === 'system' ? system : mode) === 'dark' ? night : light
  function choose(next: Mode) {
    try {
      if (web) localStorage.setItem(key, next)
      else {
        const f = file()
        f.create({ overwrite: true })
        f.writeSync(next)
      }
    } catch {}
    for (const listener of listeners) listener(next)
  }
  useEffect(() => {
    listeners.add(setMode)
    const sync = () => setMode(read())
    if (web) window.addEventListener('storage', sync)
    return () => {
      listeners.delete(setMode)
      if (web) window.removeEventListener('storage', sync)
    }
  }, [])
  useEffect(() => {
    if (!web) return
    document.documentElement.style.colorScheme = selected.dark ? 'dark' : 'light'
    document.body.style.backgroundColor = selected.paper
  }, [selected])
  return (
    <Preference.Provider value={{ mode, choose }}>
      <Theme.Provider value={selected}>
        <Accent.Provider value={selected.green}>{children}</Accent.Provider>
      </Theme.Provider>
    </Preference.Provider>
  )
}
