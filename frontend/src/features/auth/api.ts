import { apiFetch, getAuthToken, setAuthToken } from '@/lib/utils'

export type AuthCheckResponse = {
  required?: boolean
}

export type AuthLoginResponse = {
  ok?: boolean
  token?: string
  error?: string
}

export function hasAuthToken() {
  return Boolean(getAuthToken())
}

export function persistAuthToken(token: string) {
  setAuthToken(token)
}

export async function checkAuthRequirement() {
  return apiFetch('/auth/check') as Promise<AuthCheckResponse>
}

export async function loginWithPassword(password: string) {
  return apiFetch('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  }) as Promise<AuthLoginResponse>
}
