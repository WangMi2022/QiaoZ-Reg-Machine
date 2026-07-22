import { apiFetch } from '@/lib/utils'
import { getTask, listAccounts, startCodexOAuthTask, type AccountRecord, type JsonRecord, type TaskResponse, type TaskStartResponse } from '@/features/accounts'
import { isPlusAccount, type RefreshPlanResult } from './model'

export type PhoneBindPayload = {
  platform: string
  ids: number[]
  fallback_ids: number[]
  phone_lines: string
  browser_mode: string
  concurrency: number
}

export type CodexOAuthPayload = {
  platform: string
  ids: number[]
  browser_mode: string
  concurrency: number
}

export async function listPlusAccounts(search = ''): Promise<AccountRecord[]> {
  const data = await listAccounts({
    platform: 'chatgpt',
    page: 1,
    pageSize: 200,
    email: search,
  })
  return data.items.filter(isPlusAccount)
}

export function refreshPlusPlans(ids: number[]): Promise<RefreshPlanResult> {
  return apiFetch('/accounts/refresh-plan?platform=chatgpt', {
    method: 'POST',
    body: JSON.stringify({ ids }),
  }) as Promise<RefreshPlanResult>
}

export function startPhoneBindTask(payload: PhoneBindPayload): Promise<TaskStartResponse> {
  return apiFetch('/tasks/phone-bind', {
    method: 'POST',
    body: JSON.stringify(payload),
  }) as Promise<TaskStartResponse>
}

export function fetchPlusTask(taskId: string): Promise<TaskResponse> {
  return getTask(taskId)
}

export function startPlusCodexOAuthTask(payload: CodexOAuthPayload): Promise<TaskStartResponse> {
  return startCodexOAuthTask(payload as unknown as JsonRecord)
}

export function completePlusCodexOAuth(accountId: number, callbackUrl: string) {
  return apiFetch(`/accounts/${accountId}/codex-oauth/complete`, {
    method: 'POST',
    body: JSON.stringify({ callback_url: callbackUrl }),
  }) as Promise<JsonRecord>
}
