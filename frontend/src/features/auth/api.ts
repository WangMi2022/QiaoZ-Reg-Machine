import { apiFetch, getAuthToken, setAuthToken } from '@/lib/utils'

export type AuthCheckResponse = {
  required?: boolean
}

export type AuthLoginResponse = {
  ok?: boolean
  token?: string
  error?: string
}

let authRequirementRequest: Promise<AuthCheckResponse> | null = null

export function hasAuthToken() {
  return Boolean(getAuthToken())
}

export function persistAuthToken(token: string) {
  setAuthToken(token)
}

export function checkAuthRequirement() {
  if (!authRequirementRequest) {
    authRequirementRequest = (apiFetch('/auth/check', { timeoutMs: 1_500 }) as Promise<AuthCheckResponse>)
      .catch(error => {
        authRequirementRequest = null
        throw error
      })
  }
  return authRequirementRequest
}

export async function loginWithPassword(password: string) {
  return apiFetch('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  }) as Promise<AuthLoginResponse>
}
