import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TaskLogPanel } from '@/components/tasks/TaskLogPanel'
import { useI18n } from '@/lib/i18n-context'

export function AccountTaskLogDialog({
  title,
  taskId,
  description = 'Task logs are shown here.',
  onClose,
  onDone,
}: {
  title: string
  taskId: string
  description?: string
  onClose: () => void
  onDone: (status: string) => void
}) {
  const { t } = useI18n()

  return createPortal(
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog-panel flex max-h-[82vh] flex-col" onClick={event => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
            <div className="mt-1 text-xs text-[var(--text-muted)]">{description}</div>
          </div>
          <button type="button" onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]" aria-label={`关闭${title}任务日志`}>
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 px-6 py-4">
          <div className="h-[420px] min-h-0 rounded border border-[var(--border)] p-3">
            <TaskLogPanel taskId={taskId} onDone={onDone} />
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-[var(--border)] px-6 py-3">
          <Button variant="outline" size="sm" onClick={onClose}>
            {t('common.close')}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
