import { useEffect, useMemo, useRef, useState } from 'react'
import { DataPagination } from '@/components/data-table/DataPagination'
import { KpiCard, MetricGrid, PageToolbar, SectionCard, StateNotice } from '@/components/layout/PageBlocks'
import { Button } from '@/components/ui/button'
import {
  DEFAULT_EMAIL_CATEGORIES as DEFAULT_CATEGORIES,
  EMPTY_EMAIL_GROUP_ITEMS as EMPTY_ITEMS,
  LivenessStatusBadge,
  CategoryMailboxCascader,
  EMAIL_GROUP_CATEGORY_MAILBOX_MAP_KEY,
  buildCategoryMailboxServiceOptions,
  buildCounts,
  buildHistoryTree,
  buildLivenessStats,
  buildOrphanHistoryGroups,
  checkEmailGroupLiveness,
  classifyEmailGroups,
  copyToClipboard,
  csvEscape,
  deleteEmailGroupBatch,
  deleteEmailGroupItem,
  downloadText,
  formatLatency,
  formatTime,
  getBatchCategorySummary,
  getBatchCategoryTitle,
  getEmailGroupBatch,
  getEmailGroupMailboxConfig,
  getEmailGroupMailboxOptions,
  getLivenessLabel,
  getProviderDisplayNames,
  getParentGroupBatchId,
  importEmailGroupCategory,
  inputEmailCount,
  listEmailGroupBatches,
  makeEmptyCounts,
  normalizeCategoryMailboxProviderMap,
  parseCategoryMailboxProviderMap,
  resolveCategoryMailboxProviderKey,
  resolveCategoryMailboxProviderKeys,
  saveEmailGroupCategoryMailboxMap,
} from '@/features/email'
import type { CategoryKey, CategoryMailboxProviderMap, CategoryMailboxServiceOption, EmailGroupBatch, EmailGroupCategory, EmailGroupItem, EmailGroupTreeNode } from '@/features/email'
import { usePagination } from '@/hooks/use-pagination'
import type { ConfigOptionsResponse, ProviderSetting } from '@/lib/config-options'
import { MailboxReceiveRuleBadge, MailboxReceiveRuleCallout, MailboxReceiveRulesOverview } from '@/lib/mailbox-receive-rules'
import { cn } from '@/lib/utils'
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FolderOpen,
  GitBranch,
  Inbox,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Tags,
  Trash2,
  UploadCloud,
} from 'lucide-react'

type EmailGroupListResponse = {
  categories?: EmailGroupCategory[]
  items?: EmailGroupBatch[]
}

type EmailGroupBatchResponse = {
  categories?: EmailGroupCategory[]
  batch?: EmailGroupBatch | null
  created_count?: number
  updated_count?: number
}

type EmailGroupItemDeleteResponse = {
  batch?: EmailGroupBatch | null
}

type EmailGroupLivenessResponse = {
  batch?: EmailGroupBatch | null
  items?: EmailGroupItem[]
  checked?: number
  alive?: number
  dead?: number
  unknown?: number
}

type EmailGroupMailboxConfigResponse = Record<string, unknown>

