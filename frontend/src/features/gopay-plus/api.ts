import { apiFetch } from '@/lib/utils'
import { listAccounts, type TaskStartResponse } from '@/features/accounts'
import type { GoPayAccountRow, GoPayPaymentPayload, GoPayRegisterPayload } from './model'

export type GoPayAccountLists = {
  chatgptAccounts: GoPayAccountRow[]
  gopayAccounts: GoPayAccountRow[]
}

export async function listGoPayPlusAccounts(chatgptSearch = ''): Promise<GoPayAccountLists> {
  const [chatgptRes, gopayRes] = await Promise.all([
    listAccounts({ platform: 'chatgpt', page: 1, pageSize: 100, email: chatgptSearch }),
    listAccounts({ platform: 'gopay', page: 1, pageSize: 100 }),
  ])
  return {
    chatgptAccounts: chatgptRes.items as GoPayAccountRow[],
    gopayAccounts: gopayRes.items as GoPayAccountRow[],
  }
}

export function startGoPayPayChatgptTask(payload: GoPayPaymentPayload): Promise<TaskStartResponse> {
  return apiFetch('/tasks/gopay-pay-chatgpt', {
    method: 'POST',
    body: JSON.stringify(payload),
  }) as Promise<TaskStartResponse>
}

export function startGoPayRegisterAccountTask(payload: GoPayRegisterPayload): Promise<TaskStartResponse> {
  return apiFetch('/tasks/gopay-register-account', {
    method: 'POST',
    body: JSON.stringify(payload),
  }) as Promise<TaskStartResponse>
}
