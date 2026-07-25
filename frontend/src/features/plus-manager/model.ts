import type { AccountRecord, JsonRecord, StatusVariant } from '@/features/accounts'
import { escapeCsvField, getAccountOverview, getCashierUrl, getPlanState } from '@/features/accounts'

export type PlusPlanBadge = {
  label: string
  variant: StatusVariant
}

export type PlusCounts = {
  plus: number
  free: number
  expired: number
  bound: number
}

export type PhoneBindResultPhone = {
  phone?: string
  used?: number
  success?: number
  failed?: number
}

export type PhoneBindResult = JsonRecord & {
  success_count?: number
  failure_count?: number
  phones?: PhoneBindResultPhone[]
}

export type CodexOAuthPrompt = JsonRecord & {
  account_id?: number
  email?: string
  auth_url?: string
}

export type RefreshPlanResult = JsonRecord & {
  updated?: number
  success?: number
  timed_out?: number
}

export const PLUS_BROWSER_MODE_OPTIONS = [
  { value: 'camoufox_headed', label: 'Camoufox 前台' },
  { value: 'camoufox_headless', label: 'Camoufox 后台' },
  { value: 'bitbrowser_headed', label: 'BitBrowser 前台' },
  { value: 'bitbrowser_hidden', label: 'BitBrowser 隐藏' },
  { value: 'bitbrowser_headless', label: 'BitBrowser 后台' },
] as const

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : {}
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function asNumber(value: unknown, fallback = 0): number {
  const numberValue = Number(value)
  return Number.isFinite(numberValue) ? numberValue : fallback
}

export function getPlusPlanName(acc: AccountRecord) {
  const overview = getAccountOverview(acc)
  return asString(overview.plan_name)
    || acc.plan_name
    || asString(overview.plan)
    || asString(overview.membership_type)
    || ''
}

export function getPlusPaidVia(acc: AccountRecord) {
  return asString(getAccountOverview(acc).paid_via)
}

export function isPlusPhoneBound(acc: AccountRecord) {
  const binding = asRecord(getAccountOverview(acc).phone_binding)
  return binding.status === 'bound'
}

export function isPlusAccount(acc: AccountRecord) {
  const overview = getAccountOverview(acc)
  const chips = Array.isArray(overview.chips) ? overview.chips.join(' ') : ''
  const planText = [
    getPlanState(acc),
    getPlusPlanName(acc),
    overview.plan,
    overview.membership_type,
    chips,
  ].join(' ').toLowerCase()
  if (planText.includes('plus') || planText.includes('team')) return true
  if (getPlanState(acc) === 'subscribed') return true
  if (getCashierUrl(acc)) return true
  if (planText.includes('free') || planText.includes('expired')) return true
  return false
}

export function getPlusPlanBadge(acc: AccountRecord): PlusPlanBadge {
  const ps = String(getPlanState(acc)).toLowerCase()
  const overview = getAccountOverview(acc)
  const chips = Array.isArray(overview.chips) ? overview.chips.join(' ').toLowerCase() : ''
  if (ps === 'subscribed' || chips.includes('plus')) return { label: 'Plus', variant: 'success' }
  if (chips.includes('team')) return { label: 'Team', variant: 'success' }
  if (ps === 'expired' || chips.includes('expired')) return { label: 'Expired', variant: 'warning' }
  if (ps === 'free' || chips.includes('free')) return { label: 'Free', variant: 'secondary' }
  return { label: ps || 'unknown', variant: 'secondary' }
}

export function buildPlusCounts(accounts: AccountRecord[]): PlusCounts {
  return accounts.reduce<PlusCounts>((counts, account) => {
    const badge = getPlusPlanBadge(account).label.toLowerCase()
    if (badge === 'plus' || badge === 'team') counts.plus += 1
    else if (badge === 'free') counts.free += 1
    else if (badge === 'expired') counts.expired += 1
    if (isPlusPhoneBound(account)) counts.bound += 1
    return counts
  }, { plus: 0, free: 0, expired: 0, bound: 0 })
}

export function buildPlusCsv(accounts: AccountRecord[]) {
  const header = 'email,password,plan_state,plan_name,paid_via,cashier_url,created_at'
  const rows = accounts.map((account) => [
    account.email,
    account.password,
    getPlanState(account),
    getPlusPlanName(account),
    getPlusPaidVia(account),
    getCashierUrl(account),
    account.created_at,
  ].map(escapeCsvField).join(','))
  return [header, ...rows].join('\n')
}

export function extractPhoneBindResult(task: { result?: unknown; data?: unknown }): PhoneBindResult | null {
  const result = asRecord(task.result)
  const data = result.data ?? task.data
  if (!data || typeof data !== 'object') return null
  const candidate = asRecord(data)
  const phones = Array.isArray(candidate.phones)
    ? candidate.phones
      .filter(item => item && typeof item === 'object' && !Array.isArray(item))
      .map(item => {
        const phone = asRecord(item)
        return {
          phone: asString(phone.phone),
          used: asNumber(phone.used),
          success: asNumber(phone.success),
          failed: asNumber(phone.failed),
        }
      })
    : []
  return {
    ...candidate,
    success_count: asNumber(candidate.success_count),
    failure_count: asNumber(candidate.failure_count),
    phones,
  }
}

export function getTaskStartId(value: { task_id?: string; id?: string } | null | undefined) {
  return String(value?.task_id || value?.id || '')
}

export { getCashierUrl, getPlanState } from '@/features/accounts'
