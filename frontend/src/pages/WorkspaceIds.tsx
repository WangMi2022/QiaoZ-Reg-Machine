import { useCallback, useEffect, useMemo, useState } from 'react'
import { DataPagination } from '@/components/data-table/DataPagination'
import { KpiCard, MetricGrid, PageToolbar, SectionCard, StateNotice } from '@/components/layout/PageBlocks'
import { Button } from '@/components/ui/button'
import { getConfig } from '@/lib/app-data'
import { cn } from '@/lib/utils'
import {
  DEFAULT_CHATGPT_WORKSPACE_IDS,
  DEFAULT_WORKSPACE_EMAIL_TYPE,
  dedupeWorkspaceIdItems,
  formatWorkspaceIdItems,
  formatWorkspaceIdItemsForEditor,
  formatWorkspaceIds,
  getWorkspaceIdItemsFromConfig,
  parseWorkspaceIdItemsFromText,
  type WorkspaceEmailType,
  type WorkspaceIdItem,
} from '@/lib/workspace-ids'
import {
  WORKSPACE_EMAIL_TYPE_BADGE_CLASS,
  WORKSPACE_EMAIL_TYPE_OPTIONS,
  copyWorkspaceText,
  getWorkspaceEmailTypeLabel,
  saveWorkspaceIdsConfig,
  type EmailTypeFilter,
} from '@/features/workspace-ids'
import { usePagination } from '@/hooks/use-pagination'
import {
  CheckCircle2,
  ClipboardList,
  Copy,
  Filter,
  MailCheck,
  Plus,
  RefreshCw,
  Save,
  Search,
  Tag,
  Trash2,
} from 'lucide-react'

