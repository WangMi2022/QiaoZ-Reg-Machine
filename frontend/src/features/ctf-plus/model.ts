import type { AccountRecord, JsonRecord } from '@/features/accounts'

export type CtfAccountRecord = AccountRecord

export type CtfTaskStartResponse = JsonRecord & {
  task_id?: string
  id?: string
  status?: string
}

export type CtfTaskResponse = JsonRecord & {
  task_id?: string
  id?: string
  status?: string
  cashier_urls?: string[]
  data?: unknown
  result?: { data?: unknown }
}

export type CtfListAccountsQuery = {
  search?: string
  pageSize?: number
}

export type CtfPhoneBindPayload = {
  platform: 'chatgpt'
  ids: number[]
  fallback_ids: number[]
  phone_lines: string
  browser_mode: string
  concurrency: number
}

export type CtfExportFormat = 'email-api' | 'cpa' | 'sub2api' | 'cpa-sub2api' | 'cockpit'

export type CtfExportPayload = {
  platform: 'chatgpt'
  ids: number[]
}

export type CtfRefreshPlanResult = JsonRecord & {
  updated?: number
  timed_out?: number
  items?: unknown[]
}

export type CtfCodexOAuthPayload = {
  platform: 'chatgpt'
  ids: number[]
  browser_mode: string
  concurrency: number
}

export const CTF_EXPORT_PATHS: Record<CtfExportFormat, string> = {
  'email-api': '/accounts/export/email-api',
  cpa: '/accounts/export/cpa',
  sub2api: '/accounts/export/sub2api',
  'cpa-sub2api': '/accounts/export/cpa-sub2api',
  cockpit: '/accounts/export/cockpit',
}
