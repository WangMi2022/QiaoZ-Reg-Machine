import { Download, Loader2, Plus, RefreshCw, ShieldCheck, Trash2, Upload, Zap, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { translateAccountStatus } from '@/lib/i18n'
import { useI18n } from '@/lib/use-i18n'
import { ACCOUNT_TOOL_BUTTON_CLASS, type AccountToolbarStats } from '../model'
import { ExportAccountsMenu } from './ExportAccountsMenu'

type AccountToolbarProps = {
  tab: string
  platformLabel: string
  total: number
  stats: AccountToolbarStats
  selectedIds: Set<number>
  search: string
  filterStatus: string
  debouncedSearch: string
  loading: boolean
  batchRefreshing: boolean
  bulkDeleting: boolean
  oauthBusy: boolean
  getRtBusy: boolean
  getRtBypassBusy: boolean
  onSearchChange: (value: string) => void
  onFilterStatusChange: (value: string) => void
  onOpenRegister: () => void
  onOpenImport: () => void
  onOpenAdd: () => void
  onExportCsv: () => void
  onOpenOAuth: () => void
  onOpenGetRt: () => void
  onOpenGetRtBypass: () => void
  onRefreshCredits: () => void | Promise<void>
  onReload: () => void | Promise<void>
  onBulkDelete: () => void | Promise<void>
}

function SummaryChip({ children, className }: { children: string; className: string }) {
  return (
    <span className={`flex items-center rounded-full px-2 py-0.5 font-medium ring-1 ring-inset ${className}`}>
      {children}
    </span>
  )
}

export function AccountToolbar({
  tab,
  platformLabel,
  total,
  stats,
  selectedIds,
  search,
  filterStatus,
  debouncedSearch,
  loading,
  batchRefreshing,
  bulkDeleting,
  oauthBusy,
  getRtBusy,
  getRtBypassBusy,
  onSearchChange,
  onFilterStatusChange,
  onOpenRegister,
  onOpenImport,
  onOpenAdd,
  onExportCsv,
  onOpenOAuth,
  onOpenGetRt,
  onOpenGetRtBypass,
  onRefreshCredits,
  onReload,
  onBulkDelete,
}: AccountToolbarProps) {
  const { t, language } = useI18n()
  const selectedCount = selectedIds.size

  return (
    <Card className="shrink-0 border border-[var(--border)] bg-[var(--bg-pane)]/40 shadow-sm">
      <div className="flex flex-col gap-3 border-b border-[var(--border)]/50 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-3">
          <h1 className="shrink-0 text-lg font-semibold tracking-tight text-[var(--text-primary)]">{platformLabel}</h1>
          <div className="hidden h-4 w-[1px] bg-[var(--border)] sm:block" />
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
            <span className="shrink-0 text-[var(--text-muted)]">{t('accounts.count', { count: total })}</span>
            {stats.trial > 0 ? <SummaryChip className="bg-emerald-500/10 text-emerald-500 ring-emerald-500/20">{t('accounts.trial', { count: stats.trial })}</SummaryChip> : null}
            {stats.subscribed > 0 ? <SummaryChip className="bg-blue-500/10 text-blue-500 ring-blue-500/20">{t('accounts.subscribed', { count: stats.subscribed })}</SummaryChip> : null}
            {stats.linkedCashier > 0 ? <SummaryChip className="bg-amber-500/10 text-amber-500 ring-amber-500/20">{t('accounts.linked', { count: stats.linkedCashier })}</SummaryChip> : null}
            {stats.invalid > 0 ? <SummaryChip className="bg-red-500/10 text-red-500 ring-red-500/20">{t('accounts.invalid', { count: stats.invalid })}</SummaryChip> : null}
            {selectedCount > 0 ? <SummaryChip className="bg-[var(--text-primary)]/10 text-[var(--text-primary)] ring-[var(--text-primary)]/20">{t('accounts.selected', { count: selectedCount })}</SummaryChip> : null}
          </div>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto lg:justify-end">
          <Button size="sm" onClick={onOpenRegister} className="h-8 shrink-0 whitespace-nowrap shadow-sm">
            <Plus className="mr-1.5 h-3.5 w-3.5 shrink-0" />
            {t('accounts.autoRegister')}
          </Button>
          <div className="hidden h-4 w-[1px] shrink-0 bg-[var(--border)] sm:block" />
          <Button size="sm" variant="outline" onClick={onOpenImport} className={ACCOUNT_TOOL_BUTTON_CLASS}>
            <Upload className="mr-1.5 h-3.5 w-3.5 shrink-0" />
            {t('accounts.import')}
          </Button>
          {tab === 'chatgpt' ? (
            <ExportAccountsMenu
              platform={tab}
              total={total}
              statusFilter={filterStatus}
              searchFilter={debouncedSearch}
              selectedIds={[...selectedIds]}
            />
          ) : (
            <Button size="sm" variant="outline" onClick={onExportCsv} disabled={total === 0} className={ACCOUNT_TOOL_BUTTON_CLASS}>
              <Download className="mr-1.5 h-3.5 w-3.5 shrink-0" />
              {t('accounts.export')}
            </Button>
          )}
          {tab === 'chatgpt' ? (
            <Button size="sm" variant="outline" onClick={onOpenOAuth} disabled={oauthBusy || selectedCount === 0} className={ACCOUNT_TOOL_BUTTON_CLASS}>
              {oauthBusy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 shrink-0 animate-spin" /> : <ShieldCheck className="mr-1.5 h-3.5 w-3.5 shrink-0" />}
              Codex OAuth
            </Button>
          ) : null}
          {tab === 'chatgpt' ? (
            <Button size="sm" variant="outline" onClick={onOpenGetRt} disabled={getRtBusy || selectedCount === 0} className={ACCOUNT_TOOL_BUTTON_CLASS}>
              {getRtBusy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 shrink-0 animate-spin" /> : <Zap className="mr-1.5 h-3.5 w-3.5 shrink-0" />}
              获取rt
            </Button>
          ) : null}
          {tab === 'chatgpt' ? (
            <Button size="sm" variant="outline" onClick={onOpenGetRtBypass} disabled={getRtBypassBusy || selectedCount === 0} className={ACCOUNT_TOOL_BUTTON_CLASS}>
              {getRtBypassBusy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 shrink-0 animate-spin" /> : <ShieldCheck className="mr-1.5 h-3.5 w-3.5 shrink-0" />}
              获取rt(绕过)
            </Button>
          ) : null}
          <Button size="sm" variant="outline" onClick={onOpenAdd} className={ACCOUNT_TOOL_BUTTON_CLASS}>
            <Plus className="mr-1.5 h-3.5 w-3.5 shrink-0" />
            {t('accounts.manualAdd')}
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-3 bg-[var(--bg-pane)]/20 px-5 py-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-1 flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1 md:max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <label htmlFor="accounts-search" className="sr-only">{t('accounts.searchPlaceholder')}</label>
            <input
              id="accounts-search"
              type="search"
              placeholder={t('accounts.searchPlaceholder')}
              value={search}
              onChange={event => onSearchChange(event.target.value)}
              className="control-surface control-surface-compact w-full pl-8"
            />
          </div>
          <label className="sr-only" htmlFor="accounts-status-filter">{t('accounts.allStatuses')}</label>
          <select
            id="accounts-status-filter"
            value={filterStatus}
            onChange={event => onFilterStatusChange(event.target.value)}
            className="control-surface control-surface-compact w-full appearance-none md:w-auto md:min-w-40"
          >
            <option value="">{t('accounts.allStatuses')}</option>
            <option value="registered">{translateAccountStatus('registered', language)}</option>
            <option value="trial">{t('dashboard.trial')}</option>
            <option value="subscribed">{t('dashboard.subscribed')}</option>
            <option value="free">{t('accounts.free')}</option>
            <option value="eligible">{t('accounts.eligible')}</option>
            <option value="expired">{t('accounts.expired')}</option>
            <option value="invalid">{t('dashboard.invalid')}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={batchRefreshing || loading}
            className="h-8 px-2.5 text-[var(--text-muted)] hover:bg-amber-500/10 hover:text-amber-500"
            title={t('accounts.refreshCreditsTitle')}
            onClick={onRefreshCredits}
          >
            <Zap className={`mr-1 h-3.5 w-3.5 ${batchRefreshing ? 'animate-pulse' : ''}`} />
            {batchRefreshing ? t('accounts.refreshingCredits') : t('accounts.refreshCredits')}
          </Button>
          <Button variant="ghost" size="sm" onClick={onReload} disabled={loading} className="touch-target-square h-8 w-8 p-0 text-[var(--text-muted)] hover:text-[var(--text-primary)]" aria-label="刷新账号列表">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
          {selectedCount > 0 ? (
            <Button size="sm" variant="ghost" disabled={bulkDeleting} className="h-8 px-2.5 text-red-500 hover:bg-red-500/10 hover:text-red-600" onClick={onBulkDelete}>
              <Trash2 className="mr-1.5 h-3.5 w-3.5" />
              {bulkDeleting ? t('common.deleting') : t('common.delete')}
            </Button>
          ) : null}
        </div>
      </div>
    </Card>
  )
}
