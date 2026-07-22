import { apiDownload, apiFetch } from '@/lib/utils'
import type { AccountRecord, JsonRecord } from './model'

export type PlatformActionParam = JsonRecord & {
  key?: string
  label?: string
  type?: string
  options?: string[]
}

export type PlatformAction = JsonRecord & {
  id: string
  label: string
  params?: PlatformActionParam[]
}

export type AccountListQuery = {
  platform: string
  page?: number
  pageSize?: number
  email?: string
  status?: string
}

export type AccountListResponse = {
  items: AccountRecord[]
  total: number
}

export type AddAccountPayload = {
  email: string
  password: string
  lifecycle_status: string
  primary_token: string
  cashier_url: string
}


export type ActionPayload = JsonRecord & {
  url?: string
  checkout_url?: string
  cashier_url?: string
  message?: string
}

export type ActionResponse = JsonRecord & {
  sync?: boolean
  ok?: boolean
  error?: string
  data?: ActionPayload
  task_id?: string
}

export type TaskResponse = JsonRecord & {
  data?: ActionPayload | string
  result?: { data?: ActionPayload | string }
  error?: string
}

export type TaskStartResponse = JsonRecord & {
  task_id?: string
  id?: string
}

export type ExportAccountsPayload = {
  platform: string
  ids: number[]
  select_all: boolean
  status_filter: string | null
  search_filter: string | null
}

export type EmailGroupLivenessGroup = {
  key: string
  batch_id: number
  category: string
  category_label: string
  count: number
  batch_total: number
  batch_status: string
  batch_metadata?: Record<string, unknown>
  registration_eligible?: boolean
  created_at: string
  updated_at: string
}

export type EmailGroupLivenessGroupsResponse = {
  items: EmailGroupLivenessGroup[]
}


const platformActionsCache = new Map<string, PlatformAction[]>()
const platformActionsPromiseCache = new Map<string, Promise<PlatformAction[]>>()

function asPlatformActions(value: unknown): PlatformAction[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is PlatformAction => {
    return Boolean(item && typeof item === 'object' && 'id' in item && 'label' in item)
  })
}

export async function loadPlatformActions(platform: string, options?: { force?: boolean }): Promise<PlatformAction[]> {
  const key = String(platform || '').trim()
  if (!key) return []
  const force = Boolean(options?.force)
  if (!force && platformActionsCache.has(key)) return platformActionsCache.get(key) || []
  if (!force && platformActionsPromiseCache.has(key)) return platformActionsPromiseCache.get(key) || []

  const pending = apiFetch(`/actions/${key}`)
    .then((data: JsonRecord) => {
      const actions = asPlatformActions(data?.actions)
      platformActionsCache.set(key, actions)
      platformActionsPromiseCache.delete(key)
      return actions
    })
    .catch((error: unknown) => {
      platformActionsPromiseCache.delete(key)
      throw error
    })

  platformActionsPromiseCache.set(key, pending)
  return pending
}


export async function listRegistrationEmailGroups(limit = 100): Promise<EmailGroupLivenessGroupsResponse> {
  const data = await apiFetch(`/email-groups/liveness-groups?limit=${limit}`) as Partial<EmailGroupLivenessGroupsResponse>
  return {
    items: Array.isArray(data.items)
      ? (data.items as EmailGroupLivenessGroup[]).filter(item => item.registration_eligible !== false)
      : [],
  }
}

export async function listAccounts(query: AccountListQuery): Promise<AccountListResponse> {
  const params = new URLSearchParams({
    platform: query.platform,
    page: String(query.page || 1),
    page_size: String(query.pageSize || 100),
  })
  if (query.email) params.set('email', query.email)
  if (query.status) params.set('status', query.status)
  const data = await apiFetch(`/accounts?${params}`) as Partial<AccountListResponse>
  return {
    items: Array.isArray(data.items) ? data.items as AccountRecord[] : [],
    total: typeof data.total === 'number' ? data.total : 0,
  }
}

export function createAccount(platform: string, payload: AddAccountPayload): Promise<JsonRecord> {
  return apiFetch('/accounts', {
    method: 'POST',
    body: JSON.stringify({ ...payload, platform }),
  }) as Promise<JsonRecord>
}

export function updateAccount(accountId: number, payload: JsonRecord): Promise<JsonRecord> {
  return apiFetch(`/accounts/${accountId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  }) as Promise<JsonRecord>
}

export function deleteAccount(accountId: number): Promise<JsonRecord> {
  return apiFetch(`/accounts/${accountId}`, { method: 'DELETE' }) as Promise<JsonRecord>
}

export function importAccounts(platform: string, lines: string[]): Promise<JsonRecord> {
  return apiFetch('/accounts/import', {
    method: 'POST',
    body: JSON.stringify({ platform, lines }),
  }) as Promise<JsonRecord>
}

export function exportAccounts(format: string, payload: ExportAccountsPayload) {
  return apiDownload(`/accounts/export/${format}`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function runAccountAction(platform: string, accountId: number, actionId: string, params: JsonRecord): Promise<ActionResponse> {
  return apiFetch(`/actions/${platform}/${accountId}/${actionId}`, {
    method: 'POST',
    body: JSON.stringify({ params }),
  }) as Promise<ActionResponse>
}

export function getTask(taskId: string): Promise<TaskResponse> {
  return apiFetch(`/tasks/${taskId}`) as Promise<TaskResponse>
}

export function checkAllAccounts(platform: string): Promise<TaskStartResponse> {
  return apiFetch(`/accounts/check-all?platform=${platform}`, { method: 'POST' }) as Promise<TaskStartResponse>
}


export function startRegisterTask(payload: JsonRecord): Promise<TaskStartResponse> {
  return apiFetch('/tasks/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  }) as Promise<TaskStartResponse>
}

export function startCodexOAuthTask(payload: JsonRecord): Promise<TaskStartResponse> {
  return apiFetch('/tasks/codex-oauth', {
    method: 'POST',
    body: JSON.stringify(payload),
  }) as Promise<TaskStartResponse>
}

export function startGetRtTask(payload: JsonRecord): Promise<TaskStartResponse> {
  return apiFetch('/tasks/get-rt', {
    method: 'POST',
    body: JSON.stringify(payload),
  }) as Promise<TaskStartResponse>
}

export function startGetRtBypassTask(payload: JsonRecord): Promise<TaskStartResponse> {
  return apiFetch('/tasks/get-rt-bypass', {
    method: 'POST',
    body: JSON.stringify(payload),
  }) as Promise<TaskStartResponse>
}
