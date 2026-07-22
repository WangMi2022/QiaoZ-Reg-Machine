import type { ProviderOption, ProviderSetting } from '@/lib/config-options'
import type { CategoryKey, EmailGroupCategory } from './model'

export const EMAIL_GROUP_CATEGORY_MAILBOX_MAP_KEY = 'email_group_category_mailbox_map'

export type CategoryMailboxProviderMap = Partial<Record<CategoryKey, string[]>>

export type CategoryMailboxServiceOption = {
  provider_key: string
  display_name?: string
  catalog_label?: string
  label?: string
  description?: string
  category?: string
  enabled?: boolean
  is_default?: boolean
}

function uniqueProviderKeys(keys: string[]) {
  const seen = new Set<string>()
  const result: string[] = []
  keys.forEach((key) => {
    const value = String(key || '').trim()
    if (!value || seen.has(value)) return
    seen.add(value)
    result.push(value)
  })
  return result
}

export function normalizeProviderKeyList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return uniqueProviderKeys(value.map(item => String(item || '').trim()))
  }
  const text = String(value || '').trim()
  if (!text) return []
  if (text.startsWith('[')) {
    try {
      return normalizeProviderKeyList(JSON.parse(text))
    } catch {
      return uniqueProviderKeys([text])
    }
  }
  return uniqueProviderKeys(
    text
      .split(',')
      .map(item => item.trim())
      .filter(Boolean),
  )
}

export function parseCategoryMailboxProviderMap(value: unknown): CategoryMailboxProviderMap {
  if (!value) return {}
  try {
    const payload = typeof value === 'string' ? JSON.parse(value) : value
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return {}
    const result: CategoryMailboxProviderMap = {}
    Object.entries(payload as Record<string, unknown>).forEach(([category, provider]) => {
      const key = String(category || '').trim() as CategoryKey
      const providerKeys = normalizeProviderKeyList(provider)
      if (key && providerKeys.length > 0) result[key] = providerKeys
    })
    return result
  } catch {
    return {}
  }
}

export function serializeCategoryMailboxProviderMap(value: CategoryMailboxProviderMap) {
  const payload = Object.fromEntries(
    Object.entries(value)
      .map(([category, providers]) => [category, normalizeProviderKeyList(providers)])
      .filter(([, providers]) => providers.length > 0),
  )
  return JSON.stringify(payload)
}

export function getProviderDisplayName(providerKey: string, providers: CategoryMailboxServiceOption[]) {
  const provider = providers.find(item => item.provider_key === providerKey)
  return provider?.display_name || provider?.catalog_label || provider?.label || providerKey || '未选择'
}

export function getProviderDisplayNames(providerKeys: string[], providers: CategoryMailboxServiceOption[]) {
  const keys = normalizeProviderKeyList(providerKeys)
  if (keys.length === 0) return '未配置'
  return keys.map(providerKey => getProviderDisplayName(providerKey, providers)).join(' → ')
}

export function getEnabledMailboxServiceOptions(providers: CategoryMailboxServiceOption[]) {
  return providers.filter(item => item.enabled !== false && Boolean(item.provider_key))
}

export function getDefaultMailboxProviderKey(providers: CategoryMailboxServiceOption[]) {
  const enabled = getEnabledMailboxServiceOptions(providers)
  return enabled.find(item => item.is_default)?.provider_key || enabled[0]?.provider_key || ''
}

export function resolveCategoryMailboxProviderKey(
  category: CategoryKey | string | undefined,
  mapping: CategoryMailboxProviderMap,
  providers: CategoryMailboxServiceOption[],
) {
  return resolveCategoryMailboxProviderKeys(category, mapping, providers)[0] || ''
}

export function resolveCategoryMailboxProviderKeys(
  category: CategoryKey | string | undefined,
  mapping: CategoryMailboxProviderMap,
  providers: CategoryMailboxServiceOption[],
) {
  const providerKeys = new Set(getEnabledMailboxServiceOptions(providers).map(item => item.provider_key).filter(Boolean))
  const mapped = normalizeProviderKeyList(mapping[String(category || '') as CategoryKey]).filter(providerKey => providerKeys.has(providerKey))
  if (mapped.length > 0) return mapped
  if (providerKeys.has('local_ms_pool')) return ['local_ms_pool']
  const fallback = getDefaultMailboxProviderKey(providers)
  return fallback ? [fallback] : []
}

export function normalizeCategoryMailboxProviderMap(
  mapping: CategoryMailboxProviderMap,
  categories: EmailGroupCategory[],
  providers: CategoryMailboxServiceOption[],
) {
  const providerKeys = new Set(getEnabledMailboxServiceOptions(providers).map(item => item.provider_key).filter(Boolean))
  const categoryKeys = new Set(categories.map(item => item.key))
  const next: CategoryMailboxProviderMap = {}
  Object.entries(mapping).forEach(([category, providers]) => {
    const normalizedProviders = normalizeProviderKeyList(providers).filter(provider => providerKeys.has(provider))
    if (categoryKeys.has(category as CategoryKey) && normalizedProviders.length > 0) {
      next[category as CategoryKey] = normalizedProviders
    }
  })
  return next
}

export function buildCategoryMailboxServiceOptions(
  catalog: ProviderOption[] = [],
  settings: ProviderSetting[] = [],
): CategoryMailboxServiceOption[] {
  const settingsMap = new Map(settings.map(item => [item.provider_key, item]))
  const seen = new Set<string>()
  const options: CategoryMailboxServiceOption[] = catalog
    .filter(provider => provider.value && provider.value !== 'generic_http_mailbox')
    .map(provider => {
      seen.add(provider.value)
      const setting = settingsMap.get(provider.value)
      return {
        provider_key: provider.value,
        display_name: setting?.display_name || provider.label,
        catalog_label: provider.label,
        label: provider.label,
        description: setting?.description || provider.description || provider.value,
        category: provider.category || 'custom',
        enabled: Boolean(setting?.enabled),
        is_default: Boolean(setting?.is_default),
      }
    })

  settings.forEach(setting => {
    if (!setting.provider_key || seen.has(setting.provider_key)) return
    options.push({
      provider_key: setting.provider_key,
      display_name: setting.display_name,
      catalog_label: setting.catalog_label,
      description: setting.description || setting.provider_key,
      category: setting.category || 'custom',
      enabled: Boolean(setting.enabled),
      is_default: Boolean(setting.is_default),
    })
  })

  return options
}
