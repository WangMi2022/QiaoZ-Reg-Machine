import type { AccountRecord, JsonRecord } from '@/features/accounts'
import { getAccountOverview, getDisplaySummary, getLifecycleStatus, getPlanState } from '@/features/accounts'

export type GoPayAccountRow = AccountRecord & {
  user_id?: string
  extra?: unknown
}

export type GoPaySource = 'auto' | 'pool' | 'register'

export type GoPayPaymentPayload = JsonRecord & {
  chatgpt_account_ids: number[]
  gopay_account_id: number
  country: string
  currency: string
  checkout_mode: string
  envelope_url: string
  concurrency: number
  grab_timeout: number
  midtrans_url_override: string
  herosms_api_key: string
  gopay_source: GoPaySource
  auto_register_gopay: boolean
  gopay_pin: string
  sms_provider: string
  sms_providers?: string[]
  sms_provider_fallbacks?: string[]
  sms_provider_only_selected?: boolean
  smspool_api_key: string
  smsbower_api_key: string
  smsapi_url: string
  smsapi_phone: string
  max_price: string
  capture_payment: boolean
  use_stripe_init: boolean
  use_short_link: boolean
  auto_rebind: boolean
  rebind_provider: string
  rebind_sms_key: string
  rebind_country: string
  rebind_service: string
  register_count?: number
}

export type GoPayRegisterPayload = JsonRecord & {
  gopay_pin: string
  envelope_url: string
  sms_provider: string
  sms_providers?: string[]
  sms_provider_fallbacks?: string[]
  sms_provider_only_selected?: boolean
  smspool_api_key: string
  smsbower_api_key: string
  smsapi_url: string
  smsapi_phone: string
  herosms_api_key: string
  max_price: string
  auto_rebind: boolean
  rebind_provider: string
  rebind_sms_key: string
  rebind_country: string
  rebind_service: string
}

export const GOPAY_BROWSER_MODE_OPTIONS = [
  { value: 'camoufox_headed', label: 'Camoufox 前台' },
  { value: 'camoufox_headless', label: 'Camoufox 后台' },
  { value: 'bitbrowser_headed', label: 'BitBrowser 前台' },
  { value: 'bitbrowser_hidden', label: 'BitBrowser 隐藏' },
  { value: 'bitbrowser_headless', label: 'BitBrowser 后台' },
] as const

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : {}
}

function firstFiniteNumber(values: unknown[]) {
  for (const value of values) {
    const numberValue = Number(value)
    if (Number.isFinite(numberValue)) return numberValue
  }
  return 0
}

function firstString(values: unknown[]) {
  for (const value of values) {
    if (typeof value === 'string' && value) return value
  }
  return ''
}

export function getGoPayLifecycleStatus(acc: GoPayAccountRow) {
  return getLifecycleStatus(acc)
}

export function getGoPayPlanState(acc: GoPayAccountRow) {
  return getPlanState(acc)
}

export function getGoPayBalanceRp(acc: GoPayAccountRow) {
  const overview = getAccountOverview(acc)
  const summary = getDisplaySummary(acc)
  const extra = asRecord(acc.extra)
  return firstFiniteNumber([overview.balance_rp, summary.balance_rp, extra.balance_rp])
}

export function getGoPayPhone(acc: GoPayAccountRow) {
  const overview = getAccountOverview(acc)
  const extra = asRecord(acc.extra)
  return firstString([overview.phone, extra.phone, acc.email])
}

export function getGoPayCashierUrl(acc: GoPayAccountRow) {
  return acc.cashier_url || String(getAccountOverview(acc).cashier_url || '')
}

export function getTaskStartId(value: { task_id?: string; id?: string } | null | undefined) {
  return String(value?.task_id || value?.id || '')
}
