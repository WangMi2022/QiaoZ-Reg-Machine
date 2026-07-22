import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { importAccounts } from '../api'

export function ImportAccountsModal({ platform, onClose, onDone }: { platform: string; onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<string | null>(null)

  const submit = async () => {
    setLoading(true)
    try {
      const lines = text.trim().split('\n').filter(Boolean)
      const res = await importAccounts(platform, lines)
      setResult(`导入成功 ${String(res.created ?? 0)} 个`)
      onDone()
    } catch (error) {
      setResult(`失败: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog-panel dialog-panel-sm p-6" onClick={event => event.stopPropagation()}>
        <h2 className="mb-2 text-base font-semibold text-[var(--text-primary)]">批量导入</h2>
        <p className="mb-3 text-xs text-[var(--text-muted)]">
          每行格式: <code className="rounded bg-[var(--bg-hover)] px-1">email password [cashier_url]</code>
        </p>
        <textarea
          value={text}
          onChange={event => setText(event.target.value)}
          rows={8}
          className="control-surface control-surface-mono mb-3 resize-none"
        />
        {result && <p className="mb-3 text-sm text-emerald-400">{result}</p>}
        <div className="flex gap-2">
          <Button onClick={submit} disabled={loading} className="flex-1">{loading ? '导入中...' : '导入'}</Button>
          <Button variant="outline" onClick={onClose} className="flex-1">取消</Button>
        </div>
      </div>
    </div>
  )
}
