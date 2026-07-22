import { useEffect, useMemo, useState } from 'react'
import { DataPagination } from '@/components/data-table/DataPagination'
import { KpiCard, MetricGrid, PageToolbar, SectionCard, StateNotice } from '@/components/layout/PageBlocks'
import { Button } from '@/components/ui/button'
import {
  EMPTY_EMAIL_FISSION_ALIASES as EMPTY_ALIASES,
  FISSION_CHANNELS,
  copyToClipboard,
  csvEscape,
  deleteEmailFissionBatch,
  downloadText,
  emailCategoryLabel,
  emailLivenessLabel,
  formatTime,
  generateEmailFission,
  getEmailFissionBatch,
  getEmailFissionSourceStatus,
  inputEmailCount as countUniqueEmails,
  isGroupItemFissioned,
  listEmailFissionBatches,
  listEmailGroupItems,
  listEmailLivenessGroups,
  saveEmailFissionBatchToGroup,
} from '@/features/email'
import type { EmailFissionBatch, EmailFissionGroupItem, EmailGroupFissionGroup, FissionChannel } from '@/features/email'
import { usePagination } from '@/hooks/use-pagination'
import { cn } from '@/lib/utils'
import {
  MAX_GMAIL_ALIAS_COUNT,
  clampAliasCount,
  getCurrentUnixTimestamp,
} from '@/lib/email-fission'
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Copy,
  Download,
  FolderOpen,
  Hash,
  Inbox,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react'

type EmailFissionHistoryResponse = {
  items?: EmailFissionBatch[]
}

type EmailFissionGroupsResponse = {
  items?: EmailGroupFissionGroup[]
}

type EmailGroupItemsResponse = {
  items?: EmailFissionGroupItem[]
}

type EmailFissionSourceStatusResponse = {
  map?: Record<string, EmailFissionGroupItem['fission_status']>
}

type EmailFissionGenerateResponse = {
  batch?: EmailFissionBatch
  invalid_inputs?: string[]
}

type EmailFissionBatchResponse = {
  batch?: EmailFissionBatch | null
}

type EmailFissionSaveToGroupResponse = {
  batch?: EmailFissionBatch | null
  group?: { id?: number }
  message?: string
}

