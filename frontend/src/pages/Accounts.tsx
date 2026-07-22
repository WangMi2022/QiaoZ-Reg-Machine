import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { getPlatforms } from '@/lib/app-data'
import { triggerBrowserDownload } from '@/lib/utils'
import { useI18n } from '@/lib/i18n-context'
import { DataPagination } from '@/components/data-table'
import { StateNotice } from '@/components/layout/PageBlocks'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import {
  AccountDetailModal,
  AccountTable,
  AccountTaskLogDialog,
  AccountToolbar,
  ActionResultModal,
  ActionTaskModal,
  AddAccountModal,
  CodexOAuthConfirmDialog,
  GetRtBypassConfirmDialog,
  GetRtConfirmDialog,
  ImportAccountsModal,
  RegisterModal,
  checkAllAccounts,
  deleteAccount,
  escapeCsvField,
  getAccountToolbarStats,
  getCashierUrl,
  getDisplayStatus,
  getLifecycleStatus,
  getPlanState,
  getValidityStatus,
  listAccounts,
  startCodexOAuthTask,
  startGetRtBypassTask,
  startGetRtTask,
  useAccountSelection,
  type AccountRecord,
} from '@/features/accounts'

type PlatformMeta = {
  name?: string
  display_name?: string
  supported_executors?: string[]
  supported_executor_options?: { value: string; label: string }[]
  supported_identity_modes?: string[]
  supported_oauth_providers?: string[]
  supported_identity_mode_options?: { value: string; label: string }[]
  supported_oauth_provider_options?: { value: string; label: string }[]
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

export default function Accounts() {
  const { t } = useI18n()
  const { platform } = useParams<{ platform: string }>()
  const [tab, setTab] = useState(platform || '')
  const [accounts, setAccounts] = useState<AccountRecord[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search, 400)
  const [filterStatus, setFilterStatus] = useState('')
  const [detail, setDetail] = useState<AccountRecord | null>(null)
  const [showImport, setShowImport] = useState(false)
  const [showAdd, setShowAdd] = useState(false)
  const [showRegister, setShowRegister] = useState(false)
  const [platformsMap, setPlatformsMap] = useState<Record<string, PlatformMeta>>({})
  const [actionResult, setActionResult] = useState<{ title: string; payload: unknown } | null>(null)
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const [batchRefreshing, setBatchRefreshing] = useState(false)
  const [batchTask, setBatchTask] = useState<{ taskId: string; title: string } | null>(null)
  const [batchTaskStatus, setBatchTaskStatus] = useState<string | null>(null)
  const [browserMode, setBrowserMode] = useState('camoufox_headed')
  const [actionConcurrency, setActionConcurrency] = useState(1)
  const [oauthTaskId, setOauthTaskId] = useState('')
  const [oauthBusy, setOauthBusy] = useState(false)
  const [oauthConfirmOpen, setOauthConfirmOpen] = useState(false)
  const [getRtTaskId, setGetRtTaskId] = useState('')
  const [getRtBusy, setGetRtBusy] = useState(false)
  const [getRtConfirmOpen, setGetRtConfirmOpen] = useState(false)
  const [getRtBypassTaskId, setGetRtBypassTaskId] = useState('')
  const [getRtBypassBusy, setGetRtBypassBusy] = useState(false)
  const [getRtBypassConfirmOpen, setGetRtBypassConfirmOpen] = useState(false)
  const [getRtSmsProviders, setGetRtSmsProviders] = useState<string[]>([])
  const [getRtSmspoolKey, setGetRtSmspoolKey] = useState('')
  const [getRtSmspoolMaxPrice, setGetRtSmspoolMaxPrice] = useState('0.13')
  const [getRtSmsapiPhone, setGetRtSmsapiPhone] = useState('')
  const [getRtSmsapiUrl, setGetRtSmsapiUrl] = useState('')
  const [getRtRecordHar, setGetRtRecordHar] = useState(false)
  const [getRtPhoneReuseCount, setGetRtPhoneReuseCount] = useState(3)

  useEffect(() => {
    if (platform) setTab(platform)
  }, [platform])

  useEffect(() => {
    let active = true
    getPlatforms()
      .then((list: PlatformMeta[]) => {
        if (!active) return
        const map: Record<string, PlatformMeta> = {}
        list.forEach(item => {
          if (item.name) map[item.name] = item
        })
        setPlatformsMap(map)
        if (!platform && !tab && list[0]?.name) setTab(list[0].name)
      })
      .catch(() => {})
    return () => { active = false }
  }, [platform, tab])

  useEffect(() => {
    setPage(1)
  }, [tab, filterStatus, debouncedSearch])

  const load = useCallback(async () => {
    if (!tab) {
      setAccounts([])
      setTotal(0)
      return
    }
    setLoading(true)
    try {
      const data = await listAccounts({ platform: tab, page, pageSize, email: debouncedSearch, status: filterStatus })
      setAccounts(data.items)
      setTotal(data.total)
    } catch (exc) {
      setError(getErrorMessage(exc, t('login.requestFailed')))
    } finally {
      setLoading(false)
    }
  }, [debouncedSearch, filterStatus, page, pageSize, tab, t])

  useEffect(() => { void load() }, [load])

  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  useEffect(() => {
    if (page > totalPages) setPage(totalPages)
  }, [page, totalPages])

  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1
  const rangeEnd = Math.min(page * pageSize, total)
  const toolbarStats = useMemo(() => getAccountToolbarStats(accounts), [accounts])
  const currentPlatformMeta = platformsMap[tab]
  const platformLabel = currentPlatformMeta?.display_name || tab
  const {
    selectedIds,
    selectedCount,
    allSelectedOnPage,
    toggleOne,
    togglePage,
    clearSelection,
  } = useAccountSelection(accounts, `${tab}|${filterStatus}|${debouncedSearch}|${page}|${pageSize}`)

  const exportCsv = useCallback(() => {
    const header = 'email,password,display_status,lifecycle_status,plan_state,validity_status,cashier_url,created_at'
    const rowsSource = selectedIds.size > 0 ? accounts.filter(account => selectedIds.has(account.id)) : accounts
    const rows = rowsSource.map(account => [
      account.email,
      account.password,
      getDisplayStatus(account),
      getLifecycleStatus(account),
      getPlanState(account),
      getValidityStatus(account),
      getCashierUrl(account),
      account.created_at,
    ].map(escapeCsvField).join(','))
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv' })
    triggerBrowserDownload(blob, `${tab}_accounts.csv`)
  }, [accounts, selectedIds, tab])

  const selectedAccountIds = useCallback(() => [...selectedIds].map(Number), [selectedIds])

  const startCodexOAuth = useCallback(async () => {
    setError('')
    const ids = selectedAccountIds()
    if (ids.length === 0) {
      setError('请选择至少 1 个账户进行 Codex OAuth')
      return
    }
    setOauthBusy(true)
    try {
      const data = await startCodexOAuthTask({
        platform: 'chatgpt',
        ids,
        browser_mode: browserMode,
        concurrency: Math.max(Number(actionConcurrency || 1), 1),
      })
      setOauthTaskId(String(data?.task_id || data?.id || ''))
    } catch (exc) {
      setError(getErrorMessage(exc, t('login.requestFailed')))
    } finally {
      setOauthBusy(false)
    }
  }, [actionConcurrency, browserMode, selectedAccountIds, t])

  const handleOAuthTaskDone = useCallback(async () => {
    setOauthBusy(false)
    clearSelection()
    await load()
  }, [clearSelection, load])

  const startGetRt = useCallback(async () => {
    setError('')
    const ids = selectedAccountIds()
    if (ids.length === 0) {
      setError('请选择至少 1 个账户获取 refresh_token')
      return
    }
    setGetRtBusy(true)
    try {
      const smsProviderChain = getRtSmsProviders.map(item => String(item || '').trim()).filter(Boolean)
      const data = await startGetRtTask({
        platform: 'chatgpt',
        ids,
        browser_mode: browserMode,
        concurrency: Math.max(Number(actionConcurrency || 1), 1),
        record_har: getRtRecordHar ? 'true' : '',
        sms_provider: smsProviderChain[0] || '',
        sms_providers: smsProviderChain,
        sms_provider_fallbacks: smsProviderChain.slice(1),
        sms_provider_only_selected: true,
        smspool_api_key: getRtSmspoolKey.trim(),
        smspool_max_price: getRtSmspoolMaxPrice.trim() || '0.13',
        smsapi_phone: getRtSmsapiPhone.trim(),
        smsapi_url: getRtSmsapiUrl.trim(),
        phone_reuse_count: Math.max(Number(getRtPhoneReuseCount || 3), 3),
      })
      setGetRtTaskId(String(data?.task_id || data?.id || ''))
    } catch (exc) {
      setError(getErrorMessage(exc, t('login.requestFailed')))
    } finally {
      setGetRtBusy(false)
    }
  }, [actionConcurrency, browserMode, getRtPhoneReuseCount, getRtRecordHar, getRtSmsProviders, getRtSmsapiPhone, getRtSmsapiUrl, getRtSmspoolKey, getRtSmspoolMaxPrice, selectedAccountIds, t])

  const handleGetRtTaskDone = useCallback(async () => {
    setGetRtBusy(false)
    clearSelection()
    await load()
  }, [clearSelection, load])

  const startGetRtBypass = useCallback(async () => {
    setError('')
    const ids = selectedAccountIds()
    if (ids.length === 0) {
      setError('请选择至少 1 个账户')
      return
    }
    setGetRtBypassBusy(true)
    try {
      const data = await startGetRtBypassTask({
        platform: 'chatgpt',
        ids,
        browser_mode: browserMode,
        concurrency: Math.max(Number(actionConcurrency || 1), 1),
      })
      setGetRtBypassTaskId(String(data?.task_id || data?.id || ''))
    } catch (exc) {
      setError(getErrorMessage(exc, t('login.requestFailed')))
    } finally {
      setGetRtBypassBusy(false)
    }
  }, [actionConcurrency, browserMode, selectedAccountIds, t])

  const handleGetRtBypassTaskDone = useCallback(async () => {
    setGetRtBypassBusy(false)
    clearSelection()
    await load()
  }, [clearSelection, load])

  const handleRefreshCredits = useCallback(async () => {
    setBatchRefreshing(true)
    try {
      const result = await checkAllAccounts(tab)
      if (result?.task_id) {
        setBatchTask({ taskId: result.task_id, title: t('accounts.refreshAllCreditsTask', { platform: platformLabel }) })
        setBatchTaskStatus(null)
        return
      }
      setBatchRefreshing(false)
    } catch (exc) {
      console.error(exc)
      setBatchRefreshing(false)
    }
  }, [platformLabel, t, tab])

  const handleBulkDelete = useCallback(async () => {
    if (!window.confirm(t('accounts.deleteSelectedConfirm', { count: selectedCount }))) return
    setBulkDeleting(true)
    try {
      await Promise.allSettled([...selectedIds].map(id => deleteAccount(Number(id))))
      clearSelection()
      await load()
    } finally {
      setBulkDeleting(false)
    }
  }, [clearSelection, load, selectedCount, selectedIds, t])

  const requireSelection = useCallback((message: string, onReady: () => void) => {
    setError('')
    if (selectedCount === 0) {
      setError(message)
      return
    }
    onReady()
  }, [selectedCount])

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-hidden">
      {detail ? <AccountDetailModal acc={detail} onClose={() => setDetail(null)} onSave={() => { setDetail(null); void load() }} /> : null}
      {showImport ? <ImportAccountsModal platform={tab} onClose={() => setShowImport(false)} onDone={() => { setShowImport(false); void load() }} /> : null}
      {showAdd ? <AddAccountModal platform={tab} onClose={() => setShowAdd(false)} onDone={() => { setShowAdd(false); void load() }} /> : null}
      {showRegister ? <RegisterModal platform={tab} platformMeta={currentPlatformMeta || {}} onClose={() => setShowRegister(false)} onDone={() => { void load() }} /> : null}
      {actionResult ? <ActionResultModal title={actionResult.title} payload={actionResult.payload} onClose={() => setActionResult(null)} /> : null}
      {batchTask ? (
        <ActionTaskModal
          title={batchTask.title}
          taskId={batchTask.taskId}
          taskStatus={batchTaskStatus}
          onClose={() => {
            setBatchTask(null)
            setBatchTaskStatus(null)
            setBatchRefreshing(false)
            void load()
          }}
          onDone={(status) => {
            setBatchTaskStatus(status)
            setBatchRefreshing(false)
            void load()
          }}
        />
      ) : null}
      {oauthTaskId ? (
        <AccountTaskLogDialog
          title="Codex OAuth"
          taskId={oauthTaskId}
          onClose={() => setOauthTaskId('')}
          onDone={handleOAuthTaskDone}
        />
      ) : null}
      {oauthConfirmOpen ? (
        <CodexOAuthConfirmDialog
          selectedCount={selectedCount}
          busy={oauthBusy}
          browserMode={browserMode}
          concurrency={actionConcurrency}
          onBrowserModeChange={setBrowserMode}
          onConcurrencyChange={setActionConcurrency}
          onClose={() => setOauthConfirmOpen(false)}
          onConfirm={async () => {
            setOauthConfirmOpen(false)
            await startCodexOAuth()
          }}
        />
      ) : null}
      {getRtConfirmOpen ? (
        <GetRtConfirmDialog
          selectedCount={selectedCount}
          busy={getRtBusy}
          browserMode={browserMode}
          concurrency={actionConcurrency}
          smsProviders={getRtSmsProviders}
          smspoolKey={getRtSmspoolKey}
          smspoolMaxPrice={getRtSmspoolMaxPrice}
          smsapiPhone={getRtSmsapiPhone}
          smsapiUrl={getRtSmsapiUrl}
          recordHar={getRtRecordHar}
          phoneReuseCount={getRtPhoneReuseCount}
          onBrowserModeChange={setBrowserMode}
          onConcurrencyChange={setActionConcurrency}
          onSmsProvidersChange={setGetRtSmsProviders}
          onSmspoolKeyChange={setGetRtSmspoolKey}
          onSmspoolMaxPriceChange={setGetRtSmspoolMaxPrice}
          onSmsapiPhoneChange={setGetRtSmsapiPhone}
          onSmsapiUrlChange={setGetRtSmsapiUrl}
          onRecordHarChange={setGetRtRecordHar}
          onPhoneReuseCountChange={setGetRtPhoneReuseCount}
          onClose={() => setGetRtConfirmOpen(false)}
          onConfirm={async () => {
            setGetRtConfirmOpen(false)
            await startGetRt()
          }}
        />
      ) : null}
      {getRtTaskId ? (
        <AccountTaskLogDialog
          title="获取rt"
          taskId={getRtTaskId}
          onClose={() => setGetRtTaskId('')}
          onDone={handleGetRtTaskDone}
        />
      ) : null}
      {getRtBypassConfirmOpen ? (
        <GetRtBypassConfirmDialog
          selectedCount={selectedCount}
          busy={getRtBypassBusy}
          browserMode={browserMode}
          concurrency={actionConcurrency}
          onBrowserModeChange={setBrowserMode}
          onConcurrencyChange={setActionConcurrency}
          onClose={() => setGetRtBypassConfirmOpen(false)}
          onConfirm={async () => {
            setGetRtBypassConfirmOpen(false)
            await startGetRtBypass()
          }}
        />
      ) : null}
      {getRtBypassTaskId ? (
        <AccountTaskLogDialog
          title="获取rt(绕过)"
          taskId={getRtBypassTaskId}
          description="Task logs"
          onClose={() => setGetRtBypassTaskId('')}
          onDone={handleGetRtBypassTaskDone}
        />
      ) : null}
      {error ? (
        <StateNotice tone="danger" role="alert">{error}</StateNotice>
      ) : null}

      <AccountToolbar
        tab={tab}
        platformLabel={platformLabel}
        total={total}
        stats={toolbarStats}
        selectedIds={selectedIds}
        search={search}
        filterStatus={filterStatus}
        debouncedSearch={debouncedSearch}
        loading={loading}
        batchRefreshing={batchRefreshing}
        bulkDeleting={bulkDeleting}
        oauthBusy={oauthBusy}
        getRtBusy={getRtBusy}
        getRtBypassBusy={getRtBypassBusy}
        onSearchChange={setSearch}
        onFilterStatusChange={setFilterStatus}
        onOpenRegister={() => setShowRegister(true)}
        onOpenImport={() => setShowImport(true)}
        onOpenAdd={() => setShowAdd(true)}
        onExportCsv={exportCsv}
        onOpenOAuth={() => requireSelection('请选择至少 1 个账户进行 Codex OAuth', () => setOauthConfirmOpen(true))}
        onOpenGetRt={() => requireSelection('请选择至少 1 个账户获取 refresh_token', () => setGetRtConfirmOpen(true))}
        onOpenGetRtBypass={() => requireSelection('请选择至少 1 个账户', () => setGetRtBypassConfirmOpen(true))}
        onRefreshCredits={handleRefreshCredits}
        onReload={load}
        onBulkDelete={handleBulkDelete}
      />

      <AccountTable
        accounts={accounts}
        selectedIds={selectedIds}
        allSelectedOnPage={allSelectedOnPage}
        onTogglePage={togglePage}
        onToggleOne={toggleOne}
        onSelectAccount={setDetail}
        onChanged={() => { void load() }}
        onResult={(title, payload) => setActionResult({ title, payload })}
      />
      <DataPagination
        page={page}
        pageSize={pageSize}
        totalPages={totalPages}
        totalItems={total}
        rangeStart={rangeStart}
        rangeEnd={rangeEnd}
        onPageChange={setPage}
        onPageSizeChange={(nextPageSize) => {
          setPageSize(nextPageSize)
          setPage(1)
        }}
        itemLabel="个账号"
        pageSizeSelectId="accounts-page-size"
      />
    </div>
  )
}
