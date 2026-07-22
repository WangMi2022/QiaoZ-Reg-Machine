import { useEffect, useMemo, useState } from 'react'
import { DataPagination } from '@/components/data-table/DataPagination'
import {
  EMPTY_MAILBOX_CHECK_RESULTS as EMPTY_RESULTS,
  MailboxStatCard as StatCard,
  MailboxStatusBadge as StatusBadge,
  checkMailboxLiveness,
  clearMailboxPool,
  deleteEmailGroupItem,
  deleteMailboxPoolEntry,
  formatTime,
  getMailboxPoolSummary,
  listEmailLivenessGroups,
  parseApiError,
  previewTextPool,
} from '@/features/email'
import type {
  EmailGroupCategory,
  EmailGroupLivenessGroup,
  MailboxCheckResponse,
  MailboxCheckResult,
  MailboxLivenessSourceMode as SourceMode,
  MailboxPoolSummary,
} from '@/features/email'
import { usePagination } from '@/hooks/use-pagination'
import { MetricGrid, PageToolbar, SectionCard, StateNotice } from '@/components/layout/PageBlocks'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { MailboxReceiveRuleCallout } from '@/lib/mailbox-receive-rules'
import {
  AlertCircle,
  CheckCircle2,
  FolderOpen,
  Gauge,
  Loader2,
  MailCheck,
  MailX,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react'

type EmailLivenessGroupsResponse = {
  items?: EmailGroupLivenessGroup[]
  categories?: EmailGroupCategory[]
}

const SAMPLE_POOL_TEXT = 'user@outlook.com----mail-pass----client-id----refresh-token'
export default function MailboxLiveness() {
  const [source, setSource] = useState<SourceMode>('settings')
  const [text, setText] = useState('')
  const [limit, setLimit] = useState(100)
  const [concurrency, setConcurrency] = useState(5)
  const [readMessages, setReadMessages] = useState(true)
  const [summary, setSummary] = useState<MailboxPoolSummary | null>(null)
  const [summaryLoading, setSummaryLoading] = useState(false)
  const [groupsLoading, setGroupsLoading] = useState(false)
  const [checking, setChecking] = useState(false)
  const [deletingItemIds, setDeletingItemIds] = useState<Set<number>>(() => new Set())
  const [deletingPoolEmails, setDeletingPoolEmails] = useState<Set<string>>(() => new Set())
  const [clearingPool, setClearingPool] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [response, setResponse] = useState<MailboxCheckResponse | null>(null)
  const [groupCategories, setGroupCategories] = useState<EmailGroupCategory[]>([])
  const [groups, setGroups] = useState<EmailGroupLivenessGroup[]>([])
  const [selectedGroupKey, setSelectedGroupKey] = useState('')

  const textPreview = useMemo(() => previewTextPool(text), [text])
  const selectedGroup = useMemo(
    () => groups.find(group => group.key === selectedGroupKey) || groups[0] || null,
    [groups, selectedGroupKey],
  )

  const groupChecked = source === 'email_group' && response?.source === 'email_group'
    ? response.checked
    : 0
  const currentSummary = source === 'settings'
    ? {
        total: summary?.total || 0,
        graphReady: summary?.graph_ready || 0,
        imapReady: summary?.imap_ready || 0,
        duplicate: 0,
        ignored: 0,
      }
    : source === 'email_group'
      ? {
          total: selectedGroup?.count || 0,
          graphReady: groupChecked,
          imapReady: Math.max((selectedGroup?.count || 0) - groupChecked, 0),
          duplicate: 0,
          ignored: 0,
        }
      : textPreview

  const loadSummary = async () => {
    setSummaryLoading(true)
    setError('')
    setMessage('')
    try {
      const data = await getMailboxPoolSummary<MailboxPoolSummary>()
      setSummary(data)
    } catch (e) {
      setSummary(null)
      setError(parseApiError(e, '读取邮箱池失败'))
    } finally {
      setSummaryLoading(false)
    }
  }

  const loadEmailGroups = async () => {
    setGroupsLoading(true)
    setError('')
    setMessage('')
    try {
      const data = await listEmailLivenessGroups<EmailLivenessGroupsResponse>(100)
      const nextGroups = Array.isArray(data?.items) ? data.items : []
      setGroups(nextGroups)
      setGroupCategories(Array.isArray(data?.categories) ? data.categories : [])
      setSelectedGroupKey(previous => previous && nextGroups.some((group: EmailGroupLivenessGroup) => group.key === previous)
        ? previous
        : nextGroups[0]?.key || '')
    } catch (e) {
      setGroups([])
      setError(parseApiError(e, '读取邮箱分组失败'))
    } finally {
      setGroupsLoading(false)
    }
  }

  useEffect(() => {
    loadSummary()
    loadEmailGroups()
  }, [])

  const readFile = async (file: File | undefined) => {
    if (!file) return
    setText(await file.text())
    setSource('text')
    setResponse(null)
    setError('')
    setMessage('')
  }

  const startCheck = async () => {
    setChecking(true)
    setError('')
    setMessage('')
    setResponse(null)
    try {
      const data = await checkMailboxLiveness<MailboxCheckResponse>({
        provider_key: source === 'email_group' ? 'email_group' : 'local_ms_pool',
        source,
        text: source === 'text' ? text : '',
        limit,
        concurrency,
        read_messages: source === 'email_group' ? false : readMessages,
        group_batch_id: selectedGroup?.batch_id || null,
        group_category: selectedGroup?.category || '',
      })
      setResponse(data)
      if (source === 'email_group') void loadEmailGroups()
    } catch (e) {
      setError(parseApiError(e, '邮箱测活失败'))
    } finally {
      setChecking(false)
    }
  }

  const changeSource = (nextSource: SourceMode) => {
    setSource(nextSource)
    setResponse(null)
    setError('')
    setMessage('')
    if (nextSource === 'email_group') void loadEmailGroups()
  }

  const results = response?.results || EMPTY_RESULTS
  const poolEntries = summary?.entries || []
  const {
    page: poolPage,
    pageSize: poolPageSize,
    pagedItems: pagedPoolEntries,
    rangeEnd: poolRangeEnd,
    rangeStart: poolRangeStart,
    setPage: setPoolPage,
    setPageSize: setPoolPageSize,
    totalPages: poolTotalPages,
  } = usePagination({
    items: poolEntries,
    initialPageSize: 10,
    resetKey: source === 'settings'
      ? `${summary?.total || 0}:${summary?.graph_ready || 0}:${summary?.imap_ready || 0}`
      : 'pool-hidden',
  })
  const {
    page: safeResultPage,
    pageSize: resultPageSize,
    pagedItems: pagedResults,
    rangeEnd: resultRangeEnd,
    rangeStart: resultRangeStart,
    setPage: setResultPage,
    setPageSize: setResultPageSize,
    totalPages: resultTotalPages,
  } = usePagination({
    items: results,
    resetKey: response ? `${response.checked}:${response.duration_ms}:${results.length}` : 'empty',
  })
  const canStart = source === 'settings'
    ? Boolean(summary?.total)
    : source === 'email_group'
      ? Boolean(selectedGroup?.count)
      : textPreview.total > 0

  const secondStatLabel = source === 'email_group' ? '已完成测活' : 'Graph 可用格式'
  const thirdStatLabel = source === 'email_group' ? '未测数量' : 'IMAP 可用格式'
  const failedCount = response ? response.dead + response.unsupported + (response.unknown || 0) : '-'

  const deletableResultIds = useMemo(
    () => results
      .map(result => Number(result.item_id || 0))
      .filter((itemId, index, list) => itemId > 0 && list.indexOf(itemId) === index),
    [results],
  )

  const applyResultList = (nextResults: MailboxCheckResult[]) => {
    const alive = nextResults.filter(item => item.status === 'alive' || item.ok).length
    const unsupported = nextResults.filter(item => item.status === 'unsupported').length
    const dead = nextResults.filter(item => item.status === 'dead').length
    const unknown = Math.max(nextResults.length - alive - unsupported - dead, 0)
    setResponse(current => current
      ? {
          ...current,
          checked: nextResults.length,
          total: nextResults.length,
          alive,
          dead,
          unsupported,
          unknown,
          results: nextResults,
        }
      : current,
    )
  }

  const clearResults = () => {
    setResponse(null)
    setError('')
    setMessage('已清空当前测活结果')
  }

  const deleteResultItem = async (result: MailboxCheckResult) => {
    const itemId = Number(result.item_id || 0)
    if (!itemId) {
      setResponse(current => current
        ? { ...current, results: current.results.filter(item => item !== result) }
        : current,
      )
      setMessage('已从当前结果中移除该行')
      return
    }
    if (!window.confirm(`确认删除 ${result.email}？该操作会从邮箱分组中删除这条数据。`)) return
    setError('')
    setMessage('')
    setDeletingItemIds(current => new Set(current).add(itemId))
    try {
      await deleteEmailGroupItem(itemId)
      applyResultList(results.filter(item => Number(item.item_id || 0) !== itemId))
      setMessage(`已删除 ${result.email}`)
      if (source === 'email_group') void loadEmailGroups()
    } catch (e) {
      setError(parseApiError(e, '删除邮箱测活数据失败'))
    } finally {
      setDeletingItemIds(current => {
        const next = new Set(current)
        next.delete(itemId)
        return next
      })
    }
  }

  const deletePoolEntryFromOverview = async (email: string) => {
    const normalizedEmail = String(email || '').trim()
    if (!normalizedEmail) return
    if (!window.confirm(`确认从当前 Hotmail/Outlook 邮箱池删除 ${normalizedEmail}？`)) return
    setError('')
    setMessage('')
    setDeletingPoolEmails(current => new Set(current).add(normalizedEmail.toLowerCase()))
    try {
      await deleteMailboxPoolEntry(normalizedEmail)
      setMessage(`已删除邮箱池账号 ${normalizedEmail}`)
      await loadSummary()
    } catch (e) {
      setError(parseApiError(e, '删除邮箱池账号失败'))
    } finally {
      setDeletingPoolEmails(current => {
        const next = new Set(current)
        next.delete(normalizedEmail.toLowerCase())
        return next
      })
    }
  }

  const clearPoolFromOverview = async () => {
    if (!summary?.total) return
    if (!window.confirm(`确认清空当前 Hotmail/Outlook 邮箱池中的 ${summary.total} 个账号？`)) return
    setError('')
    setMessage('')
    setClearingPool(true)
    try {
      await clearMailboxPool()
      setResponse(null)
      setMessage('已清空当前 Hotmail/Outlook 邮箱池')
      await loadSummary()
    } catch (e) {
      setError(parseApiError(e, '清空邮箱池失败'))
    } finally {
      setClearingPool(false)
    }
  }

  const deleteCurrentResultData = async () => {
    if (!response) return
    if (deletableResultIds.length === 0) {
      clearResults()
      return
    }
    if (!window.confirm(`确认删除当前测活结果中的 ${deletableResultIds.length} 条邮箱分组数据？`)) return
    setError('')
    setMessage('')
    setDeletingItemIds(new Set(deletableResultIds))
    try {
      for (const itemId of deletableResultIds) {
        await deleteEmailGroupItem(itemId)
      }
      setResponse(null)
      setMessage(`已删除 ${deletableResultIds.length} 条邮箱测活数据`)
      if (source === 'email_group') void loadEmailGroups()
    } catch (e) {
      setError(parseApiError(e, '批量删除邮箱测活数据失败'))
    } finally {
      setDeletingItemIds(new Set())
    }
  }


  return (
    <div className="space-y-5">
      <PageToolbar
        title="测活任务控制台"
        description="可检测 Hotmail/Outlook 本地邮箱池，也可直接选择邮箱分组中的指定批次和类别进行域名/MX 测活。"
        actions={
          <>
          <Button variant="outline" onClick={source === 'email_group' ? loadEmailGroups : loadSummary} disabled={summaryLoading || groupsLoading}>
            {summaryLoading || groupsLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            {source === 'email_group' ? '刷新邮箱分组' : '刷新邮箱池'}
          </Button>
          <Button onClick={startCheck} disabled={checking || !canStart}>
            {checking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
            开始测活
          </Button>
          </>
        }
      />

      <MetricGrid className="xl:grid-cols-5">
        <StatCard label="待检测邮箱" value={currentSummary.total} icon={MailCheck} />
        <StatCard label={secondStatLabel} value={currentSummary.graphReady} icon={ShieldCheck} tone="success" />
        <StatCard label={thirdStatLabel} value={currentSummary.imapReady} icon={Gauge} />
        <StatCard label="存活" value={response?.alive ?? '-'} icon={CheckCircle2} tone="success" />
        <StatCard label={source === 'email_group' ? '失效/未知' : '失效/缺配置'} value={failedCount} icon={MailX} tone="danger" />
      </MetricGrid>

      {(error || message) && (
        <StateNotice tone={error ? 'danger' : 'success'} className="flex items-start gap-2" role={error ? 'alert' : 'status'}>
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>{error || message}</div>
        </StateNotice>
      )}

      <SectionCard
        title="检测配置"
        description="根据来源切换 Hotmail/Outlook provider、邮箱分组或临时文本池；邮箱分组模式会回写测活结果。"
      >
        <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]" htmlFor="mailbox-liveness-source">检测来源</label>
                <select
                  id="mailbox-liveness-source"
                  value={source}
                  onChange={event => changeSource(event.target.value as SourceMode)}
                  className="control-surface appearance-none"
                >
                  <option value="settings">当前 Hotmail/Outlook provider</option>
                  <option value="email_group">邮箱分组（按批次/类别）</option>
                  <option value="text">临时粘贴邮箱池</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]" htmlFor="mailbox-liveness-limit">检测上限</label>
                <input
                  id="mailbox-liveness-limit"
                  type="number"
                  min={1}
                  max={500}
                  value={limit}
                  onChange={event => setLimit(Math.min(Math.max(Number(event.target.value || 1), 1), 500))}
                  className="control-surface text-center"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]" htmlFor="mailbox-liveness-concurrency">并发数</label>
                <input
                  id="mailbox-liveness-concurrency"
                  type="number"
                  min={1}
                  max={20}
                  value={concurrency}
                  onChange={event => setConcurrency(Math.min(Math.max(Number(event.target.value || 1), 1), 20))}
                  className="control-surface text-center"
                  disabled={source === 'email_group'}
                />
              </div>
            </div>

            {source === 'email_group' ? (
              <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] p-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                    <FolderOpen className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-[var(--text-primary)]">选择邮箱分组批次和类别</div>
                    <div className="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">
                      这里读取“邮箱分组”中已持久化的导入记录。测活会按所选批次 + 类别执行，并把状态回写到邮箱分组明细。
                    </div>
                  </div>
                </div>
                <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_180px]">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]" htmlFor="email-group-selector">邮箱分组</label>
                    <select
                      id="email-group-selector"
                      value={selectedGroupKey}
                      onChange={event => { setSelectedGroupKey(event.target.value); setResponse(null); setError('') }}
                      className="control-surface appearance-none"
                      disabled={groupsLoading || groups.length === 0}
                    >
                      {groups.map(group => (
                        <option key={group.key} value={group.key}>
                          批次 #{group.batch_id} · {group.category_label} · {group.count} 个 · {formatTime(group.created_at)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">类别</label>
                    <div className="control-surface flex items-center justify-center text-sm">
                      {selectedGroup?.category_label || groupCategories.find(item => item.key === selectedGroup?.category)?.label || '-'}
                    </div>
                  </div>
                </div>
                {!groupsLoading && groups.length === 0 && (
                  <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-500">
                    暂无可测活的邮箱分组，请先到“邮箱分组”页面导入邮箱。
                  </div>
                )}
                {selectedGroup && (
                  <div className="grid gap-2 text-xs sm:grid-cols-4">
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2">批次：#{selectedGroup.batch_id}</div>
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2">类别：{selectedGroup.category_label}</div>
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2">数量：{selectedGroup.count}</div>
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2">导入：{formatTime(selectedGroup.created_at)}</div>
                  </div>
                )}
                <a href="/email-groups" className="inline-flex text-xs font-medium text-[var(--accent)] hover:underline">
                  去邮箱分组导入、删除或查看明细
                </a>
              </div>
            ) : (
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] px-4 py-3">
                <input
                  type="checkbox"
                  checked={readMessages}
                  onChange={event => setReadMessages(event.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                />
                <div className="text-sm text-[var(--text-secondary)]">
                  <div className="font-medium text-[var(--text-primary)]">读取最近邮件验证收件箱权限</div>
                  <div className="mt-0.5 text-xs text-[var(--text-muted)]">关闭后只验证 refresh_token 能否换取 access_token，速度更快但不验证 Mail.Read 是否可用。</div>
                </div>
              </label>
            )}

            {source === 'text' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2 text-sm text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]">
                    <Upload className="h-4 w-4" />
                    选择 TXT/CSV
                    <input type="file" accept=".txt,.csv,text/plain,text/csv" className="hidden" onChange={event => readFile(event.target.files?.[0])} />
                  </label>
                  <Button variant="outline" size="sm" onClick={() => setText(SAMPLE_POOL_TEXT)}>填入示例</Button>
                  <Button variant="outline" size="sm" onClick={() => { setText(''); setResponse(null) }}>清空</Button>
                </div>
                <textarea
                  value={text}
                  onChange={event => { setText(event.target.value); setResponse(null); setError('') }}
                  placeholder={`${SAMPLE_POOL_TEXT}\n支持 ----、逗号、TAB、空格分隔`}
                  className="control-surface min-h-[190px] font-mono text-xs"
                  autoComplete="off"
                  data-1p-ignore
                  data-lpignore="true"
                />
                <div className="grid gap-2 text-xs sm:grid-cols-4">
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-hover)] px-3 py-2">重复：{textPreview.duplicate}</div>
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-hover)] px-3 py-2">忽略：{textPreview.ignored}</div>
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-hover)] px-3 py-2">Graph：{textPreview.graphReady}</div>
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-hover)] px-3 py-2">IMAP：{textPreview.imapReady}</div>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-semibold text-[var(--text-primary)]">当前检测对象概览</div>
              {source === 'settings' && Boolean(summary?.total) ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={clearPoolFromOverview}
                  disabled={clearingPool || summaryLoading}
                >
                  {clearingPool ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Trash2 className="mr-1.5 h-3.5 w-3.5" />}
                  清空邮箱池
                </Button>
              ) : null}
            </div>
            {source === 'email_group' ? (
              <div className="mt-3 space-y-2 text-sm text-[var(--text-secondary)]">
                <div className="flex justify-between gap-3"><span>来源</span><span>邮箱分组</span></div>
                <div className="flex justify-between gap-3"><span>批次</span><span>{selectedGroup ? `#${selectedGroup.batch_id}` : '-'}</span></div>
                <div className="flex justify-between gap-3"><span>类别</span><span>{selectedGroup?.category_label || '-'}</span></div>
                <div className="flex justify-between gap-3"><span>数量</span><span>{selectedGroup?.count ?? '-'}</span></div>
                <div className="flex justify-between gap-3"><span>测活方式</span><span>域名/MX</span></div>
              </div>
            ) : source === 'text' ? (
              <div className="mt-3 space-y-2 text-sm text-[var(--text-secondary)]">
                <div className="flex justify-between gap-3"><span>来源</span><span>临时文本池</span></div>
                <div className="flex justify-between gap-3"><span>总数</span><span>{textPreview.total}</span></div>
                <div className="flex justify-between gap-3"><span>Graph 格式</span><span>{textPreview.graphReady}</span></div>
                <div className="flex justify-between gap-3"><span>IMAP 格式</span><span>{textPreview.imapReady}</span></div>
                <div className="flex justify-between gap-3"><span>重复/忽略</span><span>{textPreview.duplicate} / {textPreview.ignored}</span></div>
              </div>
            ) : (
              <>
                <div className="mt-3 space-y-2 text-sm text-[var(--text-secondary)]">
                  <div className="flex justify-between gap-3"><span>Provider</span><span className="font-mono text-xs">local_ms_pool</span></div>
                  <div className="flex justify-between gap-3"><span>总数</span><span>{summary?.total ?? '-'}</span></div>
                  <div className="flex justify-between gap-3"><span>Graph 格式</span><span>{summary?.graph_ready ?? '-'}</span></div>
                  <div className="flex justify-between gap-3"><span>IMAP 格式</span><span>{summary?.imap_ready ?? '-'}</span></div>
                  <div className="flex justify-between gap-3"><span>重复使用</span><span>{summary?.allow_reuse ? '允许' : '关闭'}</span></div>
                </div>
                <MailboxReceiveRuleCallout providerKey="local_ms_pool" title="当前测活来源收件规则" className="mt-4" />
                <div className="mt-4 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-card)]">
                  <div className="max-h-64 overflow-y-auto">
                    {pagedPoolEntries.map(entry => {
                      const deleting = deletingPoolEmails.has(String(entry.email || '').toLowerCase())
                      return (
                        <div key={entry.email} className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-3 py-2 last:border-0">
                          <span className="min-w-0 truncate text-xs text-[var(--text-secondary)]">{entry.email}</span>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] text-[var(--accent)]">{entry.method}</span>
                            <button
                              type="button"
                              className="table-action-btn table-action-btn-danger !px-2 !py-1 text-[10px]"
                              onClick={() => void deletePoolEntryFromOverview(entry.email)}
                              disabled={deleting || clearingPool}
                              aria-label={`删除 ${entry.email}`}
                            >
                              {deleting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                              删除
                            </button>
                          </div>
                        </div>
                      )
                    })}
                    {poolEntries.length === 0 && (
                      <div className="px-3 py-6 text-center text-xs text-[var(--text-muted)]">暂无可显示邮箱</div>
                    )}
                  </div>
                  {poolEntries.length > 0 && (
                    <DataPagination
                      page={poolPage}
                      pageSize={poolPageSize}
                      totalPages={poolTotalPages}
                      totalItems={poolEntries.length}
                      rangeStart={poolRangeStart}
                      rangeEnd={poolRangeEnd}
                      onPageChange={setPoolPage}
                      onPageSizeChange={setPoolPageSize}
                      pageSizeOptions={[10, 20, 50]}
                      itemLabel="个"
                      pageSizeSelectId="mailbox-pool-overview-page-size"
                    />
                  )}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                  <a href="/settings/mailbox" className="inline-flex font-medium text-[var(--accent)] hover:underline">
                    去邮箱接码服务导入或编辑邮箱池
                  </a>
                </div>
              </>
            )}
          </div>
        </div>
      </SectionCard>

      <Card className="overflow-hidden p-0">
        <div className="flex flex-col gap-2 border-b border-[var(--border)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">测活结果</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {response
                ? `已检测 ${response.checked} 个，并发 ${response.concurrency}，耗时 ${response.duration_ms}ms；当前显示 ${resultRangeStart}-${resultRangeEnd} / ${results.length}`
                : '结果会在检测完成后显示。'}
            </p>
          </div>
          {response && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={response.dead + response.unsupported + (response.unknown || 0) === 0 ? 'success' : 'warning'}>存活 {response.alive} / {response.checked}</Badge>
              <Button type="button" variant="outline" size="sm" onClick={clearResults}>
                清空结果
              </Button>
              {response.source === 'email_group' && (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={deleteCurrentResultData}
                  disabled={deletingItemIds.size > 0 || results.length === 0}
                >
                  {deletingItemIds.size > 0 ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                  删除当前数据
                </Button>
              )}
            </div>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-hover)] text-xs text-[var(--text-muted)]">
                <th className="px-5 py-3 font-medium">邮箱</th>
                <th className="px-5 py-3 font-medium">状态</th>
                <th className="px-5 py-3 font-medium">方式</th>
                <th className="px-5 py-3 font-medium">来源/域名</th>
                <th className="px-5 py-3 font-medium">耗时</th>
                <th className="px-5 py-3 font-medium">说明</th>
                <th className="px-5 py-3 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {checking ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-sm text-[var(--text-muted)]">
                    <Loader2 className="mx-auto mb-3 h-6 w-6 animate-spin text-[var(--accent)]" />
                    正在测活，请稍候...
                  </td>
                </tr>
              ) : results.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-sm text-[var(--text-muted)]">暂无测活结果</td>
                </tr>
              ) : pagedResults.map((result, index) => (
                <tr key={`${result.email}-${result.batch_id || ''}-${result.category || ''}-${resultRangeStart + index - 1}`} className="border-b border-[var(--border)] last:border-0">
                  <td className="px-5 py-3 font-medium text-[var(--text-primary)]">{result.email}</td>
                  <td className="px-5 py-3"><StatusBadge result={result} /></td>
                  <td className="px-5 py-3 font-mono text-xs text-[var(--text-secondary)]">{result.method || '-'}</td>
                  <td className="px-5 py-3 text-xs text-[var(--text-secondary)]">{result.domain || result.source_format || '-'}</td>
                  <td className="px-5 py-3 text-xs text-[var(--text-secondary)]">{result.latency_ms ?? 0}ms</td>
                  <td className="max-w-[420px] px-5 py-3 text-xs text-[var(--text-muted)]">{result.message || '-'}</td>
                  <td className="px-5 py-3 text-right">
                    {response?.source === 'email_group' ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void deleteResultItem(result)}
                        disabled={Boolean(result.item_id && deletingItemIds.has(Number(result.item_id)))}
                      >
                        {result.item_id && deletingItemIds.has(Number(result.item_id)) ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
                        删除
                      </Button>
                    ) : (
                      <Button type="button" variant="ghost" size="sm" onClick={() => applyResultList(results.filter(item => item !== result))}>
                        移除
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {results.length > 0 && (
          <DataPagination
            page={safeResultPage}
            pageSize={resultPageSize}
            totalPages={resultTotalPages}
            totalItems={results.length}
            rangeStart={resultRangeStart}
            rangeEnd={resultRangeEnd}
            onPageChange={setResultPage}
            onPageSizeChange={setResultPageSize}
            pageSizeSelectId="mailbox-liveness-result-page-size"
          />
        )}
      </Card>
    </div>
  )
}
