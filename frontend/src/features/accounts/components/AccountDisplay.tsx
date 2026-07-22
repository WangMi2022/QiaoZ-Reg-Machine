import { formatResultValue, normalizePercent, type DisplayMetric, type DisplaySection, type DisplayWarning, type JsonRecord } from '../model'

export function ResultStat({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] px-3 py-2">
      <div className="text-[11px] uppercase tracking-[0.16em] text-[var(--text-muted)]">{label}</div>
      <div className="mt-1 break-all text-sm font-medium text-[var(--text-primary)]">{formatResultValue(value)}</div>
    </div>
  )
}

function metricToneClass(tone?: string) {
  if (tone === 'good') return 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200'
  if (tone === 'warning') return 'border-amber-500/25 bg-amber-500/10 text-amber-200'
  if (tone === 'danger') return 'border-red-500/25 bg-red-500/10 text-red-200'
  return 'border-[var(--border)] bg-[var(--bg-hover)] text-[var(--text-primary)]'
}

function metricAccentClass(tone?: string) {
  if (tone === 'good') return 'from-emerald-400/70 to-cyan-300/50'
  if (tone === 'warning') return 'from-amber-300/80 to-orange-300/50'
  if (tone === 'danger') return 'from-red-400/80 to-rose-300/50'
  return 'from-[var(--accent)]/80 to-[var(--accent-strong)]/45'
}

export function DisplayMetricCard({ metric, compact = false }: { metric: DisplayMetric; compact?: boolean }) {
  const percent = normalizePercent(metric.percent)
  return (
    <div className={`group relative overflow-hidden rounded-lg border px-3.5 py-3 ${metricToneClass(metric.tone)}`}>
      <div className={`pointer-events-none absolute inset-y-0 left-0 w-1 bg-gradient-to-b ${metricAccentClass(metric.tone)}`} />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-[0.18em] opacity-65">{metric.label || '-'}</div>
          {metric.sub ? <div className="mt-1 truncate text-[11px] opacity-65">{metric.sub}</div> : null}
        </div>
        <div className={`${compact ? 'text-sm' : 'text-lg'} shrink-0 font-semibold tracking-[-0.03em]`}>{formatResultValue(metric.value)}</div>
      </div>
      {percent !== null ? (
        <div className="relative mt-3 h-1.5 overflow-hidden rounded-full bg-black/25">
          <div className={`h-full rounded-full bg-gradient-to-r ${metricAccentClass(metric.tone)}`} style={{ width: `${percent}%` }} />
        </div>
      ) : null}
    </div>
  )
}

export function DisplayWarnings({ warnings }: { warnings: DisplayWarning[] }) {
  if (!warnings.length) return null
  return (
    <div className="space-y-2">
      {warnings.map((item, index) => (
        <div key={`${item.key || 'warning'}-${index}`} className={`rounded-xl border px-3 py-2 text-xs ${metricToneClass(item.tone || 'warning')}`}>
          {item.message || '-'}
        </div>
      ))}
    </div>
  )
}

function sectionItems(section: DisplaySection): JsonRecord[] {
  return Array.isArray(section.items) ? section.items.filter((item): item is JsonRecord => Boolean(item && typeof item === 'object' && !Array.isArray(item))) : []
}

function itemMetrics(item: JsonRecord): JsonRecord[] {
  return Array.isArray(item.metrics) ? item.metrics.filter((metric): metric is JsonRecord => Boolean(metric && typeof metric === 'object' && !Array.isArray(metric))) : []
}

