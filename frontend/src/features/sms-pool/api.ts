import { apiFetch } from '@/lib/utils'
import type { SmsPoolBlacklistItem } from './model'

export async function listSmsPoolBlacklist(): Promise<SmsPoolBlacklistItem[]> {
  const data = await apiFetch('/sms-pool/blacklist')
  return Array.isArray(data?.items) ? data.items as SmsPoolBlacklistItem[] : []
}

export function restoreSmsPoolPhone(phone: string) {
  return apiFetch(`/sms-pool/blacklist/${encodeURIComponent(phone)}`, { method: 'DELETE' })
}

export function clearSmsPoolBlacklist() {
  return apiFetch('/sms-pool/blacklist', { method: 'DELETE' })
}
