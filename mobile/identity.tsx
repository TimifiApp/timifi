import React from 'react'
import Constants from 'expo-constants'
import { Image } from 'react-native'
import Svg, { Path } from 'react-native-svg'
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
export function Brand({ size }: { size: number }) {
  const accent = React.useContext(Accent)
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
        d="M23.2 4a5.5 5.5 0 0 1 5.4 6.5L27.6 16H42a5 5 0 0 1 0 10H25.8l-2 11.4C21.2 52.3 44.8 55 52.8 41.8a4.4 4.4 0 0 1 7.7 4.2C50.7 68.1 7.2 65.6 12.4 36.4L14.2 26H8a5 5 0 0 1 0-10h8l1.6-7.5A5.5 5.5 0 0 1 23.2 4Z M34.4 30a3.15 3.15 0 0 1 3.1 3.7l-.9 5a3.15 3.15 0 0 1-6.2-1.1l.9-5a3.15 3.15 0 0 1 3.1-2.6Z M46.5 30a3.15 3.15 0 0 1 3.1 3.7l-.9 5a3.15 3.15 0 0 1-6.2-1.1l.9-5a3.15 3.15 0 0 1 3.1-2.6Z"
        fill={accent}
      />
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
