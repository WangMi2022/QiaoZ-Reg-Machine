import { apiFetch } from '@/lib/utils'
import type { ConfigOptionsResponse } from '@/lib/config-options'

export type PlatformChoice = {
  value: string
  label: string
}

export type PlatformDefinition = {
  name: string
  display_name: string
  version?: string
  supported_executors: string[]
  supported_executor_options: PlatformChoice[]
  supported_identity_modes: string[]
  supported_oauth_providers: string[]
  supported_identity_mode_options: PlatformChoice[]
  supported_oauth_provider_options: PlatformChoice[]
}

export type AppConfig = Record<string, string>

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function choiceList(value: unknown): PlatformChoice[] {
  if (!Array.isArray(value)) return []
  return value.flatMap(item => {
    if (!isRecord(item) || typeof item.value !== 'string' || typeof item.label !== 'string') return []
    return [{ value: item.value, label: item.label }]
  })
}

function normalizePlatform(value: unknown): PlatformDefinition | null {
  if (!isRecord(value) || typeof value.name !== 'string' || !value.name) return null
  return {
    name: value.name,
    display_name: typeof value.display_name === 'string' ? value.display_name : value.name,
    version: typeof value.version === 'string' ? value.version : undefined,
    supported_executors: stringList(value.supported_executors),
    supported_executor_options: choiceList(value.supported_executor_options),
    supported_identity_modes: stringList(value.supported_identity_modes),
    supported_oauth_providers: stringList(value.supported_oauth_providers),
    supported_identity_mode_options: choiceList(value.supported_identity_mode_options),
    supported_oauth_provider_options: choiceList(value.supported_oauth_provider_options),
  }
}

function normalizeConfig(value: unknown): AppConfig {
  if (!isRecord(value)) return {}
  return Object.fromEntries(Object.entries(value).map(([key, item]) => {
    if (typeof item === 'string') return [key, item]
    if (item === null || item === undefined) return [key, '']
    if (typeof item === 'number' || typeof item === 'boolean') return [key, String(item)]
    return [key, JSON.stringify(item)]
  }))
}

type CacheEntry<T> = {
  value: T | null
  promise: Promise<T> | null
  expiresAt: number
}

function createCacheEntry<T>(): CacheEntry<T> {
  return {
    value: null,
    promise: null,
    expiresAt: 0,
  }
}

function loadCached<T>(
  entry: CacheEntry<T>,
  loader: () => Promise<T>,
  options: {
    force?: boolean
    ttlMs?: number
  } = {},
): Promise<T> {
  const force = Boolean(options.force)
  const ttlMs = options.ttlMs ?? 30_000
  const now = Date.now()
  if (!force && entry.value !== null && entry.expiresAt > now) {
    return Promise.resolve(entry.value)
  }
  if (!force && entry.promise) {
    return entry.promise
  }
  const pending = loader()
    .then((value) => {
      entry.value = value
      entry.expiresAt = Date.now() + ttlMs
      entry.promise = null
      return value
    })
    .catch((error) => {
      entry.promise = null
      throw error
    })
  entry.promise = pending
  return pending
}

const platformsCache = createCacheEntry<PlatformDefinition[]>()
const configCache = createCacheEntry<AppConfig>()
const configOptionsCache = createCacheEntry<ConfigOptionsResponse>()

export function invalidatePlatformsCache() {
  platformsCache.value = null
  platformsCache.promise = null
  platformsCache.expiresAt = 0
}

export function invalidateConfigCache() {
  configCache.value = null
  configCache.promise = null
  configCache.expiresAt = 0
}

export function invalidateConfigOptionsCache() {
  configOptionsCache.value = null
  configOptionsCache.promise = null
  configOptionsCache.expiresAt = 0
}

export function invalidateAppDataCaches() {
  invalidatePlatformsCache()
  invalidateConfigCache()
  invalidateConfigOptionsCache()
}

export function getPlatforms(options?: { force?: boolean }) {
  return loadCached(platformsCache, async () => {
    const data = await apiFetch('/platforms')
    return Array.isArray(data) ? data.map(normalizePlatform).filter((item): item is PlatformDefinition => item !== null) : []
  }, { force: options?.force })
}

export function getConfig(options?: { force?: boolean }) {
  return loadCached(configCache, async () => {
    const data = await apiFetch('/config')
    return normalizeConfig(data)
  }, { force: options?.force })
}

export function getConfigOptions(options?: { force?: boolean }) {
  return loadCached(configOptionsCache, async () => {
    return apiFetch('/config/options') as Promise<ConfigOptionsResponse>
  }, { force: options?.force })
}
