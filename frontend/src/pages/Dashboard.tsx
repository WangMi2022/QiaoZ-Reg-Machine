import { useEffect, useMemo, useState } from 'react'
import { getPlatforms } from '@/lib/app-data'
import { translateAccountStatus } from '@/lib/i18n'
import { useI18n } from '@/lib/i18n-context'
import { Badge } from '@/components/ui/badge'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { MetricGrid, SectionCard } from '@/components/layout/PageBlocks'
import {
  DASHBOARD_STATUS_VARIANT,
  DashboardMetricCard,
  PLATFORM_COLORS,
  buildDashboardMetrics,
  getDashboardStats,
  getDesktopState,
  type DashboardStats,
  type DesktopState,
} from '@/features/dashboard'


type PlatformMeta = {
  name: string
  display_name?: string
}

type DashboardBadgeVariant = 'default' | 'success' | 'warning' | 'danger' | 'secondary'

export default function Dashboard() {
  const { t, language } = useI18n()
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [desktopStates, setDesktopStates] = useState<Record<string, DesktopState>>({})
  const [loading, setLoading] = useState(false)
  const desktopPlatforms = ['cursor', 'kiro', 'chatgpt']

  const load = async () => {
    setLoading(true)
    try {
      const [data, platforms] = await Promise.all([
        getDashboardStats(),
        getPlatforms().catch(() => []),
      ])
      setStats(data)
      const desktopEntries = await Promise.all(
        (platforms || [])
          .filter((item: PlatformMeta) => ['cursor', 'kiro', 'chatgpt'].includes(item.name))
          .map(async (item: PlatformMeta) => {
            const state = await getDesktopState(item.name).catch(() => ({ available: false }))
            return [item.name, { ...state, platform: item.name, display_name: item.display_name }] as const
          }),
      )
      setDesktopStates(Object.fromEntries(desktopEntries))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const statCards = useMemo(() => buildDashboardMetrics(stats, {
    total: t('dashboard.totalAccounts'),
    trial: t('dashboard.trial'),
    subscribed: t('dashboard.subscribed'),
    invalid: t('dashboard.invalid'),
  }), [stats, t])
  const platformEntries = Object.entries(stats?.by_platform || {})
  const totalCount = Math.max(Number(stats?.total || 0), 0)

  const renderStatusGroup = (title: string, values: Record<string, number> | undefined, emptyCopy = t('dashboard.noData')) => (
    <div className="space-y-2">
      <div className="px-1 text-sm font-medium text-[var(--text-primary)]">{title}</div>
      {values && Object.keys(values).length > 0 ? Object.entries(values).map(([status, count]) => (
        <div key={status} className="flex items-center justify-between rounded-lg border border-[var(--border-soft)] bg-[var(--bg-pane)]/45 px-3 py-2.5">
          <Badge variant={DASHBOARD_STATUS_VARIANT[status] || 'secondary'}>{translateAccountStatus(status, language)}</Badge>
          <span className="text-sm text-[var(--text-secondary)]">{count}</span>
        </div>
      )) : (
        <div className="empty-state-panel">{emptyCopy}</div>
      )}
    </div>
  )

  return (
    <div className="space-y-4">
      <MetricGrid>
        {statCards.map((metric) => <DashboardMetricCard key={metric.key} metric={metric} />)}
      </MetricGrid>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(300px,0.55fr)]">
        <SectionCard
          title={t('dashboard.platformDistribution')}
          description="按平台拆分当前账号池规模，快速判断注册资源是否集中。"
          actions={
            <Button variant="outline" size="sm" onClick={load} disabled={loading}>
              <RefreshCw className={`mr-1 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              {t('common.refresh')}
            </Button>
          }
          contentClassName="space-y-3"
        >
            {platformEntries.length > 0 ? platformEntries.map(([platform, count]) => {
              const countValue = Number(count) || 0
              const ratio = totalCount > 0 ? Math.round((countValue / totalCount) * 100) : 0
              return (
                <div key={platform} className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-pane)]/45 px-3 py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className={`text-sm font-medium ${PLATFORM_COLORS[platform] || 'text-[var(--text-secondary)]'}`}>
                      {platform}
                    </span>
                    <span className="text-xs text-[var(--text-muted)]">{countValue} / {ratio}%</span>
                  </div>
                  <div className="progress-track mt-3">
                    <div className="progress-fill" style={{ width: `${ratio}%` }} />
                  </div>
                </div>
              )
            }) : (
              <div className="empty-state-panel">{stats ? t('dashboard.noPlatformData') : t('dashboard.loadingStats')}</div>
            )}
        </SectionCard>

        <SectionCard
          title={t('dashboard.desktopStatus')}
          description="检查本机桌面执行器是否安装、配置、打开并可用。"
          contentClassName="space-y-3"
        >
            {desktopPlatforms.map((platform) => {
              const state = desktopStates[platform]
              const label = state?.app_name || state?.display_name || platform
              const badges: Array<{ label: string; variant: DashboardBadgeVariant }> = state
                ? [
                    { label: state.installed ? t('dashboard.installed') : t('dashboard.notInstalled'), variant: state.installed ? 'success' : 'secondary' },
                    { label: state.configured ? t('dashboard.configured') : t('dashboard.notConfigured'), variant: state.configured ? 'success' : 'warning' },
                    { label: state.running ? t('dashboard.opened') : t('dashboard.notOpened'), variant: state.running ? 'success' : 'secondary' },
                    { label: state.ready ? t('dashboard.ready') : t('dashboard.notReady'), variant: state.ready ? 'success' : 'warning' },
                  ]
                : []
              return (
                <div key={platform} className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-pane)]/45 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-[var(--text-primary)]">{label}</div>
                      <div className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
                        {state?.available === false
                          ? (state?.message || t('dashboard.desktopUnavailable'))
                          : (state?.ready_label || state?.status_label || t('dashboard.desktopReadyDescription'))}
                      </div>
                    </div>
                    <Badge variant={state?.ready ? 'success' : 'secondary'}>
                      {state?.ready ? t('common.ready') : t('common.standby')}
                    </Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {badges.length > 0 ? badges.map((badge) => (
                      <Badge key={`${platform}-${badge.label}`} variant={badge.variant}>{badge.label}</Badge>
                    )) : (
                      <span className="text-xs text-[var(--text-muted)]">{t('common.loading')}</span>
                    )}
                  </div>
                </div>
              )
            })}
        </SectionCard>
      </div>

      <SectionCard
        title={t('dashboard.statusDistribution')}
        description="从套餐、生命周期和有效性三个维度观察账号健康度。"
        contentClassName="grid gap-4 xl:grid-cols-3"
      >
          {renderStatusGroup(t('dashboard.plan'), stats?.by_plan_state, t('dashboard.noPlanData'))}
          {renderStatusGroup(t('dashboard.lifecycle'), stats?.by_lifecycle_status, t('dashboard.noLifecycleData'))}
          {renderStatusGroup(t('dashboard.validity'), stats?.by_validity_status, t('dashboard.noValidityData'))}
      </SectionCard>
    </div>
  )
}
