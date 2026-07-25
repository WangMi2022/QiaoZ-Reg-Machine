import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const API = import.meta.env.VITE_API_BASE || '/api'
export const API_BASE = API

export function getAuthToken(): string {
  return localStorage.getItem('_auth_token') || ''
}
export function setAuthToken(token: string) {
  if (token) localStorage.setItem('_auth_token', token)
  else localStorage.removeItem('_auth_token')
}

function authHeaders(): Record<string, string> {
  const token = getAuthToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export type ApiRequestInit = RequestInit & {
  timeoutMs?: number
}

function createRequestSignal(sourceSignal: AbortSignal | null | undefined, timeoutMs: number) {
  const controller = new AbortController()
  const forwardAbort = () => controller.abort(sourceSignal?.reason)
  if (sourceSignal?.aborted) forwardAbort()
  else sourceSignal?.addEventListener('abort', forwardAbort, { once: true })
  const timeoutId = window.setTimeout(() => controller.abort(new DOMException('Request timed out', 'TimeoutError')), timeoutMs)
  return {
    signal: controller.signal,
    cleanup: () => {
      window.clearTimeout(timeoutId)
      sourceSignal?.removeEventListener('abort', forwardAbort)
    },
  }
}

async function request(path: string, opts?: ApiRequestInit) {
  const { timeoutMs = 30_000, signal: sourceSignal, ...requestInit } = opts || {}
  const { signal, cleanup } = createRequestSignal(sourceSignal, timeoutMs)
  try {
    return await fetch(API + path, {
      ...requestInit,
      signal,
      headers: { 'Content-Type': 'application/json', ...authHeaders(), ...(requestInit.headers || {}) },
    })
  } catch (error) {
    if (signal.aborted && !sourceSignal?.aborted) throw new Error(`请求超时（${timeoutMs}ms）`)
    throw error
  } finally {
    cleanup()
  }
}

export async function apiFetch(path: string, opts?: ApiRequestInit) {
  const res = await request(path, opts)
  if (res.status === 401 && !path.startsWith('/auth/')) {
    setAuthToken('')
    window.location.reload()
    throw new Error('Unauthorized')
  }
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function apiDownload(path: string, opts?: ApiRequestInit) {
  const res = await request(path, {
    ...opts,
    headers: {
      ...(opts?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(opts?.headers || {}),
    },
  })
  if (res.status === 401) {
    setAuthToken('')
    window.location.reload()
    throw new Error('Unauthorized')
  }
  if (!res.ok) throw new Error(await res.text())
  const blob = await res.blob()
  const disposition = res.headers.get('Content-Disposition') || ''
  const match = disposition.match(/filename\*=UTF-8''([^;]+)|filename="?([^"]+)"?/)
  const filename = decodeURIComponent(match?.[1] || match?.[2] || 'download')
  return { blob, filename }
}

export function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
