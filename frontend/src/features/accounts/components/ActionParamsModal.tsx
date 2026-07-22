import { useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { PlatformAction, PlatformActionParam } from '../api'

function actionParams(action: PlatformAction): PlatformActionParam[] {
  return Array.isArray(action.params) ? action.params : []
}

export function ActionParamsModal({
  action,
  initialValues,
  submitting,
  onClose,
  onSubmit,
}: {
  action: PlatformAction
  initialValues: Record<string, string>
  submitting: boolean
  onClose: () => void
  onSubmit: (params: Record<string, string>) => void
}) {
  const [form, setForm] = useState<Record<string, string>>(initialValues)
  const params = actionParams(action)

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog-panel dialog-panel-md" onClick={event => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">{action.label || '动作参数'}</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">填写执行该动作所需的参数</p>
          </div>
          <button onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]" aria-label="关闭动作参数">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-4 px-6 py-4">
          {params.map((param) => {
            const key = param.key || ''
            const value = form[key] ?? ''
            if (Array.isArray(param.options) && param.options.length > 0) {
              return (
                <label key={key} className="block">
                  <div className="mb-1 text-xs text-[var(--text-muted)]">{param.label || key}</div>
                  <select
                    value={value}
                    onChange={event => setForm(current => ({ ...current, [key]: event.target.value }))}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] px-3 py-2 text-sm outline-none focus:border-[var(--text-accent)]"
                  >
                    {param.options.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                </label>
              )
            }
            if (param.type === 'textarea') {
              return (
                <label key={key} className="block">
                  <div className="mb-1 text-xs text-[var(--text-muted)]">{param.label || key}</div>
                  <textarea
                    value={value}
                    onChange={event => setForm(current => ({ ...current, [key]: event.target.value }))}
                    rows={3}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] px-3 py-2 text-sm outline-none focus:border-[var(--text-accent)]"
                  />
                </label>
              )
            }
            return (
              <label key={key} className="block">
                <div className="mb-1 text-xs text-[var(--text-muted)]">{param.label || key}</div>
                <input
                  type={param.type === 'number' ? 'number' : 'text'}
                  value={value}
                  onChange={event => setForm(current => ({ ...current, [key]: event.target.value }))}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] px-3 py-2 text-sm outline-none focus:border-[var(--text-accent)]"
                />
              </label>
            )
          })}
        </div>
        <div className="flex gap-3 border-t border-[var(--border)] px-6 py-4">
          <Button onClick={() => onSubmit(form)} disabled={submitting} className="flex-1">
            {submitting ? '执行中...' : '执行'}
          </Button>
          <Button variant="outline" onClick={onClose} disabled={submitting} className="flex-1">取消</Button>
        </div>
      </div>
    </div>
  )
}
