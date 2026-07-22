import { apiFetch } from '@/lib/utils'
import type { ProxyRecord } from './model'

export async function listProxies(): Promise<ProxyRecord[]> {
  const data = await apiFetch('/proxies')
  return Array.isArray(data) ? data as ProxyRecord[] : []
}

export function createProxy(url: string, region: string) {
  return apiFetch('/proxies', {
    method: 'POST',
    body: JSON.stringify({ url, region }),
  })
}

export function createProxiesBulk(proxies: string[], region: string) {
  return apiFetch('/proxies/bulk', {
    method: 'POST',
    body: JSON.stringify({ proxies, region }),
  })
}

export function deleteProxy(id: number) {
  return apiFetch(`/proxies/${id}`, { method: 'DELETE' })
}

export function toggleProxy(id: number) {
  return apiFetch(`/proxies/${id}/toggle`, { method: 'PATCH' })
}

export function checkProxies() {
  return apiFetch('/proxies/check', { method: 'POST' })
}
