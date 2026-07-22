import { apiFetch } from '@/lib/utils'
import { invalidateConfigCache, invalidateConfigOptionsCache } from '@/lib/app-data'
import type { EmailCategoryKey } from './model'
import {
  EMAIL_GROUP_CATEGORY_MAILBOX_MAP_KEY,
  type CategoryMailboxProviderMap,
  serializeCategoryMailboxProviderMap,
} from './category-mailbox'

export type EmailGroupCategoryImportPayload = {
  category: EmailCategoryKey | string
  source_text: string
}

export type EmailGroupClassifyPayload = {
  source_text: string
}

export type EmailGroupLivenessPayload = {
  category: EmailCategoryKey | string
  batch_id: number | null
  limit: number
}

export type EmailFissionGeneratePayload = {
  provider: EmailCategoryKey | string | undefined
  source_emails_text: string
  count_per_email: number
  unix_timestamp: number
  group_batch_id: number | null | undefined
  group_category: EmailCategoryKey | string | undefined
  group_item_ids: number[]
}

export type MailboxLivenessPayload = {
  provider_key: string
  source: string
  text: string
  limit: number
  concurrency: number
  read_messages: boolean
  group_batch_id: number | null
  group_category: EmailCategoryKey | string
}

function postJson<T>(path: string, payload?: unknown): Promise<T> {
  return apiFetch(path, {
    method: 'POST',
    body: payload === undefined ? undefined : JSON.stringify(payload),
  }) as Promise<T>
}

export function listEmailGroupBatches<T>(limit = 100): Promise<T> {
  return apiFetch(`/email-groups/batches?limit=${limit}`) as Promise<T>
}

export function getEmailGroupMailboxConfig<T>(): Promise<T> {
  return apiFetch('/config') as Promise<T>
}

export function getEmailGroupMailboxOptions<T>(): Promise<T> {
  return apiFetch('/config/options') as Promise<T>
}

export async function saveEmailGroupCategoryMailboxMap<T>(mapping: CategoryMailboxProviderMap): Promise<T> {
  const result = await apiFetch('/config', {
    method: 'PUT',
    body: JSON.stringify({
      data: {
        [EMAIL_GROUP_CATEGORY_MAILBOX_MAP_KEY]: serializeCategoryMailboxProviderMap(mapping),
      },
    }),
  }) as T
  invalidateConfigCache()
  invalidateConfigOptionsCache()
  return result
}

export function classifyEmailGroups<T>(payload: EmailGroupClassifyPayload): Promise<T> {
  return postJson<T>('/email-groups/classify', payload)
}

export function importEmailGroupCategory<T>(payload: EmailGroupCategoryImportPayload): Promise<T> {
  return postJson<T>('/email-groups/import-category', payload)
}

export function getEmailGroupBatch<T>(batchId: number): Promise<T> {
  return apiFetch(`/email-groups/batches/${batchId}`) as Promise<T>
}

export function deleteEmailGroupBatch(batchId: number): Promise<unknown> {
  return apiFetch(`/email-groups/batches/${batchId}`, { method: 'DELETE' }) as Promise<unknown>
}

export function deleteEmailGroupItem<T>(itemId: number): Promise<T> {
  return apiFetch(`/email-groups/items/${itemId}`, { method: 'DELETE' }) as Promise<T>
}

export function checkEmailGroupLiveness<T>(payload: EmailGroupLivenessPayload): Promise<T> {
  return postJson<T>('/email-groups/liveness', payload)
}

export function listEmailLivenessGroups<T>(limit = 100): Promise<T> {
  return apiFetch(`/email-groups/liveness-groups?limit=${limit}`) as Promise<T>
}

export function listEmailGroupItems<T>(payload: { batchId: number; category: string; limit?: number }): Promise<T> {
  const params = new URLSearchParams({
    batch_id: String(payload.batchId),
    category: payload.category,
    limit: String(payload.limit || 5000),
  })
  return apiFetch(`/email-groups/items?${params}`) as Promise<T>
}

export function listEmailFissionBatches<T>(limit = 30): Promise<T> {
  return apiFetch(`/email-fission/batches?limit=${limit}`) as Promise<T>
}

export function getEmailFissionSourceStatus<T>(itemIds: number[]): Promise<T> {
  return postJson<T>('/email-fission/source-status', { item_ids: itemIds })
}

export function generateEmailFission<T>(payload: EmailFissionGeneratePayload): Promise<T> {
  return postJson<T>('/email-fission/generate', payload)
}

export function getEmailFissionBatch<T>(batchId: number): Promise<T> {
  return apiFetch(`/email-fission/batches/${batchId}`) as Promise<T>
}

export function deleteEmailFissionBatch(batchId: number): Promise<unknown> {
  return apiFetch(`/email-fission/batches/${batchId}`, { method: 'DELETE' }) as Promise<unknown>
}

export function saveEmailFissionBatchToGroup<T>(batchId: number): Promise<T> {
  return postJson<T>(`/email-fission/batches/${batchId}/save-to-group`)
}

export function getMailboxPoolSummary<T>(): Promise<T> {
  return apiFetch('/mailbox-liveness/pool-summary') as Promise<T>
}

export function checkMailboxLiveness<T>(payload: MailboxLivenessPayload): Promise<T> {
  return postJson<T>('/mailbox-liveness/check', payload)
}


export function deleteMailboxPoolEntry<T>(email: string): Promise<T> {
  return postJson<T>('/mailbox-liveness/pool-entry', { email })
}

export function clearMailboxPool<T>(): Promise<T> {
  return postJson<T>('/mailbox-liveness/pool')
}
