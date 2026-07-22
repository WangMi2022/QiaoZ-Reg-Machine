export type JsonRecord = Record<string, unknown>

export type AccountRecord = JsonRecord & {
  id: number
  platform?: string
  email: string
  password?: string
  created_at?: string
  lifecycle_status?: string
  display_status?: string
  plan_state?: string
  validity_status?: string
  primary_token?: string
  cashier_url?: string
  plan_name?: string
  overview?: unknown
  display_summary?: unknown
  provider_resources?: unknown
  provider_accounts?: unknown
  credentials?: unknown
}

export type DisplayMetric = JsonRecord & {
  key?: string
  label?: string
  value?: unknown
  sub?: string
  tone?: string
  percent?: number
}

export type DisplayWarning = JsonRecord & {
  key?: string
  tone?: string
  message?: string
}

export type DisplayBadge = JsonRecord & {
  label?: string
}

export type DisplaySection = JsonRecord & {
  key?: string
  title?: string
  items?: unknown
}

export type CredentialRecord = JsonRecord & {
  scope?: string
  key?: string
  credential_type?: string
  value?: unknown
}

export type ProviderAccountRecord = JsonRecord & {
  provider_name?: string
  provider_type?: string
  login_identifier?: string
  credentials?: unknown
}

export type VerificationMailbox = {
  provider?: string
  email?: string
  account_id?: string
}

export type StatusVariant = 'default' | 'success' | 'warning' | 'danger' | 'secondary'

export const STATUS_VARIANT: Record<string, StatusVariant> = {
  registered: 'default',
  trial: 'success',
  subscribed: 'success',
  expired: 'warning',
  invalid: 'danger',
  free: 'secondary',
  eligible: 'secondary',
  valid: 'success',
  unknown: 'secondary',
}

export const BROWSER_MODE_OPTIONS = [
  { value: 'camoufox_headed', label: 'Camoufox Headed' },
  { value: 'camoufox_headless', label: 'Camoufox Headless' },
  { value: 'bitbrowser_headed', label: 'BitBrowser Headed' },
  { value: 'bitbrowser_hidden', label: 'BitBrowser Hidden' },
  { value: 'bitbrowser_headless', label: 'BitBrowser Headless' },
] as const

export const ACCOUNT_TOOL_BUTTON_CLASS = 'h-8 shrink-0 whitespace-nowrap bg-transparent'

export type AccountToolbarStats = {
  trial: number
  subscribed: number
  invalid: number
  linkedCashier: number
}

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : {}
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined
}

function asRecordArray<T extends JsonRecord>(value: unknown): T[] {
  return Array.isArray(value) ? value.filter(item => item && typeof item === 'object') as T[] : []
}

export function getAccountOverview(acc: AccountRecord): JsonRecord {
  return asRecord(acc.overview)
}

export function getDisplaySummary(acc: AccountRecord): JsonRecord {
  return asRecord(acc.display_summary)
}

export function getVerificationMailbox(acc: AccountRecord): VerificationMailbox | null {
  const providerResources = asRecordArray<JsonRecord>(acc.provider_resources)
  const normalized = providerResources.find(item => item.resource_type === 'mailbox')
  if (!normalized) return null
  return {
    provider: asString(normalized.provider_name),
    email: asString(normalized.handle) || asString(normalized.display_name),
    account_id: asString(normalized.resource_identifier),
  }
}

export function getLifecycleStatus(acc: AccountRecord): string {
  return asString(asRecord(getDisplaySummary(acc).status).lifecycle) || acc.lifecycle_status || 'registered'
}

export function getDisplayStatus(acc: AccountRecord): string {
  return asString(asRecord(getDisplaySummary(acc).status).display) || acc.display_status || acc.plan_state || getLifecycleStatus(acc)
}

export function getPlanState(acc: AccountRecord): string {
  return asString(asRecord(getDisplaySummary(acc).status).plan_state) || acc.plan_state || asString(getAccountOverview(acc).plan_state) || 'unknown'
}

