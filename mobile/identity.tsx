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
        d="M24 6h12l-2.6 12h12l-1 4.7a9.2 9.2 0 0 1-9 7.3h-4.6l-2.4 11.1c-.8 3.7.9 6 4.6 6 3.4 0 7.2-1.6 10.7-5.4l6.3 7.7c-5.4 6.7-12 9.8-20.1 9.8-11 0-17.3-7.4-14.8-18.8l2.2-10.4H6l.9-4.2A9.8 9.8 0 0 1 16.5 18h3.4l1.9-9A3.6 3.6 0 0 1 24 6Z"
        fill={accent}
      />
      {personal ? (
        <Path
          d="M53 3Q54 10.8 61 13Q63 13.6 61 14.2Q54.5 16 53 24Q52.5 26 51.9 24Q50.4 16.6 44 14.3Q42 13.6 44 12.9Q50.4 10.9 51.9 3Q52.5 1.4 53 3Z"
          fill={accent}
        />
      ) : (
        <Path
          transform="translate(8.6 -1.1) scale(.86)"
          d="M46 7h11l5 6-10.5 11L41 13z M42 13h19"
          fill="none"
          stroke="#B57D24"
          strokeWidth={3}
          strokeLinejoin="round"
        />
      )}
    </Svg>
  )
}
