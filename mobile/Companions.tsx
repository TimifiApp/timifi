import { tr } from './locale.ts'
import { beat, ease, pivot } from './companionMotion'
import React from 'react'
import Svg, { Path, G, Circle, Rect } from 'react-native-svg'
export const companions = {
  timifi: tr('تیمیفی'),
  robot: tr('تیمو'),
  orbit: tr('مدار'),
  spark: tr('درخشش'),
  pixel: tr('پیکسل'),
  echo: tr('اکو'),
  nova: tr('نوا'),
  pilot: tr('خلبان'),
} as const
export type CompanionId = keyof typeof companions
export const avatarIds = Object.keys(companions) as CompanionId[]
export const AvatarContext = React.createContext<CompanionId>('timifi')

const white = '#fff'
const turn = 2 * Math.PI
function star(x: number, y: number, r: number, color: string, spin = 0) {
  return (
    <Path
      fill={color}
      transform={'translate(' + x + ' ' + y + ') rotate(' + spin + ') scale(' + r / 10 + ')'}
      d="M-1-9Q0-11 1-9Q2-2 9-1Q11 0 9 1Q2 2 1 9Q0 11-1 9Q-2 2-9 1Q-11 0-9-1Q-2-2-1-9"
    />
  )
}
export function Companion({
  id,
  size,
  color,
  progress: t = 0,
}: {
  id: Exclude<CompanionId, 'timifi'>
  size: number
  color: string
  progress?: number
}) {
  const line = {
    stroke: color,
    strokeWidth: 6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  }
  function eyes(x: number, y: number, gap = 7, h = 6, c = white, smile = 0) {
    const pair = [-gap, gap]
    return (
      <G
        transform={'translate(' + x + ' ' + y + ')'}
        stroke={c}
        strokeWidth={5.7 - 1.6 * smile}
        fill="none"
        strokeLinecap="round"
      >
        {pair.map((o) => (
          <Path
            key={o}
            d={
              'M' +
              (o + 0.65 - 4 * smile) +
              ' ' +
              (-h / 2 + (h / 2 + 1) * smile) +
              ' Q' +
              (o + 0.1) +
              ' ' +
              -6 * smile +
              ' ' +
              (o - 0.65 + 4 * smile) +
              ' ' +
              (h / 2 + (1 - h / 2) * smile)
            }
          />
        ))}
      </G>
    )
  }
  function art() {
    switch (id) {
      case 'robot': {
        // A curious head tilt, followed by the overshoot of a spring aerial.
        const look = ease(t, 0, 0.29) - ease(t, 0.56, 0.85)
        const tilt = 12 * look - 4 * beat(t, 0.7, 0.86, 1)
        const antenna =
          35 -
          9 * beat(t, 0, 0.18, 0.42) +
          7 * beat(t, 0.2, 0.4, 0.61) +
          11 * beat(t, 0.58, 0.75, 0.91) -
          4 * beat(t, 0.78, 0.91, 1)
        return (
          <G transform={'rotate(' + tilt + ' 32 36)'}>
            <Path {...line} strokeWidth={4.6} d={'M32 18Q32 13 ' + antenna + ' 8'} />
            <Circle cx={antenna} cy={8} r={4.8} fill={color} />
            <Path {...line} d="M5.5 32v7M58.5 32v7" />
            <Rect x={12.5} y={17} width={39} height={37} rx={14} {...line} />
            {eyes(32 + 3.3 * look, 33 - 1.6 * look, 6.7, 5.4, color)}
            <Path
              {...line}
              transform={'translate(' + 3 * look + ' 0)'}
              strokeWidth={3.4}
              d="M28 43q4 4 8 0"
            />
          </G>
        )
      }
      case 'orbit': {
        // The moon passes behind the bot for the far half of its orbit.
        const angle = turn * ease(t, 0, 1) - 0.18,
          x = 28 * Math.cos(angle),
          depth = Math.sin(angle)
        const moon = (
          <Circle
            cx={x}
            cy={depth * 12}
            r={4.7 + depth}
            stroke={white}
            strokeWidth={1.8}
            fill={color}
          />
        )
        return (
          <G transform={'translate(32 ' + (33 - 3 * beat(t, 0, 0.52, 1)) + ')'}>
            <G transform="rotate(-23)">
              <Path d="M-28 0C-28-16 28-16 28 0" {...line} strokeWidth={3.6} />
              {depth < 0 && moon}
            </G>
            <Circle cx={0} cy={0} r={19.5} fill={color} />
            {eyes(2.6 * Math.cos(angle), -3 + 2 * depth, 6.4, 5)}
            <G transform="rotate(-23)">
              <Path d="M-17 7Q0 14 17 7" stroke={white} strokeWidth={4} fill="none" />
              <Path d="M-28 0C-28 17 28 17 28 0" {...line} strokeWidth={3.5} />
              {depth >= 0 && moon}
            </G>
          </G>
        )
      }
      case 'spark': {
        const flash = ease(t, 0.08, 0.31) - ease(t, 0.67, 0.92),
          flick = beat(t, 0, 0.2, 0.43) + 0.6 * beat(t, 0.53, 0.72, 1)
        return (
          <>
            <Path
              d="M10 30L9 11Q9 7 13 9L28 22Z"
              fill={color}
              transform={'rotate(' + -17 * flick + ' 17 24)'}
            />
            <Path
              d="M39 23L52 10Q55 7 55 12L54 30Z"
              fill={color}
              transform={'rotate(' + 17 * flick + ' 47 24)'}
            />
            <Path {...line} d="M7 34Q7 18 32 18T57 34Q57 50 32 56Q7 50 7 34Z" />
            <Rect fill={color} x={14} y={26} width={36} height={19} rx={9.5} />
            {flash < 0.45 ? (
              eyes(32, 35.5, 7, 4 - 7 * flash)
            ) : (
              <>
                {star(25, 35.5, 7 * flash, white, 90 * flash)}
                {star(39, 35.5, 7 * flash, white, 90 * flash)}
              </>
            )}
            {star(32, 9, 6 + 2 * flick, color, 180 * ease(t, 0, 1))}
          </>
        )
      }
      case 'pixel': {
        const step = Math.round(20 * t) / 20
        const jump = Math.max(0, 1 - ((step - 0.39) / 0.24) ** 2)
        const squash = beat(step, 0, 0.12, 0.24) + beat(step, 0.56, 0.69, 0.82)
        const wave = Math.round(3 * (jump + 0.48 * beat(step, 0.75, 0.85, 1))) * 4
        return (
          <G transform={'translate(0 ' + (-Math.round(jump * 10) + Math.round(squash * 4)) + ')'}>
            <Path
              fill={color}
              d="M14 17h36v6h6v22h-7v6H15v-6H8V23h6zM17 50h9v6h-9zM38 50h9v6h-9z"
            />
            <Path
              fill={color}
              transform={'translate(0 ' + -wave + ')'}
              d="M1 31h5v10H1zM58 31h5v10h-5z"
            />
            {step >= 0.3 && step <= 0.73 ? (
              <Path fill={white} d="M21 26h8v4h6v-4h8v10h-5v4h-4v4h-4v-4h-4v-4h-5z" />
            ) : (
              <Path fill={white} d="M21 28h6v11h-6zM37 28h6v11h-6z" />
            )}
          </G>
        )
      }
      case 'echo': {
        const sound = ease(t, 0, 0.14) - ease(t, 0.8, 1)
        return (
          <>
            <Path {...line} strokeWidth={5.4} d="M8 34C8 2 56 2 56 34" />
            <Rect x={13.5} y={21} width={37} height={31} rx={13} fill={color} />
            <Path {...line} strokeWidth={6.8} d="M6 32v9M58 32v9" />
            {[0, 1, 2, 3, 4].map((i) => {
              const amp =
                1.5 + (i === 2 ? 7 : 5) * (0.5 + 0.5 * Math.sin(turn * (t * 3.5 - i * 0.24)))
              const open = i === 1 || i === 3
              const h = (open ? 3 : 0) * (1 - sound) + amp * sound
              return (
                <Path
                  key={i}
                  d={
                    'M' +
                    (32 + (i - 2) * 6 + 0.6 * (1 - sound)) +
                    ' ' +
                    (36.5 - h) +
                    'l' +
                    -1.2 * (1 - sound) +
                    ' ' +
                    h * 2
                  }
                  stroke={white}
                  opacity={open ? 1 : sound}
                  strokeWidth={open ? 5.6 - 1.7 * sound : 3.9}
                  strokeLinecap="round"
                />
              )
            })}
          </>
        )
      }
      case 'nova': {
        const smile = ease(t, 0.1, 0.36) - ease(t, 0.68, 0.95)
        const puff = beat(t, 0, 0.13, 0.32)
        return (
          <>
            <G
              transform={
                'translate(0 ' + (3 * puff - 2 * smile) + ') rotate(' + -7 * smile + ' 28 40)'
              }
            >
              <Path
                fill={color}
                d="M5 32C5 20 14 13 29 13C44 13 53 20 53 32C53 44 45 51 30 51H27L15 58Q11 60 12 55L13 47Q5 43 5 32"
              />
              {eyes(29, 32, 7.4, 7, white, smile)}
            </G>
            {[0, 1, 2].map((i) => {
              const p = ease(t, 0.12 + i * 0.16, 0.54 + i * 0.16)
              const radius =
                i === 0
                  ? 4.8 * (1 - 0.65 * beat(t, 0.05, 0.46, 0.96))
                  : 4 * beat(t, 0.1 + i * 0.16, 0.28 + i * 0.16, 0.55 + i * 0.16)
              return radius > 0 ? (
                <Circle
                  key={i}
                  cx={53 + 5 * Math.sin(p * Math.PI)}
                  cy={i === 0 ? 10 : 25 - 20 * p}
                  r={radius}
                  fill={color}
                />
              ) : null
            })}
          </>
        )
      }
      case 'pilot': {
        const fly = ease(t, 0.18, 0.48) - ease(t, 0.6, 0.92)
        const spin = Math.cos(turn * 3 * ease(t, 0, 1))
        return (
          <G
            transform={
              'translate(0 ' +
              (2 * beat(t, 0, 0.13, 0.27) - 6 * fly) +
              ') rotate(' +
              -9 * fly +
              ' 32 32)'
            }
          >
            <Path {...line} strokeWidth={5} d="M32 24v-12M16 46Q32 65 48 46" />
            <G transform={'translate(32 12) scale(' + (0.06 + 0.94 * Math.abs(spin)) + ' 1)'}>
              <Path fill={color} d="M0 0Q-22-10-19 0Q-18 5 0 0Q22 10 19 0Q18-5 0 0" />
            </G>
            <Circle cx={32} cy={12} r={4.1} fill={color} />
            <Path
              fill={color}
              d="M4 34Q4 21 18 21H46Q60 21 60 34Q60 46 49 46H43Q36 46 32 40Q28 46 21 46H15Q4 46 4 34"
            />
            {eyes(32 + 3 * fly, 33 - 2 * fly, 10.8, 5)}
            <Path {...line} opacity={fly} strokeWidth={3.6} d="M11 50l-2 6M50 50l-2 8M18 56l-1 4" />
          </G>
        )
      }
    }
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      {art()}
    </Svg>
  )
}