export default function EmailFission() {
  const [sourceEmailsText, setSourceEmailsText] = useState('')
  const [manualProvider, setManualProvider] = useState<FissionChannel>('gmail')
  const [countPerEmail, setCountPerEmail] = useState(MAX_GMAIL_ALIAS_COUNT)
  const [unixTimestamp, setUnixTimestamp] = useState(getCurrentUnixTimestamp)
  const [query, setQuery] = useState('')
  const [groupQuery, setGroupQuery] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loadingHistory, setLoadingHistory] = useState(true)
  const [loadingGroups, setLoadingGroups] = useState(true)
  const [loadingGroupItems, setLoadingGroupItems] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [savingGroup, setSavingGroup] = useState(false)
  const [history, setHistory] = useState<EmailFissionBatch[]>([])
  const [currentBatch, setCurrentBatch] = useState<EmailFissionBatch | null>(null)
  const [fissionGroups, setFissionGroups] = useState<EmailGroupFissionGroup[]>([])
  const [selectedGroupKey, setSelectedGroupKey] = useState('')
  const [groupItems, setGroupItems] = useState<EmailFissionGroupItem[]>([])
  const [selectedItemIds, setSelectedItemIds] = useState<number[]>([])

  const currentAliases = useMemo(
    () => currentBatch?.aliases || EMPTY_ALIASES,
    [currentBatch],
  )

  const selectedIdSet = useMemo(() => new Set(selectedItemIds), [selectedItemIds])
  const selectedGroup = useMemo(
    () => fissionGroups.find((item) => item.key === selectedGroupKey) || null,
    [fissionGroups, selectedGroupKey],
  )
  const selectedGroupEmails = useMemo(
    () => groupItems.filter((item) => selectedIdSet.has(item.id)),
    [groupItems, selectedIdSet],
  )
  const selectableGroupItems = useMemo(
    () => groupItems.filter((item) => !isGroupItemFissioned(item)),
    [groupItems],
  )
  const inputEmailCount = selectedGroupKey ? selectedGroupEmails.length : countUniqueEmails(sourceEmailsText)

  const filteredGroupItems = useMemo(() => {
    const keyword = groupQuery.trim().toLowerCase()
    if (!keyword) return groupItems
    return groupItems.filter((item) =>
      item.email.toLowerCase().includes(keyword) ||
      item.domain.toLowerCase().includes(keyword) ||
      emailLivenessLabel(item.liveness_status).includes(keyword) ||
      (isGroupItemFissioned(item) ? '已裂变' : '可裂变').includes(keyword),
    )
  }, [groupItems, groupQuery])

  const {
    page: groupPage,
    pageSize: groupPageSize,
    pagedItems: pagedGroupItems,
    rangeEnd: groupRangeEnd,
    rangeStart: groupRangeStart,
    setPage: setGroupPage,
    setPageSize: setGroupPageSize,
    totalPages: groupTotalPages,
  } = usePagination({
    items: filteredGroupItems,
    resetKey: `${selectedGroupKey}:${groupQuery}:${groupItems.length}`,
  })

  const filteredAliases = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return currentAliases
    return currentAliases.filter((item) =>
      item.generated_email.toLowerCase().includes(keyword) ||
      item.source_email.toLowerCase().includes(keyword) ||
      item.canonical_email.toLowerCase().includes(keyword) ||
      String(item.provider_label || item.provider).toLowerCase().includes(keyword) ||
      String(item.unix_timestamp).includes(keyword),
    )
  }, [currentAliases, query])

  const {
    page: aliasPage,
    pageSize: aliasPageSize,
    pagedItems: pagedAliases,
    rangeEnd: aliasRangeEnd,
    rangeStart: aliasRangeStart,
    setPage: setAliasPage,
    setPageSize: setAliasPageSize,
    totalPages: aliasTotalPages,
  } = usePagination({
    items: filteredAliases,
    resetKey: `${currentBatch?.id || ''}:${query}`,
  })

  const aliasText = useMemo(
    () => currentAliases.map((item) => item.generated_email).join('\n'),
    [currentAliases],
  )

  const loadHistory = (options: { silent?: boolean } = {}) => {
    if (!options.silent) setLoadingHistory(true)
    listEmailFissionBatches<EmailFissionHistoryResponse>(30)
      .then((data) => {
        const items = Array.isArray(data?.items) ? data.items : []
        setHistory(items)
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : '加载历史失败')
      })
      .finally(() => {
        if (!options.silent) setLoadingHistory(false)
      })
  }

  const loadFissionGroups = (options: { silent?: boolean } = {}) => {
    if (!options.silent) setLoadingGroups(true)
    listEmailLivenessGroups<EmailFissionGroupsResponse>(100)
      .then((data) => {
        const items = Array.isArray(data?.items) ? data.items : []
        setFissionGroups(items)
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : '加载邮箱分组失败')
      })
      .finally(() => {
        if (!options.silent) setLoadingGroups(false)
      })
  }

  const loadGroupItems = async (group: EmailGroupFissionGroup) => {
    setLoadingGroupItems(true)
    setError('')
    setMessage('')
    setGroupQuery('')
    setGroupPage(1)
    try {
      const data = await listEmailGroupItems<EmailGroupItemsResponse>({
        batchId: group.batch_id,
        category: group.category,
        limit: 5000,
      })
      const rawItems = (Array.isArray(data?.items) ? data.items : []) as EmailFissionGroupItem[]
      let statusMap: Record<string, EmailFissionGroupItem['fission_status']> = {}
      if (rawItems.length > 0) {
        const statusData = await getEmailFissionSourceStatus<EmailFissionSourceStatusResponse>(rawItems.map((item) => item.id))
        statusMap = statusData?.map && typeof statusData.map === 'object' ? statusData.map : {}
      }
      const items = rawItems.map((item) => ({
        ...item,
        fission_status: statusMap[String(item.id)] || { fissioned: false },
      }))
      const selectableIds = items.filter((item) => !isGroupItemFissioned(item)).map((item) => item.id)
      const lockedCount = items.length - selectableIds.length
      setGroupItems(items)
      setSelectedItemIds(selectableIds)
      setMessage(
        lockedCount > 0
          ? `已载入 ${items.length} 个 ${group.category_label} 邮箱，其中 ${lockedCount} 个已裂变并已锁定，其余默认全选`
          : `已载入 ${items.length} 个 ${group.category_label} 邮箱，默认全选，可按需取消`,
      )
    } catch (err) {
      setGroupItems([])
      setSelectedItemIds([])
      setError(err instanceof Error ? err.message : '加载分组邮箱失败')
    } finally {
      setLoadingGroupItems(false)
    }
  }

  useEffect(() => {
    loadHistory()
    loadFissionGroups()
  }, [])

  const resetForm = () => {
    setSourceEmailsText('')
    setManualProvider('gmail')
    setSelectedGroupKey('')
    setGroupItems([])
    setSelectedItemIds([])
    setGroupQuery('')
    setGroupPage(1)
    setCountPerEmail(MAX_GMAIL_ALIAS_COUNT)
    setUnixTimestamp(getCurrentUnixTimestamp())
    setQuery('')
    setAliasPage(1)
    setMessage('')
    setError('')
  }

  const onSelectGroup = (key: string) => {
    setSelectedGroupKey(key)
    setGroupItems([])
    setSelectedItemIds([])
    setGroupQuery('')
    setGroupPage(1)
    setMessage('')
    setError('')
    if (!key) return
    const group = fissionGroups.find((item) => item.key === key)
    if (group) void loadGroupItems(group)
  }

  const toggleGroupItem = (itemId: number) => {
    const item = groupItems.find((entry) => entry.id === itemId)
    if (item && isGroupItemFissioned(item)) {
      setError('该邮箱已经裂变过，无法继续裂变')
      return
    }
    setSelectedItemIds((current) => (
      current.includes(itemId)
        ? current.filter((id) => id !== itemId)
        : [...current, itemId]
    ))
  }

  const selectAllGroupItems = () => {
    setSelectedItemIds(selectableGroupItems.map((item) => item.id))
  }

  const selectFilteredGroupItems = () => {
    setSelectedItemIds(filteredGroupItems.filter((item) => !isGroupItemFissioned(item)).map((item) => item.id))
  }

  const clearSelectedGroupItems = () => {
    setSelectedItemIds([])
  }

  const startGenerate = async () => {
    const useGroup = Boolean(selectedGroupKey)
    const selectedAvailableIds = useGroup
      ? groupItems.filter((item) => selectedIdSet.has(item.id) && !isGroupItemFissioned(item)).map((item) => item.id)
      : []
    if (useGroup && selectedAvailableIds.length === 0) {
      setError('请先在分组邮箱中选择至少一个邮箱')
      return
    }
    if (!useGroup && !sourceEmailsText.trim()) {
      setError('请先选择邮箱分组，或手动粘贴需要裂变的邮箱')
      return
    }

    setGenerating(true)
    setError('')
    setMessage('')
    try {
      const data = await generateEmailFission<EmailFissionGenerateResponse>({
        provider: useGroup ? selectedGroup?.category : manualProvider,
        source_emails_text: useGroup ? '' : sourceEmailsText,
        count_per_email: countPerEmail,
        unix_timestamp: unixTimestamp,
        group_batch_id: useGroup ? selectedGroup?.batch_id : null,
        group_category: useGroup ? selectedGroup?.category : '',
        group_item_ids: useGroup ? selectedAvailableIds : [],
      })
      const batch = data?.batch as EmailFissionBatch
      setCurrentBatch(batch)
      setAliasPage(1)
      if (useGroup && selectedGroup) void loadGroupItems(selectedGroup)
      const invalidCount = Array.isArray(data?.invalid_inputs) ? data.invalid_inputs.length : 0
      const providerText = batch.provider_label || emailCategoryLabel(batch.provider)
      setMessage(
        invalidCount > 0
          ? `已通过 ${providerText} 渠道生成 ${batch.alias_count} 个别名，忽略 ${invalidCount} 条无效输入，记录已持久化到本地数据库`
          : `已通过 ${providerText} 渠道生成 ${batch.alias_count} 个别名，记录已持久化到本地数据库`,
      )
      loadHistory({ silent: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成失败')
    } finally {
      setGenerating(false)
    }
  }

  const viewBatch = async (batchId: number) => {
    setError('')
    setMessage('')
    try {
      const data = await getEmailFissionBatch<EmailFissionBatchResponse>(batchId)
      setCurrentBatch(data?.batch || null)
      setQuery('')
      setAliasPage(1)
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载批次失败')
    }
  }

  const deleteBatch = async (batchId: number) => {
    if (!window.confirm('确认删除这个邮箱裂变批次及其所有生成记录？')) return
    setError('')
    setMessage('')
    try {
      await deleteEmailFissionBatch(batchId)
      if (currentBatch?.id === batchId) setCurrentBatch(null)
      setMessage('已删除批次')
      loadHistory({ silent: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败')
    }
  }

  const copyAll = async () => {
    await copyToClipboard(aliasText)
    setMessage(`已复制 ${currentAliases.length} 个邮箱别名`)
  }

  const copyOne = async (email: string) => {
    await copyToClipboard(email)
    setMessage(`已复制 ${email}`)
  }

  const downloadCsv = () => {
    const header = [
      'provider',
      'generated_email',
      'source_email',
      'canonical_inbox',
      'unix_timestamp',
      'sequence',
      'status',
      'account_platform',
      'account_email',
      'created_at',
    ]
    const rows = currentAliases.map((item) => [
      item.provider_label || item.provider,
      item.generated_email,
      item.source_email,
      item.canonical_email,
      String(item.unix_timestamp || ''),
      String(item.sequence || ''),
      item.status || '',
      item.account_platform || '',
      item.account_email || '',
      item.created_at || '',
    ])
    const csv = [header, ...rows]
      .map((row) => row.map(csvEscape).join(','))
      .join('\n')
    downloadText('email-fission.csv', csv, 'text/csv;charset=utf-8')
    setMessage('已下载 CSV')
  }

  const saveCurrentBatchToGroup = async () => {
    if (!currentBatch) return
    setSavingGroup(true)
    setError('')
    setMessage('')
    try {
      const data = await saveEmailFissionBatchToGroup<EmailFissionSaveToGroupResponse>(currentBatch.id)
      if (data?.batch) setCurrentBatch(data.batch)
      const groupId = data?.group?.id
      setMessage(groupId ? `已保存为新的邮箱分组 #${groupId}，${data?.message || '由该组裂变而来'}` : '已保存为新的邮箱分组')
      loadHistory({ silent: true })
      loadFissionGroups({ silent: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存到分组失败')
    } finally {
      setSavingGroup(false)
    }
  }

  return (
    <div className="space-y-5">
      <PageToolbar
        title="裂变任务控制台"
        description="从邮箱分组选择可裂变邮箱，或手动粘贴邮箱，生成后的结果可保存为新邮箱分组。"
        actions={
          <>
            <Button type="button" variant="outline" onClick={resetForm} disabled={generating}>
              <RefreshCw className="mr-2 h-4 w-4" />
              重置
            </Button>
            <Button
              type="button"
              onClick={copyAll}
              disabled={currentAliases.length === 0}
            >
              <Copy className="mr-2 h-4 w-4" />
              复制当前批次
            </Button>
          </>
        }
      />

      {(error || message) && (
        <StateNotice tone={error ? 'danger' : 'success'} role={error ? 'alert' : 'status'}>
          {error || message}
        </StateNotice>
      )}

      <MetricGrid>
        <KpiCard label="支持渠道" value={`${FISSION_CHANNELS.length} 类`} icon={Inbox} />
        <KpiCard label="待裂变邮箱" value={inputEmailCount} icon={Hash} />
        <KpiCard label="当前生成" value={currentAliases.length} icon={CheckCircle2} tone="text-emerald-500" />
        <KpiCard label="本地历史" value={history.length} icon={Clock3} />
      </MetricGrid>

      <div className="grid gap-5 xl:grid-cols-[480px_minmax(0,1fr)]">
        <div className="space-y-5">
          <SectionCard
            title="选择裂变分组"
            actions={
              <Button type="button" variant="ghost" size="sm" onClick={() => loadFissionGroups()} disabled={loadingGroups}>
                <RefreshCw className={cn('mr-2 h-4 w-4', loadingGroups && 'animate-spin')} />
                刷新分组
              </Button>
            }
            contentClassName="space-y-4"
          >
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-[var(--text-heading)]" htmlFor="email-fission-group">
                  邮箱分组
                </label>
                <select
                  id="email-fission-group"
                  value={selectedGroupKey}
                  onChange={(event) => onSelectGroup(event.target.value)}
                  className="control-surface control-surface-compact appearance-none"
                  disabled={loadingGroups || generating}
                >
                  <option value="">手动粘贴，不使用邮箱分组</option>
                  {fissionGroups.map((group) => (
                    <option key={group.key} value={group.key}>
                      批次 #{group.batch_id} · {group.category_label} · {group.count} 个邮箱
                    </option>
                  ))}
                </select>
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  分组来源于“邮箱分组”页面；选择后会加载该分组全部邮箱，并默认全选供你多选调整。
                </p>
              </div>

              {selectedGroup ? (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm text-[var(--text-heading)]">
                      批次 #{selectedGroup.batch_id} · {selectedGroup.category_label}
                      <span className="ml-2 text-xs text-[var(--text-muted)]">
                        共 {groupItems.length} 个，可裂变 {selectableGroupItems.length} 个，已选 {selectedItemIds.length} 个
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" className="table-action-btn" onClick={selectAllGroupItems} disabled={loadingGroupItems || selectableGroupItems.length === 0}>
                        全选全部
                      </button>
                      <button type="button" className="table-action-btn" onClick={selectFilteredGroupItems} disabled={loadingGroupItems || filteredGroupItems.every((item) => isGroupItemFissioned(item))}>
                        选中匹配
                      </button>
                      <button type="button" className="table-action-btn table-action-btn-danger" onClick={clearSelectedGroupItems} disabled={loadingGroupItems || selectedItemIds.length === 0}>
                        清空
                      </button>
                    </div>
                  </div>

                  <label className="mt-3 flex h-9 items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-3 text-sm">
                    <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                    <input
                      value={groupQuery}
                      onChange={(event) => {
                        setGroupQuery(event.target.value)
                        setGroupPage(1)
                      }}
                      placeholder="搜索分组邮箱 / 域名 / 测活状态"
                      className="min-w-0 flex-1 border-0 bg-transparent outline-none"
                      aria-label="搜索分组邮箱"
                    />
                  </label>

                  {loadingGroupItems ? (
                    <div className="mt-3 flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-3 text-sm text-[var(--text-muted)]">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      正在加载分组邮箱...
                    </div>
                  ) : groupItems.length === 0 ? (
                    <div className="empty-state-panel mt-3 p-4">该分组暂无邮箱。</div>
                  ) : filteredGroupItems.length === 0 ? (
                    <div className="empty-state-panel mt-3 p-4">没有匹配的分组邮箱。</div>
                  ) : (
                    <div className="mt-3 space-y-3">
                      <div className="max-h-[320px] overflow-auto rounded-lg border border-[var(--border)] bg-[var(--bg-card)]">
                        {pagedGroupItems.map((item) => (
                          <label
                            key={item.id}
                            className={cn(
                              'flex items-start gap-3 border-b border-[var(--border-soft)] px-3 py-2.5 last:border-b-0 hover:bg-[var(--bg-hover)]',
                              isGroupItemFissioned(item) ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={selectedIdSet.has(item.id)}
                              onChange={() => toggleGroupItem(item.id)}
                              disabled={isGroupItemFissioned(item)}
                              className="mt-1 h-4 w-4 accent-[var(--accent)]"
                              aria-label={`选择 ${item.email}`}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-mono text-xs text-[var(--text-heading)]">{item.email}</div>
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                                <span>{item.domain}</span>
                                <span className="rounded-full border border-[var(--border)] bg-[var(--chip-bg)] px-2 py-0.5">
                                  {emailLivenessLabel(item.liveness_status)}
                                </span>
                                {isGroupItemFissioned(item) ? (
                                  <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-amber-500">
                                    已裂变 · 批次 #{item.fission_status?.fission_batch_id || '-'}
                                  </span>
                                ) : (
                                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-500">
                                    可裂变
                                  </span>
                                )}
                              </div>
                            </div>
                          </label>
                        ))}
                      </div>
                      <DataPagination
                        className="border-t-0 px-0 py-0 text-xs"
                        page={groupPage}
                        pageSize={groupPageSize}
                        totalPages={groupTotalPages}
                        totalItems={filteredGroupItems.length}
                        rangeStart={groupRangeStart}
                        rangeEnd={groupRangeEnd}
                        onPageChange={setGroupPage}
                        onPageSizeChange={setGroupPageSize}
                        pageSizeSelectId="email-fission-group-page-size"
                        itemLabel="个"
                      />
                    </div>
                  )}
                </div>
              ) : null}
          </SectionCard>

          <SectionCard title="手动粘贴邮箱" contentClassName="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-[var(--text-heading)]" htmlFor="manual-provider">
                    手动渠道
                  </label>
                  <select
                    id="manual-provider"
                    value={manualProvider}
                    onChange={(event) => setManualProvider(event.target.value as FissionChannel)}
                    className="control-surface control-surface-compact appearance-none"
                    disabled={Boolean(selectedGroupKey) || generating}
                  >
                    {FISSION_CHANNELS.map((channel) => (
                      <option key={channel.value} value={channel.value}>{channel.label}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-[var(--text-heading)]" htmlFor="count-per-email">
                    每个邮箱生成
                  </label>
                  <input
                    id="count-per-email"
                    type="number"
                    min={1}
                    max={MAX_GMAIL_ALIAS_COUNT}
                    value={countPerEmail}
                    onChange={(event) => setCountPerEmail(clampAliasCount(Number(event.target.value)))}
                    className="control-surface control-surface-compact"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-[var(--text-heading)]" htmlFor="source-emails-text">
                  邮箱列表
                </label>
                <textarea
                  id="source-emails-text"
                  value={sourceEmailsText}
                  onChange={(event) => {
                    setSourceEmailsText(event.target.value)
                    setMessage('')
                    setError('')
                  }}
                  placeholder="user1@gmail.com\nuser2@gmail.com\nname@outlook.com"
                  className="control-surface control-surface-compact min-h-32 font-mono text-xs disabled:cursor-not-allowed disabled:opacity-60"
                  autoComplete="email"
                  disabled={Boolean(selectedGroupKey)}
                />
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  已选择邮箱分组时会优先使用上方多选邮箱；切回“手动粘贴”后可直接输入邮箱文本。
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-[var(--text-heading)]" htmlFor="unix-timestamp">
                    Unix 时间戳
                  </label>
                  <input
                    id="unix-timestamp"
                    type="number"
                    min={1}
                    value={unixTimestamp}
                    onChange={(event) => setUnixTimestamp(Math.max(Math.floor(Number(event.target.value) || 1), 1))}
                    className="control-surface control-surface-compact"
                  />
                  <p className="text-xs text-[var(--text-muted)]">作为本批 +标签前缀</p>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-[var(--text-heading)]">当前来源</label>
                  <div className="control-surface control-surface-compact flex items-center text-sm text-[var(--text-secondary)]">
                    {selectedGroup ? `${selectedGroup.category_label} 分组` : `${emailCategoryLabel(manualProvider)} 手动`}
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">最多 {MAX_GMAIL_ALIAS_COUNT} 个 / 邮箱</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setUnixTimestamp(getCurrentUnixTimestamp())
                    setMessage('已刷新为当前 Unix 时间戳')
                  }}
                  disabled={generating}
                >
                  <RefreshCw className="mr-2 h-4 w-4" />
                  当前时间戳
                </Button>
                <Button
                  type="button"
                  onClick={startGenerate}
                  disabled={generating || loadingGroupItems || (selectedGroupKey ? selectedItemIds.length === 0 : !sourceEmailsText.trim())}
                >
                  {generating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
                  开始生成
                </Button>
              </div>
          </SectionCard>

          <SectionCard
            title="本地历史批次"
            actions={
              <Button type="button" variant="ghost" size="sm" onClick={() => loadHistory()} disabled={loadingHistory}>
                <RefreshCw className={cn('mr-2 h-4 w-4', loadingHistory && 'animate-spin')} />
                刷新
              </Button>
            }
            contentClassName="space-y-2"
          >
              {loadingHistory ? (
                <div className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-hover)] px-3 py-3 text-sm text-[var(--text-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  正在加载本地历史...
                </div>
              ) : history.length === 0 ? (
                <div className="empty-state-panel p-4">暂无本地裂变记录。</div>
              ) : (
                history.map((batch) => (
                  <div key={batch.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg-hover)] px-3 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="font-mono text-xs text-[var(--text-heading)]">批次 #{batch.id}</div>
                          <span className="rounded-full border border-[var(--border)] bg-[var(--chip-bg)] px-2 py-0.5 text-xs text-[var(--text-muted)]">
                            {batch.provider_label || emailCategoryLabel(batch.provider)}
                          </span>
                        </div>
                        <div className="mt-1 text-xs text-[var(--text-muted)]">
                          {batch.source_count} 个主邮箱 / {batch.alias_count} 个别名 / {batch.unix_timestamp}
                        </div>
                        {batch.metadata?.saved_to_group_batch_id ? (
                          <div className="mt-1 text-xs text-emerald-500">
                            已存分组 #{batch.metadata.saved_to_group_batch_id}
                          </div>
                        ) : null}
                        <div className="mt-1 text-xs text-[var(--text-muted)]">{formatTime(batch.created_at)}</div>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button type="button" className="table-action-btn" onClick={() => void viewBatch(batch.id)}>
                          查看
                        </button>
                        <button
                          type="button"
                          className="table-action-btn table-action-btn-danger"
                          onClick={() => void deleteBatch(batch.id)}
                          aria-label={`删除批次 ${batch.id}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
          </SectionCard>

          <SectionCard title="规则说明" contentClassName="space-y-3 text-sm leading-relaxed text-[var(--text-secondary)]">
              <div className="flex gap-2">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
                生成格式为 <code className="font-mono">username+Unix时间戳序号@domain</code>，例如 <code className="font-mono">username+{unixTimestamp}1@gmail.com</code>。
              </div>
              <div className="flex gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                每个主邮箱最多生成 <code className="font-mono">{MAX_GMAIL_ALIAS_COUNT}</code> 个别名；分组邮箱、多选范围、生成别名和后续账号关联字段都会保存在本地数据库。
              </div>
          </SectionCard>
        </div>

        <SectionCard
          title="当前批次结果"
          description={
            <>
              <span>
                  {currentBatch
                    ? `批次 #${currentBatch.id}，${currentBatch.provider_label || emailCategoryLabel(currentBatch.provider)} 渠道，当前显示 ${aliasRangeStart}-${aliasRangeEnd} / ${filteredAliases.length}，批次总量 ${currentBatch.alias_count}`
                    : '选择分组并勾选邮箱后点击开始生成。'}
              </span>
              {currentBatch?.metadata?.saved_to_group_batch_id ? (
                <span className="mt-1 block text-xs text-emerald-500">
                  已保存到邮箱分组 #{currentBatch.metadata.saved_to_group_batch_id}：{currentBatch.metadata.saved_to_group_label || '由该组裂变而来'}
                </span>
              ) : null}
            </>
          }
          actions={
            <>
                <label className="flex h-9 min-w-[220px] items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-3 text-sm">
                  <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                  <input
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value)
                      setAliasPage(1)
                    }}
                    placeholder="搜索邮箱 / 渠道 / 时间戳"
                    className="min-w-0 flex-1 border-0 bg-transparent outline-none"
                    aria-label="搜索生成邮箱"
                  />
                </label>
                <Button
                  type="button"
                  variant="outline"
                  onClick={downloadCsv}
                  disabled={currentAliases.length === 0}
                >
                  <Download className="mr-2 h-4 w-4" />
                  下载 CSV
                </Button>
                <Button
                  type="button"
                  onClick={saveCurrentBatchToGroup}
                  disabled={
                    savingGroup ||
                    currentAliases.length === 0 ||
                    Boolean(currentBatch?.metadata?.saved_to_group_batch_id)
                  }
                >
                  {savingGroup ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FolderOpen className="mr-2 h-4 w-4" />}
                  {currentBatch?.metadata?.saved_to_group_batch_id ? '已保存分组' : '保存到新分组'}
                </Button>
                <div className="flex h-9 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--chip-bg)] px-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setAliasPage((page) => Math.max(1, page - 1))}
                    disabled={aliasPage <= 1}
                    className="h-7 px-2 text-xs"
                  >
                    上页
                  </Button>
                  <span className="min-w-12 text-center text-xs text-[var(--text-muted)]">
                    {Math.min(aliasPage, aliasTotalPages)} / {aliasTotalPages}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setAliasPage((page) => Math.min(aliasTotalPages, page + 1))}
                    disabled={aliasPage >= aliasTotalPages}
                    className="h-7 px-2 text-xs"
                  >
                    下页
                  </Button>
                </div>
            </>
          }
          padded={false}
        >
            {currentAliases.length === 0 ? (
              <div className="empty-state-panel m-5">
                请选择邮箱分组并勾选需要裂变的邮箱，然后点击“开始生成”。
              </div>
            ) : filteredAliases.length === 0 ? (
              <div className="empty-state-panel m-5">没有匹配的邮箱别名。</div>
            ) : (
              <div className="glass-table-wrap">
                <div className="max-h-[640px] overflow-auto">
                <table className="w-full min-w-[820px] table-fixed">
                  <colgroup>
                    <col className="w-[38%]" />
                    <col className="w-[12%]" />
                    <col className="w-[30%]" />
                    <col className="w-[12%]" />
                    <col className="w-[8%]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-[var(--border)]">
                      <th className="sticky top-0 z-10 bg-[var(--bg-card)] px-4 py-2.5 text-left">生成邮箱</th>
                      <th className="sticky top-0 z-10 bg-[var(--bg-card)] px-4 py-2.5 text-left">渠道</th>
                      <th className="sticky top-0 z-10 bg-[var(--bg-card)] px-4 py-2.5 text-left">主邮箱</th>
                      <th className="sticky top-0 z-10 bg-[var(--bg-card)] px-4 py-2.5 text-left">时间戳</th>
                      <th className="sticky top-0 z-10 bg-[var(--bg-card)] px-4 py-2.5 text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedAliases.map((item) => (
                      <tr key={item.id} className="border-b border-[var(--border-soft)] hover:bg-[var(--bg-hover)]">
                        <td className="px-4 py-2.5 align-middle">
                          <code className="block truncate rounded bg-[var(--chip-bg)] px-2 py-1 font-mono text-xs leading-5 text-[var(--text-heading)]" title={item.generated_email}>
                            {item.generated_email}
                          </code>
                          {item.account_email ? (
                            <div className="mt-1 truncate text-xs text-[var(--text-muted)]" title={item.account_email}>
                              已绑定：{item.account_platform || '未知平台'} · {item.account_email}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-2.5 text-sm text-[var(--text-secondary)]">
                          <span className="inline-flex rounded-full border border-[var(--border)] bg-[var(--chip-bg)] px-2 py-0.5 text-xs">
                            {item.provider_label || emailCategoryLabel(item.provider)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-sm text-[var(--text-secondary)]">
                          <div className="truncate font-mono text-xs text-[var(--text-heading)]" title={item.source_email}>{item.source_email}</div>
                          <div className="mt-1 truncate font-mono text-xs text-[var(--text-muted)]" title={item.canonical_email}>归集：{item.canonical_email}</div>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs leading-5 text-[var(--text-muted)]">
                          <div>{item.unix_timestamp}</div>
                          <div>#{item.sequence}</div>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              className="table-action-btn"
                              onClick={() => void copyOne(item.generated_email)}
                              aria-label={`复制 ${item.generated_email}`}
                            >
                              <Copy className="mr-1.5 h-3.5 w-3.5" />
                              复制
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
                <DataPagination
                  className="py-3 text-xs"
                  page={aliasPage}
                  pageSize={aliasPageSize}
                  totalPages={aliasTotalPages}
                  totalItems={filteredAliases.length}
                  rangeStart={aliasRangeStart}
                  rangeEnd={aliasRangeEnd}
                  onPageChange={setAliasPage}
                  onPageSizeChange={setAliasPageSize}
                  pageSizeSelectId="email-fission-alias-page-size"
                />
              </div>
            )}
        </SectionCard>
      </div>
    </div>
  )
}