export default function EmailGroups() {
  const [sourceText, setSourceText] = useState('')
  const [categoryImportText, setCategoryImportText] = useState('')
  const [query, setQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState<CategoryKey | 'all'>('all')
  const [importCategory, setImportCategory] = useState<CategoryKey>('gmail')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loadingHistory, setLoadingHistory] = useState(true)
  const [classifying, setClassifying] = useState(false)
  const [importingCategory, setImportingCategory] = useState<CategoryKey | ''>('')
  const [checkingCategory, setCheckingCategory] = useState<CategoryKey | ''>('')
  const [categories, setCategories] = useState<EmailGroupCategory[]>(DEFAULT_CATEGORIES)
  const [mailboxServiceOptions, setMailboxServiceOptions] = useState<CategoryMailboxServiceOption[]>([])
  const [categoryMailboxMap, setCategoryMailboxMap] = useState<CategoryMailboxProviderMap>({})
  const [savingMailboxCategory, setSavingMailboxCategory] = useState<CategoryKey | ''>('')
  const [mailboxConfigLoading, setMailboxConfigLoading] = useState(true)
  const [history, setHistory] = useState<EmailGroupBatch[]>([])
  const [currentBatch, setCurrentBatch] = useState<EmailGroupBatch | null>(null)
  const [collapsedGroupIds, setCollapsedGroupIds] = useState<Set<number>>(new Set())
  const categoryImportRef = useRef<HTMLTextAreaElement | null>(null)

  const currentItems = useMemo(() => currentBatch?.items || EMPTY_ITEMS, [currentBatch])
  const historyTree = useMemo(() => buildHistoryTree(history), [history])
  const orphanHistoryGroups = useMemo(
    () => buildOrphanHistoryGroups(historyTree.orphanDerived, categories),
    [categories, historyTree.orphanDerived],
  )
  const currentCounts = useMemo(
    () => ({ ...makeEmptyCounts(categories), ...(currentBatch?.category_counts || {}) }),
    [categories, currentBatch?.category_counts],
  )

  const selectedImportCategory = useMemo(
    () => categories.find((category) => category.key === importCategory) || DEFAULT_CATEGORIES[1],
    [categories, importCategory],
  )

  const livenessStatsByCategory = useMemo(
    () => buildLivenessStats(categories, currentItems),
    [categories, currentItems],
  )

  const filteredItems = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return currentItems.filter((item) => {
      const categoryMatched = activeCategory === 'all' || item.category === activeCategory
      if (!categoryMatched) return false
      if (!keyword) return true
      return item.email.toLowerCase().includes(keyword) ||
        item.domain.toLowerCase().includes(keyword) ||
        item.category_label.toLowerCase().includes(keyword) ||
        getLivenessLabel(item).toLowerCase().includes(keyword) ||
        String(item.liveness_message || '').toLowerCase().includes(keyword)
    })
  }, [activeCategory, currentItems, query])

  const {
    page: safeResultPage,
    pageSize: resultPageSize,
    pagedItems: paginatedItems,
    rangeEnd: resultRangeEnd,
    rangeStart: resultRangeStart,
    setPage: setResultPage,
    setPageSize: setResultPageSize,
    totalPages: resultTotalPages,
  } = usePagination({
    items: filteredItems,
    resetKey: `${activeCategory}:${currentBatch?.id || ''}:${query}`,
  })

  const loadHistory = (options: { silent?: boolean; autoOpenLatest?: boolean } = {}) => {
    if (!options.silent) setLoadingHistory(true)
    listEmailGroupBatches<EmailGroupListResponse>(100)
      .then((data) => {
        if (Array.isArray(data?.categories)) setCategories(data.categories)
        const items = Array.isArray(data?.items) ? data.items : []
        setHistory(items)
        if ((options.autoOpenLatest ?? !options.silent) && !currentBatch && items[0]?.id) {
          void viewBatch(items[0].id)
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : '加载历史失败'))
      .finally(() => {
        if (!options.silent) setLoadingHistory(false)
      })
  }

  useEffect(() => {
    loadHistory({ autoOpenLatest: true })
    // 初次进入页面时恢复最新批次；loadHistory 不是稳定引用，这里不需要随每次渲染重复执行。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadMailboxConfig = (options: { silent?: boolean } = {}) => {
    if (!options.silent) setMailboxConfigLoading(true)
    Promise.all([
      getEmailGroupMailboxConfig<EmailGroupMailboxConfigResponse>().catch(() => ({} as EmailGroupMailboxConfigResponse)),
      getEmailGroupMailboxOptions<ConfigOptionsResponse>().catch(() => null),
    ])
      .then(([config, options]) => {
        const settings = ((options?.mailbox_settings || []) as ProviderSetting[])
        const services = buildCategoryMailboxServiceOptions(options?.mailbox_providers || [], settings)
        setMailboxServiceOptions(services)
        setCategoryMailboxMap(
          normalizeCategoryMailboxProviderMap(
            parseCategoryMailboxProviderMap(config?.[EMAIL_GROUP_CATEGORY_MAILBOX_MAP_KEY]),
            categories,
            services,
          ),
        )
      })
      .catch((err) => setError(err instanceof Error ? err.message : '加载邮箱接码服务配置失败'))
      .finally(() => {
        if (!options.silent) setMailboxConfigLoading(false)
      })
  }

  useEffect(() => {
    loadMailboxConfig()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const saveCategoryMailboxProvider = async (category: CategoryKey, providerKeys: string[]) => {
    const next = normalizeCategoryMailboxProviderMap(
      { ...categoryMailboxMap, [category]: providerKeys },
      categories,
      mailboxServiceOptions,
    )
    setCategoryMailboxMap(next)
    setSavingMailboxCategory(category)
    setError('')
    setMessage('')
    try {
      await saveEmailGroupCategoryMailboxMap(next)
      const label = categories.find(item => item.key === category)?.label || category
      const serviceLabel = providerKeys.length > 0
        ? getProviderDisplayNames(providerKeys, mailboxServiceOptions)
        : '系统默认 Provider'
      setMessage(`已保存「${label}」的邮箱接码服务失败重试顺序：${serviceLabel}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存邮箱接码服务映射失败')
    } finally {
      setSavingMailboxCategory('')
    }
  }

  const getCategoryMailboxLabel = (category: CategoryKey) => {
    const providerKeys = resolveCategoryMailboxProviderKeys(category, categoryMailboxMap, mailboxServiceOptions)
    return providerKeys.length > 0 ? getProviderDisplayNames(providerKeys, mailboxServiceOptions) : '未配置'
  }

  const focusCategoryImport = (category: CategoryKey) => {
    setImportCategory(category)
    setActiveCategory(category)
    setError('')
    setMessage('')
    window.requestAnimationFrame(() => categoryImportRef.current?.focus())
  }

  const classify = async () => {
    setClassifying(true)
    setError('')
    setMessage('')
    try {
      const data = await classifyEmailGroups<EmailGroupBatchResponse>({ source_text: sourceText })
      if (Array.isArray(data?.categories)) setCategories(data.categories)
      setCurrentBatch(data?.batch || null)
      setActiveCategory('all')
      setQuery('')
      setMessage(`已完成分组，共 ${data?.batch?.total_count || 0} 个邮箱；新增 ${data?.created_count || 0} 个，覆盖 ${data?.updated_count || 0} 个，记录已持久化到本地数据库`)
      loadHistory({ silent: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : '分组失败')
    } finally {
      setClassifying(false)
    }
  }

  const importIntoCategory = async () => {
    setImportingCategory(importCategory)
    setError('')
    setMessage('')
    try {
      const data = await importEmailGroupCategory<EmailGroupBatchResponse>({ category: importCategory, source_text: categoryImportText })
      if (Array.isArray(data?.categories)) setCategories(data.categories)
      setCurrentBatch(data?.batch || null)
      setActiveCategory(importCategory)
      setQuery('')
      setCategoryImportText('')
      setMessage(`已导入 ${data?.batch?.total_count || 0} 个邮箱到「${selectedImportCategory.label}」；新增 ${data?.created_count || 0} 个，覆盖 ${data?.updated_count || 0} 个，记录已持久化到本地数据库`)
      loadHistory({ silent: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : '按类别导入失败')
    } finally {
      setImportingCategory('')
    }
  }

  const viewBatch = async (batchId: number) => {
    setError('')
    setMessage('')
    try {
      const data = await getEmailGroupBatch<EmailGroupBatchResponse>(batchId)
      if (Array.isArray(data?.categories)) setCategories(data.categories)
      setCurrentBatch(data?.batch || null)
      setActiveCategory('all')
      setQuery('')
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载批次失败')
    }
  }

  const toggleGroupCollapsed = (batchId: number) => {
    setCollapsedGroupIds((previous) => {
      const next = new Set(previous)
      if (next.has(batchId)) next.delete(batchId)
      else next.add(batchId)
      return next
    })
  }

  const deleteBatch = async (batchId: number) => {
    if (!window.confirm('确认删除这个邮箱分组批次及其所有明细？')) return
    setError('')
    setMessage('')
    try {
      await deleteEmailGroupBatch(batchId)
      if (currentBatch?.id === batchId) setCurrentBatch(null)
      setMessage('已删除邮箱分组批次')
      loadHistory({ silent: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败')
    }
  }

  const deleteItem = async (item: EmailGroupItem) => {
    if (!window.confirm(`确认删除邮箱 ${item.email}？`)) return
    setError('')
    setMessage('')
    try {
      const data = await deleteEmailGroupItem<EmailGroupItemDeleteResponse>(item.id)
      if (data?.batch) {
        setCurrentBatch(data.batch)
      } else if (currentBatch?.id === item.batch_id) {
        setCurrentBatch(null)
      }
      setMessage(`已删除邮箱 ${item.email}`)
      loadHistory({ silent: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除邮箱失败')
    }
  }

  const mergeCheckedItems = (items: EmailGroupItem[]) => {
    if (!items.length) return
    setCurrentBatch((previous) => {
      if (!previous?.items?.length) {
        return {
          id: 0,
          total_count: items.length,
          category_counts: buildCounts(categories, items),
          source_text: '',
          status: 'liveness_result',
          created_at: new Date().toISOString(),
          items,
        }
      }
      const byId = new Map(items.map((item) => [item.id, item]))
      const nextItems = previous.items.map((item) => byId.get(item.id) || item)
      return {
        ...previous,
        items: nextItems,
      }
    })
  }

  const checkCategoryLiveness = async (category: EmailGroupCategory) => {
    setCheckingCategory(category.key)
    setError('')
    setMessage('')
    try {
      const data = await checkEmailGroupLiveness<EmailGroupLivenessResponse>({
        category: category.key,
        batch_id: currentBatch?.id && currentBatch.id > 0 ? currentBatch.id : null,
        limit: 500,
      })
      if (data?.batch) {
        setCurrentBatch(data.batch)
      } else if (Array.isArray(data?.items)) {
        mergeCheckedItems(data.items)
      }
      setActiveCategory(category.key)
      setMessage(`「${category.label}」测活完成：检测 ${data?.checked || 0} 个，有效 ${data?.alive || 0}，无效 ${data?.dead || 0}，未知 ${data?.unknown || 0}`)
      loadHistory({ silent: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : '测活失败')
    } finally {
      setCheckingCategory('')
    }
  }

  const copyVisible = async () => {
    await copyToClipboard(filteredItems.map((item) => item.email).join('\n'))
    setMessage(`已复制 ${filteredItems.length} 个邮箱`)
  }

  const downloadCsv = () => {
    const header = [
      'email',
      'domain',
      'category',
      'category_label',
      'liveness_status',
      'liveness_checked_at',
      'liveness_latency_ms',
      'liveness_message',
      'batch_id',
      'created_at',
    ]
    const rows = currentItems.map((item) => [
      item.email,
      item.domain,
      item.category,
      item.category_label,
      getLivenessLabel(item),
      item.liveness_checked_at || '',
      String(item.liveness_latency_ms || ''),
      item.liveness_message || '',
      String(item.batch_id),
      item.created_at,
    ])
    const csv = [header, ...rows].map((row) => row.map(csvEscape).join(',')).join('\n')
    downloadText('email-groups.csv', csv, 'text/csv;charset=utf-8')
    setMessage('已下载 CSV')
  }

  const renderDerivedBatch = (batch: EmailGroupBatch, options: { nested?: boolean; orphan?: boolean } = {}) => {
    const active = currentBatch?.id === batch.id
    const parentId = getParentGroupBatchId(batch)
    const categorySummary = getBatchCategorySummary(batch, categories)
    const isRegistrationSuccess = batch.status === 'registered_success' ||
      batch.metadata?.derived_from === 'registration_success' ||
      Boolean(batch.metadata?.registration_success_group)
    const derivedKindLabel = isRegistrationSuccess ? '注册成功集合' : '裂变集合'
    const DerivedIcon = isRegistrationSuccess ? CheckCircle2 : GitBranch
    const toneClass = isRegistrationSuccess
      ? 'border-sky-500/20 bg-sky-500/10 text-sky-500'
      : 'border-emerald-500/20 bg-emerald-500/10 text-emerald-500'
    const derivedLabel = batch.metadata?.derived_label ||
      (isRegistrationSuccess
        ? (parentId ? `由邮箱分组批次 #${parentId} 注册成功后移入` : '注册成功后自动移入')
        : (parentId ? `由邮箱分组批次 #${parentId} 裂变而来` : '由邮箱裂变结果保存而来'))

    return (
      <div
        key={batch.id}
        className={cn(
          'rounded-lg border bg-[var(--bg-card)] p-1.5 transition-colors',
          active ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-[var(--border)] hover:border-[var(--accent)]',
          options.nested && 'ml-2',
          options.orphan && 'border-amber-500/30 bg-amber-500/5',
        )}
      >
        <div className="flex items-stretch gap-2">
          <button
            type="button"
            onClick={() => void viewBatch(batch.id)}
            className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            aria-label={`查看${derivedKindLabel} ${batch.id}`}
          >
            <span className={cn('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border', toneClass)}>
              <DerivedIcon className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-[var(--text-heading)]">
                  {getBatchCategoryTitle(batch, categories)} · {derivedKindLabel} #{batch.id}
                </span>
                <span className={cn('rounded-full border px-1.5 py-[1px] text-[10px] font-medium', toneClass)}>
                  {batch.total_count} 个
                </span>
              </span>
              <span className="mt-1 block truncate text-xs text-[var(--text-muted)]" title={derivedLabel}>
                {derivedLabel}
              </span>
              <span className="mt-1 block text-xs text-[var(--text-muted)]">
                {categorySummary} · {formatTime(batch.created_at)}
              </span>
            </span>
          </button>
          <button
            type="button"
            className="table-action-btn table-action-btn-danger h-8 self-center"
            onClick={() => void deleteBatch(batch.id)}
            aria-label={`删除${derivedKindLabel} ${batch.id}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    )
  }

  const renderHistoryNode = (node: EmailGroupTreeNode) => {
    const batch = node.batch
    const active = currentBatch?.id === batch.id
    const hasChildren = node.children.length > 0
    const collapsed = collapsedGroupIds.has(batch.id)

    return (
      <div key={batch.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg-hover)] p-1.5">
        <div className="flex items-stretch gap-2">
          {hasChildren ? (
            <button
              type="button"
              className="table-action-btn h-8 w-8 self-center p-0"
              onClick={() => toggleGroupCollapsed(batch.id)}
              aria-label={collapsed ? `展开组 ${batch.id} 的子集合` : `收起组 ${batch.id} 的子集合`}
              aria-expanded={!collapsed}
            >
              {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          ) : (
            <span className="flex h-8 w-8 shrink-0 self-center" aria-hidden="true" />
          )}
          <button
            type="button"
            onClick={() => void viewBatch(batch.id)}
            className={cn(
              'flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-2 rounded-md border px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
              active
                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                : 'border-transparent bg-[var(--bg-card)] hover:border-[var(--accent)] hover:bg-[var(--bg-card)]',
            )}
            aria-label={`查看邮箱组 ${batch.id}`}
          >
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--accent-soft)] text-[var(--accent)]">
              <FolderOpen className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-[var(--text-heading)]">
                  {getBatchCategoryTitle(batch, categories)} · 组 #{batch.id}
                </span>
                {hasChildren ? (
                  <span className="rounded-full border border-[var(--accent)] bg-[var(--accent-soft)] px-1.5 py-[1px] text-[10px] font-medium text-[var(--accent)]">
                    {node.children.length} 个子集合
                  </span>
                ) : null}
              </span>
              <span className="mt-1 block text-xs text-[var(--text-muted)]">
                {batch.total_count} 个邮箱 · {formatTime(batch.created_at)}
              </span>
              <span className="mt-1 block text-xs text-[var(--text-muted)]">
                {getBatchCategorySummary(batch, categories)}
              </span>
            </span>
          </button>
          <button
            type="button"
            className="table-action-btn table-action-btn-danger h-8 self-center"
            onClick={() => void deleteBatch(batch.id)}
            aria-label={`删除组 ${batch.id}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {hasChildren && !collapsed ? (
          <div className="mt-1.5 space-y-1.5 border-l border-[var(--border)] pl-2.5">
            <div className="flex items-center gap-1.5 px-1.5 text-[10px] font-medium text-[var(--text-muted)]">
              <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
              该组的裂变/注册成功集合，点击集合查看对应邮箱
            </div>
            {node.children.map((child) => renderDerivedBatch(child, { nested: true }))}
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <PageToolbar
        title="邮箱分组控制台"
        description="把邮箱导入到指定类别后，可继续测活、删除、复制、导出，并作为裂变和注册任务的来源。"
        actions={
          <>
            <Button type="button" variant="outline" onClick={() => setSourceText('')} disabled={classifying}>
              清空输入
            </Button>
            <Button type="button" onClick={copyVisible} disabled={filteredItems.length === 0}>
              <Copy className="mr-2 h-4 w-4" />
              复制当前列表
            </Button>
          </>
        }
      />

      {(error || message) && (
        <StateNotice tone={error ? 'danger' : 'success'} role={error ? 'alert' : 'status'}>
            {error || message}
        </StateNotice>
      )}

      <MetricGrid className="grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-7">
          <KpiCard
            label="输入邮箱"
            value={inputEmailCount(sourceText)}
            icon={Inbox}
            hint="左侧批量分组输入"
            className="!min-h-[4rem] !p-2"
          />

          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className={cn(
              'min-h-[4rem] rounded-lg border border-[var(--border)] bg-[var(--bg-hover)] p-1.5 text-left transition-colors hover:bg-[var(--accent-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
              activeCategory === 'all' && 'border-[var(--accent)] bg-[var(--accent-soft)]',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[var(--text-muted)]">全部</span>
              <Tags className="h-3.5 w-3.5 text-[var(--menu-icon)]" />
            </div>
            <div className="mt-1 flex items-end justify-between gap-2">
              <div className="text-lg font-semibold leading-none text-[var(--text-heading)]">{currentBatch?.total_count || 0}</div>
              <p className="text-[10px] leading-tight text-[var(--text-muted)]">当前批次总量</p>
            </div>
          </button>

          {categories.map((category) => {
            const stats = livenessStatsByCategory[category.key] || { total: 0, checked: 0, alive: 0, dead: 0, unknown: 0 }
            const isChecking = checkingCategory === category.key
            const isImporting = importingCategory === category.key
            const mailboxLabel = getCategoryMailboxLabel(category.key)
            return (
              <div
                key={category.key}
                className={cn(
                  'min-h-[4rem] rounded-lg border border-[var(--border)] bg-[var(--bg-hover)] p-1.5 transition-colors',
                  activeCategory === category.key && 'border-[var(--accent)] bg-[var(--accent-soft)]',
                )}
              >
                <button
                  type="button"
                  onClick={() => setActiveCategory(category.key)}
                  className="w-full rounded-md p-0.5 text-left transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                  aria-label={`查看${category.label}邮箱`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[var(--text-muted)]">{category.label}</span>
                    <CheckCircle2 className="h-3.5 w-3.5 text-[var(--menu-icon)]" aria-hidden="true" />
                  </div>
                  <div className="mt-1 flex items-end justify-between gap-2">
                    <span className="text-lg font-semibold leading-none text-[var(--text-heading)]">{currentCounts[category.key] || 0}</span>
                    <span className="truncate text-[10px] leading-tight text-[var(--text-muted)]">
                      已测 {stats.checked} · 有效 {stats.alive} · 无效 {stats.dead}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-[10px] leading-tight text-[var(--text-muted)]" title={mailboxLabel}>
                    服务：{mailboxLabel}
                  </div>
                </button>
                <div className="mt-1.5 grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    className="table-action-btn h-6 w-full text-[10px]"
                    onClick={() => focusCategoryImport(category.key)}
                    disabled={Boolean(importingCategory)}
                    aria-label={`导入${category.label}邮箱`}
                  >
                    {isImporting ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <UploadCloud className="mr-1 h-3 w-3" />}
                    导入
                  </button>
                  <button
                    type="button"
                    className="table-action-btn h-6 w-full text-[10px]"
                    onClick={() => void checkCategoryLiveness(category)}
                    disabled={Boolean(checkingCategory)}
                    aria-label={`测活${category.label}邮箱`}
                  >
                    {isChecking ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Activity className="mr-1 h-3 w-3" />}
                    测活
                  </button>
                </div>
              </div>
            )
          })}
      </MetricGrid>

      <div className="grid gap-3 xl:grid-cols-[360px_minmax(0,1fr)]">
        <div className="space-y-3">
          <SectionCard
            title="类别邮箱接码服务"
            description={
              <span>
                按两级选择方式配置“邮箱类别 → 邮箱接码服务”；每个类别可多选 Provider，注册时按所选顺序失败重试。
              </span>
            }
            actions={
              <Button type="button" variant="ghost" size="sm" onClick={() => loadMailboxConfig()} disabled={mailboxConfigLoading}>
                <RefreshCw className={cn('mr-2 h-4 w-4', mailboxConfigLoading && 'animate-spin')} />
                刷新接码服务
              </Button>
            }
            contentClassName="space-y-3"
          >
            <div>
              <div className="mb-2 text-xs font-medium text-[var(--text-secondary)]">自动收件规则总览</div>
              <MailboxReceiveRulesOverview />
            </div>
            <CategoryMailboxCascader
              categories={categories}
              providers={mailboxServiceOptions}
              mapping={categoryMailboxMap}
              disabled={mailboxConfigLoading}
              savingCategory={savingMailboxCategory}
              onChange={(category, providerKey) => void saveCategoryMailboxProvider(category, providerKey)}
            />
            <MailboxReceiveRuleCallout
              providerKey={activeCategory !== 'all' ? resolveCategoryMailboxProviderKey(activeCategory, categoryMailboxMap, mailboxServiceOptions) : ''}
              title="当前类别首选收件规则"
            />
            {mailboxServiceOptions.length === 0 ? (
              <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-500">
                暂无邮箱接码服务 Provider 数据，请先到设置页刷新或配置邮箱接码服务。
              </div>
            ) : (
              <div className="grid gap-1.5 text-xs sm:grid-cols-2">
                {categories.map(category => {
                  const providerKeys = resolveCategoryMailboxProviderKeys(category.key, categoryMailboxMap, mailboxServiceOptions)
                  const providerKey = providerKeys[0] || ''
                  return (
                    <div key={category.key} className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-hover)] px-2.5 py-2">
                      <span className="font-medium text-[var(--text-secondary)]">{category.label}</span>
                      <span className="flex min-w-0 items-center gap-1.5">
                        <MailboxReceiveRuleBadge providerKey={providerKey} />
                        {providerKeys.length > 1 ? (
                          <span className="rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-1.5 py-[1px] text-[10px] text-[var(--text-muted)]">
                            {providerKeys.length} 级
                          </span>
                        ) : null}
                        <span className="min-w-0 truncate font-mono text-[var(--text-muted)]" title={getCategoryMailboxLabel(category.key)}>
                          {getCategoryMailboxLabel(category.key)}
                        </span>
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </SectionCard>

          <SectionCard title="导入邮箱列表" contentClassName="space-y-3">
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-[var(--text-heading)]" htmlFor="email-group-source">
                  邮箱文本
                </label>
                <textarea
                  id="email-group-source"
                  value={sourceText}
                  onChange={(event) => {
                    setSourceText(event.target.value)
                    setError('')
                    setMessage('')
                  }}
                  placeholder="a@gmail.com\nb@outlook.com\nc@hotmail.com\nd@icloud.com\ne@example.com"
                  className="control-surface control-surface-compact min-h-28 font-mono text-xs"
                  autoComplete="email"
                />
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  可粘贴换行列表、CSV 或混合文本；系统只提取邮箱地址并去重，然后按域名自动分组；重复邮箱会直接覆盖旧记录。
                </p>
              </div>
              <Button type="button" className="w-full" onClick={classify} disabled={classifying || !sourceText.trim()}>
                {classifying ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
                开始分组
              </Button>
          </SectionCard>

          <SectionCard
            title="按类别导入"
            description={
              <span>
                从上方类别卡点击“导入”会自动切换目标类别；这里导入会强制保存到所选类别，不再按域名重分类；重复邮箱会直接覆盖旧记录。
              </span>
            }
            contentClassName="space-y-3"
          >
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-[var(--text-heading)]" htmlFor="email-group-category-select">
                  目标类别
                </label>
                <select
                  id="email-group-category-select"
                  value={importCategory}
                  onChange={(event) => setImportCategory(event.target.value as CategoryKey)}
                  className="control-surface control-surface-compact appearance-none"
                >
                  {categories.map((category) => (
                    <option key={category.key} value={category.key}>{category.label}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-[var(--text-heading)]" htmlFor="email-group-category-source">
                  导入到「{selectedImportCategory.label}」的邮箱
                </label>
                <textarea
                  id="email-group-category-source"
                  ref={categoryImportRef}
                  value={categoryImportText}
                  onChange={(event) => {
                    setCategoryImportText(event.target.value)
                    setError('')
                    setMessage('')
                  }}
                  placeholder="每行一个邮箱，也支持粘贴 CSV 或混合文本"
                  className="control-surface control-surface-compact min-h-28 font-mono text-xs"
                  autoComplete="email"
                />
                <p className="text-xs text-[var(--text-muted)]">
                  当前识别到 {inputEmailCount(categoryImportText)} 个邮箱。
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" onClick={() => setCategoryImportText('')} disabled={Boolean(importingCategory)}>
                  清空
                </Button>
                <Button type="button" onClick={importIntoCategory} disabled={Boolean(importingCategory) || !categoryImportText.trim()}>
                  {importingCategory ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-2 h-4 w-4" />}
                  导入类别
                </Button>
              </div>
          </SectionCard>

          <SectionCard
            title="本地分组集合"
            description={
              <span>
                  母组与子集合按层级展示；点击母组看未注册邮箱，点击下方集合查看裂变或注册成功邮箱。
              </span>
            }
            actions={
              <Button type="button" variant="ghost" size="sm" onClick={() => loadHistory()} disabled={loadingHistory}>
                <RefreshCw className={cn('mr-2 h-4 w-4', loadingHistory && 'animate-spin')} />
                刷新
              </Button>
            }
            contentClassName="space-y-2"
          >
              <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-hover)] p-2">
                <div className="flex items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-2">
                    <Layers className="h-4 w-4 text-[var(--menu-icon)]" aria-hidden="true" />
                    穿梭选择面板
                  </span>
                  <span>
                    母组 {historyTree.nodes.length} · 子集合 {historyTree.derivedCount}
                  </span>
                </div>
              </div>
              {loadingHistory ? (
                <div className="flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-hover)] px-2.5 py-2 text-xs text-[var(--text-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  正在加载本地历史...
                </div>
              ) : history.length === 0 ? (
                <div className="empty-state-panel p-3">暂无邮箱分组记录。</div>
              ) : (
                <>
                  {historyTree.nodes.length === 0 ? (
                    <div className="empty-state-panel p-3">暂无母组；当前只有子集合。</div>
                  ) : (
                    historyTree.nodes.map((node) => renderHistoryNode(node))
                  )}

                  {orphanHistoryGroups.length > 0 ? (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-1.5">
                      <div className="mb-2 flex items-center gap-2 px-2 text-xs font-medium text-amber-500">
                        <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                        母组不在当前历史中的子集合
                      </div>
                      <div className="space-y-2">
                        {orphanHistoryGroups.map((group) => (
                          <div key={group.key} className="rounded-md border border-amber-500/20 bg-[var(--bg-card)] p-1.5">
                            <div className="mb-2 flex items-center gap-2 px-2 py-1 text-xs text-[var(--text-muted)]">
                              <FolderOpen className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                              <span className="font-mono text-[var(--text-heading)]">{group.label}</span>
                              <span>母组已删除或超出当前历史范围</span>
                            </div>
                            <div className="space-y-1.5 border-l border-amber-500/20 pl-2.5">
                              {group.children.map((batch) => renderDerivedBatch(batch, { nested: true, orphan: true }))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </>
              )}
          </SectionCard>
        </div>

        <SectionCard
          title="当前分组结果"
          description={
            <>
              <span>
                  {currentBatch
                    ? `${currentBatch.id > 0 ? `批次 #${currentBatch.id}` : '临时测活结果'}，当前显示 ${resultRangeStart}-${resultRangeEnd} / ${filteredItems.length}，批次总量 ${currentBatch.total_count}`
                    : '导入邮箱后点击“开始分组”，或从某个类别导入邮箱。'}
              </span>
              {currentBatch?.metadata?.derived_label ? (
                <span className="mt-2 inline-flex max-w-full items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-500">
                  <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate" title={currentBatch.metadata.derived_label}>
                    {currentBatch.metadata.derived_label}
                  </span>
                </span>
              ) : null}
            </>
          }
          actions={
            <>
                <label className="flex h-8 min-w-[190px] items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-2.5 text-xs">
                  <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="搜索邮箱 / 域名 / 测活"
                    className="min-w-0 flex-1 border-0 bg-transparent outline-none"
                    aria-label="搜索邮箱分组结果"
                  />
                </label>
                <Button type="button" variant="outline" onClick={downloadCsv} disabled={currentItems.length === 0}>
                  <Download className="mr-2 h-4 w-4" />
                  下载 CSV
                </Button>
            </>
          }
          padded={false}
        >
            {currentItems.length === 0 ? (
              <div className="empty-state-panel m-3">请输入邮箱列表并点击“开始分组”，或从类别卡片点击“导入”。</div>
            ) : filteredItems.length === 0 ? (
              <div className="empty-state-panel m-3">没有匹配的邮箱。</div>
            ) : (
              <>
                <div className="glass-table-wrap">
                  <table className="w-full min-w-[1200px]">
                    <thead>
                      <tr className="border-b border-[var(--border)]">
                        <th className="px-3 py-2 text-left">邮箱</th>
                        <th className="px-3 py-2 text-left">类别</th>
                        <th className="px-3 py-2 text-left">域名</th>
                        <th className="px-3 py-2 text-left">测活</th>
                        <th className="px-3 py-2 text-left">延迟</th>
                        <th className="px-3 py-2 text-left">测活信息</th>
                        <th className="px-3 py-2 text-right">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedItems.map((item) => (
                        <tr key={item.id} className="border-b border-[var(--border-soft)] hover:bg-[var(--bg-hover)]">
                          <td className="px-3 py-2 align-middle">
                            <code className="rounded bg-[var(--chip-bg)] px-1.5 py-0.5 font-mono text-xs text-[var(--text-heading)]">
                              {item.email}
                            </code>
                          </td>
                          <td className="px-3 py-2 text-sm text-[var(--text-secondary)]">{item.category_label}</td>
                          <td className="px-3 py-2 font-mono text-xs text-[var(--text-muted)]">{item.domain}</td>
                          <td className="px-3 py-2"><LivenessStatusBadge item={item} /></td>
                          <td className="px-3 py-2 font-mono text-xs text-[var(--text-muted)]">{formatLatency(item.liveness_latency_ms)}</td>
                          <td className="max-w-[260px] px-3 py-2 text-xs leading-snug text-[var(--text-muted)]">
                            <span title={item.liveness_message || ''} className="line-clamp-2">
                              {item.liveness_message || '-'}
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                className="table-action-btn"
                                onClick={() => void copyToClipboard(item.email).then(() => setMessage(`已复制 ${item.email}`))}
                                aria-label={`复制 ${item.email}`}
                              >
                                <Copy className="mr-1.5 h-3.5 w-3.5" />
                                复制
                              </button>
                              <button
                                type="button"
                                className="table-action-btn table-action-btn-danger"
                                onClick={() => void deleteItem(item)}
                                aria-label={`删除 ${item.email}`}
                              >
                                <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                                删除
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <DataPagination
                  page={safeResultPage}
                  pageSize={resultPageSize}
                  totalPages={resultTotalPages}
                  totalItems={filteredItems.length}
                  rangeStart={resultRangeStart}
                  rangeEnd={resultRangeEnd}
                  onPageChange={setResultPage}
                  onPageSizeChange={setResultPageSize}
                  pageSizeSelectId="email-group-page-size"
                />
              </>
            )}
        </SectionCard>
      </div>
    </div>
  )
}
