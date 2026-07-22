import { Copy, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ActionResultHighlights } from './AccountDisplay'

export function ActionResultModal({
  title,
  payload,
  onClose,
}: {
  title: string
  payload: unknown
  onClose: () => void
}) {
  const content = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2)

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog-panel dialog-panel-lg" onClick={event => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">操作结果</p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(content)}>
              <Copy className="mr-1 h-4 w-4" />
              复制
            </Button>
            <button onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]" aria-label="关闭操作结果">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="px-6 py-4">
          <ActionResultHighlights payload={payload} />
          <pre className="max-h-[65vh] overflow-auto whitespace-pre-wrap break-all rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] p-4 text-xs text-[var(--text-secondary)]">
            {content}
          </pre>
        </div>
      </div>
    </div>
  )
}
