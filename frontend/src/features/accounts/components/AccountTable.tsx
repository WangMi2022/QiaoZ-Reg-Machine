import { Copy, ExternalLink, Mail } from 'lucide-react'
import { DataTableEmptyState, DataTableShell } from '@/components/data-table'
import { formatDateTime, translateAccountStatus } from '@/lib/i18n'
import { useI18n } from '@/lib/use-i18n'
import {
  getAccountOverview,
  getCashierUrl,
  getCompactStatusMeta,
  getDisplayBadges,
  getDisplayStatus,
  getPrimaryMetrics,
  getVerificationMailbox,
  STATUS_VARIANT,
  type AccountRecord,
  type DisplayBadge,
  type DisplayMetric,
} from '../model'
import { AccountActionMenu } from './AccountActionMenu'

type Language = 'zh-CN' | 'en-US'

type AccountTableProps = {
  accounts: AccountRecord[]
  selectedIds: Set<number>
  allSelectedOnPage: boolean
  onTogglePage: () => void
  onToggleOne: (id: number) => void
  onSelectAccount: (account: AccountRecord) => void
  onChanged: () => void
  onResult: (title: string, payload: unknown) => void
}

function copyToClipboard(text: string) {
  if (navigator.clipboard) {
    void navigator.clipboard.writeText(text)
    return
  }
  const element = document.createElement('textarea')
  element.value = text
  document.body.appendChild(element)
  element.select()
  document.execCommand('copy')
  document.body.removeChild(element)
}

function emailApiLine(email: string) {
  return `${email} https://hsxhome.com/api/find/openai?email=${email}&t=fzKIywnF4KEGGB_i`
}

function statusBadgeClass(variant: string) {
  return (({
    success: 'bg-emerald-500/10 text-emerald-500 ring-emerald-500/20',
    warning: 'bg-amber-500/10 text-amber-500 ring-amber-500/20',
    danger: 'bg-red-500/10 text-red-500 ring-red-500/20',
    secondary: 'bg-[var(--text-primary)]/5 text-[var(--text-secondary)] ring-[var(--border)]',
    default: 'bg-blue-500/10 text-blue-500 ring-blue-500/20',
  } as Record<string, string>)[variant]) || 'bg-[var(--text-primary)]/5 text-[var(--text-secondary)] ring-[var(--border)]'
}

function statusDotClass(variant: string) {
  if (variant === 'success') return 'bg-emerald-500 shadow-[0_0_4px_rgba(16,185,129,0.6)]'
  if (variant === 'warning') return 'bg-amber-500 shadow-[0_0_4px_rgba(245,158,11,0.6)]'
  if (variant === 'danger') return 'bg-red-500 shadow-[0_0_4px_rgba(239,68,68,0.6)]'
  if (variant === 'default') return 'bg-blue-500'
  return 'bg-gray-400'
}