export function getValidityStatus(acc: AccountRecord): string {
  return asString(asRecord(getDisplaySummary(acc).status).validity) || acc.validity_status || asString(getAccountOverview(acc).validity_status) || 'unknown'
}

export function getCompactStatusMeta(acc: AccountRecord): string {
  const summary = getDisplaySummary(acc)
  const primaryMetrics = asRecordArray<DisplayMetric>(summary.primary_metrics)
  if (primaryMetrics.length > 0) {
    return primaryMetrics.slice(0, 2).map((item) => {
      const sub = item.sub ? ` · ${item.sub}` : ''
      return `${item.label || ''}:${item.value || '-'}${sub}`
    }).join(' / ')
  }
  const overview = getAccountOverview(acc)
  const parts = [
    `生命周期:${getLifecycleStatus(acc)}`,
    `套餐:${getPlanState(acc)}`,
    `有效:${getValidityStatus(acc)}`,
  ]
  const remainingCredits = overview.remaining_credits
  const usageTotal = overview.usage_total
  if (remainingCredits || usageTotal) {
    parts.push(`额度:${remainingCredits || '-'} / 已用:${usageTotal || '-'}`)
  }
  return parts.join(' / ')
}

export function getPrimaryMetrics(acc: AccountRecord): DisplayMetric[] {
  return asRecordArray<DisplayMetric>(getDisplaySummary(acc).primary_metrics)
}

export function getSecondaryMetrics(acc: AccountRecord): DisplayMetric[] {
  return asRecordArray<DisplayMetric>(getDisplaySummary(acc).secondary_metrics)
}

export function getDisplayWarnings(acc: AccountRecord): DisplayWarning[] {
  return asRecordArray<DisplayWarning>(getDisplaySummary(acc).warnings)
}

export function getDisplayBadges(acc: AccountRecord): DisplayBadge[] {
  return asRecordArray<DisplayBadge>(getDisplaySummary(acc).badges)
}

export function getDisplaySections(acc: AccountRecord): DisplaySection[] {
  return asRecordArray<DisplaySection>(getDisplaySummary(acc).sections)
}

export function getProviderAccounts(acc: AccountRecord): ProviderAccountRecord[] {
  return asRecordArray<ProviderAccountRecord>(acc.provider_accounts)
}

export function getCredentials(acc: AccountRecord): CredentialRecord[] {
  return asRecordArray<CredentialRecord>(acc.credentials)
}

export function getCashierUrl(acc: AccountRecord): string {
  const overview = getAccountOverview(acc)
  return asString(overview.cashier_url) || acc.cashier_url || ''
}

export function getPrimaryToken(acc: AccountRecord): string {
  if (acc.primary_token) return acc.primary_token
  const credential = getCredentials(acc).find(item => item.scope === 'platform' && item.credential_type === 'token' && item.value)
  return asString(credential?.value)
}


export function getAccountToolbarStats(accounts: AccountRecord[]): AccountToolbarStats {
  return accounts.reduce<AccountToolbarStats>((stats, account) => {
    if (getPlanState(account) === 'trial') stats.trial += 1
    if (getPlanState(account) === 'subscribed') stats.subscribed += 1
    if (getValidityStatus(account) === 'invalid' || getLifecycleStatus(account) === 'invalid') stats.invalid += 1
    if (getCashierUrl(account)) stats.linkedCashier += 1
    return stats
  }, { trial: 0, subscribed: 0, invalid: 0, linkedCashier: 0 })
}

export function escapeCsvField(value: unknown): string {
  const text = value == null ? '' : String(value)
  if (!/[",\n\r]/.test(text)) return text
  return `"${text.replace(/"/g, '""')}"`
}

export function formatResultValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '-'
  if (typeof value === 'boolean') return value ? '是' : '否'
  return String(value)
}

export function normalizePercent(value: unknown): number | null {
  const numberValue = asNumber(value)
  if (numberValue === undefined) return null
  return Math.max(0, Math.min(100, numberValue))
}
