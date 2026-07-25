import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { getConfig, getConfigOptions, type AppConfig } from '@/lib/app-data'
import type { ConfigOptionsResponse, ProviderSetting } from '@/lib/config-options'
import { getCaptchaStrategyLabel } from '@/lib/config-options'
import { formatDateTime } from '@/lib/i18n'
import { useI18n } from '@/lib/use-i18n'
import { buildExecutorOptions, buildRegistrationOptions, hasReusableOAuthBrowser, pickOAuthExecutor } from '@/lib/registration'
import { DEFAULT_CHATGPT_WORKSPACE_IDS, getWorkspaceIdsTextFromConfig } from '@/lib/workspace-ids'
import { TaskLogPanel } from '@/components/tasks/TaskLogPanel'
import { Button } from '@/components/ui/button'
import { ProviderFailoverSelector } from '@/components/settings/ProviderFailoverSelector'
import { MailboxReceiveRuleBadge, MailboxReceiveRuleCallout, MailboxReceiveRuleInline } from '@/lib/mailbox-receive-rules'
import { FolderOpen, Loader2, Mail, Phone, RefreshCw, Route, ShieldCheck, Trash2, X } from 'lucide-react'
import { listRegistrationEmailGroups, startRegisterTask, type EmailGroupLivenessGroup } from '../api'
import { deleteTask, shortTaskId } from '@/features/tasks'
import {
  EMAIL_GROUP_CATEGORY_MAILBOX_MAP_KEY,
  getProviderDisplayNames,
  parseCategoryMailboxProviderMap,
  resolveCategoryMailboxProviderKey,
  resolveCategoryMailboxProviderKeys,
  type CategoryMailboxProviderMap,
} from '@/features/email'

type RegisterPlatformMeta = {
  display_name?: string
  supported_executors?: string[]
  supported_executor_options?: { value: string; label: string }[]
  supported_identity_modes?: string[]
  supported_oauth_providers?: string[]
  supported_identity_mode_options?: { value: string; label: string }[]
  supported_oauth_provider_options?: { value: string; label: string }[]
}

type RuntimeConfig = AppConfig & {
  default_identity_provider?: string
  default_oauth_provider?: string
  default_executor?: string
  oauth_email_hint?: string
  chrome_user_data_dir?: string
  chrome_cdp_url?: string
}

const EMPTY_STRING_LIST: string[] = []
const EMPTY_EXECUTOR_OPTIONS: { value: string; label: string }[] = []

const MAX_REGISTER_THREADS = 20

function clampRegisterThreadCount(value: number, regCount: number) {
  const safeRegCount = Math.max(Number(regCount || 1), 1)
  return Math.min(Math.max(Number(value || 1), 1), safeRegCount, MAX_REGISTER_THREADS)
}

function parseRegisterTaskActionError(error: unknown, fallback: string) {
  const text = error instanceof Error ? error.message : String(error || '')
  try {
    const payload = JSON.parse(text) as { detail?: unknown; error?: unknown }
    return String(payload.detail || payload.error || fallback)
  } catch {
    return text || fallback
  }
}

function getDefaultProviderKey(settings: ProviderSetting[] = []) {
  return settings.find(item => item.enabled && item.is_default)?.provider_key
    || settings.find(item => item.enabled)?.provider_key
    || ''
}

function getProviderSettingLabel(setting: ProviderSetting) {
  return setting.display_name || setting.catalog_label || setting.provider_key
}

