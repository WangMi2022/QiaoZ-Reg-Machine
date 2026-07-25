import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getConfig, getConfigOptions, getPlatforms, type AppConfig, type PlatformDefinition } from '@/lib/app-data'
import type { ConfigOptionsResponse, ProviderField } from '@/lib/config-options'
import { getCaptchaStrategyLabel, getProviderSelectOptions, listProviderFieldKeys } from '@/lib/config-options'
import { useI18n } from '@/lib/use-i18n'
import { buildExecutorOptions, buildRegistrationOptions, hasReusableOAuthBrowser, pickOAuthExecutor } from '@/lib/registration'
import { TaskLogPanel } from '@/components/tasks/TaskLogPanel'
import { KpiCard, MetricGrid, PageToolbar, SectionCard, StateNotice } from '@/components/layout/PageBlocks'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ProviderFailoverSelector } from '@/components/settings/ProviderFailoverSelector'
import { MailboxReceiveRuleCallout, MailboxReceiveRulesOverview } from '@/lib/mailbox-receive-rules'
import { Play, CheckCircle, XCircle, Loader2, Orbit, Mail, Phone, ScanText, ShieldCheck, Workflow } from 'lucide-react'
import { getTaskStatusText, isTerminalTaskStatus, TASK_STATUS_VARIANTS } from '@/lib/tasks'
import { getTask, startRegisterTask } from '@/features/accounts'
import {
  DEFAULT_REGISTER_FORM,
  buildRegisterTaskPayload,
  getDefaultProviderKey,
  getProviderMergedValues,
  getProviderSetting,
  getRegisterTaskErrors,
  getRegisterTaskId,
  type RegisterForm,
  type RegisterTask,
} from '@/features/register'

type RegisterInputProps = {
  label: string
  k: keyof RegisterForm
  type?: string
  placeholder?: string
}

type RegisterSelectProps = {
  label: string
  k: keyof RegisterForm
  options: Array<[string, string]>
}

