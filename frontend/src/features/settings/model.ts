export type JsonRecord = Record<string, unknown>

export type VersionInfo = {
  current: string
  latest: {
    tag: string
    html_url: string
    name: string
    body: string
    published_at: string
  } | null
  has_update: boolean
}

export type PlatformCapabilitiesPayload = {
  supported_executors?: string[]
  supported_identity_modes?: string[]
  supported_oauth_providers?: string[]
  capabilities?: string[]
}

export type HeroSmsQueryPayload = {
  api_key?: string
  service?: string
  country?: string
  proxy?: string
}

export type HeroSmsBalanceResponse = {
  balance?: number | string
}

export type HeroSmsPriceResponse = {
  prices?: Record<string, Record<string, { cost?: unknown; count?: unknown }>>
}

export type HotmailOutlookImportPayload = {
  text: string
  mode: 'append' | 'replace'
  set_default: boolean
  allow_reuse: boolean
}

export type HotmailOutlookImportResponse = JsonRecord & {
  message?: string
  imported?: number
  total?: number
}

export type ProviderSettingPayload = {
  id?: number
  provider_type: string
  provider_key: string
  display_name: string
  auth_mode: string
  enabled: boolean
  is_default: boolean
  config: Record<string, string>
  auth: Record<string, string>
  metadata: JsonRecord
}

export type ProviderDefinitionPayload = {
  provider_type: string
  provider_key: string
  label: string
  description: string
  driver_type: string
  enabled: boolean
  default_auth_mode: string
  metadata: JsonRecord
}

export type SolverStatusResponse = {
  running?: boolean
}

export type BitBrowserProfileItem = {
  profile_id: string
  in_use: number
}

export type BitBrowserProfilesResponse = {
  items?: BitBrowserProfileItem[]
}

export type ProviderSettingTestPayload = {
  provider_type: string
  provider_key: string
  config: Record<string, string>
  auth: Record<string, string>
}

export type ProviderSettingTestResponse = {
  ok: boolean
  message?: string
  error?: string
}

export function normalizeVersionLabel(value: string, unknownLabel: string) {
  const version = String(value || '').trim()
  if (!version || version === '?') return unknownLabel
  return version.startsWith('v') ? version : `v${version}`
}

export function createUnavailableVersionInfo(): VersionInfo {
  return { current: '', latest: null, has_update: false }
}
