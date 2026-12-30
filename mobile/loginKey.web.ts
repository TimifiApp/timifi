import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser'
import { api, type User } from './net'
export type LoginResult = { token: string; me: User }
export const canUseKey = () =>
  window.isSecureContext &&
  ['timifi.ir', 'staging.timifi.ir'].includes(location.hostname) &&
  browserSupportsWebAuthn()
export async function signInKey() {
  const { id, options } = await api<{
    id: string
    options: Parameters<typeof startAuthentication>[0]['optionsJSON']
  }>('login/options', '', {})
  const response = await startAuthentication({ optionsJSON: options })
  return api<LoginResult>('login/passkey', '', { id, response })
}
export async function registerKey(token: string, code: string) {
  const { id, options } = await api<{
    id: string
    options: Parameters<typeof startRegistration>[0]['optionsJSON']
  }>('access/options', token, { code })
  const response = await startRegistration({ optionsJSON: options })
  await api('access/register', token, { id, response })
}
