import React from 'react'
import Svg, { Path, G, Circle, Rect, Ellipse } from 'react-native-svg'
export const companions = {
  timifi: 'تیمیفی',
  robot: 'تیمو',
  orbit: 'مدار',
  spark: 'درخشش',
  pixel: 'پیکسل',
  echo: 'اکو',
  nova: 'نوا',
  pilot: 'خلبان',
} as const
export type CompanionId = keyof typeof companions
export const avatarIds = Object.keys(companions) as CompanionId[]
export const AvatarContext = React.createContext<CompanionId>('timifi')

// The same forward slant and rounded terminals as the Timifi mark.
export function Companion({
  id,
  size,
  blink = false,
  color,
}: {
  id: Exclude<CompanionId, 'timifi'>
  size: number
  blink?: boolean
  color: string
}) {
  const stroke = {
    stroke: color,
    strokeWidth: 6.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  }
  function eyes(y: number, light = false, d = 7, h = 6) {
    const c = light ? 'white' : color
    return (
      <G
        stroke={c}
        strokeWidth={6}
        strokeLinecap="round"
        fill="none"
        transform={'translate(32 ' + y + ')'}
      >
        <Path d={'M' + (-d + 0.6) + ' ' + -h / 2 + 'l-1.2 ' + h} />
        <Path d={blink ? 'M3 1 Q7 -2 11 1' : 'M' + (d + 0.6) + ' ' + -h / 2 + 'l-1.2 ' + h} />
      </G>
    )
  }
  function art() {
    switch (id) {
      case 'robot':
        return (
          <>
            <Path {...stroke} d="M32 16l1-7M5 32v6M59 32v6" />
            <Circle cx={33.5} cy={8} r={5} fill={color} />
            <Rect x={12} y={17} width={40} height={36} rx={14} {...stroke} />
            {eyes(35, false, 6)}
          </>
        )
      case 'orbit':
        return (
          <>
            <Ellipse
              cx={32}
              cy={12}
              rx={17}
              ry={6}
              transform="rotate(-10 32 12)"
              stroke={color}
              strokeWidth={4.8}
              fill="none"
            />
            <Path fill={color} d="M6 40Q7 23 32 23T58 40Q57 57 32 57T6 40Z" />
            {eyes(40, true, 7)}
          </>
        )
      case 'spark':
        return (
          <>
            <Path {...stroke} d="M34 12H24Q9 12 9 28V37Q9 54 31 54T54 35V28" />
            <Path fill={color} d="M50 2Q52 12 62 14Q52 16 50 26Q48 16 38 14Q48 12 50 2" />
            {eyes(32, false, 7, 7)}
          </>
        )
      case 'pixel':
        return (
          <>
            <Path d="M24 9h16M32 10v9M10 28h6v-8h32v8h6v15h-6v8H16v-8h-6z" {...stroke} strokeWidth={6} />
            <Path d={blink ? 'M25 33v6m12-3h5' : 'M25 33v6M39 33v6'} {...stroke} strokeWidth={5.5} />
          </>
        )
      case 'echo':
        return (
          <>
            <Path d="M7 36v-4C7 1 57 1 57 32v6Q57 55 39 55h-5" {...stroke} />
            <Rect x={13} y={23} width={38} height={23} rx={11.5} fill={color} />
            {eyes(34, true, 6, 4)}
          </>
        )
      case 'nova':
        return (
          <>
            <Path
              fill={color}
              d="M7 29Q8 10 32 10T57 29V33Q57 50 37 50H30L18 58Q14 60 14 55V45Q6 41 7 29"
            />
            <Path {...stroke} d="M32 13l3-8" />
            {eyes(30, true, 8, 8)}
          </>
        )
      case 'pilot':
        return (
          <>
            <Path d="M10 31Q11 14 27 13H37Q53 14 54 31M17 48Q31 61 47 48" {...stroke} />
            <Rect x={3} y={22} width={58} height={23} rx={11.5} fill={color} />
            {eyes(33.5, true, 8, 5)}
          </>
        )
    }
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      {art()}
    </Svg>
  )
}
