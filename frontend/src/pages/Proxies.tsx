import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '@/lib/i18n-context'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { MetricGrid, PageToolbar, SectionCard, StateNotice } from '@/components/layout/PageBlocks'
import {
  ProxyMetricCard,
  buildProxyMetrics,
  checkProxies,
  createProxiesBulk,
  createProxy,
  deleteProxy,
  getProxyStats,
  listProxies,
  toggleProxy,
  type ProxyRecord,
} from '@/features/proxies'
import { Plus, Trash2, RefreshCw, ToggleLeft, ToggleRight } from 'lucide-react'

export default function Proxies() {
  const { t } = useI18n()
  const [proxies, setProxies] = useState<ProxyRecord[]>([])
  const [newProxy, setNewProxy] = useState('')
  const [region, setRegion] = useState('')
  const [checking, setChecking] = useState(false)

  const load = () => listProxies().then(setProxies)

  useEffect(() => { void load() }, [])

  const add = async () => {
    if (!newProxy.trim()) return
    const lines = newProxy.trim().split('\n').map(line => line.trim()).filter(Boolean)
    if (lines.length > 1) {
      await createProxiesBulk(lines, region)
    } else {
      await createProxy(lines[0], region)
    }
    setNewProxy('')
    void load()
  }

  const del = async (id: number) => {
    await deleteProxy(id)
    void load()
  }

  const toggle = async (id: number) => {
    await toggleProxy(id)
    void load()
  }

  const check = async () => {
    setChecking(true)
    await checkProxies()
    window.setTimeout(() => { void load(); setChecking(false) }, 3000)
  }

  const stats = useMemo(() => getProxyStats(proxies), [proxies])
  const metricCards = useMemo(() => buildProxyMetrics(proxies, {
    count: t('proxies.metric.count'),
    enabled: t('proxies.metric.enabled'),
    success: t('proxies.metric.success'),
    fail: t('proxies.metric.fail'),
  }), [proxies, t])

  return (
    <div className="space-y-4">
      <PageToolbar
        title="资源池控制"
        description="统一维护注册、支付和浏览器自动化需要使用的代理资源池。"
        badges={
          <>
            <Badge variant="default">{t('common.total')} {proxies.length}</Badge>
            <Badge variant="secondary">{t('proxies.activeBadge', { count: stats.active })}</Badge>
          </>
        }
        actions={
          <Button variant="outline" size="sm" onClick={check} disabled={checking}>
            <RefreshCw className={`mr-1.5 h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
            {t('proxies.checkAll')}
          </Button>
        }
      />

      <MetricGrid>
        {metricCards.map((metric) => <ProxyMetricCard key={metric.key} metric={metric} />)}
      </MetricGrid>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,330px)_minmax(0,1fr)]">
        <SectionCard
          title={t('proxies.addTitle')}
          description="支持单条或多行批量导入，重复导入可直接覆盖现有资源。"
        >
          <div className="space-y-4">
            <textarea
              value={newProxy}
              onChange={event => setNewProxy(event.target.value)}
              placeholder="http://user:pass@host:port"
              rows={8}
              className="control-surface control-surface-mono resize-none"
            />
            <input
              value={region}
              onChange={event => setRegion(event.target.value)}
              placeholder={t('proxies.regionPlaceholder')}
              className="control-surface"
            />
            <StateNotice>{t('proxies.hint')}</StateNotice>
            <Button onClick={add} className="w-full">
              <Plus className="mr-1.5 h-4 w-4" />
              {t('proxies.addToPool')}
            </Button>
          </div>
        </SectionCard>

        <SectionCard
          title={t('proxies.list')}
          description="启停、删除和检测结果会影响后续注册任务的资源选择。"
          padded={false}
        >
          <div className="glass-table-wrap">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
                  <th className="px-4 py-2.5 text-left">{t('proxies.address')}</th>
                  <th className="px-4 py-2.5 text-left">{t('proxies.region')}</th>
                  <th className="px-4 py-2.5 text-left">{t('proxies.successFailure')}</th>
                  <th className="px-4 py-2.5 text-left">{t('common.status')}</th>
                  <th className="px-4 py-2.5 text-left">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {proxies.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8">
                      <div className="empty-state-panel">{t('proxies.empty')}</div>
                    </td>
                  </tr>
                )}
                {proxies.map(proxy => (
                  <tr key={proxy.id} className="border-b border-[var(--border)]/40 hover:bg-[var(--bg-hover)]/70">
                    <td className="px-4 py-2.5 font-mono text-xs text-[var(--text-secondary)]">{proxy.url}</td>
                    <td className="px-4 py-2.5 text-[var(--text-muted)]">{proxy.region || '-'}</td>
                    <td className="px-4 py-2.5">
                      <span className="text-emerald-400">{proxy.success_count}</span>
                      <span className="text-[var(--text-muted)]"> / </span>
                      <span className="text-red-400">{proxy.fail_count}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant={proxy.is_active ? 'success' : 'danger'}>
                        {proxy.is_active ? t('common.active') : t('common.disabled')}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => void toggle(proxy.id)} className="table-action-btn">
                          {proxy.is_active ? <ToggleRight className="mr-1.5 h-4 w-4" /> : <ToggleLeft className="mr-1.5 h-4 w-4" />}
                          {proxy.is_active ? t('proxies.disable') : t('common.enabled')}
                        </button>
                        <button type="button" onClick={() => void del(proxy.id)} className="table-action-btn table-action-btn-danger">
                          <Trash2 className="mr-1.5 h-4 w-4" />
                          {t('common.delete')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      </div>
    </div>
  )
}
