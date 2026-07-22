import { useEffect, useState } from 'react'
import { useI18n } from '@/lib/i18n-context'
import { formatDateTime } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { KpiCard, PageToolbar, SectionCard } from '@/components/layout/PageBlocks'
import {
  SmsPoolReasonBadge,
  clearSmsPoolBlacklist,
  listSmsPoolBlacklist,
  restoreSmsPoolPhone,
  type SmsPoolBlacklistItem,
} from '@/features/sms-pool'
import { Ban, RefreshCw, Trash2, RotateCcw } from 'lucide-react'

export default function SmsPoolBlacklist() {
  const { t, language } = useI18n()
  const [items, setItems] = useState<SmsPoolBlacklistItem[]>([])
  const [loading, setLoading] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      setItems(await listSmsPoolBlacklist())
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const restore = async (phone: string) => {
    if (!window.confirm(t('smsPool.confirmRestore'))) return
    await restoreSmsPoolPhone(phone)
    void load()
  }

  const clearAll = async () => {
    if (!window.confirm(t('smsPool.confirmClearAll'))) return
    await clearSmsPoolBlacklist()
    void load()
  }

  return (
    <div className="space-y-4">
      <PageToolbar
        title="黑名单控制"
        description={t('smsPool.subtitle')}
        badges={<Badge variant="default">{t('common.total')} {items.length}</Badge>}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={load} disabled={loading}>
              <RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              {t('smsPool.refresh')}
            </Button>
            <Button variant="outline" size="sm" onClick={clearAll} disabled={loading || items.length === 0}>
              <Trash2 className="mr-1.5 h-4 w-4" />
              {t('smsPool.action.clearAll')}
            </Button>
          </>
        }
      />

      <div className="metric-grid xl:grid-cols-1">
        <KpiCard
          label="黑名单号码"
          value={items.length}
          icon={Ban}
          tone={items.length > 0 ? 'text-red-500' : 'text-emerald-500'}
          hint="PayPal OTP 风控失败后会进入该池，恢复后可重新参与 checkout。"
        />
      </div>

      {items.length === 0 ? (
        <SectionCard className="p-8 text-center" padded={false}>
          <p className="text-sm text-[var(--text-muted)]">{t('smsPool.empty')}</p>
        </SectionCard>
      ) : (
        <SectionCard
          title="黑名单明细"
          description="按号码、Relay 源、错误码和最后尝试时间定位被风控的号码。"
          padded={false}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-[var(--border)] bg-[var(--bg-hover)]">
                <tr className="text-left">
                  <th className="px-3 py-2 font-medium text-[var(--text-secondary)]">{t('smsPool.col.phone')}</th>
                  <th className="px-3 py-2 font-medium text-[var(--text-secondary)]">{t('smsPool.col.relayHost')}</th>
                  <th className="px-3 py-2 font-medium text-[var(--text-secondary)]">{t('smsPool.col.reason')}</th>
                  <th className="px-3 py-2 font-medium text-[var(--text-secondary)]">{t('smsPool.col.errorCode')}</th>
                  <th className="px-3 py-2 text-right font-medium text-[var(--text-secondary)]">{t('smsPool.col.failCount')}</th>
                  <th className="px-3 py-2 font-medium text-[var(--text-secondary)]">{t('smsPool.col.lastAttemptedAt')}</th>
                  <th className="px-3 py-2 font-medium text-[var(--text-secondary)]">{t('smsPool.col.taskId')}</th>
                  <th className="px-3 py-2 text-right font-medium text-[var(--text-secondary)]">{t('smsPool.col.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--bg-hover)]">
                    <td className="px-3 py-2 font-mono text-[var(--text-primary)]">{item.phone_e164}</td>
                    <td className="px-3 py-2 text-[var(--text-secondary)]">{item.relay_host || '-'}</td>
                    <td className="px-3 py-2"><SmsPoolReasonBadge item={item} t={t} /></td>
                    <td className="px-3 py-2 font-mono text-xs text-[var(--text-muted)]">{item.error_code || '-'}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-[var(--text-secondary)]">{item.fail_count}</td>
                    <td className="px-3 py-2 text-xs text-[var(--text-muted)]">
                      {item.last_attempted_at ? formatDateTime(item.last_attempted_at, language) : '-'}
                    </td>
                    <td className="px-3 py-2 text-xs text-[var(--text-muted)]" title={item.last_error_message}>
                      {item.task_id || '-'}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Button variant="outline" size="sm" onClick={() => void restore(item.phone_e164)}>
                        <RotateCcw className="mr-1 h-3.5 w-3.5" />
                        {t('smsPool.action.restore')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </div>
  )
}
