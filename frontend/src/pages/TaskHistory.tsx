import { useCallback, useEffect, useMemo, useState } from 'react'
import { getPlatforms } from '@/lib/app-data'
import { formatDateTime } from '@/lib/i18n'
import { useI18n } from '@/lib/i18n-context'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { MetricGrid, PageToolbar, SectionCard } from '@/components/layout/PageBlocks'
import { getTaskStatusText, isCancellableTaskStatus, isTerminalTaskStatus, TASK_STATUS_VARIANTS } from '@/lib/tasks'
import { RefreshCw, ChevronDown, CircleStop, Trash2 } from 'lucide-react'

import {
  TaskMetricCard,
  buildTaskMetrics,
  cancelTask,
  deleteTask,
  formatTaskError,
  getTaskRecordId,
  listTasks,
  shortTaskId,
  type TaskRecord,
} from '@/features/tasks'

type PlatformMeta = {
  name: string
  display_name?: string
}

function parseTaskActionError(error: unknown, fallback: string) {
  const text = error instanceof Error ? error.message : String(error || '')
  try {
    const payload = JSON.parse(text) as { detail?: unknown; error?: unknown }
    return String(payload.detail || payload.error || fallback)
  } catch {
    return text || fallback
  }
}

export default function TaskHistory() {
  const { t, language } = useI18n()
  const [tasks, setTasks] = useState<TaskRecord[]>([])
  const [platform, setPlatform] = useState('')
  const [status, setStatus] = useState('')
  const [platforms, setPlatforms] = useState<PlatformMeta[]>([])
  const [loading, setLoading] = useState(false)
  const [terminatingTaskIds, setTerminatingTaskIds] = useState<Set<string>>(() => new Set())
  const [deletingTaskIds, setDeletingTaskIds] = useState<Set<string>>(() => new Set())

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setTasks(await listTasks({ platform, status, page: 1, pageSize: 50 }))
    } finally {
      setLoading(false)
    }
  }, [platform, status])

  useEffect(() => {
    getPlatforms()
      .then((data) => setPlatforms(data || []))
      .catch(() => setPlatforms([]))
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const handleTerminate = async (task: TaskRecord) => {
    const taskId = getTaskRecordId(task)
    if (!taskId || terminatingTaskIds.has(taskId)) return
    setTerminatingTaskIds((current) => new Set(current).add(taskId))
    try {
      const updated = await cancelTask(taskId)
      setTasks((items) =>
        items.map((item) =>
          getTaskRecordId(item) === taskId
            ? { ...item, ...updated }
            : item
        )
      )
    } finally {
      setTerminatingTaskIds((current) => {
        const next = new Set(current)
        next.delete(taskId)
        return next
      })
    }
  }

  const handleDelete = async (task: TaskRecord) => {
    const taskId = getTaskRecordId(task)
    if (!taskId || deletingTaskIds.has(taskId)) return
    const statusText = String(task.status || '')
    if (!isTerminalTaskStatus(statusText)) {
      window.alert(t('taskHistory.deleteActiveHint'))
      return
    }
    if (!window.confirm(t('taskHistory.deleteConfirm', { taskId: shortTaskId(taskId) }))) return
    setDeletingTaskIds((current) => new Set(current).add(taskId))
    try {
      await deleteTask(taskId)
      setTasks((items) => items.filter((item) => getTaskRecordId(item) !== taskId))
    } catch (error) {
      window.alert(parseTaskActionError(error, t('taskHistory.deleteFailed')))
    } finally {
      setDeletingTaskIds((current) => {
        const next = new Set(current)
        next.delete(taskId)
        return next
      })
    }
  }

  const metricCards = useMemo(() => buildTaskMetrics(tasks, {
    total: t('taskHistory.metric.total'),
    success: t('common.success'),
    failure: t('common.failure'),
    running: t('taskHistory.metric.running'),
  }), [tasks, t])

  return (
    <div className="space-y-5">
      <PageToolbar
        title="筛选与刷新"
        description="按平台和状态筛选最近任务，终止仍在运行的注册、测活、支付和 OAuth 任务。"
        actions={
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </Button>
        }
      />

      <MetricGrid>
        {metricCards.map((metric) => <TaskMetricCard key={metric.key} metric={metric} />)}
      </MetricGrid>

      <SectionCard
        title={t('taskHistory.recent')}
        description="只展示最近 50 条记录，筛选会自动刷新列表。"
        padded={false}
      >
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-2.5">
          <div className="flex-1" />
          <div className="flex items-center gap-2">
            <div className="relative">
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="h-8 appearance-none rounded-md border border-[var(--border)] bg-[var(--bg-input)] pl-3 pr-7 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] focus:border-[var(--accent)]"
              >
                <option value="">{t('taskHistory.allPlatforms')}</option>
                {platforms.map((item) => (
                  <option key={item.name} value={item.name}>{item.display_name}</option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--text-muted)]" />
            </div>
            <div className="relative">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="h-8 appearance-none rounded-md border border-[var(--border)] bg-[var(--bg-input)] pl-3 pr-7 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] focus:border-[var(--accent)]"
              >
                <option value="">{t('taskHistory.allStatuses')}</option>
                <option value="running">{t('taskHistory.running')}</option>
                <option value="succeeded">{t('common.success')}</option>
                <option value="failed">{t('common.failure')}</option>
                <option value="cancelled">{getTaskStatusText('cancelled', language)}</option>
                <option value="interrupted">{getTaskStatusText('interrupted', language)}</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--text-muted)]" />
            </div>
            {(platform || status) && (
              <button
                onClick={() => { setPlatform(''); setStatus('') }}
                className="text-xs text-[var(--text-muted)] hover:text-[var(--accent)]"
              >
                {t('common.clear')}
              </button>
            )}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-pane)]">
                <th className="px-4 py-2.5 text-left text-xs font-medium text-[var(--text-muted)]">{t('common.date')}</th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-[var(--text-muted)]">{t('taskHistory.taskId')}</th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-[var(--text-muted)]">{t('common.platform')}</th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-[var(--text-muted)]">{t('common.status')}</th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-[var(--text-muted)]">{t('common.progress')}</th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-[var(--text-muted)]">{t('taskHistory.successFailure')}</th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-[var(--text-muted)]">{t('common.error')}</th>
                <th className="px-4 py-2.5 text-right text-xs font-medium text-[var(--text-muted)]">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {tasks.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-[var(--text-muted)]">
                    {t('taskHistory.empty')}
                  </td>
                </tr>
              )}
              {tasks.map((task) => {
                const success = task.success || 0
                const errorCount = task.error_count || 0
                const total = success + errorCount
                const errorText = formatTaskError(typeof task.error === 'string' ? task.error : null)
                const taskId = getTaskRecordId(task)
                const terminating = taskId ? terminatingTaskIds.has(taskId) : false
                const deleting = taskId ? deletingTaskIds.has(taskId) : false
                const statusText = String(task.status || '')
                const canTerminate = Boolean(
                  taskId &&
                  statusText !== 'cancel_requested' &&
                  !isTerminalTaskStatus(statusText) &&
                  (task.cancellable === true || isCancellableTaskStatus(statusText))
                )
                const canDelete = Boolean(taskId && isTerminalTaskStatus(statusText))
                return (
                  <tr
                    key={taskId}
                    className="border-b border-[var(--border)]/50 transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-[var(--text-muted)]">
                      {task.created_at
                        ? formatDateTime(task.created_at, language, {
                            month: '2-digit',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false,
                          })
                        : '-'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className="cursor-default font-mono text-xs text-[var(--text-muted)]"
                        title={taskId}
                      >
                        {shortTaskId(taskId)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="secondary">{task.platform || '-'}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={TASK_STATUS_VARIANTS[statusText] || 'secondary'}>
                        {getTaskStatusText(statusText, language)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {task.progress || '-'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {total > 0 ? (
                          <>
                            <div className="flex h-1.5 w-16 overflow-hidden rounded-full bg-[var(--chip-bg)]">
                              {success > 0 && (
                                <div
                                  className="h-full bg-emerald-500 rounded-full"
                                  style={{ width: `${(success / total) * 100}%` }}
                                />
                              )}
                              {errorCount > 0 && (
                                <div
                                  className="h-full bg-red-500 rounded-full"
                                  style={{ width: `${(errorCount / total) * 100}%` }}
                                />
                              )}
                            </div>
                            <span className="text-xs text-[var(--text-muted)] whitespace-nowrap">
                              <span className="text-emerald-500">{success}</span>
                              {' / '}
                              <span className="text-red-500">{errorCount}</span>
                            </span>
                          </>
                        ) : (
                          <span className="text-xs text-[var(--text-muted)]">-</span>
                        )}
                      </div>
                    </td>
                    <td className="max-w-[280px] px-4 py-3">
                      {errorText ? (
                        <span
                          className="block truncate text-xs text-red-500 cursor-default"
                          title={task.error || ''}
                        >
                          {errorText}
                        </span>
                      ) : (
                        <span className="text-xs text-[var(--text-muted)]">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        {canTerminate || terminating || task.status === 'cancel_requested' ? (
                        <Button
                          variant={task.status === 'cancel_requested' ? 'outline' : 'destructive'}
                          size="sm"
                          onClick={() => handleTerminate(task)}
                          disabled={!canTerminate || terminating}
                          title={t('taskHistory.terminateTitle')}
                          className="gap-1.5 whitespace-nowrap"
                        >
                          <CircleStop className={`h-3.5 w-3.5 ${terminating ? 'animate-spin' : ''}`} />
                          {terminating || task.status === 'cancel_requested'
                            ? t('taskHistory.terminating')
                            : t('taskHistory.terminate')}
                        </Button>
                      ) : (
                        !canDelete && <span className="text-xs text-[var(--text-muted)]">-</span>
                      )}
                      {canDelete && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => void handleDelete(task)}
                          disabled={deleting}
                          title={t('taskHistory.deleteTitle')}
                          className="gap-1.5 whitespace-nowrap text-red-500 hover:text-red-600"
                        >
                          <Trash2 className={`h-3.5 w-3.5 ${deleting ? 'animate-pulse' : ''}`} />
                          {deleting ? t('common.deleting') : t('common.delete')}
                        </Button>
                      )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  )
}
