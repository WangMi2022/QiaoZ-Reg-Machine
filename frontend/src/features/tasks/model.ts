import type { LucideIcon } from 'lucide-react'
import { Activity, AlertTriangle, CheckCircle2, Clock3 } from 'lucide-react'

export type TaskRecord = Record<string, unknown> & {
  id?: string
  task_id?: string
  platform?: string
  status?: string
  progress?: string
  created_at?: string
  success?: number
  error_count?: number
  error?: string | null
  cancellable?: boolean
}

export type TaskMetric = {
  key: string
  label: string
  value: number
  icon: LucideIcon
  tone: string
}

export function shortTaskId(id: string) {
  if (!id) return '-'
  return id.length > 12 ? `...${id.slice(-8)}` : id
}

export function formatTaskError(error: string | null | undefined): string {
  if (!error) return ''
  try {
    if (error.startsWith('{') || error.startsWith('[')) {
      const parsed = JSON.parse(error) as { message?: string; error?: string; errors?: Array<{ message?: string; kind?: string }> }
      if (parsed.message) return parsed.message
      if (parsed.error) return parsed.error
      if (Array.isArray(parsed.errors) && parsed.errors.length > 0) {
        const first = parsed.errors[0]
        return first.message || first.kind || JSON.stringify(first).slice(0, 80)
      }
    }
  } catch {
    // not JSON
  }
  return error.length > 100 ? `${error.slice(0, 100)}...` : error
}

export function getTaskRecordId(task: TaskRecord) {
  return String(task.id || task.task_id || '')
}

export function buildTaskMetrics(tasks: TaskRecord[], labels: { total: string; success: string; failure: string; running: string }): TaskMetric[] {
  const succeeded = tasks.filter((task) => task.status === 'succeeded').length
  const failed = tasks.filter((task) => task.status === 'failed').length
  const running = tasks.filter((task) => ['running', 'claimed', 'pending', 'cancel_requested'].includes(String(task.status || ''))).length
  return [
    { key: 'total', label: labels.total, value: tasks.length, icon: Activity, tone: 'text-[var(--accent)]' },
    { key: 'success', label: labels.success, value: succeeded, icon: CheckCircle2, tone: 'text-emerald-500' },
    { key: 'failure', label: labels.failure, value: failed, icon: AlertTriangle, tone: 'text-red-500' },
    { key: 'running', label: labels.running, value: running, icon: Clock3, tone: 'text-amber-500' },
  ]
}
