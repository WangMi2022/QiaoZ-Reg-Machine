import { useEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { triggerBrowserDownload } from '@/lib/utils'
import { ACCOUNT_TOOL_BUTTON_CLASS } from '../model'
import { exportAccounts } from '../api'

export function ExportAccountsMenu({
  platform,
  total,
  statusFilter,
  searchFilter,
  selectedIds,
}: {
  platform: string
  total: number
  statusFilter: string
  searchFilter: string
  selectedIds: number[]
}) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState<string | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const hasSelection = selectedIds.length > 0

  useEffect(() => {
    if (!open) return
    const handler = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const doExport = async (format: string) => {
    setLoading(format)
    try {
      const { blob, filename } = await exportAccounts(format, {
        platform,
        ids: hasSelection ? selectedIds : [],
        select_all: !hasSelection,
        status_filter: !hasSelection ? statusFilter || null : null,
        search_filter: !hasSelection ? searchFilter || null : null,
      })
      triggerBrowserDownload(blob, filename)
      setOpen(false)
    } catch (error) {
      window.alert(error instanceof Error ? error.message : '导出失败')
    } finally {
      setLoading(null)
    }
  }

  const options = [
    { key: 'json', label: '导出 JSON' },
    { key: 'csv', label: '导出 CSV' },
    { key: 'any2api', label: '导出 Any2Api' },
    { key: 'sub2api', label: '导出 Sub2Api' },
    { key: 'cpa', label: '导出 CPA' },
    { key: 'cpa-sub2api', label: '导出 CPA+Sub2Api' },
    ...(platform === 'kiro' ? [{ key: 'kiro-go', label: '导出 Kiro-Go' }] : []),
  ]

  return (
    <div className="relative" ref={menuRef}>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(value => !value)}
        disabled={total === 0 || Boolean(loading)}
        className={ACCOUNT_TOOL_BUTTON_CLASS}
      >
        <Download className="mr-1 h-4 w-4 shrink-0" />
        {loading ? '导出中...' : hasSelection ? `导出已选(${selectedIds.length})` : '导出'}
      </Button>
      {open && (
        <div className="absolute right-0 top-10 z-20 min-w-[148px] rounded-lg border border-[var(--border)] bg-[var(--bg-card)] py-1 shadow-lg">
          <div className="px-3 py-1 text-[11px] text-[var(--text-muted)]">
            {hasSelection ? `导出 ${selectedIds.length} 个已选账号` : '导出当前筛选结果'}
          </div>
          {options.map(option => (
            <button
              key={option.key}
              onClick={() => doExport(option.key)}
              className="w-full px-3 py-1.5 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