export default function WorkspaceIds() {
  const [workspaceItems, setWorkspaceItems] = useState<WorkspaceIdItem[]>([])
  const [draftId, setDraftId] = useState('')
  const [draftEmailType, setDraftEmailType] = useState<WorkspaceEmailType>(DEFAULT_WORKSPACE_EMAIL_TYPE)
  const [draftTag, setDraftTag] = useState('')
  const [bulkText, setBulkText] = useState(DEFAULT_CHATGPT_WORKSPACE_IDS)
  const [query, setQuery] = useState('')
  const [activeEmailType, setActiveEmailType] = useState<EmailTypeFilter>('all')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const workspaceIds = useMemo(() => workspaceItems.map((item) => item.id), [workspaceItems])
  const normalizedText = useMemo(() => formatWorkspaceIds(workspaceIds), [workspaceIds])
  const structuredText = useMemo(() => formatWorkspaceIdItems(workspaceItems), [workspaceItems])

  const filteredItems = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return workspaceItems.filter((item) => {
      if (activeEmailType !== 'all' && item.email_type !== activeEmailType) return false
      if (!keyword) return true
      const label = getWorkspaceEmailTypeLabel(item.email_type).toLowerCase()
      return [item.id, item.tag, item.email_type, label]
        .some((value) => String(value || '').toLowerCase().includes(keyword))
    })
  }, [activeEmailType, query, workspaceItems])

  const typeCounts = useMemo(
    () => WORKSPACE_EMAIL_TYPE_OPTIONS.map((option) => ({
      ...option,
      count: workspaceItems.filter((item) => item.email_type === option.value).length,
    })),
    [workspaceItems],
  )
  const taggedCount = useMemo(() => workspaceItems.filter((item) => item.tag.trim()).length, [workspaceItems])
  const {
    page: workspacePage,
    pageSize: workspacePageSize,
    pagedItems: paginatedWorkspaceItems,
    rangeEnd: workspaceRangeEnd,
    rangeStart: workspaceRangeStart,
    setPage: setWorkspacePage,
    setPageSize: setWorkspacePageSize,
    totalPages: workspaceTotalPages,
  } = usePagination({
    items: filteredItems,
    resetKey: `${activeEmailType}:${query}:${workspaceItems.length}`,
  })

  const replaceWorkspaceItems = (items: WorkspaceIdItem[]) => {
    const next = dedupeWorkspaceIdItems(items)
    setWorkspaceItems(next)
    setBulkText(formatWorkspaceIdItemsForEditor(next))
  }

  const loadConfig = useCallback(async () => {
    setLoading(true)
    setError('')
    setMessage('')
    try {
      const config = await getConfig({ force: true })
      const items = getWorkspaceIdItemsFromConfig(config)
      setWorkspaceItems(items)
      setBulkText(formatWorkspaceIdItemsForEditor(items))
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载配置失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadConfig()
  }, [loadConfig])

  const addWorkspaceId = () => {
    const next = parseWorkspaceIdItemsFromText(draftId, {
      email_type: draftEmailType,
      tag: draftTag.trim(),
    })
    if (next.length === 0) {
      setError('请输入有效的空间 ID')
      return
    }
    setError('')
    setMessage('')
    replaceWorkspaceItems([...workspaceItems, ...next])
    setDraftId('')
  }

  const removeWorkspaceId = (id: string) => {
    setError('')
    setMessage('')
    replaceWorkspaceItems(workspaceItems.filter((item) => item.id !== id))
  }

  const updateWorkspaceItem = (id: string, patch: Partial<WorkspaceIdItem>) => {
    setError('')
    setMessage('')
    replaceWorkspaceItems(workspaceItems.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  const applyBulkText = () => {
    const next = parseWorkspaceIdItemsFromText(bulkText)
    replaceWorkspaceItems(next)
    setError('')
    setMessage('已应用到列表，点击保存后生效')
  }

  const saveConfig = async () => {
    setSaving(true)
    setError('')
    setMessage('')
    try {
      await saveWorkspaceIdsConfig({ normalizedText, structuredText })
      setMessage('已保存空间 ID、归属邮箱类型和 TAG，ChatGPT 自动注册会默认使用这组空间 ID')
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const copyAll = async () => {
    await copyWorkspaceText(normalizedText)
    setMessage('已复制全部空间 ID')
  }

  const copyOne = async (id: string) => {
    await copyWorkspaceText(id)
    setMessage(`已复制 ${id}`)
  }

  return (
    <div className="space-y-5">
      <PageToolbar
        title="空间 ID 控制台"
        description="统一维护 ChatGPT Workspace IDs，并按 Gmail、Outlook、Hotline 等邮箱类型和 TAG 归类。"
        actions={
          <>
            <Button type="button" variant="outline" onClick={loadConfig} disabled={loading || saving}>
              <RefreshCw className={cn('mr-2 h-4 w-4', loading && 'animate-spin')} />
              刷新
            </Button>
            <Button type="button" onClick={saveConfig} disabled={loading || saving}>
              <Save className="mr-2 h-4 w-4" />
              {saving ? '保存中...' : '保存'}
            </Button>
          </>
        }
      />

      {(message || error) && (
        <StateNotice tone={error ? 'danger' : 'success'} role={error ? 'alert' : 'status'}>
          {error || message}
        </StateNotice>
      )}

      <MetricGrid>
        <KpiCard label="空间 ID 总数" value={workspaceItems.length} icon={ClipboardList} />
        <KpiCard label="当前匹配" value={filteredItems.length} icon={Search} />
        <KpiCard label="已打 TAG" value={taggedCount} icon={Tag} />
        <KpiCard
          label="注册默认值"
          value={<span className="block max-w-[180px] truncate font-mono text-sm">{workspaceItems[0]?.id || '未配置'}</span>}
          icon={CheckCircle2}
          tone="text-emerald-500"
        />
      </MetricGrid>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <SectionCard
          title="空间 ID 列表"
          description={
            <span>
              支持按空间 ID、TAG、邮箱类型搜索；当前显示 {workspaceRangeStart}-{workspaceRangeEnd} / {filteredItems.length}，保存后用于 ChatGPT Workspace Join。
            </span>
          }
          actions={
            <>
                  <label className="flex h-9 min-w-[260px] items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-3 text-sm">
                    <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                    <input
                      value={query}
                      onChange={(event) => {
                        setQuery(event.target.value)
                        setWorkspacePage(1)
                      }}
                      placeholder="搜索空间 ID / TAG / 类型"
                      className="min-w-0 flex-1 border-0 bg-transparent outline-none"
                      aria-label="搜索空间 ID、TAG 或邮箱类型"
                    />
                  </label>
                  <Button type="button" variant="outline" onClick={copyAll} disabled={workspaceItems.length === 0}>
                    <Copy className="mr-2 h-4 w-4" />
                    复制全部 ID
                  </Button>
            </>
          }
          padded={false}
        >
          <div className="border-b border-[var(--border)] px-5 py-4">
              <div className="flex flex-wrap gap-2" aria-label="按邮箱类型筛选">
                <button
                  type="button"
                  onClick={() => setActiveEmailType('all')}
                  className={cn(
                    'inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-sm transition-colors',
                    activeEmailType === 'all'
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--chip-bg)] text-[var(--text-muted)] hover:text-[var(--text-heading)]',
                  )}
                >
                  <Filter className="h-3.5 w-3.5" />
                  全部
                  <span className="rounded-full bg-[var(--bg-card)] px-2 py-0.5 text-xs">{workspaceItems.length}</span>
                </button>
                {typeCounts.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setActiveEmailType(option.value)}
                    className={cn(
                      'inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-sm transition-colors',
                      activeEmailType === option.value
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border)] bg-[var(--chip-bg)] text-[var(--text-muted)] hover:text-[var(--text-heading)]',
                    )}
                  >
                    {option.label}
                    <span className="rounded-full bg-[var(--bg-card)] px-2 py-0.5 text-xs">{option.count}</span>
                  </button>
                ))}
              </div>
          </div>
            {loading ? (
              <div className="flex min-h-[260px] items-center justify-center text-sm text-[var(--text-muted)]">
                <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                正在加载空间 ID...
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="empty-state-panel m-5">
                {workspaceItems.length === 0 ? '暂无空间 ID，请先新增或批量编辑。' : '没有匹配的空间 ID。'}
              </div>
            ) : (
              <>
                <div className="glass-table-wrap">
                  <table className="w-full min-w-[900px]">
                    <thead>
                      <tr className="border-b border-[var(--border)]">
                        <th className="px-5 py-3 text-left">空间 ID</th>
                        <th className="px-5 py-3 text-left">归属邮箱类型</th>
                        <th className="px-5 py-3 text-left">TAG</th>
                        <th className="px-5 py-3 text-left">用途</th>
                        <th className="px-5 py-3 text-right">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedWorkspaceItems.map((item) => (
                        <tr key={item.id} className="border-b border-[var(--border-soft)] hover:bg-[var(--bg-hover)]">
                          <td className="px-5 py-3 align-middle">
                            <code className="rounded bg-[var(--chip-bg)] px-2 py-1 font-mono text-xs text-[var(--text-heading)]">
                              {item.id}
                            </code>
                          </td>
                          <td className="px-5 py-3 align-middle">
                            <div className="flex items-center gap-2">
                              <span
                                className={cn(
                                  'inline-flex min-w-[72px] justify-center rounded-full border px-2 py-1 text-xs font-medium',
                                  WORKSPACE_EMAIL_TYPE_BADGE_CLASS[item.email_type],
                                )}
                              >
                                {getWorkspaceEmailTypeLabel(item.email_type)}
                              </span>
                              <select
                                value={item.email_type}
                                onChange={(event) => {
                                  updateWorkspaceItem(item.id, { email_type: event.target.value as WorkspaceEmailType })
                                }}
                                className="control-surface control-surface-compact min-w-[118px] appearance-none text-xs"
                                aria-label={`${item.id} 的归属邮箱类型`}
                              >
                                {WORKSPACE_EMAIL_TYPE_OPTIONS.map((option) => (
                                  <option key={option.value} value={option.value}>
                                    {option.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </td>
                          <td className="px-5 py-3 align-middle">
                            <input
                              value={item.tag}
                              onChange={(event) => updateWorkspaceItem(item.id, { tag: event.target.value })}
                              placeholder="未设置"
                              className="control-surface control-surface-compact min-w-[160px] text-xs"
                              aria-label={`${item.id} 的 TAG`}
                            />
                          </td>
                          <td className="px-5 py-3 text-sm text-[var(--text-secondary)]">
                            ChatGPT 注册后自动加入 Workspace
                          </td>
                          <td className="px-5 py-3">
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                className="table-action-btn"
                                onClick={() => void copyOne(item.id)}
                                aria-label={`复制 ${item.id}`}
                              >
                                <Copy className="mr-1.5 h-3.5 w-3.5" />
                                复制
                              </button>
                              <button
                                type="button"
                                className="table-action-btn table-action-btn-danger"
                                onClick={() => removeWorkspaceId(item.id)}
                                aria-label={`删除 ${item.id}`}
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
                  page={workspacePage}
                  pageSize={workspacePageSize}
                  totalPages={workspaceTotalPages}
                  totalItems={filteredItems.length}
                  rangeStart={workspaceRangeStart}
                  rangeEnd={workspaceRangeEnd}
                  onPageChange={setWorkspacePage}
                  onPageSizeChange={setWorkspacePageSize}
                  pageSizeSelectId="workspace-id-page-size"
                />
              </>
            )}
        </SectionCard>

        <div className="space-y-5">
          <SectionCard title="新增空间 ID" contentClassName="space-y-3">
              <label className="block text-sm font-medium text-[var(--text-heading)]" htmlFor="workspace-id-input">
                空间 ID
              </label>
              <input
                id="workspace-id-input"
                value={draftId}
                onChange={(event) => setDraftId(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') addWorkspaceId()
                }}
                placeholder={DEFAULT_CHATGPT_WORKSPACE_IDS}
                className="control-surface control-surface-compact font-mono text-sm"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-[var(--text-heading)]" htmlFor="workspace-email-type">
                    归属邮箱类型
                  </label>
                  <select
                    id="workspace-email-type"
                    value={draftEmailType}
                    onChange={(event) => setDraftEmailType(event.target.value as WorkspaceEmailType)}
                    className="control-surface control-surface-compact appearance-none"
                  >
                    {WORKSPACE_EMAIL_TYPE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-[var(--text-heading)]" htmlFor="workspace-tag-input">
                    TAG 标记
                  </label>
                  <input
                    id="workspace-tag-input"
                    value={draftTag}
                    onChange={(event) => setDraftTag(event.target.value)}
                    placeholder="例如：A组 / 业务线"
                    className="control-surface control-surface-compact text-sm"
                  />
                </div>
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                可一次粘贴多个 ID；未在文本里指定类型时，会使用上方选择的邮箱类型和 TAG。
              </p>
              <Button type="button" className="w-full" onClick={addWorkspaceId}>
                <Plus className="mr-2 h-4 w-4" />
                添加到列表
              </Button>
          </SectionCard>

          <SectionCard title="批量编辑" contentClassName="space-y-3">
              <textarea
                value={bulkText}
                onChange={(event) => setBulkText(event.target.value)}
                className="control-surface control-surface-compact min-h-52 font-mono text-xs"
                placeholder={`${DEFAULT_CHATGPT_WORKSPACE_IDS}\norg-xxxxxxxx,gmail,A组\norg-yyyyyyyy----outlook----企业邮箱`}
                aria-label="批量编辑空间 ID、邮箱类型和 TAG"
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => setBulkText(formatWorkspaceIdItemsForEditor(workspaceItems))}
                >
                  重置
                </Button>
                <Button type="button" className="flex-1" onClick={applyBulkText}>
                  应用
                </Button>
              </div>
              <div className="rounded-lg border border-[var(--border)] bg-[var(--chip-bg)] p-3 text-xs leading-relaxed text-[var(--text-muted)]">
                每行支持 <span className="font-mono text-[var(--text-heading)]">空间ID,gmail,TAG</span> 或{' '}
                <span className="font-mono text-[var(--text-heading)]">空间ID----outlook----TAG</span>；只写 ID 会默认归为三方。
              </div>
          </SectionCard>

          <SectionCard title="类型分布" contentClassName="space-y-2">
              {typeCounts.map((option) => (
                <div key={option.value} className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg-hover)] px-3 py-2 text-sm">
                  <div className="flex items-center gap-2">
                    <MailCheck className="h-4 w-4 text-[var(--menu-icon)]" />
                    <span className="text-[var(--text-heading)]">{option.label}</span>
                  </div>
                  <span className="font-mono text-[var(--text-muted)]">{option.count}</span>
                </div>
              ))}
          </SectionCard>
        </div>
      </div>
    </div>
  )
}
