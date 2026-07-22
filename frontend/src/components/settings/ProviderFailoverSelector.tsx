import { useMemo, useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUp, CheckCircle2, Circle, ListChecks, RotateCcw, Route, Search, ShieldCheck, X, Zap } from 'lucide-react'
import { cn } from '@/lib/utils'

export type ProviderFailoverOption = {
  provider_key: string
  display_name?: string
  catalog_label?: string
  label?: string
  description?: string
  enabled?: boolean
  is_default?: boolean
}

type ProviderFailoverSelectorProps = {
  providers: ProviderFailoverOption[]
  selectedKeys: string[]
  onChange: (keys: string[]) => void
  title?: string
  description?: string
  emptyText?: string
  orderLabel?: string
  className?: string
  compact?: boolean
}

const FAILOVER_REASONS = ['租号失败', '提交失败', '收码超时', '验证码失败']

function providerLabel(provider: ProviderFailoverOption | undefined, fallback: string) {
  return provider?.display_name || provider?.catalog_label || provider?.label || provider?.provider_key || fallback
}

function providerDescription(provider: ProviderFailoverOption | undefined) {
  return provider?.description || provider?.provider_key || ''
}

function normalizeSelectedKeys(keys: string[], providers: ProviderFailoverOption[]) {
  const enabledKeys = new Set(
    providers
      .filter(provider => provider.enabled !== false)
      .map(provider => provider.provider_key)
      .filter(Boolean),
  )
  const seen = new Set<string>()
  return (keys || []).filter((key) => {
    if (!key || !enabledKeys.has(key) || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function ProviderFailoverSelector({
  providers,
  selectedKeys,
  onChange,
  title = '接码服务失败重试顺序',
  description = '可多选；任务会先使用 #1，当前服务失败后自动尝试下一个。',
  emptyText = '未选择服务，本任务不会启用手机号接码。',
  orderLabel = '失败重试链路',
  className,
  compact = false,
}: ProviderFailoverSelectorProps) {
  const [query, setQuery] = useState('')
  const enabledProviders = useMemo(
    () => providers.filter(provider => provider.enabled !== false),
    [providers],
  )
  const normalizedKeys = useMemo(
    () => normalizeSelectedKeys(selectedKeys, providers),
    [providers, selectedKeys],
  )
  const providerMap = useMemo(
    () => new Map(providers.map(provider => [provider.provider_key, provider])),
    [providers],
  )
  const providerOrderMap = useMemo(
    () => new Map(providers.map((provider, index) => [provider.provider_key, index])),
    [providers],
  )
  const defaultProvider = enabledProviders.find(provider => provider.is_default) || enabledProviders[0]
  const orderedEnabledKeys = [
    ...(defaultProvider?.provider_key ? [defaultProvider.provider_key] : []),
    ...enabledProviders.map(provider => provider.provider_key).filter(key => key && key !== defaultProvider?.provider_key),
  ]
  const fallbackCount = Math.max(0, normalizedKeys.length - 1)
  const chainText = normalizedKeys.length > 0
    ? normalizedKeys.map((key, index) => `#${index + 1} ${providerLabel(providerMap.get(key), key)}`).join(' → ')
    : emptyText
  const visibleProviders = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    const selectedOrder = new Map(normalizedKeys.map((key, index) => [key, index]))
    return providers
      .filter((provider) => {
        if (!keyword) return true
        const haystack = [
          provider.provider_key,
          providerLabel(provider, provider.provider_key),
          providerDescription(provider),
        ].join(' ').toLowerCase()
        return haystack.includes(keyword)
      })
      .sort((a, b) => {
        const aSelected = selectedOrder.has(a.provider_key)
        const bSelected = selectedOrder.has(b.provider_key)
        if (aSelected !== bSelected) return aSelected ? -1 : 1
        if (aSelected && bSelected) {
          return (selectedOrder.get(a.provider_key) || 0) - (selectedOrder.get(b.provider_key) || 0)
        }
        if (Boolean(a.is_default) !== Boolean(b.is_default)) return a.is_default ? -1 : 1
        return (providerOrderMap.get(a.provider_key) || 0) - (providerOrderMap.get(b.provider_key) || 0)
      })
  }, [normalizedKeys, providerOrderMap, providers, query])

  const commit = (keys: string[]) => onChange(normalizeSelectedKeys(keys, providers))

  const toggle = (providerKey: string) => {
    if (normalizedKeys.includes(providerKey)) {
      commit(normalizedKeys.filter(key => key !== providerKey))
      return
    }
    commit([...normalizedKeys, providerKey])
  }

  const move = (providerKey: string, direction: -1 | 1) => {
    const index = normalizedKeys.indexOf(providerKey)
    const nextIndex = index + direction
    if (index < 0 || nextIndex < 0 || nextIndex >= normalizedKeys.length) return
    const next = [...normalizedKeys]
    const [item] = next.splice(index, 1)
    next.splice(nextIndex, 0, item)
    commit(next)
  }

  return (
    <div className={cn('provider-failover-selector rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] shadow-[var(--shadow-card)]', compact ? 'p-2.5' : 'p-3', className)}>
      <div className={cn('flex flex-wrap items-start justify-between', compact ? 'gap-2' : 'gap-3')}>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--text-heading)]">
            <Route className="h-4 w-4 text-[var(--accent)]" />
            <span>{title}</span>
            <span className="rounded-full border border-[var(--accent-edge)] bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-accent)]">
              多选
            </span>
            <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-500">
              自动失败重试
            </span>
            <span className="rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
              已选 {normalizedKeys.length}/{enabledProviders.length}
            </span>
          </div>
          <div className={cn('mt-1 leading-relaxed text-[var(--text-muted)]', compact ? 'text-[11px]' : 'text-xs')}>{description}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="table-action-btn"
            onClick={() => commit(orderedEnabledKeys)}
            disabled={orderedEnabledKeys.length === 0}
          >
            全选可用
          </button>
          <button
            type="button"
            className="table-action-btn"
            onClick={() => commit(defaultProvider?.provider_key ? [defaultProvider.provider_key] : [])}
            disabled={!defaultProvider}
          >
            只用默认
          </button>
          <button
            type="button"
            className="table-action-btn"
            onClick={() => commit([])}
            disabled={normalizedKeys.length === 0}
          >
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            清空
          </button>
        </div>
      </div>

      <div className={cn('rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3', compact ? 'mt-2 py-2' : 'mt-3 py-2.5')} aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
            <Zap className="h-3.5 w-3.5 text-[var(--accent)]" />
            {orderLabel}
          </div>
          <div className="truncate text-[11px] text-[var(--text-muted)]" title={chainText}>
            {normalizedKeys.length > 0 ? (fallbackCount > 0 ? `${fallbackCount} 个备用服务` : '仅使用首选服务') : '未启用接码'}
          </div>
        </div>
        {normalizedKeys.length > 0 ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {normalizedKeys.map((providerKey, index) => {
              const provider = providerMap.get(providerKey)
              const label = providerLabel(provider, providerKey)
              return (
                <span key={`${providerKey}-${index}`} className="inline-flex max-w-full items-center gap-1.5">
                  {index > 0 ? <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" /> : null}
                  <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-hover)] px-2 py-1 text-[11px] text-[var(--text-secondary)]">
                    <span className="font-mono text-[10px] text-[var(--accent)]">#{index + 1}</span>
                    <span className="max-w-[14rem] truncate" title={label}>{label}</span>
                    <span className={cn(
                      'rounded-full px-1.5 py-0.5 text-[10px]',
                      index === 0 ? 'bg-emerald-500/10 text-emerald-500' : 'bg-[var(--chip-bg)] text-[var(--text-muted)]',
                    )}>
                      {index === 0 ? '首选' : '备用'}
                    </span>
                  </span>
                </span>
              )
            })}
          </div>
        ) : (
          <div className="mt-2 rounded-md border border-dashed border-[var(--border)] bg-[var(--bg-hover)] px-3 py-2 text-xs text-[var(--text-muted)]">
            {emptyText}
          </div>
        )}
        <div
          className={cn(
            'mt-2 rounded-md border px-3 py-2 text-[11px] leading-relaxed',
            normalizedKeys.length > 1
              ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-500'
              : 'border-[var(--border)] bg-[var(--bg-hover)] text-[var(--text-muted)]',
          )}
        >
          {normalizedKeys.length > 1
            ? '跨服务失败重试已启用：当前服务失败会释放/标记该号码，然后切换到下一个服务重新租号或取码。'
            : normalizedKeys.length === 1
              ? '当前只选择 1 个服务；如果需要服务间失败重试，请继续选择至少 1 个备用服务。'
              : '未选择服务；本次任务不会启用手机号接码。'}
        </div>
        <div className={cn('mt-2 flex flex-wrap items-center gap-1.5', compact ? 'text-[10px]' : 'text-[11px]')}>
          <span className="text-[var(--text-muted)]">失败触发：</span>
          {FAILOVER_REASONS.map(reason => (
            <span key={reason} className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-hover)] px-2 py-0.5 text-[var(--text-secondary)]">
              {reason}
              <ArrowRight className="h-3 w-3 text-[var(--text-muted)]" />
              下一个
            </span>
          ))}
        </div>
      </div>

      <div className={cn('grid gap-3', compact ? 'mt-2 xl:grid-cols-[minmax(0,1fr)_15rem]' : 'mt-3 xl:grid-cols-[minmax(0,1fr)_18rem]')}>
        <div className={cn('rounded-lg border border-[var(--border)] bg-[var(--bg-card)]', compact ? 'p-2' : 'p-2.5')}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-0.5">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-heading)]">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" />
                可用服务池
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">点击卡片多选；选中数字就是失败重试优先级。</div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex h-7 min-w-[11rem] items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-2 text-[11px] text-[var(--text-muted)]">
                <Search className="h-3.5 w-3.5 shrink-0" />
                <input
                  value={query}
                  onChange={event => setQuery(event.target.value)}
                  placeholder="搜索服务"
                  className="min-w-0 flex-1 border-0 bg-transparent text-[11px] text-[var(--text-primary)] outline-none"
                  aria-label="搜索接码服务"
                />
              </label>
              <span className="rounded-full border border-[var(--border)] bg-[var(--chip-bg)] px-2 py-0.5 text-[10px] text-[var(--text-muted)]">
                {enabledProviders.length} 个可用
              </span>
            </div>
          </div>
          <div className={cn('grid gap-2 sm:grid-cols-2', compact ? '2xl:grid-cols-2' : '2xl:grid-cols-3')} role="listbox" aria-multiselectable="true" aria-label={`${title}候选列表`}>
            {visibleProviders.length > 0 ? visibleProviders.map((provider) => {
              const enabled = provider.enabled !== false
              const selectedIndex = normalizedKeys.indexOf(provider.provider_key)
              const selected = selectedIndex >= 0
              const label = providerLabel(provider, provider.provider_key)
              return (
                <button
                  key={provider.provider_key}
                  type="button"
                  disabled={!enabled}
                  role="option"
                  aria-selected={selected}
                  aria-pressed={selected}
                  aria-label={`${selected ? '取消选择' : '选择'} ${label}`}
                  onClick={() => enabled && toggle(provider.provider_key)}
                  className={cn(
                    'group flex w-full cursor-pointer items-start gap-2 rounded-lg border text-left transition-all duration-200 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
                    compact ? 'min-h-[3.5rem] px-2.5 py-2' : 'min-h-14 px-3 py-2',
                    !enabled
                      ? 'border-[var(--border)] bg-[var(--bg-pane)]/35 opacity-50'
                      : selected
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-[0_0_0_1px_rgba(var(--accent-rgb),0.18)]'
                        : 'border-[var(--border)] bg-[var(--bg-pane)]/45 hover:border-[var(--accent)]/60 hover:bg-[var(--bg-hover)]',
                  )}
                >
                  <span
                    className={cn(
                      'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold',
                      selected ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-[var(--border)] text-[var(--text-muted)]',
                    )}
                  >
                    {selected ? selectedIndex + 1 : <Circle className="h-2.5 w-2.5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm font-medium text-[var(--text-heading)]">
                      <span className="truncate">{label}</span>
                      {provider.is_default ? (
                        <span className="rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-500">默认</span>
                      ) : null}
                      {!enabled ? (
                        <span className="rounded-full bg-[var(--chip-bg)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">未启用</span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[var(--text-muted)]">
                      {providerDescription(provider)}
                    </span>
                  </span>
                  {selected ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /> : null}
                </button>
              )
            }) : (
              <div className="col-span-full empty-state-panel">
                {providers.length > 0 ? '没有匹配的接码服务。' : emptyText}
              </div>
            )}
          </div>
        </div>

        <div className={cn('rounded-lg border border-[var(--border)] bg-[var(--bg-card)]', compact ? 'p-2' : 'p-2.5')}>
          <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-heading)]">
                <ListChecks className="h-3.5 w-3.5 text-[var(--accent)]" />
                优先级
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">上移、下移或移除备用服务。</div>
            </div>
          </div>
          {normalizedKeys.length > 0 ? (
            <div className="space-y-1.5">
              {normalizedKeys.map((providerKey, index) => {
                const provider = providerMap.get(providerKey)
                const label = providerLabel(provider, providerKey)
                return (
                  <div key={`${providerKey}-${index}`} className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-hover)] px-2 py-1.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] font-mono text-[10px] font-semibold text-[var(--text-accent)]">
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-[var(--text-heading)]" title={label}>{label}</span>
                      <span className="block text-[10px] text-[var(--text-muted)]">{index === 0 ? '首选服务' : `第 ${index} 个备用`}</span>
                    </span>
                    <button
                      type="button"
                      className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--chip-bg)] hover:text-[var(--text-heading)] disabled:opacity-35"
                      onClick={() => move(providerKey, -1)}
                      disabled={index === 0}
                      aria-label={`${label} 上移`}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--chip-bg)] hover:text-[var(--text-heading)] disabled:opacity-35"
                      onClick={() => move(providerKey, 1)}
                      disabled={index === normalizedKeys.length - 1}
                      aria-label={`${label} 下移`}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      className="rounded-md p-1 text-[var(--text-muted)] hover:bg-red-500/10 hover:text-red-400"
                      onClick={() => toggle(providerKey)}
                      aria-label={`移除 ${label}`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--bg-hover)] px-3 py-5 text-center text-xs text-[var(--text-muted)]">
              {emptyText}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
