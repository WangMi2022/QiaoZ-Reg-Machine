import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { ArrowDown, ArrowRight, ArrowUp, CheckCircle2, ChevronDown, ChevronRight, Mail, RotateCcw, Tags, X } from 'lucide-react'
import type { CategoryKey, EmailGroupCategory } from '../model'
import {
  type CategoryMailboxServiceOption,
  type CategoryMailboxProviderMap,
  getProviderDisplayName,
  getProviderDisplayNames,
  normalizeProviderKeyList,
  resolveCategoryMailboxProviderKeys,
} from '../category-mailbox'

type CategoryMailboxCascaderProps = {
  categories: EmailGroupCategory[]
  providers: CategoryMailboxServiceOption[]
  mapping: CategoryMailboxProviderMap
  disabled?: boolean
  savingCategory?: string
  onChange: (category: CategoryKey, providerKeys: string[]) => void
}

export function CategoryMailboxCascader({
  categories,
  providers,
  mapping,
  disabled = false,
  savingCategory = '',
  onChange,
}: CategoryMailboxCascaderProps) {
  const [open, setOpen] = useState(false)
  const [activeCategory, setActiveCategory] = useState<CategoryKey>(categories[0]?.key || 'gmail')
  const [floatingStyle, setFloatingStyle] = useState<CSSProperties>({})
  const rootRef = useRef<HTMLDivElement | null>(null)
  const floatingRef = useRef<HTMLDivElement | null>(null)
  const effectiveActiveCategory = categories.some(category => category.key === activeCategory)
    ? activeCategory
    : (categories[0]?.key || 'gmail')

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (!rootRef.current?.contains(target) && !floatingRef.current?.contains(target)) setOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const updatePosition = () => {
      const rect = rootRef.current?.getBoundingClientRect()
      if (!rect) return
      const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 1024
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 768
      const width = Math.min(Math.max(rect.width, 680), Math.max(viewportWidth - 16, 320))
      const left = Math.min(Math.max(rect.left, 8), Math.max(viewportWidth - width - 8, 8))
      const belowTop = rect.bottom + 8
      const belowHeight = viewportHeight - belowTop - 8
      const aboveHeight = rect.top - 8
      const shouldOpenUp = belowHeight < 280 && aboveHeight > belowHeight
      const maxHeight = Math.max(Math.min((shouldOpenUp ? aboveHeight : belowHeight) || 420, 480), 220)
      setFloatingStyle({
        position: 'fixed',
        zIndex: 9999,
        left,
        width,
        maxWidth: 'calc(100vw - 16px)',
        ...(shouldOpenUp
          ? { bottom: viewportHeight - rect.top + 8, maxHeight }
          : { top: belowTop, maxHeight }),
      })
    }
    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open])

  const activeCategoryItem = useMemo(
    () => categories.find(category => category.key === effectiveActiveCategory) || categories[0],
    [effectiveActiveCategory, categories],
  )
  const activeProviderKeys = resolveCategoryMailboxProviderKeys(effectiveActiveCategory, mapping, providers)
  const explicitProviderKeys = activeCategoryItem
    ? normalizeProviderKeyList(mapping[activeCategoryItem.key])
    : []
  const usingFallbackProvider = explicitProviderKeys.length === 0 && activeProviderKeys.length > 0
  const enabledProviderKeys = providers
    .filter(provider => provider.enabled !== false && provider.provider_key)
    .map(provider => provider.provider_key)
  const defaultProviderKey = providers.find(provider => provider.enabled !== false && provider.is_default)?.provider_key
    || enabledProviderKeys[0]
    || ''
  const activeProviderLabel = activeProviderKeys.length > 0
    ? getProviderDisplayNames(activeProviderKeys, providers)
    : '未选择邮箱接码服务'
  const triggerLabel = activeCategoryItem
    ? `${activeCategoryItem.label} / ${activeProviderKeys.length > 1 ? `${getProviderDisplayName(activeProviderKeys[0], providers)} +${activeProviderKeys.length - 1}` : activeProviderLabel}`
    : '请选择类别 / 邮箱接码服务'

  const commitProviders = (providerKeys: string[]) => {
    if (!activeCategoryItem) return
    onChange(activeCategoryItem.key, normalizeProviderKeyList(providerKeys))
  }

  const toggleProvider = (providerKey: string) => {
    const current = normalizeProviderKeyList(activeProviderKeys)
    const next = current.includes(providerKey)
      ? current.filter(key => key !== providerKey)
      : [...current, providerKey]
    commitProviders(next)
  }

  const moveProvider = (providerKey: string, direction: -1 | 1) => {
    const current = normalizeProviderKeyList(activeProviderKeys)
    const index = current.indexOf(providerKey)
    const nextIndex = index + direction
    if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return
    const next = [...current]
    const [item] = next.splice(index, 1)
    next.splice(nextIndex, 0, item)
    commitProviders(next)
  }

  const dropdown = open ? (
    <div
      ref={floatingRef}
      style={floatingStyle}
      className="grid overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg-card)] shadow-2xl md:grid-cols-[190px_minmax(0,1fr)]"
      role="dialog"
      aria-label="邮箱类别和邮箱接码服务级联选择"
    >
      <div className="max-h-[inherit] overflow-y-auto border-b border-[var(--border)] bg-[var(--bg-hover)] p-2 md:border-b-0 md:border-r">
        <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
          邮箱类别
        </div>
        {categories.map(category => {
          const selectedProviders = resolveCategoryMailboxProviderKeys(category.key, mapping, providers)
          const selected = category.key === effectiveActiveCategory
          const firstProvider = selectedProviders[0]
          return (
            <button
              key={category.key}
              type="button"
              className={cn(
                'flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
                selected ? 'bg-[var(--accent-soft)] text-[var(--text-heading)]' : 'hover:bg-[var(--bg-card)]',
              )}
              onClick={() => setActiveCategory(category.key)}
            >
              <Tags className="h-4 w-4 shrink-0 text-[var(--accent)]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{category.label}</span>
                <span className="block truncate text-[10px] text-[var(--text-muted)]">
                  {firstProvider ? `${getProviderDisplayName(firstProvider, providers)}${selectedProviders.length > 1 ? ` +${selectedProviders.length - 1}` : ''}` : '未选择'}
                </span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
            </button>
          )
        })}
      </div>

      <div className="max-h-[inherit] overflow-y-auto p-3">
        <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--text-heading)]">
              <span>{activeCategoryItem?.label || '类别'} 接码服务失败重试顺序</span>
              <span className="rounded-full border border-[var(--border)] bg-[var(--bg-hover)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                已选 {activeProviderKeys.length}/{enabledProviderKeys.length}
              </span>
              {usingFallbackProvider ? (
                <span className="rounded-full border border-sky-500/20 bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-500">
                  系统默认链
                </span>
              ) : null}
            </div>
            <div className="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">
              可多选并调整顺序；注册时先用 #1，初始化、收件或取码失败后依次尝试下一个 Provider。
            </div>
          </div>
          {savingCategory === effectiveActiveCategory ? (
            <span className="rounded-full border border-[var(--border)] bg-[var(--bg-hover)] px-2 py-1 text-[10px] text-[var(--text-muted)]">保存中...</span>
          ) : null}
        </div>

        <div className="mb-2 rounded-lg border border-[var(--border)] bg-[var(--bg-hover)] px-3 py-2">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--text-muted)]">当前顺序</div>
            <div className="inline-flex items-center gap-1 rounded-full bg-[var(--chip-bg)] px-2 py-0.5 text-[10px] text-[var(--text-muted)]" title={activeProviderLabel}>
              <ArrowRight className="h-3 w-3 text-[var(--accent)]" />
              失败自动切换
            </div>
          </div>
          {activeProviderKeys.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {activeProviderKeys.map((providerKey, index) => {
                const label = getProviderDisplayName(providerKey, providers)
                return (
                  <span key={`${providerKey}-${index}`} className="inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-2 py-1 text-[11px] text-[var(--text-secondary)]">
                    <span className="font-mono text-[10px] text-[var(--accent)]">#{index + 1}</span>
                    <span className="max-w-[14rem] truncate">{label}</span>
                    <button
                      type="button"
                      className="rounded-full p-0.5 text-[var(--text-muted)] hover:bg-[var(--chip-bg)] hover:text-[var(--text-heading)] disabled:opacity-40"
                      onClick={() => moveProvider(providerKey, -1)}
                      disabled={index === 0 || savingCategory === effectiveActiveCategory}
                      aria-label={`${label} 上移`}
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      className="rounded-full p-0.5 text-[var(--text-muted)] hover:bg-[var(--chip-bg)] hover:text-[var(--text-heading)] disabled:opacity-40"
                      onClick={() => moveProvider(providerKey, 1)}
                      disabled={index === activeProviderKeys.length - 1 || savingCategory === effectiveActiveCategory}
                      aria-label={`${label} 下移`}
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      className="rounded-full p-0.5 text-[var(--text-muted)] hover:bg-red-500/10 hover:text-red-400 disabled:opacity-40"
                      onClick={() => toggleProvider(providerKey)}
                      disabled={savingCategory === effectiveActiveCategory}
                      aria-label={`移除 ${label}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )
              })}
            </div>
          ) : (
            <div className="text-xs text-[var(--text-muted)]">未选择，保存后将回退系统默认邮箱 Provider。</div>
          )}
          <div className="mt-2 truncate text-[11px] text-[var(--text-muted)]" title={activeProviderLabel}>
            实际链路：{activeProviderLabel}
          </div>
        </div>

        <div className="mb-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="table-action-btn"
            onClick={() => commitProviders(enabledProviderKeys)}
            disabled={enabledProviderKeys.length === 0 || savingCategory === effectiveActiveCategory}
          >
            全选可用服务
          </button>
          <button
            type="button"
            className="table-action-btn"
            onClick={() => commitProviders(defaultProviderKey ? [defaultProviderKey] : [])}
            disabled={!defaultProviderKey || savingCategory === effectiveActiveCategory}
          >
            只用默认服务
          </button>
          <button
            type="button"
            className="table-action-btn"
            onClick={() => commitProviders([])}
            disabled={savingCategory === effectiveActiveCategory}
          >
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            清空并回退默认
          </button>
        </div>

        {providers.length === 0 ? (
          <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-sm text-amber-500">
            暂无邮箱接码服务数据，请先到设置页配置邮箱接码服务。
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {providers.map(provider => {
              const selectedIndex = activeProviderKeys.indexOf(provider.provider_key)
              const selected = selectedIndex >= 0
              const enabled = provider.enabled !== false
              const label = provider.display_name || provider.catalog_label || provider.label || provider.provider_key
              return (
                <button
                  key={provider.provider_key}
                  type="button"
                  disabled={!enabled}
                  aria-pressed={selected}
                  className={cn(
                    'flex min-h-16 w-full cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
                    !enabled
                      ? 'cursor-not-allowed border-[var(--border)] bg-[var(--bg-hover)] opacity-50'
                      : selected
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-[0_0_0_1px_rgba(var(--accent-rgb),0.18)]'
                        : 'border-[var(--border)] bg-[var(--bg-pane)]/40 hover:border-[var(--accent)]/60 hover:bg-[var(--bg-hover)]',
                  )}
                  onClick={() => {
                    if (!enabled) return
                    toggleProvider(provider.provider_key)
                  }}
                >
                  <span className={cn(
                    'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold',
                    selected ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-[var(--border)] text-[var(--text-muted)]',
                  )}>
                    {selected ? selectedIndex + 1 : ''}
                  </span>
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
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
                      {provider.description || provider.provider_key}
                    </span>
                  </span>
                  {selected ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /> : null}
                </button>
              )
            })}
          </div>
        )}

        <div className="mt-3 flex flex-wrap justify-between gap-2 border-t border-[var(--border)] pt-3">
          <button
            type="button"
            className="table-action-btn"
            onClick={() => commitProviders([])}
            disabled={!activeCategoryItem || savingCategory === effectiveActiveCategory}
          >
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            重置为默认
          </button>
          <button type="button" className="table-action-btn" onClick={() => setOpen(false)}>
            完成
          </button>
        </div>
      </div>
    </div>
  ) : null

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        className="control-surface control-surface-compact flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 text-left"
        onClick={() => !disabled && setOpen(current => !current)}
        disabled={disabled || providers.length === 0}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-[var(--text-heading)]">{triggerLabel}</span>
          <span className="mt-0.5 block text-xs text-[var(--text-muted)]">
            级联选择：先选邮箱类别，再多选该类别的接码服务失败重试顺序
          </span>
        </span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform', open && 'rotate-180')} />
      </button>

      {typeof document !== 'undefined' && dropdown ? createPortal(dropdown, document.body) : dropdown}
    </div>
  )
}
