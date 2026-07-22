import { apiDownload, apiFetch } from '@/lib/utils'
import {
  getTask,
  listAccounts,
  runAccountAction,
  startCodexOAuthTask,
  startRegisterTask,
  type JsonRecord,
} from '@/features/accounts'
import type {
  CtfAccountRecord,
  CtfCodexOAuthPayload,
  CtfExportFormat,
  CtfExportPayload,
  CtfListAccountsQuery,
  CtfPhoneBindPayload,
  CtfRefreshPlanResult,
  CtfTaskResponse,
  CtfTaskStartResponse,
} from './model'
import { CTF_EXPORT_PATHS } from './model'

export async function listCtfChatgptAccounts(query: CtfListAccountsQuery = {}): Promise<CtfAccountRecord[]> {
  const data = await listAccounts({
    platform: 'chatgpt',
    page: 1,
    pageSize: query.pageSize || 1000,
    email: query.search,
  })
  return data.items as CtfAccountRecord[]
}

export function startCtfPaymentLinkTask(accountId: number, params: JsonRecord): Promise<CtfTaskStartResponse> {
  return runAccountAction('chatgpt', accountId, 'payment_link', params) as Promise<CtfTaskStartResponse>
}

export function startCtfRegisterTask(payload: JsonRecord): Promise<CtfTaskStartResponse> {
  return startRegisterTask(payload) as Promise<CtfTaskStartResponse>
}

export function fetchCtfTask(taskId: string): Promise<CtfTaskResponse> {
  return getTask(taskId) as Promise<CtfTaskResponse>
}

export function startCtfPhoneBindTask(payload: CtfPhoneBindPayload): Promise<CtfTaskStartResponse> {
  return apiFetch('/tasks/phone-bind', {
    method: 'POST',
    body: JSON.stringify(payload),
  }) as Promise<CtfTaskStartResponse>
}

export function exportCtfAccounts(format: CtfExportFormat, payload: CtfExportPayload) {
  return apiDownload(CTF_EXPORT_PATHS[format], {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function markCtfGptPlusExportStatus(ids: number[], exported: boolean): Promise<JsonRecord> {
  return apiFetch('/accounts/ctf-gpt-plus/export-status', {
    method: 'POST',
    body: JSON.stringify({ ids, exported }),
  }) as Promise<JsonRecord>
}

export function refreshCtfPlusPlans(ids: number[]): Promise<CtfRefreshPlanResult> {
  return apiFetch('/accounts/refresh-plan?platform=chatgpt', {
    method: 'POST',
    body: JSON.stringify({ ids }),
  }) as Promise<CtfRefreshPlanResult>
}

export function startCtfCodexOAuthTask(payload: CtfCodexOAuthPayload): Promise<CtfTaskStartResponse> {
  return startCodexOAuthTask(payload as unknown as JsonRecord) as Promise<CtfTaskStartResponse>
}

export function completeCtfCodexOAuth(accountId: number, callbackUrl: string): Promise<JsonRecord> {
  return apiFetch(`/accounts/${accountId}/codex-oauth/complete`, {
    method: 'POST',
    body: JSON.stringify({ callback_url: callbackUrl }),
  }) as Promise<JsonRecord>
}