export function DisplaySections({ sections }: { sections: DisplaySection[] }) {
  if (!sections.length) return null
  return (
    <div className="space-y-3">
      {sections.map((section) => (
        <div key={section.key || section.title} className="rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] p-3">
          <div className="text-xs font-semibold text-[var(--text-primary)]">{section.title || '明细'}</div>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {sectionItems(section).map((item, index) => (
              <div key={`${String(item.title || 'item')}-${index}`} className="rounded-lg border border-[var(--border)] bg-black/20 p-3">
                <div className="text-xs font-semibold text-[var(--text-primary)]">{String(item.title || '-')}</div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-[var(--text-secondary)]">
                  {itemMetrics(item).map((metric) => (
                    <div key={String(metric.key || metric.label)}>
                      <span className="text-[var(--text-muted)]">{String(metric.label || '-')}: </span>
                      <span>{formatResultValue(metric.value)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function payloadRecord(payload: unknown): JsonRecord {
  return payload && typeof payload === 'object' && !Array.isArray(payload) ? payload as JsonRecord : {}
}

function recordEntries(value: unknown): Array<[string, JsonRecord]> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return []
  return Object.entries(value as Record<string, unknown>)
    .filter((entry): entry is [string, JsonRecord] => Boolean(entry[1] && typeof entry[1] === 'object' && !Array.isArray(entry[1])))
}

export function ActionResultHighlights({ payload }: { payload: unknown }) {
  const data = payloadRecord(payload)
  if (!Object.keys(data).length) return null

  const stats: Array<{ label: string; value: unknown }> = []
  if ('valid' in data) stats.push({ label: '账号有效', value: data.valid })
  if (data.membership_type) stats.push({ label: '套餐', value: data.membership_type })
  if (data.plan) stats.push({ label: '套餐', value: data.plan })
  if (data.plan_id) stats.push({ label: 'Plan ID', value: data.plan_id })
  if (typeof data.has_valid_payment_method === 'boolean') stats.push({ label: '已绑卡', value: data.has_valid_payment_method })
  if ('trial_eligible' in data) stats.push({ label: '可试用', value: data.trial_eligible })
  if (data.trial_length_days) stats.push({ label: '试用天数', value: data.trial_length_days })
  if (data.remaining_credits) stats.push({ label: '剩余额度', value: data.remaining_credits })
  if (data.usage_total) stats.push({ label: '已用额度', value: data.usage_total })
  if (data.plan_credits) stats.push({ label: '总额度', value: data.plan_credits })

  const usageSummary = payloadRecord(data.usage_summary)
  if (usageSummary.plan_title) stats.push({ label: 'Kiro 套餐', value: usageSummary.plan_title })
  if ('days_until_reset' in usageSummary) stats.push({ label: '重置倒计时', value: usageSummary.days_until_reset })
  if (usageSummary.next_reset_at) stats.push({ label: '下次重置', value: usageSummary.next_reset_at })

  const portalSession = payloadRecord(data.portal_session)
  if ('available' in portalSession) stats.push({ label: 'Portal 可用', value: portalSession.available })

  const desktopAppState = payloadRecord(data.desktop_app_state)
  if (desktopAppState.app_name) stats.push({ label: '桌面应用', value: desktopAppState.app_name })
  if ('running' in desktopAppState) stats.push({ label: '桌面已打开', value: desktopAppState.running })
  if ('ready' in desktopAppState) stats.push({ label: '桌面就绪', value: desktopAppState.ready })

  if (data.key_prefix) stats.push({ label: 'API Key 前缀', value: data.key_prefix })
  if (data.key_prefix && data.name) stats.push({ label: 'Key 名称', value: data.name })
  if (data.key_prefix && data.id) stats.push({ label: 'Key ID', value: data.id })

  const cursorModels = recordEntries(usageSummary.models)
  const kiroBreakdowns = Array.isArray(usageSummary.breakdowns) ? usageSummary.breakdowns as JsonRecord[] : []
  const kiroPlans = Array.isArray(usageSummary.plans) ? usageSummary.plans as JsonRecord[] : []

  if (stats.length === 0 && cursorModels.length === 0 && kiroBreakdowns.length === 0 && kiroPlans.length === 0 && !data.quota_note) {
    return null
  }

  return (
    <div className="mb-4 space-y-4">
      {stats.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map(item => <ResultStat key={item.label} label={item.label} value={item.value} />)}
        </div>
      )}

      {cursorModels.length > 0 && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] p-4">
          <div className="text-sm font-semibold text-[var(--text-primary)]">Cursor Usage</div>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {cursorModels.map(([model, info]) => (
              <div key={model} className="rounded-lg border border-[var(--border)] bg-black/20 p-3">
                <div className="text-xs font-semibold text-[var(--text-primary)]">{model}</div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-[var(--text-secondary)]">
                  <div>请求数: {formatResultValue(info.num_requests)}</div>
                  <div>总请求: {formatResultValue(info.num_requests_total)}</div>
                  <div>Token: {formatResultValue(info.num_tokens)}</div>
                  <div>剩余请求: {formatResultValue(info.remaining_requests)}</div>
                  <div>请求上限: {formatResultValue(info.max_request_usage)}</div>
                  <div>Token 上限: {formatResultValue(info.max_token_usage)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {kiroBreakdowns.length > 0 && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] p-4">
          <div className="text-sm font-semibold text-[var(--text-primary)]">Kiro Usage</div>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {kiroBreakdowns.map((item, index) => (
              <div key={`${String(item.resource_type || item.display_name)}-${index}`} className="rounded-lg border border-[var(--border)] bg-black/20 p-3">
                <div className="text-xs font-semibold text-[var(--text-primary)]">{String(item.display_name || item.resource_type)}</div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-[var(--text-secondary)]">
                  <div>已用: {formatResultValue(item.current_usage)}</div>
                  <div>上限: {formatResultValue(item.usage_limit)}</div>
                  <div>剩余: {formatResultValue(item.remaining_usage)}</div>
                  <div>单位: {formatResultValue(item.unit)}</div>
                  <div>试用状态: {formatResultValue(item.trial_status)}</div>
                  <div>试用到期: {formatResultValue(item.trial_expiry)}</div>
                  <div>试用上限: {formatResultValue(item.trial_usage_limit)}</div>
                  <div>试用剩余: {formatResultValue(item.trial_remaining_usage)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {kiroPlans.length > 0 && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] p-4">
          <div className="text-sm font-semibold text-[var(--text-primary)]">Kiro Plans</div>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {kiroPlans.map((plan) => (
              <div key={String(plan.name)} className="rounded-lg border border-[var(--border)] bg-black/20 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">{String(plan.title || plan.name)}</div>
                  <div className="text-xs text-emerald-400">{formatResultValue(plan.amount)} {String(plan.currency || '')}</div>
                </div>
                <div className="mt-1 text-[11px] text-[var(--text-muted)]">{String(plan.billing_interval || '-')}</div>
                {Array.isArray(plan.features) && plan.features.length > 0 && (
                  <div className="mt-2 break-words text-xs text-[var(--text-secondary)]">
                    {(plan.features as unknown[]).map(String).join(' · ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {Boolean(data.quota_note) && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          {String(data.quota_note)}
        </div>
      )}
    </div>
  )
}
