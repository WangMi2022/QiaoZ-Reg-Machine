import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CheckCircle2, XCircle } from 'lucide-react'
import { getTaskStatusText } from '@/lib/tasks'
import { useI18n } from '@/lib/i18n-context'
import {
  deleteAccount,
  getTask,
  loadPlatformActions,
  runAccountAction,
  type PlatformAction,
} from '../api'
import type { AccountRecord, JsonRecord } from '../model'
import { ActionParamsModal } from './ActionParamsModal'
import { ActionTaskModal } from './ActionTaskModal'

type ToastState = {
  type: 'success' | 'error'
  text: string
}

type AccountActionMenuProps = {
  acc: AccountRecord
  onDetail: () => void
  onDelete: () => void
  onResult: (title: string, payload: unknown) => void
  onChanged: () => void
}

function buildActionParamDraft(action: PlatformAction, acc: AccountRecord) {
  const params = Array.isArray(action.params) ? action.params : []
  const emailPrefix = String(acc.email || '').split('@')[0] || 'Development'
  const draft: Record<string, string> = {}

  params.forEach((param) => {
    const key = param.key || ''
    if (!key) return
    if (action.id === 'create_api_key' && key === 'name') {
      draft[key] = `${emailPrefix}Development`
      return
    }
    if (Array.isArray(param.options) && param.options.length > 0) {
      draft[key] = String(param.options[0] ?? '')
      return
    }
    draft[key] = ''
  })

  return draft
}

function getActionUrl(data: unknown) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return ''
  const payload = data as { url?: unknown; checkout_url?: unknown; cashier_url?: unknown }
  return String(payload.url || payload.checkout_url || payload.cashier_url || '')
}

function getActionMessage(data: unknown, fallback: string) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return fallback
  const message = (data as { message?: unknown }).message
  return typeof message === 'string' && message ? message : fallback
}

function openAndCopy(url: string) {
  if (!url) return
  window.open(url, '_blank')
  try {
    void navigator.clipboard.writeText(url)
  } catch {
    // ignore clipboard failures
  }
}

function ToastNotice({ toast, onClose }: { toast: ToastState; onClose: () => void }) {
  const Icon = toast.type === 'success' ? CheckCircle2 : XCircle
  return (
    <button
      type="button"
      className="fixed right-5 top-5 toast-layer flex cursor-pointer items-center gap-2.5 rounded-xl border px-4 py-3 text-left text-[13px] font-medium shadow-lg transition-all"
      style={{
        background: toast.type === 'success' ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.12)',
        borderColor: toast.type === 'success' ? 'rgba(16,185,129,0.25)' : 'rgba(239,68,68,0.25)',
        color: toast.type === 'success' ? '#6ee7b7' : '#fca5a5',
      }}
      onClick={onClose}
      aria-live="polite"
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{toast.text}</span>
    </button>
  )
}