export function RegisterModal({
  platform,
  platformMeta,
  onClose,
  onDone,
}: {
  platform: string
  platformMeta: RegisterPlatformMeta
  onClose: () => void
  onDone: () => void
}) {
  const { t, language } = useI18n()
  const [config, setConfig] = useState<RuntimeConfig | null>(null)
  const [configOptions, setConfigOptions] = useState<ConfigOptionsResponse>({
    mailbox_providers: [],
    captcha_providers: [],
    sms_providers: [],
    mailbox_settings: [],
    captcha_settings: [],
    sms_settings: [],
    captcha_policy: {},
    executor_options: [],
    identity_mode_options: [],
    oauth_provider_options: [],
  })
  const [configLoading, setConfigLoading] = useState(true)
  const [regCount, setRegCount] = useState(1)
  const [selectedMailboxProviders, setSelectedMailboxProviders] = useState<string[]>([])
  const [selectedSmsProviders, setSelectedSmsProviders] = useState<string[]>([])
  const [categoryMailboxMap, setCategoryMailboxMap] = useState<CategoryMailboxProviderMap>({})
  const [mailboxSource, setMailboxSource] = useState<'email_group' | 'provider'>('email_group')
  const [emailGroupsLoading, setEmailGroupsLoading] = useState(false)
  const [emailGroups, setEmailGroups] = useState<EmailGroupLivenessGroup[]>([])
  const [selectedEmailGroupKey, setSelectedEmailGroupKey] = useState('')
  const [multiThreadRegister, setMultiThreadRegister] = useState(false)
  const [concurrency, setConcurrency] = useState(2)
  // chatgpt 平台特定：注册成功后是否自动获取支付链接（保存到账号 cashier_url 字段，
  // 后续点"打开支付链接"直接复用）。仅当 platform === 'chatgpt' 时显示开关。
  const [autoPaymentLink, setAutoPaymentLink] = useState(false)
  const [autoWorkspaceJoin, setAutoWorkspaceJoin] = useState(true)
  const [chatgptWorkspaceIds, setChatgptWorkspaceIds] = useState(DEFAULT_CHATGPT_WORKSPACE_IDS)
  // GoPay 专属：PIN（6 位数字）、Hero-SMS API key、注册代理。仅当
  // platform === 'gopay' 时显示，未填时后端走环境变量回退。
  const [gopayPin, setGopayPin] = useState('147258')
  const [gopayApiKey, setGopayApiKey] = useState('')
  const [gopayProxy, setGopayProxy] = useState('')
  // Hero-SMS getNumber 价格上限（USD，小数）。0.011 ≈ 175 IDR，对 GoPay
  // service=ni 完全够，0 表示不限。
  const [gopayMaxPrice, setGopayMaxPrice] = useState('0.011')
  const [selection, setSelection] = useState({
    identityProvider: '',
    oauthProvider: '',
    executorType: '',
  })
  const [taskId, setTaskId] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState('')
  const [deletingHistory, setDeletingHistory] = useState(false)

  const supportedExecutors = platformMeta.supported_executors || EMPTY_STRING_LIST
  const supportedExecutorOptions = platformMeta.supported_executor_options || EMPTY_EXECUTOR_OPTIONS
  const registrationOptions = useMemo(
    () => buildRegistrationOptions(platformMeta, language),
    [language, platformMeta],
  )
  const reusableBrowser = hasReusableOAuthBrowser(config || {})
  const executorOptions = buildExecutorOptions(
    selection.identityProvider,
    supportedExecutors,
    reusableBrowser,
    supportedExecutorOptions,
    language,
  )
  const selectedRegistration = registrationOptions.find(option =>
    option.identityProvider === selection.identityProvider && option.oauthProvider === selection.oauthProvider,
  )
  const selectedExecutor = executorOptions.find(option => option.value === selection.executorType)
  const selectedEmailGroup = emailGroups.find(group => group.key === selectedEmailGroupKey) || emailGroups[0] || null

  const loadEmailGroups = useCallback((options: { silent?: boolean } = {}) => {
    if (!options.silent) setEmailGroupsLoading(true)
    listRegistrationEmailGroups(100)
      .then((data) => {
        const items = Array.isArray(data?.items) ? data.items : []
        setEmailGroups(items)
        setSelectedEmailGroupKey(current => current && items.some((group: EmailGroupLivenessGroup) => group.key === current)
          ? current
          : items[0]?.key || '')
        if (items.length === 0) {
          setMailboxSource('provider')
        }
      })
      .catch(() => {
        setEmailGroups([])
        setSelectedEmailGroupKey('')
      })
      .finally(() => {
        if (!options.silent) setEmailGroupsLoading(false)
      })
  }, [])

  useEffect(() => {
    let active = true
    setConfigLoading(true)
    Promise.all([
      getConfig().catch((): AppConfig => ({})),
      getConfigOptions().catch(() => null),
    ])
      .then(([cfg, options]) => {
        if (!active) return
        setConfig(cfg || {})
        setChatgptWorkspaceIds(getWorkspaceIdsTextFromConfig(cfg || {}))
        if (options) {
          setConfigOptions(options)
          setCategoryMailboxMap(parseCategoryMailboxProviderMap((cfg || {})[EMAIL_GROUP_CATEGORY_MAILBOX_MAP_KEY]))
        }
      })
      .catch(() => {
        if (!active) return
        setConfig({})
        setConfigOptions({
          mailbox_providers: [],
          captcha_providers: [],
          sms_providers: [],
          mailbox_settings: [],
          captcha_settings: [],
          sms_settings: [],
          captcha_policy: {},
          executor_options: [],
          identity_mode_options: [],
          oauth_provider_options: [],
        })
      })
      .finally(() => {
        if (active) setConfigLoading(false)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    loadEmailGroups()
  }, [loadEmailGroups])

  useEffect(() => {
    if (configLoading || registrationOptions.length === 0) return
    const cfg = config || {}
    const defaultRegistration = registrationOptions.find(option =>
      option.identityProvider === cfg.default_identity_provider &&
      (option.identityProvider !== 'oauth_browser' || option.oauthProvider === (cfg.default_oauth_provider || '')),
    ) || registrationOptions[0]
    setSelection((current) => {
      const identityProvider = current.identityProvider || defaultRegistration.identityProvider
      const oauthProvider = identityProvider === 'oauth_browser'
        ? (current.oauthProvider || defaultRegistration.oauthProvider)
        : ''
      const validExecutorOptions = buildExecutorOptions(
        identityProvider,
        supportedExecutors,
        hasReusableOAuthBrowser(cfg),
        supportedExecutorOptions,
        language,
      )
        .filter(option => !option.disabled)
      const preferredExecutor = identityProvider === 'oauth_browser'
        ? pickOAuthExecutor(supportedExecutors, cfg.default_executor || '', hasReusableOAuthBrowser(cfg))
        : ((cfg.default_executor && supportedExecutors.includes(cfg.default_executor)) ? cfg.default_executor : supportedExecutors[0] || '')
      const executorType = validExecutorOptions.some(option => option.value === current.executorType)
        ? current.executorType
        : (validExecutorOptions.find(option => option.value === preferredExecutor)?.value || validExecutorOptions[0]?.value || '')
      if (
        current.identityProvider === identityProvider &&
        current.oauthProvider === oauthProvider &&
        current.executorType === executorType
      ) {
        return current
      }
      return { identityProvider, oauthProvider, executorType }
    })
  }, [config, configLoading, language, registrationOptions, supportedExecutorOptions, supportedExecutors])

  useEffect(() => {
    if (!selection.identityProvider) return
    const validExecutorOptions = buildExecutorOptions(
      selection.identityProvider,
      supportedExecutors,
      reusableBrowser,
      supportedExecutorOptions,
      language,
    )
      .filter(option => !option.disabled)
    if (!validExecutorOptions.some(option => option.value === selection.executorType)) {
      setSelection(current => {
        const nextExecutorType = validExecutorOptions[0]?.value || ''
        if (current.executorType === nextExecutorType) {
          return current
        }
        return {
          ...current,
          executorType: nextExecutorType,
        }
      })
    }
  }, [language, reusableBrowser, selection.executorType, selection.identityProvider, selection.oauthProvider, supportedExecutorOptions, supportedExecutors])

  const mailboxSettings = useMemo(() => configOptions.mailbox_settings || [], [configOptions.mailbox_settings])
  const defaultMailboxProvider = mailboxSettings.find(item => item.is_default) || mailboxSettings?.[0] || null
  const smsSettings = useMemo(
    () => (configOptions.sms_settings || []).filter(item => item.enabled),
    [configOptions.sms_settings],
  )
  const defaultSmsProviderKey = useMemo(
    () => getDefaultProviderKey(configOptions.sms_settings || []),
    [configOptions.sms_settings],
  )
  const selectedSmsProviderKeys = useMemo(() => {
    const keys = new Set(smsSettings.map(item => item.provider_key).filter(Boolean))
    const seen = new Set<string>()
    return selectedSmsProviders.filter((key) => {
      if (!keys.has(key) || seen.has(key)) return false
      seen.add(key)
      return true
    })
  }, [selectedSmsProviders, smsSettings])
  const selectedSmsProviderSummary = selectedSmsProviderKeys.length > 0
    ? selectedSmsProviderKeys.map(key => getProviderSettingLabel(smsSettings.find(item => item.provider_key === key) || ({ provider_key: key } as ProviderSetting))).join(' → ')
    : '未启用（Free 邮箱注册可继续）'

  useEffect(() => {
    if (configLoading) return
    const keys = mailboxSettings.map(item => item.provider_key).filter(Boolean)
    setSelectedMailboxProviders(current => {
      const validCurrent = current.filter(key => keys.includes(key))
      if (validCurrent.length > 0) return validCurrent
      return defaultMailboxProvider?.provider_key ? [defaultMailboxProvider.provider_key] : []
    })
  }, [configLoading, mailboxSettings, defaultMailboxProvider?.provider_key])

  useEffect(() => {
    if (configLoading) return
    const keys = smsSettings.map(item => item.provider_key).filter(Boolean)
    setSelectedSmsProviders(current => {
      const validCurrent = current.filter(key => keys.includes(key))
      if (validCurrent.length > 0) return validCurrent
      return defaultSmsProviderKey ? [defaultSmsProviderKey] : []
    })
  }, [configLoading, smsSettings, defaultSmsProviderKey])

  const toggleMailboxProvider = (providerKey: string) => {
    setSelectedMailboxProviders(current => {
      if (current.includes(providerKey)) {
        return current.filter(key => key !== providerKey)
      }
      return [...current, providerKey]
    })
  }

  const start = async () => {
    setStarting(true)
    setStartError('')
    try {
      const cfg = config || {}
      const extra: Record<string, unknown> = {
        identity_provider: selection.identityProvider,
        oauth_provider: selection.oauthProvider,
        oauth_email_hint: cfg.oauth_email_hint,
        chrome_user_data_dir: cfg.chrome_user_data_dir,
        chrome_cdp_url: cfg.chrome_cdp_url,
      }
      if (selection.identityProvider === 'mailbox') {
        if (mailboxSource === 'email_group') {
          if (!selectedEmailGroup) {
            throw new Error('请先从邮箱分组中选择一个可用分组')
          }
          const hasLocalMsPoolProvider = mailboxSettings.some(item => item.provider_key === 'local_ms_pool')
          const selectedGroupProviders = resolveCategoryMailboxProviderKeys(
            selectedEmailGroup.category,
            categoryMailboxMap,
            mailboxSettings,
          )
          if (selectedGroupProviders.length === 0 && !hasLocalMsPoolProvider) {
            throw new Error('邮箱分组注册需要先在“邮箱分组”页为该类别选择邮箱接码服务，或启用“本地微软邮箱池” provider')
          }
          const selectedProviderChain = selectedGroupProviders.length > 0 ? selectedGroupProviders : ['local_ms_pool']
          extra.mail_provider = selectedProviderChain[0]
          extra.mail_provider_fallbacks = selectedProviderChain.slice(1)
          extra.mail_provider_only_selected = true
          extra.email_group_batch_id = selectedEmailGroup.batch_id
          extra.email_group_category = selectedEmailGroup.category
          extra.email_group_category_label = selectedEmailGroup.category_label
          extra.email_group_key = selectedEmailGroup.key
          extra.email_group_skip_dead = true
        } else {
          const selectedProviders = selectedMailboxProviders.filter(key =>
            mailboxSettings.some(item => item.provider_key === key),
          )
          if (selectedProviders.length === 0) {
            throw new Error(t('accounts.missingDefaultMailbox'))
          }
          extra.mail_provider = selectedProviders[0]
          extra.mail_provider_fallbacks = selectedProviders.slice(1)
          extra.mail_provider_only_selected = true
        }
      }
      if (platform === 'chatgpt') {
        extra.skip_codex_oauth = true
        const selectedSmsChain = selectedSmsProviderKeys.filter(key =>
          smsSettings.some(item => item.provider_key === key),
        )
        extra.sms_provider_only_selected = true
        if (selectedSmsChain.length > 0) {
          extra.sms_providers = selectedSmsChain
          extra.sms_provider = selectedSmsChain[0]
          extra.sms_provider_fallbacks = selectedSmsChain.slice(1)
        }
      }
      // GoPay 专属：手机号接码注册需要 PIN / API key / 代理
      if (platform === 'gopay') {
        if (!gopayApiKey.trim()) {
          throw new Error('GoPay 注册必须填写 Hero-SMS API key')
        }
        if (!/^\d{6}$/.test(gopayPin.trim())) {
          throw new Error('GoPay PIN 必须是 6 位数字')
        }
        extra.herosms_api_key = gopayApiKey.trim()
        extra.gopay_pin = gopayPin.trim()
        if (gopayProxy.trim()) extra.gopay_proxy = gopayProxy.trim()
        // maxPrice 走 Hero-SMS getNumber 参数，单位 USD，0/空表示不限
        const mp = parseFloat((gopayMaxPrice || '').trim())
        if (!isNaN(mp) && mp >= 0) extra.herosms_max_price_usd = mp
      }
      // chatgpt + 勾选"注册完后获取支付链接"：注册成功后自动调
      // payment_link action 生成 cashier_url 并写回账号 extra。
      // ``auto_checkout: false`` 表示**只生成链接**不自动 checkout，因为
      // Accounts 页只是想拿到"打开支付链接"用，PayPal 自动化在 CtfGptPlus
      // 页面才走。
      if (platform === 'chatgpt' && autoPaymentLink) {
        extra.auto_chatgpt_plus_payment = true
        extra.chatgpt_payment = {
          plan: 'plus',
          country: 'ID',
          currency: 'IDR',
          auto_checkout: 'false',
          payment_method: 'paypal',
          headless: 'false',
          checkout_mode: 'protocol',
        }
      }
      if (platform === 'chatgpt' && autoWorkspaceJoin && chatgptWorkspaceIds.trim()) {
        extra.auto_chatgpt_workspace_join = true
        extra.chatgpt_workspace_join = {
          enabled: true,
          workspace_ids: chatgptWorkspaceIds.trim(),
          route: 'request',
          accept_invite: true,
          export_cpa_json: true,
          export_sub2api_json: true,
          invite_timeout: 240,
        }
      }
      const effectiveExecutorType = selection.executorType
      const normalizedRegCount = Math.max(Number(regCount || 1), 1)
      const effectiveConcurrency = multiThreadRegister
        ? clampRegisterThreadCount(concurrency, normalizedRegCount)
        : 1
      const res = await startRegisterTask({
        platform, count: normalizedRegCount, concurrency: effectiveConcurrency,
        executor_type: effectiveExecutorType,
        captcha_solver: 'auto',
        proxy: null,
        extra,
      })
      setTaskId(String(res.task_id || res.id || ''))
    } catch (error) {
      setStartError(parseRegisterTaskActionError(error, '启动注册任务失败'))
    } finally { setStarting(false) }
  }

  const handleDone = () => {
    setDone(true)
    onDone()
  }

  const handleDeleteHistory = async () => {
    if (!taskId || deletingHistory) return
    if (!done) {
      window.alert(t('taskHistory.deleteActiveHint'))
      return
    }
    if (!window.confirm(t('taskHistory.deleteConfirm', { taskId: shortTaskId(taskId) }))) return
    setDeletingHistory(true)
    try {
      await deleteTask(taskId)
      onClose()
    } catch (error) {
      window.alert(parseRegisterTaskActionError(error, t('taskHistory.deleteFailed')))
    } finally {
      setDeletingHistory(false)
    }
  }

  const dialog = (
    <div className="dialog-backdrop" onClick={!taskId ? onClose : undefined}>
      <div className="dialog-panel dialog-panel-lg flex flex-col"
           onClick={e => e.stopPropagation()} style={{maxHeight: '88vh'}}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">{t('accounts.autoRegister')} {platformMeta?.display_name || platform}</h2>
          <button onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"><X className="h-4 w-4" /></button>
        </div>
        <div className="px-6 py-4 flex-1 overflow-y-auto flex flex-col gap-5">
          {!taskId ? (
            configLoading ? (
              <div className="text-sm text-[var(--text-muted)]">{t('accounts.loadingRegistrationConfig')}</div>
            ) : (
              <>
                <div>
                  <div className="text-xs uppercase tracking-[0.16em] text-[var(--text-muted)]">Step 1</div>
                  <div className="mt-1 text-sm font-semibold text-[var(--text-primary)]">{t('accounts.selectIdentity')}</div>
                  <div className="mt-1 text-xs text-[var(--text-muted)]">{t('accounts.selectIdentityDesc')}</div>
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    {registrationOptions.map(option => {
                      const active = selection.identityProvider === option.identityProvider && selection.oauthProvider === option.oauthProvider
                      return (
                        <button
                          key={option.key}
                          type="button"
                          onClick={() => setSelection(current => ({
                            ...current,
                            identityProvider: option.identityProvider,
                            oauthProvider: option.oauthProvider,
                          }))}
                          className={`rounded-xl border px-4 py-3 text-left transition-colors ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                              : 'border-[var(--border)] bg-[var(--bg-pane)]/45 hover:border-[var(--accent)]/60'
                          }`}
                        >
                          <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
                            {option.identityProvider === 'mailbox' ? <Mail className="h-4 w-4" /> : null}
                            {option.label}
                          </div>
                          <div className="mt-1 text-xs text-[var(--text-muted)]">{option.description}</div>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {selection.identityProvider === 'mailbox' && (
                  <div>
                    <div className="text-xs uppercase tracking-[0.16em] text-[var(--text-muted)]">Mailboxes</div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-[var(--text-primary)]">从邮箱分组选择</div>
                        <div className="mt-1 text-xs text-[var(--text-muted)]">
                          注册邮箱优先从“邮箱分组”读取，选择批次和类别后按分组里的邮箱顺序取号。
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => loadEmailGroups()}
                          className="table-action-btn"
                          disabled={emailGroupsLoading}
                        >
                          {emailGroupsLoading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
                          刷新分组
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => setMailboxSource('email_group')}
                        className={`rounded-xl border px-4 py-3 text-left transition-colors ${
                          mailboxSource === 'email_group'
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border)] bg-[var(--bg-pane)]/45 hover:border-[var(--accent)]/60'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
                          <FolderOpen className="h-4 w-4 text-[var(--accent)]" />
                          邮箱分组
                        </div>
                        <div className="mt-1 text-xs text-[var(--text-muted)]">从已导入/裂变保存的邮箱组中选择</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setMailboxSource('provider')}
                        className={`rounded-xl border px-4 py-3 text-left transition-colors ${
                          mailboxSource === 'provider'
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border)] bg-[var(--bg-pane)]/45 hover:border-[var(--accent)]/60'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
                          <Mail className="h-4 w-4 text-[var(--accent)]" />
                          Provider 备用
                        </div>
                        <div className="mt-1 text-xs text-[var(--text-muted)]">沿用设置页配置的邮箱 provider</div>
                      </button>
                    </div>

                    {mailboxSource === 'email_group' ? (
                      <div className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] p-3">
                        {emailGroupsLoading ? (
                          <div className="flex items-center gap-2 px-2 py-3 text-sm text-[var(--text-muted)]">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            正在读取邮箱分组...
                          </div>
                        ) : emailGroups.length === 0 ? (
                          <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-sm text-amber-500">
                            暂无可选邮箱分组，请先到“邮箱分组”页面导入邮箱，或切换到 Provider 备用。
                          </div>
                        ) : (
                          <div className="space-y-3">
                            <div>
                              <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]" htmlFor="register-email-group-selector">
                                邮箱分组
                              </label>
                              <select
                                id="register-email-group-selector"
                                value={selectedEmailGroupKey}
                                onChange={(event) => setSelectedEmailGroupKey(event.target.value)}
                                className="control-surface control-surface-compact appearance-none"
                              >
                                {emailGroups.map(group => (
                                  <option key={group.key} value={group.key}>
                                    批次 #{group.batch_id} · {group.category_label} · {group.count} 个 · {formatDateTime(group.created_at, language)}
                                  </option>
                                ))}
                              </select>
                            </div>
                            {selectedEmailGroup && (
                              <div className="grid gap-2 text-xs sm:grid-cols-5">
                                <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2">批次：#{selectedEmailGroup.batch_id}</div>
                                <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2">类别：{selectedEmailGroup.category_label}</div>
                                <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2">数量：{selectedEmailGroup.count}</div>
                                <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2">导入：{formatDateTime(selectedEmailGroup.created_at, language)}</div>
                                <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2">
                                  服务：{getProviderDisplayNames(resolveCategoryMailboxProviderKeys(selectedEmailGroup.category, categoryMailboxMap, mailboxSettings), mailboxSettings)}
                                </div>
                              </div>
                            )}
                            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                              失败重试顺序：邮箱分组 #{selectedEmailGroup?.batch_id || '-'} · {selectedEmailGroup?.category_label || '-'} · {selectedEmailGroup ? getProviderDisplayNames(resolveCategoryMailboxProviderKeys(selectedEmailGroup.category, categoryMailboxMap, mailboxSettings), mailboxSettings) : '-'} · 共 {selectedEmailGroup?.count || 0} 个
                            </div>
                            <MailboxReceiveRuleCallout
                              providerKey={selectedEmailGroup ? resolveCategoryMailboxProviderKey(selectedEmailGroup.category, categoryMailboxMap, mailboxSettings) : ''}
                              title="该邮箱分组首选收件规则"
                            />
                            <div className="text-xs leading-relaxed text-[var(--text-muted)]">
                              注册读码会按“邮箱分组”页面配置的“类别 → 多个邮箱接码服务”顺序执行；当前服务失败后自动尝试下一个。
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <>
                        {mailboxSettings.length > 0 && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedMailboxProviders(mailboxSettings.map(item => item.provider_key).filter(Boolean))}
                            className="table-action-btn"
                          >
                            {t('accounts.selectAllMailboxes')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedMailboxProviders(defaultMailboxProvider?.provider_key ? [defaultMailboxProvider.provider_key] : [])}
                            className="table-action-btn"
                          >
                            {t('accounts.onlyDefaultMailbox')}
                          </button>
                        </div>
                      )}
                        <div className="mt-3 grid gap-3 md:grid-cols-2">
                          {mailboxSettings.length === 0 ? (
                            <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-sm text-amber-600 dark:text-amber-300">
                              {t('register.noMailboxProvider')}
                            </div>
                          ) : mailboxSettings.map(item => {
                            const checked = selectedMailboxProviders.includes(item.provider_key)
                            const label = item.display_name || item.catalog_label || item.provider_key
                            return (
                              <label
                                key={item.provider_key}
                                className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 transition-colors ${
                                  checked
                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                    : 'border-[var(--border)] bg-[var(--bg-pane)]/45 hover:border-[var(--accent)]/60'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleMailboxProvider(item.provider_key)}
                                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[var(--accent)]"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
                                    <Mail className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                                    <span className="truncate">{label}</span>
                                    {item.is_default && (
                                      <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-500">
                                        {t('providers.default')}
                                      </span>
                                    )}
                                    <MailboxReceiveRuleBadge providerKey={item.provider_key} />
                                  </div>
                                  <div className="mt-1 text-xs text-[var(--text-muted)] line-clamp-2">
                                    {item.description || item.provider_key}
                                  </div>
                                  <MailboxReceiveRuleInline providerKey={item.provider_key} />
                                </div>
                              </label>
                            )
                          })}
                        </div>
                        {selectedMailboxProviders.length > 0 && (
                          <div className="mt-2 rounded-lg border border-[var(--border)] bg-[var(--bg-hover)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                            {t('accounts.mailboxSelectedOrder')}: {selectedMailboxProviders.map(key => {
                              const item = mailboxSettings.find(setting => setting.provider_key === key)
                              return item?.display_name || item?.catalog_label || key
                            }).join(' → ')}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {platform === 'chatgpt' && (
                  <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] p-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                          <Phone className="h-4 w-4 text-[var(--accent)]" />
                          手机号接码服务
                        </div>
                        <div className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                          免费邮箱注册通常不需要手机号接码，可清空不启用。若注册过程进入 add-phone，会按下方顺序尝试 SMS provider；当前服务租号、号码提交、收码超时或验证码失败后会切换到下一个。98faka Outlook 属于“邮箱接码服务”，只能收邮箱验证码。
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-[10px] text-[var(--text-muted)]">
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-2 py-1">
                          <ShieldCheck className="h-3 w-3 text-emerald-500" /> 已选 {selectedSmsProviderKeys.length}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-edge)] bg-[var(--accent-soft)] px-2 py-1 text-[var(--text-accent)]">
                          <Route className="h-3 w-3" /> 失败自动切换
                        </span>
                      </div>
                    </div>
                    {smsSettings.length > 0 ? (
                      <ProviderFailoverSelector
                        providers={smsSettings}
                        selectedKeys={selectedSmsProviders}
                        onChange={setSelectedSmsProviders}
                        title="手机号接码失败重试顺序"
                        description="点击服务卡片即可多选；按 #1 → #2 → #3 优先级执行，失败后自动尝试下一个服务。清空表示本次 Free 邮箱注册不启用手机号接码。"
                        emptyText="未启用手机号接码；如果注册过程要求 add-phone，本任务会在该步骤失败。"
                        compact
                      />
                    ) : (
                      <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-500">
                        未配置手机号接码服务。本次仅邮箱注册 Free 账号可以继续；如果 OpenAI 临时要求手机号验证，再到 设置 → 接码服务 添加 HeroSMS / SMS-Activate / SMSBower。
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <div className="text-xs uppercase tracking-[0.16em] text-[var(--text-muted)]">Step 2</div>
                  <div className="mt-1 text-sm font-semibold text-[var(--text-primary)]">{t('accounts.selectExecutor')}</div>
                  <div className="mt-1 text-xs text-[var(--text-muted)]">{t('accounts.selectExecutorDesc')}</div>
                  <div className="mt-3 grid gap-3 md:grid-cols-3">
                    {executorOptions.map(option => {
                      const active = selection.executorType === option.value
                      return (
                        <button
                          key={option.value}
                          type="button"
                          disabled={option.disabled}
                          onClick={() => !option.disabled && setSelection(current => ({ ...current, executorType: option.value }))}
                          className={`rounded-xl border px-4 py-3 text-left transition-colors ${
                            option.disabled
                              ? 'cursor-not-allowed border-[var(--border)] bg-[var(--bg-hover)] opacity-50'
                              : active
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                : 'border-[var(--border)] bg-[var(--bg-pane)]/45 hover:border-[var(--accent)]/60'
                          }`}
                        >
                          <div className="text-sm font-medium text-[var(--text-primary)]">{option.label}</div>
                          <div className="mt-1 text-xs text-[var(--text-muted)]">{option.description}</div>
                          {option.reason ? (
                            <div className="mt-2 text-xs text-amber-400">{option.reason}</div>
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-[var(--text-muted)] block mb-1">{t('accounts.registrationCount')}</label>
                    <input type="number" min={1} max={99} value={regCount}
                      onChange={e => {
                        const nextCount = Math.max(Number(e.target.value || 1), 1)
                        setRegCount(nextCount)
                        setConcurrency(current => clampRegisterThreadCount(current, nextCount))
                      }}
                      className="control-surface control-surface-compact text-center" />
                  </div>
                  <div>
                    <label className="text-xs text-[var(--text-muted)] block mb-1">{t('accounts.threadCount')}</label>
                    <input type="number" min={1} max={Math.min(MAX_REGISTER_THREADS, Math.max(regCount, 1))} value={multiThreadRegister ? clampRegisterThreadCount(concurrency, regCount) : 1}
                      disabled={!multiThreadRegister}
                      onChange={e => setConcurrency(clampRegisterThreadCount(Number(e.target.value), regCount))}
                      className="control-surface control-surface-compact text-center disabled:cursor-not-allowed disabled:opacity-60" />
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] px-4 py-3 hover:border-[var(--accent)]/60">
                  <input
                    type="checkbox"
                    checked={multiThreadRegister}
                    onChange={(e) => {
                      setMultiThreadRegister(e.target.checked)
                      if (e.target.checked) {
                        setConcurrency((current) => clampRegisterThreadCount(current || 2, regCount))
                      }
                    }}
                    className="mt-0.5 h-4 w-4 cursor-pointer accent-[var(--accent)]"
                  />
                  <div className="flex-1 text-xs text-[var(--text-secondary)]">
                    <div className="text-sm font-medium text-[var(--text-primary)]">
                      {t('accounts.multiThreadRegister')}
                    </div>
                    <div className="mt-1">
                      {t('accounts.multiThreadRegisterDesc', {
                        max: MAX_REGISTER_THREADS,
                        current: multiThreadRegister
                          ? clampRegisterThreadCount(concurrency, regCount)
                          : 1,
                      })}
                    </div>
                  </div>
                </label>

                {/* GoPay 专属：手机号接码 + PIN + 代理（platform === 'gopay'） */}
                {platform === 'gopay' && (
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] px-4 py-3 space-y-3">
                    <div className="text-sm font-medium text-[var(--text-primary)]">GoPay 注册参数</div>
                    <div>
                      <label className="text-xs text-[var(--text-muted)] block mb-1">Hero-SMS API key（必填）</label>
                      <input
                        type="text"
                        value={gopayApiKey}
                        onChange={(e) => setGopayApiKey(e.target.value)}
                        placeholder="herosms 接码平台 API key"
                        className="control-surface control-surface-compact w-full"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs text-[var(--text-muted)] block mb-1">PIN（6 位数字）</label>
                        <input
                          type="text"
                          maxLength={6}
                          value={gopayPin}
                          onChange={(e) => setGopayPin(e.target.value.replace(/\D/g, ''))}
                          placeholder="147258"
                          className="control-surface control-surface-compact w-full text-center font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-[var(--text-muted)] block mb-1">接码价格上限（USD）</label>
                        <input
                          type="text"
                          value={gopayMaxPrice}
                          onChange={(e) => setGopayMaxPrice(e.target.value.replace(/[^0-9.]/g, ''))}
                          placeholder="0.011"
                          className="control-surface control-surface-compact w-full text-center font-mono"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-xs text-[var(--text-muted)] block mb-1">注册代理（可选）</label>
                      <input
                        type="text"
                        value={gopayProxy}
                        onChange={(e) => setGopayProxy(e.target.value)}
                        placeholder="http://user:pass@host:port"
                        className="control-surface control-surface-compact w-full"
                      />
                    </div>
                    <div className="text-xs text-[var(--text-muted)]">
                      留空时分别回退到环境变量 OPAI_HEROSMS_API_KEY / OPAI_GOPAY_DEFAULT_PIN / OPAI_GOPAY_REGISTER_PROXY / OPAI_HEROSMS_MAX_PRICE_USD。maxPrice 设 0 不限价。
                    </div>
                  </div>
                )}

                {/* chatgpt 平台特定：注册成功后自动获取支付链接（cashier_url）写回账号 extra */}
                {platform === 'chatgpt' && (
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] px-4 py-3 space-y-3">
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoPaymentLink}
                        onChange={(e) => setAutoPaymentLink(e.target.checked)}
                        className="mt-0.5 h-4 w-4 cursor-pointer accent-[var(--accent)]"
                      />
                      <div className="flex-1 text-xs text-[var(--text-secondary)]">
                        <div className="text-sm font-medium text-[var(--text-primary)]">
                          注册成功后自动获取支付链接
                        </div>
                        <div className="mt-0.5">
                          生成 Plus 支付链接（不自动 checkout）并保存到账号，后续点"打开支付链接"直接复用。
                        </div>
                      </div>
                    </label>
                    <div>
                      <label className="flex items-start gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoWorkspaceJoin}
                          onChange={(e) => setAutoWorkspaceJoin(e.target.checked)}
                          className="mt-0.5 h-4 w-4 cursor-pointer accent-[var(--accent)]"
                        />
                        <div className="flex-1 text-xs text-[var(--text-secondary)]">
                          <div className="text-sm font-medium text-[var(--text-primary)]">
                            注册后加入 Workspace 并导出 CPA/Sub2Api
                          </div>
                          <div className="mt-0.5">
                            默认开启：邮箱注册 Free 账号后不登录 Codex，直接通过协议脚本加入 K-12 Workspace、切换空间并保存 CPA/Sub2Api JSON。
                          </div>
                        </div>
                      </label>
                      {autoWorkspaceJoin && (
                        <div className="mt-3">
                          <label className="text-xs text-[var(--text-muted)] block mb-1">Workspace IDs</label>
                          <textarea
                            value={chatgptWorkspaceIds}
                            onChange={(e) => setChatgptWorkspaceIds(e.target.value)}
                            placeholder={DEFAULT_CHATGPT_WORKSPACE_IDS}
                            className="control-surface control-surface-compact w-full min-h-20 font-mono text-xs"
                          />
                          <div className="mt-1 text-xs text-[var(--text-muted)]">
                            多 ID 可换行填写；关闭上方开关时只完成 Free 邮箱注册，不加入 Workspace，也不会导出 CPA/Sub2Api。
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] px-4 py-3 text-xs text-[var(--text-secondary)]">
                  <div>{t('accounts.identitySummary')}: <span className="text-[var(--text-primary)]">{selectedRegistration?.label || '-'}</span></div>
                  {selection.identityProvider === 'mailbox' && (
                    <div className="mt-1">
                      {t('accounts.mailboxOptions')}: <span className="text-[var(--text-primary)]">
                        {mailboxSource === 'email_group'
                          ? `邮箱分组 #${selectedEmailGroup?.batch_id || '-'} · ${selectedEmailGroup?.category_label || '-'} · ${selectedEmailGroup ? getProviderDisplayNames(resolveCategoryMailboxProviderKeys(selectedEmailGroup.category, categoryMailboxMap, mailboxSettings), mailboxSettings) : '-'}`
                          : `${selectedMailboxProviders.length || 0} 个 Provider`}
                      </span>
                    </div>
                  )}
                  <div className="mt-1">{t('accounts.executorSummary')}: <span className="text-[var(--text-primary)]">{selectedExecutor?.label || '-'}</span></div>
                  <div className="mt-1">{t('accounts.verificationSummary')}: <span className="text-[var(--text-primary)]">{getCaptchaStrategyLabel(selection.executorType, configOptions.captcha_policy, configOptions.captcha_providers, language)}</span></div>
                  {platform === 'chatgpt' && (
                    <div className="mt-1">
                      手机号接码服务: <span className="text-[var(--text-primary)]">{selectedSmsProviderSummary}</span>
                    </div>
                  )}
                  {platform === 'chatgpt' && (
                    <div className="mt-1">
                      Workspace/Codex 后续流程: <span className="text-[var(--text-primary)]">{autoWorkspaceJoin ? '启用' : '关闭'}</span>
                    </div>
                  )}
                  {selection.identityProvider === 'oauth_browser' && !reusableBrowser && (
                    <div className="mt-2 text-amber-400">后台浏览器自动依赖 Chrome Profile 或 Chrome CDP，未配置时只允许可视浏览器自动。</div>
                  )}
                </div>

                {startError && (
                  <div className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400">
                    {startError}
                  </div>
                )}

                <Button
                  onClick={start}
                  disabled={starting || !selection.identityProvider || !selection.executorType || (selection.identityProvider === 'mailbox' && mailboxSource === 'email_group' && !selectedEmailGroup)}
                  className="w-full"
                >
                  {starting ? t('accounts.starting') : t('accounts.startAutoRegister')}
                </Button>
              </>
            )
          ) : (
            <TaskLogPanel taskId={taskId} onDone={handleDone} />
          )}
        </div>
        <div className="px-6 py-3 border-t border-[var(--border)] flex items-center justify-between gap-3">
          <div>
            {taskId && done ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleDeleteHistory()}
                disabled={deletingHistory}
                className="gap-1.5 text-red-500 hover:text-red-600"
              >
                <Trash2 className={`h-3.5 w-3.5 ${deletingHistory ? 'animate-pulse' : ''}`} />
                {deletingHistory ? t('common.deleting') : t('taskHistory.deleteTitle')}
              </Button>
            ) : null}
          </div>
          <Button variant="outline" size="sm" onClick={onClose}>
            {done ? t('common.close') : t('common.cancel')}
          </Button>
        </div>
      </div>
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(dialog, document.body) : dialog
}
