import { API_BASE, apiFetch } from '@/lib/utils'
import type { TaskRecord } from './model'

export type TaskListQuery = {
  platform?: string
  status?: string
  page?: number
  pageSize?: number
}

export async function listTasks(query: TaskListQuery): Promise<TaskRecord[]> {
  const params = new URLSearchParams({
    page: String(query.page || 1),
    page_size: String(query.pageSize || 50),
  })
  if (query.platform) params.set('platform', query.platform)
  if (query.status) params.set('status', query.status)
  const data = await apiFetch(`/tasks?${params}`)
  return Array.isArray(data?.items) ? data.items as TaskRecord[] : []
}

export function cancelTask(taskId: string): Promise<TaskRecord> {
  return apiFetch(`/tasks/${encodeURIComponent(taskId)}/cancel`, { method: 'POST' }) as Promise<TaskRecord>
}

export function deleteTask(taskId: string): Promise<TaskRecord> {
  return apiFetch(`/tasks/${encodeURIComponent(taskId)}`, { method: 'DELETE' }) as Promise<TaskRecord>
}

export function fetchTaskDetail(taskId: string): Promise<Record<string, unknown>> {
  return apiFetch(`/tasks/${encodeURIComponent(taskId)}`) as Promise<Record<string, unknown>>
}

export async function listTaskEvents(taskId: string, since: number): Promise<Record<string, unknown>[]> {
  const data = await apiFetch(`/tasks/${encodeURIComponent(taskId)}/events?since=${since}`) as { items?: unknown }
  return Array.isArray(data.items)
    ? data.items.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    : []
}

export function getTaskLogStreamUrl(taskId: string): string {
  return `${API_BASE}/tasks/${encodeURIComponent(taskId)}/logs/stream`
}