export function AccountActionMenu({ acc, onDetail, onDelete, onResult, onChanged }: AccountActionMenuProps) {
  const { language } = useI18n()
  const [open, setOpen] = useState(false)
  const [actions, setActions] = useState<PlatformAction[]>([])
  const [running, setRunning] = useState<string | null>(null)
  const [toast, setToast] = useState<ToastState | null>(null)
  const [actionTask, setActionTask] = useState<{ taskId: string; title: string } | null>(null)
  const [actionTaskStatus, setActionTaskStatus] = useState<string | null>(null)
  const [pendingAction, setPendingAction] = useState<{ action: PlatformAction; params: Record<string, string> } | null>(null)
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0, maxHeight: 320 })
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const runAction = (action: PlatformAction, params: JsonRecord) => {
    setRunning(action.id)
    setActionTaskStatus(null)
    runAccountAction(String(acc.platform || ''), Number(acc.id), String(action.id), params)
      .then(resp => {
        if (resp.sync) {
          setRunning(null)
          if (!resp.ok) {
            setToast({ type: 'error', text: resp.error || 'Operation failed' })
            return
          }
          onChanged()
          openAndCopy(getActionUrl(resp.data))
          onResult(action.label, resp.data)
          return
        }
        setActionTask({
          taskId: String(resp.task_id || ''),
          title: `${acc.email} · ${action.label}`,
        })
      })
      .catch(() => {
        setRunning(null)
        setToast({ type: 'error', text: 'Request failed' })
      })
  }

  const updateMenuPosition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return

    const rect = trigger.getBoundingClientRect()
    const viewportPadding = 12
    const menuWidth = 220
    const estimatedHeight = Math.min(320, actions.length * 40 + 56)

    let left = rect.right - menuWidth
    if (left < viewportPadding) left = viewportPadding
    if (left + menuWidth > window.innerWidth - viewportPadding) {
      left = Math.max(viewportPadding, window.innerWidth - menuWidth - viewportPadding)
    }

    let top = rect.bottom + 8
    if (top + estimatedHeight > window.innerHeight - viewportPadding) {
      top = Math.max(viewportPadding, rect.top - estimatedHeight - 8)
    }

    setMenuPosition({
      top: Math.round(top),
      left: Math.round(left),
      maxHeight: Math.max(160, window.innerHeight - viewportPadding * 2),
    })
  }, [actions.length])

  useEffect(() => {
    let active = true
    loadPlatformActions(String(acc.platform || ''))
      .then((items) => {
        if (active) setActions(items)
      })
      .catch(() => {
        if (active) setActions([])
      })
    return () => {
      active = false
    }
  }, [acc.platform])

  useEffect(() => {
    if (!toast) return undefined
    const timeoutId = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(timeoutId)
  }, [toast])

  useEffect(() => {
    if (!open) return undefined
    let active = true
    loadPlatformActions(String(acc.platform || ''), { force: true })
      .then((items) => {
        if (active) setActions(items)
      })
      .catch(() => {
        if (active) setActions([])
      })
    const frameId = window.requestAnimationFrame(updateMenuPosition)
    const handler = (event: MouseEvent) => {
      const target = event.target as Node
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return
      setOpen(false)
    }
    const reposition = () => updateMenuPosition()
    document.addEventListener('mousedown', handler)
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    return () => {
      active = false
      window.cancelAnimationFrame(frameId)
      document.removeEventListener('mousedown', handler)
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
    }
  }, [open, acc.platform, updateMenuPosition])

  const handleActionDone = async (status: string) => {
    if (!actionTask) return
    setActionTaskStatus(status)
    setRunning(null)
    try {
      const task = await getTask(actionTask.taskId)
      const data = task.data ?? task.result?.data
      if (status !== 'succeeded') {
        setToast({ type: 'error', text: task.error || getTaskStatusText(status, language) })
        return
      }
      onChanged()
      const actionUrl = getActionUrl(data)
      if (actionUrl) {
        openAndCopy(actionUrl)
      }
      if (data && typeof data === 'object') {
        if (actionUrl) {
          setToast({ type: 'success', text: getActionMessage(data, '支付链接已在新标签打开，链接已复制') })
          return
        }
        const detailKeys = Object.keys(data).filter(key => !['message', 'url', 'checkout_url', 'cashier_url'].includes(key))
        if (detailKeys.length > 0) {
          onResult(actionTask.title, data)
        }
        setToast({ type: 'success', text: getActionMessage(data, '操作成功') })
        return
      }
      setToast({ type: 'success', text: typeof data === 'string' && data ? data : '操作成功' })
    } catch (error: unknown) {
      setToast({ type: 'error', text: error instanceof Error ? error.message : '读取任务结果失败' })
    }
  }

  const deleteCurrentAccount = () => {
    if (confirm(`确认删除 ${acc.email}？`)) {
      void deleteAccount(Number(acc.id)).then(onDelete)
    }
  }

  return (
    <div className="relative flex min-w-[136px] items-center justify-end gap-1.5 whitespace-nowrap">
      {toast ? <ToastNotice toast={toast} onClose={() => setToast(null)} /> : null}
      {actionTask ? (
        <ActionTaskModal
          title={actionTask.title}
          taskId={actionTask.taskId}
          taskStatus={actionTaskStatus}
          onClose={() => {
            setActionTask(null)
            setActionTaskStatus(null)
          }}
          onDone={handleActionDone}
        />
      ) : null}
      {pendingAction ? (
        <ActionParamsModal
          key={pendingAction.action.id}
          action={pendingAction.action}
          initialValues={pendingAction.params}
          submitting={running === pendingAction.action.id}
          onClose={() => {
            if (!running) setPendingAction(null)
          }}
          onSubmit={(params) => {
            const action = pendingAction.action
            setPendingAction(null)
            runAction(action, params)
          }}
        />
      ) : null}
      <button type="button" onClick={onDetail} className="table-action-btn">详情</button>
      {actions.length > 0 ? (
        <div className="relative">
          <button ref={triggerRef} type="button" onClick={() => setOpen(value => !value)} className="table-action-btn">更多 ▾</button>
          {open && typeof document !== 'undefined' ? createPortal(
            <div
              ref={menuRef}
              className="fixed floating-layer w-[220px] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]/96 py-1.5 shadow-[var(--shadow-soft)]"
              style={{ top: menuPosition.top, left: menuPosition.left, maxHeight: menuPosition.maxHeight }}
            >
              {actions.map(action => (
                <button
                  key={action.id}
                  type="button"
                  onClick={() => {
                    setOpen(false)
                    if (Array.isArray(action.params) && action.params.length > 0) {
                      setPendingAction({ action, params: buildActionParamDraft(action, acc) })
                      return
                    }
                    runAction(action, {})
                  }}
                  disabled={Boolean(running)}
                  className="w-full px-3 py-2 text-left text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
                >
                  {running === action.id ? '执行中...' : action.label}
                </button>
              ))}
              <div className="my-1 border-t border-[var(--border)]/70" />
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  deleteCurrentAccount()
                }}
                className="w-full px-3 py-2 text-left text-xs text-[#f0b0b0] transition-colors hover:bg-[rgba(239,68,68,0.08)] hover:text-[#ffd5d5]"
              >
                删除
              </button>
            </div>,
            document.body,
          ) : null}
        </div>
      ) : (
        <button type="button" onClick={deleteCurrentAccount} className="table-action-btn table-action-btn-danger">
          删除
        </button>
      )}
    </div>
  )
}