export default function Register() {
  const { t, language } = useI18n()
  const [form, setForm] = useState<RegisterForm>(DEFAULT_REGISTER_FORM)
  const [platforms, setPlatforms] = useState<PlatformDefinition[]>([])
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
  const [optionsUnavailable, setOptionsUnavailable] = useState(false)
  const [task, setTask] = useState<RegisterTask | null>(null)
  const [polling, setPolling] = useState(false)
  const handledTerminalTaskIdsRef = useRef<Set<string>>(new Set())
  const openedCashierTaskIdsRef = useRef<Set<string>>(new Set())

  const set = <K extends keyof RegisterForm>(k: K, value: RegisterForm[K]) => {
    setForm(current => ({ ...current, [k]: value }))
  }

  const applyTerminalTask = useCallback((latest: RegisterTask, statusHint?: string) => {
    setTask(latest)
    const taskKey = String(latest?.task_id || latest?.id || task?.task_id || '')
    if (!taskKey) return
    handledTerminalTaskIdsRef.current.add(taskKey)
    const resolvedStatus = statusHint || latest?.status || ''
    if (
      resolvedStatus === 'succeeded'
      && latest?.cashier_urls
      && latest.cashier_urls.length > 0
      && !openedCashierTaskIdsRef.current.has(taskKey)
    ) {
      openedCashierTaskIdsRef.current.add(taskKey)
      latest.cashier_urls.forEach((url: string) => window.open(url, '_blank'))
    }
  }, [task?.task_id])

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      getConfig().catch((): AppConfig => ({})),
      getPlatforms().catch(() => []),
      getConfigOptions().catch(() => null),
    ]).then(([cfg, ps, options]) => {
      if (cancelled) return
      setPlatforms(ps || [])
      if (options) {
        setConfigOptions(options)
        setOptionsUnavailable(false)
      } else {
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
        setOptionsUnavailable(true)
      }
      setForm(f => {
        const defaultSmsProvider = getDefaultProviderKey((options?.sms_settings || []).filter(setting => setting.enabled)) || f.sms_provider
        const currentSmsProviders = Array.isArray(f.sms_providers) ? f.sms_providers.filter(Boolean) : []
        const nextForm: RegisterForm = {
          ...f,
          executor_type: cfg.default_executor || f.executor_type,
          captcha_solver: 'auto',
          identity_provider: cfg.default_identity_provider || f.identity_provider,
          oauth_provider: cfg.default_oauth_provider || f.oauth_provider,
          oauth_email_hint: cfg.oauth_email_hint || f.oauth_email_hint,
          chrome_user_data_dir: cfg.chrome_user_data_dir || f.chrome_user_data_dir,
          chrome_cdp_url: cfg.chrome_cdp_url || f.chrome_cdp_url,
          mail_provider: getDefaultProviderKey(options?.mailbox_settings || []) || f.mail_provider,
          sms_provider: currentSmsProviders[0] || defaultSmsProvider,
          sms_providers: currentSmsProviders.length > 0 ? currentSmsProviders : (defaultSmsProvider ? [defaultSmsProvider] : []),
        }
        const providerFieldKeys = listProviderFieldKeys([
          ...(options?.mailbox_providers || []),
          ...(options?.captcha_providers || []),
          ...(options?.sms_providers || []),
        ])
        providerFieldKeys.forEach(fieldKey => {
          nextForm[fieldKey] = cfg[fieldKey] || f[fieldKey] || ''
        })
        return nextForm
      })
    })
    return () => { cancelled = true }
  }, [])

  const currentPlatform = useMemo(
    () => platforms.find(platform => platform.name === form.platform) || null,
    [form.platform, platforms],
  )
  const platformOptions = useMemo<Array<[string, string]>>(
    () => platforms.map(platform => [platform.name, platform.display_name]),
    [platforms],
  )
  const supportedExecutors = useMemo(
    () => currentPlatform?.supported_executors || [],
    [currentPlatform],
  )
  const registrationOptions = useMemo(
    () => buildRegistrationOptions(currentPlatform, language),
    [currentPlatform, language],
  )
  const reusableOAuthBrowser = hasReusableOAuthBrowser({
    chrome_user_data_dir: form.chrome_user_data_dir,
    chrome_cdp_url: form.chrome_cdp_url,
  })
  const executorOptions = useMemo(() => buildExecutorOptions(
    form.identity_provider,
    supportedExecutors,
    reusableOAuthBrowser,
    currentPlatform?.supported_executor_options || [],
    language,
  ), [currentPlatform?.supported_executor_options, form.identity_provider, language, reusableOAuthBrowser, supportedExecutors])
  const mailboxProviderOptions = getProviderSelectOptions(configOptions.mailbox_providers || [])
  const currentMailboxProvider = (configOptions.mailbox_providers || []).find(provider => provider.value === form.mail_provider) || null
  const currentMailboxSetting = getProviderSetting(configOptions.mailbox_settings || [], form.mail_provider)
  const smsSettings = (configOptions.sms_settings || []).filter(setting => setting.enabled)
  const smsSelectedKeys = Array.isArray(form.sms_providers)
    ? form.sms_providers.filter(Boolean)
    : (form.sms_provider ? [form.sms_provider] : [])
  const primarySmsProviderKey = smsSelectedKeys[0] || form.sms_provider
  const currentSmsProvider = (configOptions.sms_providers || []).find(provider => provider.value === primarySmsProviderKey) || null
  const currentSmsSetting = getProviderSetting(configOptions.sms_settings || [], primarySmsProviderKey)
  const allProviderFieldKeys = listProviderFieldKeys([
    ...(configOptions.mailbox_providers || []),
    ...(configOptions.captcha_providers || []),
    ...(configOptions.sms_providers || []),
  ])

  useEffect(() => {
    const defaultProviderKey = getDefaultProviderKey(configOptions.mailbox_settings || [])
    if (form.identity_provider === 'mailbox' && !form.mail_provider && defaultProviderKey) {
      set('mail_provider', defaultProviderKey)
    }
  }, [form.identity_provider, form.mail_provider, configOptions.mailbox_settings])

  useEffect(() => {
    if (!currentMailboxProvider) return
    const values = getProviderMergedValues(currentMailboxSetting)
    const fields = currentMailboxProvider.fields || []
    if (fields.length === 0) return
    setForm(current => {
      const next = { ...current }
      let changed = false
      fields.forEach(field => {
        const nextValue = values[field.key] ?? current[field.key] ?? ''
        if ((next[field.key] ?? '') !== nextValue) {
          next[field.key] = nextValue
          changed = true
        }
      })
      return changed ? next : current
    })
  }, [form.mail_provider, currentMailboxProvider, currentMailboxSetting])

  useEffect(() => {
    const enabledSmsSettings = (configOptions.sms_settings || []).filter(setting => setting.enabled)
    const defaultProviderKey = getDefaultProviderKey(enabledSmsSettings)
    const validKeys = new Set(enabledSmsSettings.map(setting => setting.provider_key))
    const rawKeys = Array.isArray(form.sms_providers)
      ? form.sms_providers
      : (form.sms_provider ? [form.sms_provider] : [])
    const currentKeys = rawKeys.filter(key => validKeys.has(key))
    const needsSync = currentKeys.length !== rawKeys.length || (form.sms_provider || '') !== (currentKeys[0] || '')
    if (needsSync) {
      setForm(current => ({ ...current, sms_provider: currentKeys[0] || '', sms_providers: currentKeys }))
      return
    }
    if (!Array.isArray(form.sms_providers) && !form.sms_provider && defaultProviderKey) {
      setForm(current => ({ ...current, sms_provider: defaultProviderKey, sms_providers: [defaultProviderKey] }))
    }
  }, [form.sms_provider, form.sms_providers, configOptions.sms_settings])

  useEffect(() => {
    if (!currentSmsProvider) return
    const values = getProviderMergedValues(currentSmsSetting)
    const fields = currentSmsProvider.fields || []
    if (fields.length === 0) return
    setForm(current => {
      const next = { ...current }
      let changed = false
      fields.forEach(field => {
        const nextValue = values[field.key] ?? current[field.key] ?? ''
        if ((next[field.key] ?? '') !== nextValue) {
          next[field.key] = nextValue
          changed = true
        }
      })
      return changed ? next : current
    })
  }, [primarySmsProviderKey, currentSmsProvider, currentSmsSetting])

  useEffect(() => {
    if (!platforms.some(platform => platform.name === form.platform)) {
      const fallback = platforms[0]?.name || ''
      if (fallback !== form.platform) {
        set('platform', fallback)
      }
    }
  }, [form.platform, platforms])

  useEffect(() => {
    if (registrationOptions.length === 0) return
    const currentRegistration = registrationOptions.find(option =>
      option.identityProvider === form.identity_provider &&
      option.oauthProvider === form.oauth_provider,
    )
    if (!currentRegistration) {
      const preferred = registrationOptions.find(option =>
        option.identityProvider === form.identity_provider,
      ) || registrationOptions[0]
      set('identity_provider', preferred.identityProvider)
      set('oauth_provider', preferred.oauthProvider)
    }
  }, [registrationOptions, form.identity_provider, form.oauth_provider, form.platform])

  useEffect(() => {
    const validExecutors = executorOptions.filter(option => !option.disabled)
    if (validExecutors.length === 0) return
    if (!validExecutors.some(option => option.value === form.executor_type)) {
      const nextExecutor = form.identity_provider === 'oauth_browser'
        ? pickOAuthExecutor(supportedExecutors, form.executor_type, reusableOAuthBrowser)
        : ((supportedExecutors.includes(form.executor_type) && form.executor_type) ? form.executor_type : supportedExecutors[0] || '')
      set('executor_type', validExecutors.find(option => option.value === nextExecutor)?.value || validExecutors[0].value)
    }
  }, [executorOptions, supportedExecutors, form.executor_type, form.identity_provider, reusableOAuthBrowser])

  const submit = async () => {
    const res = await startRegisterTask(buildRegisterTaskPayload(form, allProviderFieldKeys))
    setTask(res)
    setPolling(true)
  }

  const handleTaskDone = useCallback(async (status: string) => {
    const taskId = getRegisterTaskId(task)
    if (!taskId) return
    if (handledTerminalTaskIdsRef.current.has(taskId)) {
      setPolling(false)
      return
    }
    try {
      const latest = await getTask(taskId)
      applyTerminalTask(latest, status)
    } finally {
      setPolling(false)
    }
  }, [applyTerminalTask, task])

  useEffect(() => {
    const taskId = getRegisterTaskId(task)
    if (!taskId || isTerminalTaskStatus(task?.status || '')) {
      if (task?.status) {
        setPolling(false)
      }
      return
    }
    const interval = window.setInterval(async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const latest = await getTask(taskId)
        setTask(latest)
        if (isTerminalTaskStatus(String(latest.status || ''))) {
          window.clearInterval(interval)
          setPolling(false)
          applyTerminalTask(latest)
        }
      } catch {
        // passive
      }
    }, 5000)
    return () => window.clearInterval(interval)
  }, [applyTerminalTask, task])

  const Input = ({ label, k, type = 'text', placeholder = '' }: RegisterInputProps) => {
    const rawValue = form[k]
    const value = typeof rawValue === 'string' || typeof rawValue === 'number' ? rawValue : ''
    return (
      <div>
        <label className="block text-xs text-[var(--text-muted)] mb-1">{label}</label>
        <input
          type={type}
          value={value}
          onChange={e => set(k, type === 'number' ? Number(e.target.value) : e.target.value)}
          placeholder={placeholder}
          className="control-surface"
        />
      </div>
    )
  }

  const Select = ({ label, k, options }: RegisterSelectProps) => (
    <div>
      <label className="block text-xs text-[var(--text-muted)] mb-1">{label}</label>
      <select
        value={String(form[k] ?? '')}
        onChange={e => set(k, e.target.value)}
        className="control-surface appearance-none"
      >
        {options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </div>
  )

  const renderProviderField = (field: ProviderField) => (
    <Input
      key={field.key}
      label={field.label}
      k={field.key}
      type={field.secret ? 'password' : 'text'}
      placeholder={field.placeholder || ''}
    />
  )

  const summaryRegistration = registrationOptions.find(option => option.identityProvider === form.identity_provider && option.oauthProvider === form.oauth_provider)?.label || '-'
  const summaryExecutor = executorOptions.find(option => option.value === form.executor_type)?.label || '-'
  const summaryVerification = getCaptchaStrategyLabel(form.executor_type, configOptions.captcha_policy, configOptions.captcha_providers, language)
  const summarySmsChain = smsSelectedKeys.map(key => {
      const setting = smsSettings.find(item => item.provider_key === key)
      return setting?.display_name || setting?.catalog_label || key
    })
  const summarySms = summarySmsChain.length > 0
    ? summarySmsChain.join(' → ')
    : '未启用'
  const activeTaskStats = task ? [
    { label: t('common.status'), value: getTaskStatusText(task.status || '', language), icon: Orbit },
    { label: t('common.progress'), value: task.progress || '0/0', icon: Workflow },
    { label: t('common.success'), value: String(task.success ?? 0), icon: CheckCircle },
    { label: t('common.failure'), value: String(task.error_count ?? task.errors?.length ?? 0), icon: XCircle },
  ] : []

  return (
    <div className="space-y-4">
      <PageToolbar
        title="注册任务编排"
        description="围绕平台、身份来源、执行器和验证资源创建注册任务；右侧实时展示当前策略与执行日志。"
        badges={<Badge variant="secondary">账号注册</Badge>}
        actions={
          <Button onClick={submit} disabled={polling}>
            {polling ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{t('register.running')}</> : <><Play className="mr-2 h-4 w-4" />{t('register.start')}</>}
          </Button>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <SectionCard
            title={t('register.basicConfig')}
            description="设置本次注册任务的目标平台、批量数量与可选代理。"
            contentClassName="space-y-4"
          >
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_11rem]">
                <Select label={t('common.platform')} k="platform" options={platformOptions} />
                <Input label={t('register.batchCount')} k="count" type="number" />
              </div>
              <Input label={t('register.proxyOptional')} k="proxy" placeholder="http://user:pass@host:port" />
          </SectionCard>

          <SectionCard
            title={t('register.stepIdentity')}
            description="选择邮箱注册、OAuth 浏览器复用等身份来源，后续执行器会按平台能力自动收敛。"
            contentClassName="space-y-3"
          >
              <div className="grid gap-3 lg:grid-cols-2">
                {registrationOptions.map((option) => {
                  const active = form.identity_provider === option.identityProvider && form.oauth_provider === option.oauthProvider
                  return (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() => {
                        set('identity_provider', option.identityProvider)
                        set('oauth_provider', option.oauthProvider)
                      }}
                      className={`rounded-lg border px-4 py-4 text-left transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border)] bg-[var(--bg-pane)]/45 hover:border-[var(--accent)]/60'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
                        {option.identityProvider === 'mailbox' ? <Mail className="h-4 w-4 text-[var(--accent)]" /> : <ShieldCheck className="h-4 w-4 text-[var(--accent)]" />}
                        {option.label}
                      </div>
                      <div className="mt-2 text-xs leading-5 text-[var(--text-muted)]">{option.description}</div>
                    </button>
                  )
                })}
              </div>
          </SectionCard>

          <SectionCard
            title={t('register.stepExecutor')}
            description="执行器负责具体自动化路径；不可用的模式会在卡片内提示原因。"
            contentClassName="space-y-3"
          >
              <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
                {executorOptions.map((option) => {
                  const active = form.executor_type === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      disabled={option.disabled}
                      onClick={() => !option.disabled && set('executor_type', option.value)}
                      className={`rounded-lg border px-4 py-4 text-left transition-colors ${
                        option.disabled
                          ? 'cursor-not-allowed border-[var(--border)] bg-[var(--bg-hover)] opacity-50'
                          : active
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border)] bg-[var(--bg-pane)]/45 hover:border-[var(--accent)]/60'
                      }`}
                    >
                      <div className="text-sm font-medium text-[var(--text-primary)]">{option.label}</div>
                      <div className="mt-2 text-xs leading-5 text-[var(--text-muted)]">{option.description}</div>
                      {option.reason ? (
                        <div className="mt-2 text-xs text-amber-400">{option.reason}</div>
                      ) : null}
                    </button>
                  )
                })}
              </div>
              {form.identity_provider === 'oauth_browser' && (
                <>
                  <div className="grid gap-4 md:grid-cols-2">
                    <Input label={t('register.oauthHintOptional')} k="oauth_email_hint" placeholder="your-account@example.com" />
                    <Input label={t('settings.chromeCdp')} k="chrome_cdp_url" placeholder="http://localhost:9222" />
                  </div>
                  <Input label={t('settings.chromeProfile')} k="chrome_user_data_dir" placeholder="~/Library/Application Support/Google/Chrome" />
                  <p className="text-xs text-[var(--text-muted)]">
                    {t('register.browserReuseHint')}
                  </p>
                </>
              )}
          </SectionCard>

          {form.identity_provider === 'mailbox' && (
            <SectionCard
              title={t('register.mailboxConfig')}
              description="读取设置中的邮箱 provider 默认值，也可以在本任务内覆盖。"
              contentClassName="space-y-4"
            >
                {optionsUnavailable && (
                  <StateNotice tone="danger">{t('register.providerMetadataError')}</StateNotice>
                )}
                {mailboxProviderOptions.length > 0 ? (
                  <Select label={t('register.mailboxService')} k="mail_provider" options={mailboxProviderOptions} />
                ) : (
                  <StateNotice tone="warning">{t('register.noMailboxProvider')}</StateNotice>
                )}
                {currentMailboxProvider?.description ? (
                  <p className="text-xs leading-5 text-[var(--text-muted)]">{currentMailboxProvider.description}</p>
                ) : null}
                <MailboxReceiveRuleCallout providerKey={form.mail_provider} title="本任务实际收件规则" />
                <div>
                  <div className="mb-2 text-xs font-medium text-[var(--text-secondary)]">自动收件规则总览</div>
                  <MailboxReceiveRulesOverview />
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  {(currentMailboxProvider?.fields || []).map(renderProviderField)}
                </div>
            </SectionCard>
          )}

          <SectionCard
            title={t('register.smsConfig')}
            description="选择一个或多个手机号接码 provider；注册进入 add-phone 时会按 #1 → #2 → #3 顺序失败重试。"
            contentClassName="space-y-4"
          >
              {optionsUnavailable && (
                <StateNotice tone="danger">{t('register.providerMetadataError')}</StateNotice>
              )}
              {smsSettings.length > 0 ? (
                <>
                <StateNotice tone={smsSelectedKeys.length > 1 ? 'success' : 'info'}>
                  {smsSelectedKeys.length > 1
                    ? `已启用多服务失败重试：${summarySms}。当前服务租号、收码或号码提交失败后，会继续尝试下一个服务。`
                    : '可多选接码服务组成失败重试链；只选 1 个服务时不会触发跨服务切换。'}
                </StateNotice>
                <ProviderFailoverSelector
                  providers={smsSettings}
                  selectedKeys={smsSelectedKeys}
                  onChange={(keys) => {
                    setForm(current => ({ ...current, sms_provider: keys[0] || '', sms_providers: keys }))
                  }}
                  title={t('register.smsService')}
                  description="点击卡片即可多选；按 #1 → #2 → #3 顺序租号/取码，失败后自动切换下一个服务。"
                  emptyText="未启用手机号接码；如果注册过程要求 add-phone，本任务会在该步骤失败。"
                />
                {currentSmsProvider?.description ? (
                  <p className="text-xs leading-5 text-[var(--text-muted)]">首选服务：{currentSmsProvider.description}</p>
                ) : null}
                <div className="grid gap-4 md:grid-cols-2">
                  {(currentSmsProvider?.fields || []).map(renderProviderField)}
                </div>
                </>
              ) : (
                <StateNotice tone="warning">
                  当前没有已启用的手机号接码服务。需要跨服务失败重试时，先到“配置中心 → 接码服务”启用 HeroSMS / SMS-Activate / SMSBower 等 provider。
                </StateNotice>
              )}
          </SectionCard>
        </div>

        <div className="space-y-4 xl:sticky xl:top-[5.75rem] xl:self-start">
          <SectionCard
            title={t('register.summary')}
            description="当前任务策略预览"
            contentClassName="space-y-4"
          >
              <MetricGrid className="sm:grid-cols-2 xl:grid-cols-1">
                <KpiCard label="平台" value={currentPlatform?.display_name || form.platform || '-'} icon={Mail} />
                <KpiCard label="身份来源" value={summaryRegistration} icon={ShieldCheck} />
                <KpiCard label="执行器" value={summaryExecutor} icon={Workflow} />
                <KpiCard label="验证策略" value={summaryVerification} icon={ScanText} />
                <KpiCard label="手机号接码" value={summarySms} icon={Phone} />
              </MetricGrid>
              <Button onClick={submit} disabled={polling} className="w-full">
                {polling ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{t('register.running')}</> : <><Play className="mr-2 h-4 w-4" />{t('register.start')}</>}
              </Button>
          </SectionCard>

          {task ? (
            <>
              <SectionCard
                title={t('register.executionStatus')}
                actions={
                  <Badge variant={TASK_STATUS_VARIANTS[task.status || ''] || 'secondary'}>
                    {getTaskStatusText(task.status || '', language)}
                  </Badge>
                }
                contentClassName="space-y-4"
              >
                  <MetricGrid className="sm:grid-cols-2 xl:grid-cols-2">
                    {activeTaskStats.map(({ label, value, icon: Icon }) => (
                      <KpiCard key={label} label={label} value={value} icon={Icon} />
                    ))}
                  </MetricGrid>
                  <div className="rounded-lg border border-[var(--border-soft)] bg-[var(--chip-bg)] p-3 text-xs text-[var(--text-secondary)]">
                    <div>{t('taskHistory.taskId')}</div>
                    <div className="mt-1 break-all font-mono text-[var(--text-primary)]">{getRegisterTaskId(task)}</div>
                  </div>
                  {getRegisterTaskErrors(task).length > 0 && (
                    <div className="space-y-1">
                      {getRegisterTaskErrors(task).map((e: string, i: number) => (
                        <div key={i} className="flex items-center gap-2 text-red-400">
                          <XCircle className="h-4 w-4" />
                          <span className="text-xs">{e}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {task.error && (
                    <div className="flex items-center gap-2 text-red-400">
                      <XCircle className="h-4 w-4" />
                      <span className="text-xs">{task.error}</span>
                    </div>
                  )}
                  {task.status === 'interrupted' && !task.error && (
                    <div className="flex items-center gap-2 text-amber-400">
                      <XCircle className="h-4 w-4" />
                      <span className="text-xs">{t('register.taskInterrupted')}</span>
                    </div>
                  )}
                  {task.status === 'cancelled' && !task.error && (
                    <div className="flex items-center gap-2 text-amber-400">
                      <XCircle className="h-4 w-4" />
                      <span className="text-xs">{t('register.taskCancelled')}</span>
                    </div>
                  )}
              </SectionCard>
              <SectionCard title={t('register.liveLogs')}>
                  <TaskLogPanel taskId={getRegisterTaskId(task)} onDone={handleTaskDone} />
              </SectionCard>
            </>
          ) : (
            <StateNotice tone="info">{t('register.waitingDesc')}</StateNotice>
          )}
        </div>
      </div>
    </div>
  )
}