function AccountStatusCell({ account, language }: { account: AccountRecord; language: Language }) {
  const primaryMetrics = getPrimaryMetrics(account)
  const status = getDisplayStatus(account)
  const variant = String(STATUS_VARIANT[status] || 'secondary')

  return (
    <div className="min-w-0 flex flex-col items-start gap-1.5">
      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${statusBadgeClass(variant)}`}>
        <span className={`mr-1 h-1 w-1 rounded-full ${statusDotClass(variant)}`} />
        {translateAccountStatus(status, language)}
      </span>
      {primaryMetrics.length > 0 ? (
        <div className="flex max-w-full flex-col gap-1">
          {primaryMetrics.slice(0, 2).map((metric: DisplayMetric) => (
            <div key={metric.key || metric.label} className="flex items-center gap-1.5">
              <span className="h-1 w-1 rounded-full bg-[var(--text-muted)] opacity-50" />
              <span className="whitespace-nowrap text-xs tracking-tight text-[var(--text-muted)]">
                <span className="mr-0.5 font-medium text-[var(--text-secondary)]">{metric.label}:</span>
                {String(metric.value || '-')}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="truncate text-xs text-[var(--text-muted)]" title={getCompactStatusMeta(account)}>
          {getCompactStatusMeta(account)}
        </div>
      )}
    </div>
  )
}

function AccountBadges({ badges }: { badges: DisplayBadge[] }) {
  if (!badges.length) return null
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {badges.slice(0, 3).map((badge, index) => (
        <span key={`${badge.label || 'badge'}-${index}`} className="rounded border border-[var(--border)]/50 bg-[var(--bg-pane)]/40 px-1 py-0.5 text-[11px] font-medium text-[var(--text-muted)] shadow-sm">
          {badge.label}
        </span>
      ))}
    </div>
  )
}

function AccountEmailCell({ account }: { account: AccountRecord }) {
  const overview = getAccountOverview(account)
  const verificationMailbox = getVerificationMailbox(account)
  const displayBadges = getDisplayBadges(account)

  return (
    <td className="px-3 py-2.5 align-top font-mono text-sm text-[var(--text-primary)]">
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="truncate tracking-tight" title={account.email}>{account.email}</span>
        <button type="button" onClick={event => { event.stopPropagation(); copyToClipboard(emailApiLine(account.email)) }} title="复制 Email+邮件API" className="text-[var(--text-muted)] opacity-0 transition-opacity hover:text-[var(--text-primary)] group-hover:opacity-100">
          <Copy className="h-3 w-3" />
        </button>
      </div>
      {verificationMailbox && (verificationMailbox.email || verificationMailbox.account_id || verificationMailbox.provider) ? (
        <div className="mt-1 flex truncate text-xs text-[var(--text-muted)] items-center gap-1" title={`验证邮箱: ${verificationMailbox.email || '-'} · ${verificationMailbox.provider || '-'}`}>
          <Mail className="h-3 w-3 flex-shrink-0 opacity-60" aria-hidden="true" />
          <span className="truncate">{verificationMailbox.email || '-'}</span>
        </div>
      ) : null}
      {typeof overview.remote_email === 'string' && overview.remote_email !== account.email ? (
        <div className="mt-1 truncate text-xs text-[var(--text-muted)]" title={`远端邮箱: ${overview.remote_email}`}>
          远端邮箱: {overview.remote_email}
        </div>
      ) : null}
      <AccountBadges badges={displayBadges} />
    </td>
  )
}

function AccountTableRow({
  account,
  selected,
  onToggleOne,
  onSelectAccount,
  onChanged,
  onResult,
  language,
}: {
  account: AccountRecord
  selected: boolean
  onToggleOne: (id: number) => void
  onSelectAccount: (account: AccountRecord) => void
  onChanged: () => void
  onResult: (title: string, payload: unknown) => void
  language: Language
}) {
  const cashierUrl = getCashierUrl(account)
  return (
    <tr key={account.id} className="group cursor-pointer border-b border-[var(--border)]/30 transition-colors hover:bg-[var(--text-primary)]/[0.02]" onClick={() => onSelectAccount(account)}>
      <td className="px-3 py-2.5" onClick={event => event.stopPropagation()}>
        <label className="touch-checkbox-hit-area">
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleOne(account.id)}
            className="checkbox-accent rounded-[3px] border-[var(--border)] bg-transparent text-[var(--text-primary)] opacity-40 transition-all focus:ring-[var(--text-primary)] focus:ring-offset-0 group-hover:opacity-100 data-[state=checked]:opacity-100"
            aria-label={`选择账号 ${account.email}`}
          />
        </label>
      </td>
      <AccountEmailCell account={account} />
      <td className="px-3 py-2.5 align-top font-mono text-[13px] text-[var(--text-muted)]">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="cursor-default select-none truncate blur-[3px] transition-all hover:select-auto hover:blur-none hover:text-[var(--text-primary)]" title={account.password}>{account.password}</span>
          <button type="button" onClick={event => { event.stopPropagation(); copyToClipboard(account.password || '') }} className="text-[var(--text-muted)] opacity-0 transition-opacity hover:text-[var(--text-primary)] group-hover:opacity-100" aria-label="复制密码">
            <Copy className="h-3 w-3" />
          </button>
        </div>
      </td>
      <td className="px-3 py-2.5 align-top">
        <AccountStatusCell account={account} language={language} />
      </td>
      <td className="px-3 py-2.5 align-top">
        {cashierUrl ? (
          <div className="flex items-center gap-1.5 whitespace-nowrap opacity-70 transition-opacity group-hover:opacity-100">
            <button type="button" onClick={event => { event.stopPropagation(); copyToClipboard(cashierUrl) }} className="rounded p-0.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-pane)] hover:text-[var(--text-primary)]" title="复制链接">
              <Copy className="h-3 w-3" />
            </button>
            <a href={cashierUrl} target="_blank" rel="noreferrer" onClick={event => event.stopPropagation()} className="rounded p-0.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-pane)] hover:text-[var(--text-primary)]" title="打开收银台">
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        ) : <span className="text-xs text-[var(--text-muted)]/50">-</span>}
      </td>
      <td className="whitespace-nowrap px-3 py-2.5 align-top font-mono text-xs text-[var(--text-muted)]">
        {account.created_at ? formatDateTime(account.created_at, language, {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }) : '-'}
      </td>
      <td className="px-3 py-2.5 align-top" onClick={event => event.stopPropagation()}>
        <div className="flex items-center justify-end opacity-60 transition-opacity group-hover:opacity-100">
          <AccountActionMenu
            acc={account}
            onDetail={() => onSelectAccount(account)}
            onDelete={onChanged}
            onResult={onResult}
            onChanged={onChanged}
          />
        </div>
      </td>
    </tr>
  )
}

export function AccountTable({
  accounts,
  selectedIds,
  allSelectedOnPage,
  onTogglePage,
  onToggleOne,
  onSelectAccount,
  onChanged,
  onResult,
}: AccountTableProps) {
  const { t, language } = useI18n()

  return (
    <DataTableShell className="min-h-0 flex-1" scrollClassName="glass-table-wrap">
      <table className="w-full min-w-[900px] table-fixed text-sm">
        <colgroup>
          <col className="w-10" />
          <col className="w-[30%]" />
          <col className="w-[12%]" />
          <col className="w-[26%]" />
          <col className="w-[8%]" />
          <col className="w-[12%]" />
          <col className="w-[12%]" />
        </colgroup>
        <thead className="sticky top-0 z-10 bg-[var(--bg-pane)]/80">
          <tr className="border-b border-[var(--border)] text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            <th className="w-10 px-3 py-2 text-left">
              <label className="touch-checkbox-hit-area">
                <input
                  type="checkbox"
                  checked={allSelectedOnPage}
                  onChange={onTogglePage}
                  className="checkbox-accent rounded-[3px] border-[var(--border)] bg-transparent text-[var(--text-primary)] focus:ring-[var(--text-primary)] focus:ring-offset-0"
                  aria-label="选择当前页账号"
                />
              </label>
            </th>
            <th className="px-3 py-2 text-left">{t('common.email')}</th>
            <th className="px-3 py-2 text-left">{t('common.password')}</th>
            <th className="px-3 py-2 text-left">{t('common.status')}</th>
            <th className="px-3 py-2 text-left">{t('accounts.link')}</th>
            <th className="px-3 py-2 text-left">{t('accounts.registeredAt')}</th>
            <th className="px-3 py-2 text-right">{t('common.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {accounts.length === 0 ? (
            <tr>
              <td colSpan={7} className="px-4 py-10 text-center">
                <DataTableEmptyState
                  title={t('accounts.emptyTitle')}
                  description={t('accounts.emptyDesc')}
                  className="data-table-empty-sticky"
                />
              </td>
            </tr>
          ) : null}
          {accounts.map(account => (
            <AccountTableRow
              key={account.id}
              account={account}
              selected={selectedIds.has(account.id)}
              onToggleOne={onToggleOne}
              onSelectAccount={onSelectAccount}
              onChanged={onChanged}
              onResult={onResult}
              language={language}
            />
          ))}
        </tbody>
      </table>
    </DataTableShell>
  )
}
