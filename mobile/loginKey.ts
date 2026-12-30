import type { User } from './net'
export type LoginResult = { token: string; me: User }
// Native Expo Go doesn't include a passkey provider. Use Authenticator or the browser.
export const canUseKey = () => false
export async function signInKey(): Promise<LoginResult> {
  throw Error('WEB_ONLY')
}
export async function registerKey(_token: string, _code: string): Promise<void> {
  throw Error('WEB_ONLY')
}
