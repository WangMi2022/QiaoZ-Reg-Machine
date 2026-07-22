import { useState } from 'react'
import { Copy, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  getAccountOverview,
  getCashierUrl,
  getCredentials,
  getDisplayBadges,
  getDisplaySections,
  getDisplayStatus,
  getDisplayWarnings,
  getLifecycleStatus,
  getPlanState,
  getPrimaryMetrics,
  getPrimaryToken,
  getProviderAccounts,
  getSecondaryMetrics,
  getValidityStatus,
  getVerificationMailbox,
  STATUS_VARIANT,
  type AccountRecord,
  type CredentialRecord,
  type JsonRecord,
  type ProviderAccountRecord,
} from '../model'
import { updateAccount } from '../api'
import { DisplayMetricCard, DisplaySections, DisplayWarnings } from './AccountDisplay'

function copyText(text: string) {
  void navigator.clipboard.writeText(text)
}

function objectEntries(value: unknown): Array<[string, unknown]> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? Object.entries(value as Record<string, unknown>)
    : []
}

function ProviderAccountCard({ item, index }: { item: ProviderAccountRecord; index: number }) {
  const credentialEntries = objectEntries(item.credentials)
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] p-3">
      <div className="text-xs font-semibold text-[var(--text-primary)]">
        {item.provider_name || item.provider_type || 'provider'}
      </div>
      <div className="mt-1 break-all text-xs text-[var(--text-secondary)]">
        登录标识: {item.login_identifier || '-'}
      </div>
      {credentialEntries.length > 0 ? (
        <div className="mt-2 grid gap-2">
          {credentialEntries.map(([key, value]) => (
            <div key={`${item.provider_name || 'provider'}-${index}-${key}`}>
              <div className="text-[11px] text-[var(--text-muted)]">{key}</div>
              <div className="flex items-start gap-1">
                <div className="max-h-40 flex-1 overflow-y-auto break-all rounded-md border border-[var(--border)] bg-black/20 px-2 py-1.5 font-mono text-xs text-[var(--text-secondary)]">
                  {String(value || '-')}
                </div>
                {value ? (
                  <button type="button" onClick={() => copyText(String(value))} className="mt-1 shrink-0 text-[var(--text-muted)] hover:text-[var(--text-secondary)]" aria-label={`复制 ${key}`}>
                    <Copy className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function PlatformCredentialCard({ item }: { item: CredentialRecord }) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] p-3">
      <div className="text-[11px] text-[var(--text-muted)]">{item.key}</div>
      <div className="mt-1 flex items-start gap-1">
        <div className="max-h-40 flex-1 overflow-y-auto break-all rounded-md border border-[var(--border)] bg-black/20 px-2 py-1.5 font-mono text-xs text-[var(--text-secondary)]">
          {String(item.value || '')}
        </div>
        <button type="button" onClick={() => copyText(String(item.value || ''))} className="mt-1 shrink-0 text-[var(--text-muted)] hover:text-[var(--text-secondary)]" aria-label={`复制 ${item.key || '凭证'}`}>
          <Copy className="h-3 w-3" />
        </button>
      </div>
    </div>
  )
}

export function AccountDetailModal({ acc, onClose, onSave }: { acc: AccountRecord; onClose: () => void; onSave: () => void }) {
  const [form, setForm] = useState({
    lifecycle_status: getLifecycleStatus(acc),
    primary_token: getPrimaryToken(acc),
    cashier_url: getCashierUrl(acc),
  })
  const [saving, setSaving] = useState(false)
  const overview = getAccountOverview(acc)
  const verificationMailbox = getVerificationMailbox(acc)
  const providerAccounts = getProviderAccounts(acc)
  const credentials = getCredentials(acc)
  const primaryMetrics = getPrimaryMetrics(acc)
  const secondaryMetrics = getSecondaryMetrics(acc)
  const warnings = getDisplayWarnings(acc)
  const displayBadges = getDisplayBadges(acc)
  const displaySections = getDisplaySections(acc)
  const platformCredentials = credentials.filter((item) => item.scope === 'platform')
  const planTitle = String(acc.plan_name || overview.plan_name || overview.plan || getPlanState(acc))

  const save = async () => {
    setSaving(true)
    try {
      await updateAccount(Number(acc.id), form as JsonRecord)
      onSave()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog-panel dialog-panel-sm flex flex-col" style={{ maxHeight: '90vh' }} onClick={event => event.stopPropagation()}>
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">账号详情</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">{acc.email}</p>
          </div>
          <button type="button" onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]" aria-label="关闭账号详情">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
          <div className="relative overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--accent-soft)] p-4 shadow-[var(--shadow-soft)]">
            <div className="pointer-events-none absolute -right-16 -top-20 h-44 w-44 rounded-full bg-[var(--accent-soft)] blur-3xl" />
            <div className="relative flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs uppercase tracking-[0.18em] text-[var(--text-muted)]">核心状态</div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge variant={STATUS_VARIANT[getDisplayStatus(acc)] || 'secondary'}>{getDisplayStatus(acc)}</Badge>
                  <span className="text-lg font-semibold tracking-[-0.03em] text-[var(--text-primary)]">{planTitle}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-right text-[11px] text-[var(--text-muted)] sm:grid-cols-3">
                <div className="rounded-xl border border-[var(--border-soft)] bg-black/10 px-2.5 py-2">
                  <div className="uppercase tracking-[0.12em]">生命周期</div>
                  <div className="mt-1 text-[var(--text-primary)]">{getLifecycleStatus(acc)}</div>
                </div>
                <div className="rounded-xl border border-[var(--border-soft)] bg-black/10 px-2.5 py-2">
                  <div className="uppercase tracking-[0.12em]">有效性</div>
                  <div className="mt-1 text-[var(--text-primary)]">{getValidityStatus(acc)}</div>
                </div>
                <div className="rounded-xl border border-[var(--border-soft)] bg-black/10 px-2.5 py-2">
                  <div className="uppercase tracking-[0.12em]">套餐状态</div>
                  <div className="mt-1 text-[var(--text-primary)]">{getPlanState(acc)}</div>
                </div>
              </div>
            </div>
            {secondaryMetrics.length > 0 ? (
              <div className="relative mt-4 grid gap-2 sm:grid-cols-2">
                {secondaryMetrics.slice(0, 4).map((metric) => (
                  <DisplayMetricCard key={metric.key || metric.label} metric={metric} compact />
                ))}
              </div>
            ) : null}
          </div>

          {primaryMetrics.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {primaryMetrics.map((metric) => (
                <DisplayMetricCard key={metric.key || metric.label} metric={metric} />
              ))}
            </div>
          ) : null}

          <DisplayWarnings warnings={warnings} />
          <DisplaySections sections={displaySections} />

          {(displayBadges.length > 0 || verificationMailbox?.email) ? (
            <div className="space-y-2">
              {displayBadges.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {displayBadges.map((badge, index) => (
                    <span key={`${badge.label || 'badge'}-${index}`} className="rounded-full border border-[var(--border)] bg-[var(--bg-hover)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
                      {badge.label}
                    </span>
                  ))}
                </div>
              ) : null}
              {verificationMailbox?.email ? (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                  验证码邮箱: {verificationMailbox.email} · {verificationMailbox.provider || '-'} · ID {verificationMailbox.account_id || '-'}
                </div>
              ) : null}
            </div>
          ) : null}

          {providerAccounts.length > 0 ? (
            <div className="space-y-2">
              <label className="block text-xs text-[var(--text-muted)]">Provider Accounts</label>
              {providerAccounts.map((item, index) => (
                <ProviderAccountCard key={`${item.provider_name || 'provider'}-${item.login_identifier || index}`} item={item} index={index} />
              ))}
            </div>
          ) : null}

          {platformCredentials.length > 0 ? (
            <div className="space-y-2">
              <label className="block text-xs text-[var(--text-muted)]">Platform Credentials</label>
              {platformCredentials.map((item) => (
                <PlatformCredentialCard key={`${item.scope}-${item.key}`} item={item} />
              ))}
            </div>
          ) : null}

          <div>
            <label className="mb-1 block text-xs text-[var(--text-muted)]">生命周期状态</label>
            <select value={form.lifecycle_status} onChange={event => setForm(current => ({ ...current, lifecycle_status: event.target.value }))} className="control-surface appearance-none">
              {['registered', 'trial', 'subscribed', 'expired', 'invalid'].map(status => <option key={status} value={status}>{status}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--text-muted)]">主凭证</label>
            <textarea value={form.primary_token} onChange={event => setForm(current => ({ ...current, primary_token: event.target.value }))} rows={2} className="control-surface control-surface-mono resize-none" />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--text-muted)]">试用链接</label>
            <textarea value={form.cashier_url} onChange={event => setForm(current => ({ ...current, cashier_url: event.target.value }))} rows={2} className="control-surface control-surface-mono resize-none" />
          </div>
        </div>
        <div className="flex shrink-0 gap-3 border-t border-[var(--border)] px-6 py-4">
          <Button onClick={save} disabled={saving} className="flex-1">{saving ? '保存中...' : '保存'}</Button>
          <Button variant="outline" onClick={onClose} className="flex-1">取消</Button>
        </div>
      </div>
    </div>
  )
}
