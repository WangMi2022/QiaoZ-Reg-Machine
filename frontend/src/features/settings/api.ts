import { invalidateConfigCache, invalidateConfigOptionsCache, invalidatePlatformsCache } from '@/lib/app-data'
import { apiFetch } from '@/lib/utils'
import type {
  HeroSmsBalanceResponse,
  HeroSmsPriceResponse,
  HeroSmsQueryPayload,
  HotmailOutlookImportPayload,
  HotmailOutlookImportResponse,
  PlatformCapabilitiesPayload,
  ProviderSettingTestPayload,
  ProviderSettingTestResponse,
  SolverStatusResponse,
  BitBrowserProfilesResponse,
  ProviderDefinitionPayload,
  ProviderSettingPayload,
  VersionInfo,
} from './model'

export async function saveConfigData(data: Record<string, unknown>) {
  await apiFetch('/config', {
    method: 'PUT',
    body: JSON.stringify({ data }),
  })
  invalidateConfigCache()
}

export function fetchSystemVersion(): Promise<VersionInfo> {
  return apiFetch('/system/version') as Promise<VersionInfo>
}

export async function savePlatformCapabilities(name: string, payload: PlatformCapabilitiesPayload) {
  const result = await apiFetch(`/platforms/${name}/capabilities`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  invalidatePlatformsCache()
  return result
}

export async function resetPlatformCapabilities(name: string) {
  const result = await apiFetch(`/platforms/${name}/capabilities`, { method: 'DELETE' })
  invalidatePlatformsCache()
  return result
}

export function fetchSolverStatus(): Promise<SolverStatusResponse> {
  return apiFetch('/solver/status') as Promise<SolverStatusResponse>
}

export function restartSolver() {
  return apiFetch('/solver/restart', { method: 'POST' })
}

export function listBitBrowserProfiles(): Promise<BitBrowserProfilesResponse> {
  return apiFetch('/bitbrowser/profiles') as Promise<BitBrowserProfilesResponse>
}

export function addBitBrowserProfile(profileId: string) {
  return apiFetch('/bitbrowser/profiles', {
    method: 'POST',
    body: JSON.stringify({ profile_id: profileId }),
  })
}

export function replaceBitBrowserProfiles(profileIds: string[]) {
  return apiFetch('/bitbrowser/profiles', {
    method: 'PUT',
    body: JSON.stringify({ profile_ids: profileIds }),
  })
}

export function deleteBitBrowserProfile(profileId: string) {
  return apiFetch(`/bitbrowser/profiles/${encodeURIComponent(profileId)}`, {
    method: 'DELETE',
  })
}

export function queryHeroSmsBalance(payload: HeroSmsQueryPayload): Promise<HeroSmsBalanceResponse> {
  return apiFetch('/sms/herosms/balance', {
    method: 'POST',
    body: JSON.stringify(payload),
  }) as Promise<HeroSmsBalanceResponse>
}

export function queryHeroSmsPrices(payload: HeroSmsQueryPayload): Promise<HeroSmsPriceResponse> {
  return apiFetch('/sms/herosms/prices', {
    method: 'POST',
    body: JSON.stringify(payload),
  }) as Promise<HeroSmsPriceResponse>
}

export function fetchProviderAsyncOptions(url: string): Promise<unknown> {
  return apiFetch(url)
}

export async function importHotmailOutlookMailboxes(payload: HotmailOutlookImportPayload): Promise<HotmailOutlookImportResponse> {
  const result = await apiFetch('/provider-settings/mailbox/hotmail-outlook/import', {
    method: 'POST',
    body: JSON.stringify(payload),
  }) as HotmailOutlookImportResponse
  invalidateConfigOptionsCache()
  invalidateConfigCache()
  return result
}

export async function saveProviderSettingConfig(payload: ProviderSettingPayload) {
  const result = await apiFetch('/provider-settings', {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  invalidateConfigOptionsCache()
  invalidateConfigCache()
  return result
}

export function testProviderSettingConfig(payload: ProviderSettingTestPayload): Promise<ProviderSettingTestResponse> {
  return apiFetch('/provider-settings/test', {
    method: 'POST',
    body: JSON.stringify(payload),
  }) as Promise<ProviderSettingTestResponse>
}

export async function deleteProviderSettingConfig(id: number) {
  const result = await apiFetch(`/provider-settings/${id}`, { method: 'DELETE' })
  invalidateConfigOptionsCache()
  invalidateConfigCache()
  return result
}

export async function deleteProviderDefinition(id: number) {
  const result = await apiFetch(`/provider-definitions/${id}`, { method: 'DELETE' })
  invalidateConfigOptionsCache()
  return result
}

export async function createProviderSettingConfig(payload: ProviderSettingPayload) {
  const result = await apiFetch('/provider-settings', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  invalidateConfigOptionsCache()
  invalidateConfigCache()
  return result
}

export async function createProviderDefinition(payload: ProviderDefinitionPayload) {
  const result = await apiFetch('/provider-definitions', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  invalidateConfigOptionsCache()
  return result
}

export async function createProviderDefinitionWithSetting(payload: {
  definition: ProviderDefinitionPayload
  setting: ProviderSettingPayload
}) {
  const definition = await createProviderDefinition(payload.definition)
  const setting = await createProviderSettingConfig(payload.setting)
  invalidateConfigOptionsCache()
  invalidateConfigCache()
  return { definition, setting }
}
