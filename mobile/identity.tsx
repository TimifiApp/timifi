import { ease, beat, pivot, timings } from './companionMotion'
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
// A white-label build knows only what is needed before sign-in. The rest comes from the server.
export const customer = !personal
  ? (Constants.expoConfig?.extra?.brand as
      { name: string; color?: string; mark: string; server: string } | undefined)
  : undefined
export const primary = personal ? colors.iris : customer?.color || '#335C81'
export const Accent = React.createContext(primary)
const Logo = React.createContext(customer?.mark)
export function Look({
  avatar,
  logo,
  children,
}: {
  avatar: CompanionId
  logo?: string
  children: React.ReactNode
}) {
  return (
    <AvatarContext.Provider value={avatar}>
      <Logo.Provider value={logo || customer?.mark}>{children}</Logo.Provider>
    </AvatarContext.Provider>
  )
}
export const heading = { small: 14, medium: 16, large: 19 }
const openEye =
  'M46.5 30a3.15 3.15 0 0 1 3.1 3.7l-.9 5a3.15 3.15 0 0 1-6.2-1.1l.9-5a3.15 3.15 0 0 1 3.1-2.6Z'

function MovingMark({
  id,
  size,
  accent,
  replay,
}: {
  id: CompanionId
  size: number
  accent: string
  replay: number
}) {
  const [progress, set] = React.useState(0)
  React.useEffect(() => {
    let alive = true,
      reduced = true,
      visible = AppState.currentState !== 'background',
      frame = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const [duration, pause] = timings[id]
    function play() {
      if (!alive || reduced || !visible) return
      let start: number | undefined,
        last = -100
      function draw(now: number) {
        if (!alive || reduced || !visible) return
        start ??= now
        const elapsed = now - start
        if (elapsed >= duration) {
          set(0)
          timer = setTimeout(play, pause)
          return
        }
        if (elapsed - last >= 30) {
          set(elapsed / duration)
          last = elapsed
        }
        frame = requestAnimationFrame(draw)
      }
      frame = requestAnimationFrame(draw)
    }
    function stop() {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
    }
    function reset() {
      stop()
      if (!alive) return
      set(0)
      if (!reduced && visible) timer = setTimeout(play, replay ? 45 : 710)
    }
    const state = AppState.addEventListener('change', (v) => {
      visible = v === 'active'
      reset()
    })
    const update = (v: boolean) => {
      reduced = v
      reset()
    }
    const web = Platform.OS === 'web'
    const query =
      web && typeof window !== 'undefined'
        ? window.matchMedia?.('(prefers-reduced-motion: reduce)')
        : undefined
    const change = () => update(!!query?.matches)
    const listener = web ? null : AccessibilityInfo.addEventListener('reduceMotionChanged', update)
    if (web) {
      change()
      query?.addEventListener?.('change', change)
    } else
      void AccessibilityInfo.isReduceMotionEnabled()
        .then(update)
        .catch(() => {})
    return () => {
      alive = false
      stop()
      state.remove()
      listener?.remove()
      query?.removeEventListener?.('change', change)
    }
  }, [id, replay])
  return <Artwork id={id} size={size} accent={accent} progress={progress} />
}

export function Brand({
  size,
  avatar,
  replay = 0,
  paused = false,
}: {
  size: number
  avatar?: CompanionId
  replay?: number
  paused?: boolean
}) {
  const accent = React.useContext(Accent)
  const value = React.useContext(AvatarContext)
  const logo = React.useContext(Logo)
  const current = avatar || value
  const id = personal && Object.prototype.hasOwnProperty.call(companions, current) ? current : 'timifi'
  if (logo)
    return <Image source={{ uri: logo }} resizeMode="contain" style={{ width: size, height: size }} />
  return size >= 44 && !paused ? (
    <MovingMark key={id} size={size} id={id} accent={accent} replay={replay} />
  ) : (
    <Artwork size={size} id={id} accent={accent} progress={0} />
  )
}
export function Artwork({
  size,
  id,
  accent,
  progress,
}: {
  size: number
  id: CompanionId
  accent: string
  progress: number
}) {
  if (id !== 'timifi') return <Companion id={id} size={size} color={accent} progress={progress} />
  const wink = ease(progress, 0.1, 0.27) - ease(progress, 0.49, 0.7)
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Path
        d="M23.2 4a5.5 5.5 0 0 1 5.4 6.5L27.6 16H42a5 5 0 0 1 0 10H25.8l-2 11.4C21.2 52.3 44.8 55 52.8 41.8a4.4 4.4 0 0 1 7.7 4.2C50.7 68.1 7.2 65.6 12.4 36.4L14.2 26H8a5 5 0 0 1 0-10h8l1.6-7.5A5.5 5.5 0 0 1 23.2 4Z M34.4 30a3.15 3.15 0 0 1 3.1 3.7l-.9 5a3.15 3.15 0 0 1-6.2-1.1l.9-5a3.15 3.15 0 0 1 3.1-2.6Z"
        fill={accent}
      />
      {wink > 0.8 ? (
        <Path
          d="M42.3 36.3 Q45.9 32.4 49.6 36"
          stroke={accent}
          strokeWidth={3}
          strokeLinecap="round"
          fill="none"
        />
      ) : (
        <Path
          d={openEye}
          fill={accent}
          transform={'translate(0 ' + 35 * wink + ') scale(1 ' + (1 - wink) + ')'}
        />
      )}
      {personal ? (
        <Path
          transform={pivot(
            54.8,
            10,
            1 - 0.42 * beat(progress, 0, 0.22, 0.6),
            90 * ease(progress, 0, 0.9),
          )}
          d="M53.9 2.5Q54.9 0 55.8 2.5Q57.1 7.6 62.2 9.1Q64.8 10 62.2 10.9Q57.1 12.4 55.8 17.5Q54.9 20 53.9 17.5Q52.6 12.4 47.5 10.9Q44.9 10 47.5 9.1Q52.6 7.6 53.9 2.5Z"
          fill={accent}
        />
      ) : null}
    </Svg>
  )
}
