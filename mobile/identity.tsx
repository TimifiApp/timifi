import React from 'react'
import Constants from 'expo-constants'
import { AccessibilityInfo, AppState, Image, Platform } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { AvatarContext, Companion, companions, type CompanionId } from './Companions'
export const personal = process.env.EXPO_PUBLIC_PERSONAL === '1'
export const colors = {
  iris: '#6C4BE8',
  blue: '#2662CE',
  jade: '#087667',
  rose: '#BD366F',
  graphite: '#384154',
}
export const customer = !personal
  ? (Constants.expoConfig?.extra?.brand as { name: string; color: string; mark: string } | undefined)
  : undefined
export const primary = personal ? colors.iris : customer?.color || '#0a5a4b'
export const Accent = React.createContext(primary)
export const heading = { small: 14, medium: 16, large: 19 }
const openEye =
  'M46.5 30a3.15 3.15 0 0 1 3.1 3.7l-.9 5a3.15 3.15 0 0 1-6.2-1.1l.9-5a3.15 3.15 0 0 1 3.1-2.6Z'

// Animate only the large profile and welcome artwork.
function useWink() {
  const [frame, show] = React.useState(0)
  React.useEffect(() => {
    let mounted = true,
      reduced = true,
      visible = AppState.currentState !== 'background'
    let timer: ReturnType<typeof setTimeout> | undefined
    const frames = [
      [1, 52],
      [2, 165],
      [1, 58],
      [0, 7600],
    ]
    const step = (index: number) => {
      if (!mounted || reduced || !visible) return
      const [pose, delay] = frames[index]
      show(pose)
      timer = setTimeout(() => step((index + 1) % frames.length), delay)
    }
    function reset() {
      clearTimeout(timer)
      if (!mounted) return
      show(0)
      if (!reduced && visible) timer = setTimeout(() => step(0), 1650)
    }
    function setMotion(value: boolean) {
      reduced = value
      reset()
    }
    const state = AppState.addEventListener('change', (v) => {
      visible = v === 'active'
      reset()
    })
    const query =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? window.matchMedia?.('(prefers-reduced-motion: reduce)')
        : null
    const changed = () => setMotion(!!query?.matches)
    const native =
      Platform.OS !== 'web' ? AccessibilityInfo.addEventListener('reduceMotionChanged', setMotion) : null
    if (Platform.OS === 'web') {
      changed()
      query?.addEventListener?.('change', changed)
    } else
      void AccessibilityInfo.isReduceMotionEnabled()
        .then(setMotion)
        .catch(() => {})
    return () => {
      mounted = false
      clearTimeout(timer)
      native?.remove()
      state.remove()
      query?.removeEventListener?.('change', changed)
    }
  }, [])
  return frame
}
function LargeCompanion({ id, size }: { id: Exclude<CompanionId, 'timifi'>; size: number }) {
  const frame = useWink()
  return <Companion id={id} color={React.useContext(Accent)} size={size} blink={frame === 2} />
}
function WinkingEye({ color }: { color: string }) {
  const frame = useWink()
  if (frame === 2)
    return (
      <Path
        d="M42.3 36.3 Q45.9 32.4 49.6 36"
        stroke={color}
        strokeWidth={2.9}
        strokeLinecap="round"
        fill="none"
      />
    )
  return (
    <Path
      d={openEye}
      fill={color}
      transform={frame === 1 ? 'translate(0 15.6) scale(1 0.55)' : undefined}
    />
  )
}

export function Brand({ size, avatar }: { size: number; avatar?: CompanionId }) {
  const accent = React.useContext(Accent)
  const current = React.useContext(AvatarContext)
  const id = avatar || current
  if (personal && id !== 'timifi' && Object.prototype.hasOwnProperty.call(companions, id)) {
    return size >= 44 ? (
      <LargeCompanion id={id} size={size} />
    ) : (
      <Companion id={id} size={size} color={accent} />
    )
  }
  if (customer)
    return (
      <Image
        source={{ uri: customer.mark }}
        resizeMode="contain"
        style={{ width: size, height: size }}
      />
    )
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Path
        d="M23.2 4a5.5 5.5 0 0 1 5.4 6.5L27.6 16H42a5 5 0 0 1 0 10H25.8l-2 11.4C21.2 52.3 44.8 55 52.8 41.8a4.4 4.4 0 0 1 7.7 4.2C50.7 68.1 7.2 65.6 12.4 36.4L14.2 26H8a5 5 0 0 1 0-10h8l1.6-7.5A5.5 5.5 0 0 1 23.2 4Z M34.4 30a3.15 3.15 0 0 1 3.1 3.7l-.9 5a3.15 3.15 0 0 1-6.2-1.1l.9-5a3.15 3.15 0 0 1 3.1-2.6Z"
        fill={accent}
      />
      {size >= 44 ? <WinkingEye color={accent} /> : <Path d={openEye} fill={accent} />}
      {personal ? (
        <Path
          d="M53.9 2.5Q54.9 0 55.8 2.5Q57.1 7.6 62.2 9.1Q64.8 10 62.2 10.9Q57.1 12.4 55.8 17.5Q54.9 20 53.9 17.5Q52.6 12.4 47.5 10.9Q44.9 10 47.5 9.1Q52.6 7.6 53.9 2.5Z"
          fill={accent}
        />
      ) : (
        <Path
          d="M49 5H59L63 10L54 19L45 10Z M46 10H62"
          fill="none"
          stroke="#B57D24"
          strokeWidth={2.6}
          strokeLinejoin="round"
        />
      )}
    </Svg>
  )
}
