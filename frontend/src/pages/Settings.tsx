import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { getConfig, getConfigOptions, getPlatforms } from '@/lib/app-data'
import type { PlatformDefinition } from '@/lib/app-data'
import type { ChoiceOption, ConfigOptionsResponse, ProviderDriver, ProviderField as ProviderFieldDef, ProviderOption, ProviderSetting } from '@/lib/config-options'
import { getCaptchaStrategyLabel } from '@/lib/config-options'
import { useI18n } from '@/lib/use-i18n'
import type { TranslationKey } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { KpiCard, MetricGrid, PageToolbar, SectionCard, StateNotice } from '@/components/layout/PageBlocks'
import { MailboxReceiveRulesOverview } from '@/lib/mailbox-receive-rules'
import { Save, Eye, EyeOff, Mail, Shield, Cpu, Sliders, Plus, X, Orbit, Package2, MessageSquare, Upload, FileText, RefreshCw } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  createProviderDefinitionWithSetting,
  createProviderSettingConfig as persistNewProviderSetting,
  importHotmailOutlookMailboxes,
  queryHeroSmsBalance,
  queryHeroSmsPrices,
  resetPlatformCapabilities,
  saveConfigData,
  savePlatformCapabilities,
  saveProviderSettingConfig as persistProviderSetting,
} from '@/features/settings'
import type { HotmailOutlookImportResponse, PlatformCapabilitiesPayload } from '@/features/settings'
import ProviderCards from '@/components/settings/ProviderCards'
import type { LucideIcon } from 'lucide-react'

const PROVIDER_TYPES = ['mailbox', 'captcha', 'sms'] as const

type ProviderType = typeof PROVIDER_TYPES[number]

type PlatformCapabilityKey =
  | 'supported_executors'
  | 'supported_identity_modes'
  | 'supported_oauth_providers'

type PlatformCapabilityDraft = Required<Pick<PlatformCapabilitiesPayload, PlatformCapabilityKey>>

type SettingsField = {
  key: string
  label: string
  placeholder?: string
  secret?: boolean
  options?: ChoiceOption[]
}

type SettingsSection = {
  section: string
  desc: string
  items: SettingsField[]
}

type SettingsTab = {
  id: string
  label: string
  icon: LucideIcon
  sections?: SettingsSection[]
}

type ProviderDefinitionForm = {
  provider_key: string
  label: string
  description: string
  driver_type: string
  auth_mode: string
  config: Record<string, string>
  auth: Record<string, string>
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

function toPlatformCapabilityDraft(platform: PlatformDefinition): PlatformCapabilityDraft {
  return {
    supported_executors: [...platform.supported_executors],
    supported_identity_modes: [...platform.supported_identity_modes],
    supported_oauth_providers: [...platform.supported_oauth_providers],
  }
}

const TAB_LABEL_KEYS: Record<string, TranslationKey> = {
  register: 'settings.title.register',
  mailbox: 'settings.title.mailbox',
  captcha: 'settings.title.captcha',
  sms: 'settings.title.sms',
  platform_caps: 'settings.title.advanced',
  chatgpt: 'settings.title.chatgpt',
}

const PROVIDER_USAGE_KEYS: Record<ProviderType, TranslationKey> = {
  mailbox: 'settings.provider.mailboxUsage',
  captcha: 'settings.provider.captchaUsage',
  sms: 'settings.provider.smsUsage',
}

const PROVIDER_META: Record<ProviderType, {
  tabLabel: string
  icon: LucideIcon
  detailTitle: string
  addTitle: string
  createTitle: string
  addDialogHint: string
  usageHint: string
  usageHintClassName: string
  listTitle: string
  listDescription: (count: number) => string
  noAvailableText: string
  availableText: (count: number) => string
  emptyText: string
  metricLabel: string
}> = {
  mailbox: {
    tabLabel: '邮箱接码服务',
    icon: Mail,
    detailTitle: '邮箱接码 Provider 详情',
    addTitle: '新增邮箱接码 Provider',
    createTitle: '新建动态邮箱接码 Provider',
    addDialogHint: '从邮箱 provider catalog 中选择',
    usageHint: '只有在注册身份选择“系统邮箱”时，才会使用这里的邮箱接码服务配置。列表行内可以直接查看详情、编辑、设默认和删除。',
    usageHintClassName: 'rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-[var(--text-secondary)]',
    listTitle: '邮箱接码 Provider 列表',
    listDescription: (count: number) => `${count} 个配置，支持查看详情、编辑、设默认、删除。`,
    noAvailableText: '当前没有可新增的邮箱 provider',
    availableText: (count: number) => `还有 ${count} 个邮箱 provider 可新增`,
    emptyText: '当前没有邮箱 provider 配置，请先新增一个 provider。',
    metricLabel: '邮箱接码服务',
  },
  captcha: {
    tabLabel: '验证服务',
    icon: Shield,
    detailTitle: '验证 Provider 详情',
    addTitle: '新增验证 Provider',
    createTitle: '新建动态验证 Provider',
    addDialogHint: '从验证 provider catalog 中选择',
    usageHint: '协议模式会按已启用顺序自动选择远程打码服务；浏览器模式使用当前默认的验证码 provider。列表行内可以直接查看详情、编辑、设默认、删除。',
    usageHintClassName: 'rounded-lg border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-sm text-[var(--text-secondary)]',
    listTitle: '验证 Provider 列表',
    listDescription: (count: number) => `${count} 个配置，协议模式会依次读取这里的可用项。`,
    noAvailableText: '当前没有可新增的验证 provider',
    availableText: (count: number) => `还有 ${count} 个验证 provider 可新增`,
    emptyText: '当前没有验证 provider 配置，请先新增一个 provider。',
    metricLabel: '验证码服务',
  },
  sms: {
    tabLabel: '接码服务',
    icon: MessageSquare,
    detailTitle: '接码 Provider 详情',
    addTitle: '新增接码 Provider',
    createTitle: '新建动态接码 Provider',
    addDialogHint: '从接码 provider catalog 中选择',
    usageHint: '当平台需要手机号验证时，会按这里启用的接码 provider 创建临时号码并回填短信验证码。列表行内可以直接查看详情、编辑、设默认和删除。',
    usageHintClassName: 'rounded-lg border border-sky-500/20 bg-sky-500/10 px-4 py-3 text-sm text-[var(--text-secondary)]',
    listTitle: '接码 Provider 列表',
    listDescription: (count: number) => `${count} 个配置，补手机和短信校验会优先使用这里的默认项。`,
    noAvailableText: '当前没有可新增的接码 provider',
    availableText: (count: number) => `还有 ${count} 个接码 provider 可新增`,
    emptyText: '当前没有接码 provider 配置，请先新增一个 provider。',
    metricLabel: '接码服务',
  },
}

function PlatformCapsTab() {
  const [platforms, setPlatforms] = useState<PlatformDefinition[]>([])
  const [drafts, setDrafts] = useState<Record<string, PlatformCapabilityDraft>>({})
  const [saving, setSaving] = useState<Record<string, boolean>>({})
  const [saved, setSaved] = useState<Record<string, boolean>>({})

  useEffect(() => {
    let cancelled = false
    void getPlatforms().then(list => {
      if (cancelled) return
      setPlatforms(list)
      const init: Record<string, PlatformCapabilityDraft> = {}
      list.forEach(p => {
        init[p.name] = toPlatformCapabilityDraft(p)
      })
      setDrafts(init)
    })
    return () => { cancelled = true }
  }, [])

  const toggle = (name: string, field: PlatformCapabilityKey, value: string) => {
    setDrafts(d => {
      const arr: string[] = [...(d[name]?.[field] || [])]
      const idx = arr.indexOf(value)
      if (idx >= 0) arr.splice(idx, 1); else arr.push(value)
      return { ...d, [name]: { ...d[name], [field]: arr } }
    })
  }

  const save = async (name: string) => {
    setSaving(s => ({ ...s, [name]: true }))
    try {
      const draft = drafts[name]
      if (!draft) return
      await savePlatformCapabilities(name, draft)
      setSaved(s => ({ ...s, [name]: true }))
      setTimeout(() => setSaved(s => ({ ...s, [name]: false })), 2000)
    } finally { setSaving(s => ({ ...s, [name]: false })) }
  }

  const reset = async (name: string) => {
    await resetPlatformCapabilities(name)
    const list = await getPlatforms({ force: true })
    const p = list.find(x => x.name === name)
    if (p) setDrafts(d => ({
      ...d,
      [name]: toPlatformCapabilityDraft(p),
    }))
  }

  return (
    <div className="space-y-4">
      {platforms.map(p => {
        const draft = drafts[p.name]
        const executors = draft?.supported_executors || []
        const modes = draft?.supported_identity_modes || []
        const oauths = draft?.supported_oauth_providers || []
        const executorOptions: ChoiceOption[] = p.supported_executor_options || []
        const identityOptions: ChoiceOption[] = p.supported_identity_mode_options || []
        const oauthOptions: ChoiceOption[] = p.supported_oauth_provider_options || []
        return (
          <div key={p.name} className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">{p.display_name}</h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">{p.name}{p.version ? ` v${p.version}` : ''}</p>
              </div>
              <button onClick={() => reset(p.name)}
                className="table-action-btn">
                恢复默认
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <p className="text-xs text-[var(--text-muted)] mb-2">执行方式</p>
                <div className="flex flex-wrap gap-4">
                  {executorOptions.map(option => (
                    <label key={option.value} className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                      <input type="checkbox" checked={executors.includes(option.value)}
                        onChange={() => toggle(p.name, 'supported_executors', option.value)}
                        className="checkbox-accent" />
                      {option.label}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs text-[var(--text-muted)] mb-2">注册身份</p>
                <div className="flex gap-4">
                  {identityOptions.map(option => (
                    <label key={option.value} className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                      <input type="checkbox" checked={modes.includes(option.value)}
                        onChange={() => toggle(p.name, 'supported_identity_modes', option.value)}
                        className="checkbox-accent" />
                      {option.label}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs text-[var(--text-muted)] mb-2">第三方入口</p>
                <div className="flex flex-wrap gap-4">
                  {oauthOptions.map(option => (
                    <label key={option.value} className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                      <input type="checkbox" checked={oauths.includes(option.value)}
                        onChange={() => toggle(p.name, 'supported_oauth_providers', option.value)}
                        className="checkbox-accent" />
                      {option.label}
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-4">
              <Button size="sm" onClick={() => save(p.name)} disabled={saving[p.name]}>
                <Save className="h-3.5 w-3.5 mr-1" />
                {saved[p.name] ? '已保存 ✓' : saving[p.name] ? '保存中...' : '保存'}
              </Button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

const TABS: SettingsTab[] = [
  {
    id: 'register', label: '注册策略', icon: Cpu,
    sections: [{
      section: '默认注册策略',
      desc: '这里配置的是默认行为，账号列表和注册页会直接复用这些设置。',
      items: [
        { key: 'default_identity_provider', label: '默认注册身份' },
        { key: 'default_oauth_provider', label: '默认第三方入口', placeholder: '' },
        { key: 'default_executor', label: '默认执行方式' },
      ],
    }, {
      section: '浏览器复用',
      desc: '第三方账号走后台浏览器自动时，通常需要复用本机已登录浏览器。',
      items: [
        { key: 'oauth_email_hint', label: '预期登录邮箱', placeholder: 'your-account@example.com' },
        { key: 'chrome_user_data_dir', label: 'Chrome Profile 路径', placeholder: '~/Library/Application Support/Google/Chrome' },
        { key: 'chrome_cdp_url', label: 'Chrome CDP 地址', placeholder: 'http://localhost:9222' },
      ],
    }],
  },
  {
    id: 'mailbox', label: PROVIDER_META.mailbox.tabLabel, icon: PROVIDER_META.mailbox.icon,
    sections: [],
  },
  {
    id: 'captcha', label: PROVIDER_META.captcha.tabLabel, icon: PROVIDER_META.captcha.icon,
    sections: [],
  },
  {
    id: 'sms', label: PROVIDER_META.sms.tabLabel, icon: PROVIDER_META.sms.icon,
    sections: [],
  },
  {
    id: 'platform_caps', label: '高级：平台能力', icon: Sliders,
    sections: [],
  },
  {
    id: 'chatgpt', label: 'ChatGPT', icon: Shield,
    sections: [{
      section: 'CPA 面板',
      desc: '注册完成后自动上传到 CPA 管理平台',
      items: [
        { key: 'cpa_api_url', label: 'API URL', placeholder: 'https://your-cpa.example.com' },
        { key: 'cpa_api_key', label: 'API Key', secret: true },
      ],
    }, {
      section: 'Team Manager',
      desc: '上传到自建 Team Manager 系统',
      items: [
        { key: 'team_manager_url', label: 'API URL', placeholder: 'https://your-tm.example.com' },
        { key: 'team_manager_key', label: 'API Key', secret: true },
      ],
    }, {
      section: 'Any2Api',
      desc: '同步账号到 Any2Api 服务，用于导出和对接',
      items: [
        { key: 'any2api_url', label: 'API URL', placeholder: 'https://your-any2api.example.com' },
        { key: 'any2api_password', label: 'Password', secret: true },
      ],
    }],
  },
]

function Field({
  field,
  form,
  setForm,
  showSecret,
  setShowSecret,
  selectOptions,
}: {
  field: SettingsField
  form: Record<string, string>
  setForm: Dispatch<SetStateAction<Record<string, string>>>
  showSecret: Record<string, boolean>
  setShowSecret: Dispatch<SetStateAction<Record<string, boolean>>>
  selectOptions: ChoiceOption[]
}) {
  const { key, label, placeholder, secret } = field
  const options = (field.options && field.options.length > 0)
    ? field.options
    : ((selectOptions && selectOptions.length > 0) ? selectOptions : null)
  return (
    <div className="grid grid-cols-3 gap-4 items-center py-3 border-b border-white/5 last:border-0">
      <label className="text-sm text-[var(--text-secondary)] font-medium">{label}</label>
      <div className="col-span-2 relative">
        {options ? (
          <select
            value={form[key] || options[0].value}
            onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
            className="control-surface appearance-none"
          >
            {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        ) : (
          <>
            <input
              type={secret && !showSecret[key] ? 'password' : 'text'}
              value={form[key] || ''}
              onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
              placeholder={placeholder}
              className="control-surface pr-10"
            />
            {secret && (
              <button
                onClick={() => setShowSecret(s => ({ ...s, [key]: !s[key] }))}
                className="absolute right-3 top-2.5 text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
              >
                {showSecret[key] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function ProviderField({
  field,
  value,
  onChange,
  showSecret,
  setShowSecret,
  secretKey,
  disabled = false,
}: {
  field: ProviderFieldDef
  value?: string
  onChange: (value: string) => void
  showSecret: Record<string, boolean>
  setShowSecret: Dispatch<SetStateAction<Record<string, boolean>>>
  secretKey: string
  disabled?: boolean
}) {
  const { label, placeholder, secret, type, options } = field
  return (
    <div className="grid grid-cols-3 gap-4 items-center py-3 border-b border-white/5 last:border-0">
      <label className="text-sm text-[var(--text-secondary)] font-medium">{label}</label>
      <div className="col-span-2 relative">
        {type === 'select' && options?.length ? (
          <select
            value={value || options[0]?.value || ''}
            onChange={e => onChange(e.target.value)}
            disabled={disabled}
            className="control-surface appearance-none disabled:opacity-70"
          >
            {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        ) : type === 'textarea' ? (
          <textarea
            value={value || ''}
            onChange={e => onChange(e.target.value)}
            disabled={disabled}
            placeholder={placeholder}
            rows={3}
            className="control-surface pr-10 disabled:opacity-70 resize-y"
          />
        ) : (
          <>
            <input
              type={secret && !showSecret[secretKey] ? 'password' : 'text'}
              value={value || ''}
              onChange={e => onChange(e.target.value)}
              disabled={disabled}
              placeholder={placeholder}
              autoComplete="new-password"
              data-1p-ignore
              data-lpignore="true"
              className="control-surface pr-10 disabled:opacity-70"
            />
            {secret && (
              <button
                onClick={() => setShowSecret(s => ({ ...s, [secretKey]: !s[secretKey] }))}
                disabled={disabled}
                className="absolute right-3 top-2.5 text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
              >
                {showSecret[secretKey] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function HeroSmsTools({ item }: { item: ProviderSetting }) {
  const [loading, setLoading] = useState('')
  const [message, setMessage] = useState('')

  const payload = () => ({
    api_key: item.auth?.herosms_api_key || '',
    service: item.config?.sms_service || 'dr',
    country: item.config?.sms_country || '187',
  })

  const queryBalance = async () => {
    setLoading('balance')
    setMessage('')
    try {
      const data = await queryHeroSmsBalance(payload())
      setMessage(`余额: $${Number(data.balance ?? 0).toFixed(3)}`)
    } catch (error: unknown) {
      setMessage(getErrorMessage(error, '余额查询失败'))
    } finally {
      setLoading('')
    }
  }

  const queryPrice = async () => {
    setLoading('price')
    setMessage('')
    try {
      const data = await queryHeroSmsPrices(payload())
      const prices = data.prices || {}
      const country = payload().country
      const service = payload().service
      const current = prices?.[country]?.[service]
      if (current) {
        setMessage(`当前价格: $${current.cost}，可用数量: ${current.count}`)
      } else {
        setMessage('未找到当前服务/国家的价格信息')
      }
    } catch (error: unknown) {
      setMessage(getErrorMessage(error, '价格查询失败'))
    } finally {
      setLoading('')
    }
  }

  return (
    <div className="rounded-xl border border-sky-500/20 bg-sky-500/10 px-3 py-3 text-xs text-[var(--text-secondary)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-medium text-[var(--text-primary)]">HeroSMS 工具</div>
          <div className="mt-1 text-[var(--text-muted)]">使用当前 API Key、服务代码和国家 ID 查询余额/价格。</div>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={queryBalance} disabled={Boolean(loading)}>
            {loading === 'balance' ? '查询中...' : '查余额'}
          </Button>
          <Button size="sm" variant="outline" onClick={queryPrice} disabled={Boolean(loading)}>
            {loading === 'price' ? '查询中...' : '查价格'}
          </Button>
        </div>
      </div>
      {message ? <div className="mt-2 text-[var(--text-primary)]">{message}</div> : null}
    </div>
  )
}

function splitHotmailOutlookLine(line: string) {
  const text = String(line || '').trim().replace(/^\uFEFF/, '')
  if (!text) return []
  if (text.includes('----')) return text.split('----').map(item => item.trim())
  if (text.includes('\t')) return text.split('\t').map(item => item.trim())
  if (text.includes('，')) return text.split('，').map(item => item.trim())
  if (text.includes(',')) return text.split(',').map(item => item.trim())
  return text.split(/\s+/).map(item => item.trim()).filter(Boolean)
}

function isHotmailOutlookHeader(parts: string[]) {
  const normalized = parts.slice(0, 4).map(part => String(part || '').trim().toLowerCase().replace(/\s+/g, ''))
  if (normalized.length < 4) return false
  return (
    ['account', 'email', 'mail', '账号', '郵箱', '邮箱'].includes(normalized[0]) &&
    ['password', 'pass', 'pwd', '密码', '密碼'].includes(normalized[1]) &&
    ['id', 'clientid', 'client_id'].includes(normalized[2]) &&
    ['token', 'refreshtoken', 'refresh_token'].includes(normalized[3])
  )
}

function getHotmailOutlookPreview(text: string) {
  const seen = new Set<string>()
  let graphReady = 0
  let imapReady = 0
  let duplicate = 0
  let ignored = 0

  String(text || '').split(/\r?\n/).forEach(rawLine => {
    const line = rawLine.trim()
    if (!line || line.startsWith('#') || line.startsWith('//') || line.startsWith("'")) return
    const parts = splitHotmailOutlookLine(line)
    if (!parts.length || isHotmailOutlookHeader(parts)) return
    const email = String(parts[0] || '').trim().toLowerCase()
    if (!email.includes('@')) {
      ignored += 1
      return
    }
    if (seen.has(email)) {
      duplicate += 1
      return
    }
    seen.add(email)
    if (parts.length === 4 && parts[2]?.trim() && parts[3]?.trim()) {
      graphReady += 1
      return
    }
    if (parts[1]?.trim() && parts[3]?.trim()) {
      imapReady += 1
    }
  })

  return { valid: seen.size, graphReady, imapReady, duplicate, ignored }
}

function HotmailOutlookImportModal({
  existingSetting,
  onClose,
  onImported,
}: {
  existingSetting: ProviderSetting | null
  onClose: () => void
  onImported: (result: HotmailOutlookImportResponse) => Promise<void>
}) {
  const [text, setText] = useState('')
  const [mode, setMode] = useState<'append' | 'replace'>('append')
  const [setDefault, setSetDefault] = useState(existingSetting ? Boolean(existingSetting.is_default) : true)
  const [allowReuse, setAllowReuse] = useState(
    ['true', '1', 'yes', 'on'].includes(String(existingSetting?.config?.local_ms_pool_allow_reuse || '').toLowerCase()),
  )
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null)
  const preview = getHotmailOutlookPreview(text)

  const readFile = async (file: File | undefined) => {
    if (!file) return
    const content = await file.text()
    setText(content)
    setResult(null)
  }

  const submit = async () => {
    if (preview.valid <= 0) {
      setResult({ ok: false, message: '未识别到有效邮箱，请粘贴 Hotmail/Outlook 四列格式后再导入。' })
      return
    }
    setLoading(true)
    setResult(null)
    try {
      const response = await importHotmailOutlookMailboxes({
        text,
        mode,
        set_default: setDefault,
        allow_reuse: allowReuse,
      })
      setResult({
        ok: true,
        message: response?.message || `导入成功：${response?.imported ?? 0} 个，当前共 ${response?.total ?? preview.valid} 个。`,
      })
      await onImported(response)
    } catch (error: unknown) {
      setResult({ ok: false, message: getErrorMessage(error, '导入失败') })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog-panel dialog-panel-md flex max-h-[88vh] flex-col" onClick={event => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">导入 Hotmail/Outlook 邮箱</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">支持 email----password----client_id----refresh_token 四列格式，也兼容旧通用格式。</p>
          </div>
          <button onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"><X className="h-4 w-4" /></button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] px-4 py-3 text-xs text-[var(--text-secondary)]">
            <div className="font-medium text-[var(--text-primary)]">示例</div>
            <code className="mt-1 block break-all rounded-lg border border-[var(--border)] bg-black/10 px-3 py-2 font-mono text-[11px]">
              user@outlook.com----mail-pass----client-id----refresh-token
            </code>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2 text-sm text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]">
              <Upload className="h-4 w-4" />
              选择 TXT/CSV 文件
              <input
                type="file"
                accept=".txt,.csv,text/plain,text/csv"
                className="hidden"
                onChange={event => readFile(event.target.files?.[0])}
              />
            </label>
            <select value={mode} onChange={event => setMode(event.target.value as 'append' | 'replace')} className="control-surface control-surface-compact w-auto appearance-none">
              <option value="append">追加到现有邮箱池</option>
              <option value="replace">替换现有邮箱池</option>
            </select>
            <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={setDefault}
                onChange={event => setSetDefault(event.target.checked)}
                className="checkbox-accent"
              />
              设为默认邮箱接码服务
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={allowReuse}
                onChange={event => setAllowReuse(event.target.checked)}
                className="checkbox-accent"
              />
              允许重复使用
            </label>
          </div>

          <textarea
            value={text}
            onChange={event => { setText(event.target.value); setResult(null) }}
            placeholder={'account----password----ID----Token\nuser@outlook.com----mail-pass----client-id----refresh-token'}
            className="control-surface min-h-[220px] font-mono text-xs"
            autoComplete="off"
            data-1p-ignore
            data-lpignore="true"
          />

          <div className="grid gap-2 sm:grid-cols-4">
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2">
              <div className="text-[11px] text-[var(--text-muted)]">有效邮箱</div>
              <div className="mt-1 text-lg font-semibold text-[var(--text-primary)]">{preview.valid}</div>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2">
              <div className="text-[11px] text-[var(--text-muted)]">Graph 可用</div>
              <div className="mt-1 text-lg font-semibold text-emerald-500">{preview.graphReady}</div>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2">
              <div className="text-[11px] text-[var(--text-muted)]">重复</div>
              <div className="mt-1 text-lg font-semibold text-amber-500">{preview.duplicate}</div>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2">
              <div className="text-[11px] text-[var(--text-muted)]">忽略</div>
              <div className="mt-1 text-lg font-semibold text-[var(--text-secondary)]">{preview.ignored}</div>
            </div>
          </div>

          {result && (
            <div className={`rounded-lg px-3 py-2 text-sm ${
              result.ok
                ? 'border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                : 'border border-red-500/20 bg-red-500/10 text-red-600 dark:text-red-300'
            }`}>
              {result.message}
            </div>
          )}
        </div>

        <div className="flex gap-3 border-t border-[var(--border)] px-6 py-4">
          <Button onClick={submit} disabled={loading || preview.valid <= 0} className="flex-1">
            <Upload className="mr-2 h-4 w-4" />
            {loading ? '导入中...' : '导入邮箱池'}
          </Button>
          <Button variant="outline" onClick={onClose} className="flex-1">关闭</Button>
        </div>
      </div>
    </div>
  )
}

function ProviderDetailModal({
  title,
  item,
  readOnly,
  saving,
  saved,
  showSecret,
  setShowSecret,
  onClose,
  onEdit,
  onChangeName,
  onChangeAuthMode,
  onChangeField,
  onSave,
}: {
  title: string
  item: ProviderSetting
  readOnly: boolean
  saving?: boolean
  saved?: boolean
  showSecret: Record<string, boolean>
  setShowSecret: Dispatch<SetStateAction<Record<string, boolean>>>
  onClose: () => void
  onEdit: () => void
  onChangeName: (value: string) => void
  onChangeAuthMode: (value: string) => void
  onChangeField: (field: ProviderFieldDef, value: string) => void
  onSave: () => void | Promise<void>
}) {
  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog-panel dialog-panel-md flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex-shrink-0 flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">{item.display_name || item.catalog_label} · {item.provider_key}</p>
          </div>
          <button onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[var(--border)] bg-[var(--bg-hover)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
              {item.auth_modes.find(mode => mode.value === item.auth_mode)?.label || item.auth_mode || '未设置认证方式'}
            </span>
            {item.is_default ? (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">默认 Provider</span>
            ) : null}
          </div>
          {item.description ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] px-3 py-2 text-xs text-[var(--text-secondary)]">
              {item.description}
            </div>
          ) : null}
          {item.provider_type === 'sms' && item.provider_key === 'herosms' ? (
            <HeroSmsTools item={item} />
          ) : null}
          <div className="grid grid-cols-3 gap-4 items-center py-3 border-b border-white/5">
            <label className="text-sm text-[var(--text-secondary)] font-medium">配置名称</label>
            <div className="col-span-2">
              <input
                type="text"
                value={item.display_name || ''}
                onChange={e => onChangeName(e.target.value)}
                disabled={readOnly}
                placeholder={item.catalog_label}
                className="control-surface disabled:opacity-70"
              />
            </div>
          </div>
          {item.auth_modes?.length > 0 && (
            <div className="grid grid-cols-3 gap-4 items-center py-3 border-b border-white/5">
              <label className="text-sm text-[var(--text-secondary)] font-medium">认证方式</label>
              <div className="col-span-2">
                <select
                  value={item.auth_mode}
                  onChange={e => onChangeAuthMode(e.target.value)}
                  disabled={readOnly}
                  className="control-surface appearance-none disabled:opacity-70"
                >
                  {item.auth_modes.map(mode => <option key={mode.value} value={mode.value}>{mode.label}</option>)}
                </select>
              </div>
            </div>
          )}
          {item.fields.length === 0 ? (
            <div className="text-sm text-[var(--text-muted)] py-3">这个 provider 当前无需额外配置。</div>
          ) : (
            <GroupedProviderFields
              fields={item.fields}
              getValue={(field: ProviderFieldDef) => field.category === 'auth' ? item.auth?.[field.key] : item.config?.[field.key]}
              onChangeField={(field: ProviderFieldDef, value: string) => onChangeField(field, value)}
              showSecret={showSecret}
              setShowSecret={setShowSecret}
              secretKeyPrefix={item.provider_key}
              disabled={readOnly}
            />
          )}
        </div>
        <div className="flex-shrink-0 flex gap-3 px-6 py-4 border-t border-[var(--border)]">
          {readOnly ? (
            <>
              <Button onClick={onEdit} className="flex-1">切换到编辑</Button>
              <Button variant="outline" onClick={onClose} className="flex-1">关闭</Button>
            </>
          ) : (
            <>
              <Button onClick={onSave} disabled={saving} className="flex-1">
                <Save className="h-4 w-4 mr-2" />
                {saved ? '已保存 ✓' : saving ? '保存中...' : '保存'}
              </Button>
              <Button variant="outline" onClick={onClose} className="flex-1">取消</Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function AddProviderModal({
  title,
  subtitle,
  providers,
  selectedKey,
  creating,
  onSelect,
  onClose,
  onCreate,
}: {
  title: string
  subtitle: string
  providers: ProviderOption[]
  selectedKey: string
  creating: boolean
  onSelect: (value: string) => void
  onClose: () => void
  onCreate: (providerKey: string) => void | Promise<void>
}) {
  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog-panel dialog-panel-sm" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">{subtitle}</p>
          </div>
          <button onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"><X className="h-4 w-4" /></button>
        </div>
        <div className="px-6 py-4">
          {providers.length === 0 ? (
            <div className="empty-state-panel">
              当前可新增的 provider 已全部加入列表。
            </div>
          ) : (
            <div className="space-y-3">
              <label className="block text-sm text-[var(--text-secondary)]">选择 Provider</label>
              <select
                value={selectedKey}
                onChange={e => onSelect(e.target.value)}
                className="control-surface appearance-none"
              >
                {providers.map((provider: ProviderOption) => (
                  <option key={provider.value} value={provider.value}>{provider.label}</option>
                ))}
              </select>
              {providers.find((provider: ProviderOption) => provider.value === selectedKey)?.description ? (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                  {providers.find((provider: ProviderOption) => provider.value === selectedKey)?.description}
                </div>
              ) : null}
            </div>
          )}
        </div>
        <div className="flex gap-3 px-6 py-4 border-t border-[var(--border)]">
          <Button
            onClick={() => onCreate(selectedKey)}
            disabled={providers.length === 0 || !selectedKey || creating}
            className="flex-1"
          >
            <Plus className="h-4 w-4 mr-2" />
            {creating ? '新增中...' : '新增'}
          </Button>
          <Button variant="outline" onClick={onClose} className="flex-1">取消</Button>
        </div>
      </div>
    </div>
  )
}

const FIELD_CATEGORY_LABELS: Record<string, string> = {
  connection: '连接与端点',
  auth: '认证',
  identity: '邮箱身份',
}

function GroupedProviderFields({
  fields,
  getValue,
  onChangeField,
  showSecret,
  setShowSecret,
  secretKeyPrefix,
  disabled = false,
}: {
  fields: ProviderFieldDef[]
  getValue: (field: ProviderFieldDef) => string | undefined
  onChangeField: (field: ProviderFieldDef, value: string) => void
  showSecret: Record<string, boolean>
  setShowSecret: React.Dispatch<React.SetStateAction<Record<string, boolean>>>
  secretKeyPrefix: string
  disabled?: boolean
}) {
  const grouped = fields.reduce<Record<string, ProviderFieldDef[]>>((acc, field) => {
    const cat = field.category || 'other'
    if (!acc[cat]) acc[cat] = []
    acc[cat].push(field)
    return acc
  }, {})

  const categoryOrder = ['auth', 'identity', 'connection', 'other']
  const sortedCategories = Object.keys(grouped).sort((a, b) => {
    const ia = categoryOrder.indexOf(a)
    const ib = categoryOrder.indexOf(b)
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
  })

  return (
    <>
      {sortedCategories.map(cat => (
        <div key={cat}>
          <div className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mt-4 mb-1 pt-2 border-t border-white/5">
            {FIELD_CATEGORY_LABELS[cat] || cat}
          </div>
          {grouped[cat].map(field => (
            <ProviderField
              key={field.key}
              field={field}
              value={getValue(field)}
              onChange={(value: string) => onChangeField(field, value)}
              showSecret={showSecret}
              setShowSecret={setShowSecret}
              secretKey={`${secretKeyPrefix}:${field.key}`}
              disabled={disabled}
            />
          ))}
        </div>
      ))}
    </>
  )
}

function CreateProviderDefinitionModal({
  title,
  providerType,
  drivers,
  form,
  creating,
  showSecret,
  setShowSecret,
  onChange,
  onClose,
  onCreate,
}: {
  title: string
  providerType: ProviderType
  drivers: ProviderDriver[]
  form: ProviderDefinitionForm
  creating: boolean
  showSecret: Record<string, boolean>
  setShowSecret: Dispatch<SetStateAction<Record<string, boolean>>>
  onChange: <K extends keyof ProviderDefinitionForm>(key: K, value: ProviderDefinitionForm[K]) => void
  onClose: () => void
  onCreate: () => void | Promise<void>
}) {
  const currentDriver = drivers.find(item => item.driver_type === form.driver_type) || null
  const currentAuthModes = currentDriver?.auth_modes || []
  const currentFields = currentDriver?.fields || []

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog-panel dialog-panel-md flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex-shrink-0 flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">新增一个动态 provider definition，并同时创建首个可用配置。</p>
          </div>
          <button onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
          <div className="grid grid-cols-3 gap-4 items-center py-3 border-b border-white/5">
            <label className="text-sm text-[var(--text-secondary)] font-medium">Provider 名称</label>
            <div className="col-span-2">
              <input value={form.label} onChange={e => onChange('label', e.target.value)} placeholder="My Provider" className="control-surface" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4 items-center py-3 border-b border-white/5">
            <label className="text-sm text-[var(--text-secondary)] font-medium">Provider Key</label>
            <div className="col-span-2">
              <input value={form.provider_key} onChange={e => onChange('provider_key', e.target.value)} placeholder="my_provider" className="control-surface" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4 items-center py-3 border-b border-white/5">
            <label className="text-sm text-[var(--text-secondary)] font-medium">描述</label>
            <div className="col-span-2">
              <input value={form.description} onChange={e => onChange('description', e.target.value)} placeholder="可选" className="control-surface" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4 items-center py-3 border-b border-white/5">
            <label className="text-sm text-[var(--text-secondary)] font-medium">驱动族</label>
            <div className="col-span-2">
              <select value={form.driver_type} onChange={e => onChange('driver_type', e.target.value)} className="control-surface appearance-none">
                {drivers.map(driver => (
                  <option key={driver.driver_type} value={driver.driver_type}>{driver.label}</option>
                ))}
              </select>
              {currentDriver?.description ? <p className="mt-2 text-xs text-[var(--text-muted)]">{currentDriver.description}</p> : null}
            </div>
          </div>
          {currentAuthModes.length > 0 && (
            <div className="grid grid-cols-3 gap-4 items-center py-3 border-b border-white/5">
              <label className="text-sm text-[var(--text-secondary)] font-medium">认证方式</label>
              <div className="col-span-2">
                <select value={form.auth_mode} onChange={e => onChange('auth_mode', e.target.value)} className="control-surface appearance-none">
                  {currentAuthModes.map(mode => (
                    <option key={mode.value} value={mode.value}>{mode.label}</option>
                  ))}
                </select>
              </div>
            </div>
          )}
          {currentFields.length === 0 ? (
            <div className="text-sm text-[var(--text-muted)] py-3">这个驱动族当前无需额外配置字段。</div>
          ) : (
            <GroupedProviderFields
              fields={currentFields}
              getValue={(field: ProviderFieldDef) => field.category === 'auth' ? form.auth[field.key] : form.config[field.key]}
              onChangeField={(field: ProviderFieldDef, value: string) => {
                if (field.category === 'auth') {
                  onChange('auth', { ...form.auth, [field.key]: value })
                } else {
                  onChange('config', { ...form.config, [field.key]: value })
                }
              }}
              showSecret={showSecret}
              setShowSecret={setShowSecret}
              secretKeyPrefix={`create:${providerType}`}
            />
          )}
        </div>
        <div className="flex-shrink-0 flex gap-3 px-6 py-4 border-t border-[var(--border)]">
          <Button onClick={onCreate} disabled={creating} className="flex-1">
            <Plus className="h-4 w-4 mr-2" />
            {creating ? '创建中...' : '创建并启用'}
          </Button>
          <Button variant="outline" onClick={onClose} className="flex-1">取消</Button>
        </div>
      </div>
    </div>
  )
}

export default function Settings({ embedded, defaultTab }: { embedded?: boolean; defaultTab?: string }) {
  const { t, language } = useI18n()
  const [activeTab, setActiveTab] = useState(defaultTab || 'register')
  const [form, setForm] = useState<Record<string, string>>({})
  const [configOptions, setConfigOptions] = useState<ConfigOptionsResponse>({
    mailbox_providers: [],
    captcha_providers: [],
    sms_providers: [],
    mailbox_drivers: [],
    captcha_drivers: [],
    sms_drivers: [],
    mailbox_settings: [],
    captcha_settings: [],
    sms_settings: [],
    captcha_policy: {},
    executor_options: [],
    identity_mode_options: [],
    oauth_provider_options: [],
  })
  const [providerSettings, setProviderSettings] = useState<Record<ProviderType, ProviderSetting[]>>({ mailbox: [], captcha: [], sms: [] })
  const [newProviderKey, setNewProviderKey] = useState<Record<ProviderType, string>>({ mailbox: '', captcha: '', sms: '' })
  const [providerDialog, setProviderDialog] = useState<{ providerType: ProviderType | null; providerKey: string; readOnly: boolean }>({ providerType: null, providerKey: '', readOnly: false })
  const [providerAddDialog, setProviderAddDialog] = useState<ProviderType | null>(null)
  const [providerCreateDialog, setProviderCreateDialog] = useState<ProviderType | null>(null)
  const [hotmailImportOpen, setHotmailImportOpen] = useState(false)
  const [providerDefinitionCreating, setProviderDefinitionCreating] = useState<Record<string, boolean>>({})
  const [providerDefinitionForm, setProviderDefinitionForm] = useState<Record<ProviderType, ProviderDefinitionForm>>({
    mailbox: { provider_key: '', label: '', description: '', driver_type: '', auth_mode: '', config: {}, auth: {} },
    captcha: { provider_key: '', label: '', description: '', driver_type: '', auth_mode: '', config: {}, auth: {} },
    sms: { provider_key: '', label: '', description: '', driver_type: '', auth_mode: '', config: {}, auth: {} },
  })
  const [optionsError, setOptionsError] = useState('')
  const [providerNotice, setProviderNotice] = useState<Record<ProviderType, string>>({ mailbox: '', captcha: '', sms: '' })
  const [providerError, setProviderError] = useState<Record<ProviderType, string>>({ mailbox: '', captcha: '', sms: '' })
  const [showSecret, setShowSecret] = useState<Record<string, boolean>>({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [providerSaving, setProviderSaving] = useState<Record<string, boolean>>({})
  const [providerSaved, setProviderSaved] = useState<Record<string, boolean>>({})
  const [providerCreating, setProviderCreating] = useState<Record<string, boolean>>({})
  const [solverRunning] = useState<boolean | null>(null)

  const loadConfigData = useCallback(async () => {
    const [cfg, options] = await Promise.all([
      getConfig().catch(() => ({})),
      getConfigOptions().catch(() => null),
    ])
    setForm(cfg)
    if (options) {
      setConfigOptions(options)
      const nextMailbox = options.mailbox_settings || []
      const nextCaptcha = options.captcha_settings || []
      const nextSms = options.sms_settings || []
      setProviderSettings({
        mailbox: nextMailbox,
        captcha: nextCaptcha,
        sms: nextSms,
      })
      setOptionsError('')
    } else {
      setConfigOptions({
        mailbox_providers: [],
        captcha_providers: [],
        sms_providers: [],
        mailbox_drivers: [],
        captcha_drivers: [],
        sms_drivers: [],
        mailbox_settings: [],
        captcha_settings: [],
        sms_settings: [],
        captcha_policy: {},
        executor_options: [],
        identity_mode_options: [],
        oauth_provider_options: [],
      })
      setProviderSettings({ mailbox: [], captcha: [], sms: [] })
      setOptionsError(t('register.providerMetadataError'))
    }
  }, [t])

  useEffect(() => {
    void loadConfigData()
  }, [loadConfigData])

  // Sync activeTab when defaultTab prop changes (sidebar navigation)
  useEffect(() => {
    setActiveTab(current => defaultTab && defaultTab !== current ? defaultTab : current)
  }, [defaultTab])

  const save = async () => {
    setSaving(true)
    try {
      await saveConfigData(form)
      setSaved(true); setTimeout(() => setSaved(false), 2000)
    } finally { setSaving(false) }
  }

  const tab = TABS.find(t => t.id === activeTab) ?? TABS[0]
  const getTabLabel = (id: string, fallback: string) => {
    const key = TAB_LABEL_KEYS[id]
    return key ? t(key) : fallback
  }
  const sections: SettingsSection[] = activeTab === 'register'
    ? [{
        section: t('settings.defaultStrategy.title'),
        desc: t('settings.defaultStrategy.desc'),
        items: [
          { key: 'default_identity_provider', label: t('settings.defaultIdentity') },
          { key: 'default_oauth_provider', label: t('settings.defaultOauth'), placeholder: '' },
          { key: 'default_executor', label: t('settings.defaultExecutor') },
        ],
      }, {
        section: t('settings.browserReuse.title'),
        desc: t('settings.browserReuse.desc'),
        items: [
          { key: 'oauth_email_hint', label: t('settings.oauthEmailHint'), placeholder: 'your-account@example.com' },
          { key: 'chrome_user_data_dir', label: t('settings.chromeProfile'), placeholder: '~/Library/Application Support/Google/Chrome' },
          { key: 'chrome_cdp_url', label: t('settings.chromeCdp'), placeholder: 'http://localhost:9222' },
        ],
      }]
    : activeTab === 'chatgpt'
      ? [{
          section: 'CPA Panel',
          desc: t('settings.chatgpt.cpaDesc'),
          items: [
            { key: 'cpa_api_url', label: 'API URL', placeholder: 'https://your-cpa.example.com' },
            { key: 'cpa_api_key', label: 'API Key', secret: true },
          ],
        }, {
          section: 'Team Manager',
          desc: t('settings.chatgpt.teamManagerDesc'),
          items: [
            { key: 'team_manager_url', label: 'API URL', placeholder: 'https://your-tm.example.com' },
            { key: 'team_manager_key', label: 'API Key', secret: true },
          ],
        }, {
          section: 'Any2Api',
          desc: t('settings.chatgpt.any2apiDesc'),
          items: [
            { key: 'any2api_url', label: 'API URL', placeholder: 'https://your-any2api.example.com' },
            { key: 'any2api_password', label: 'Password', secret: true },
          ],
        }]
      : (tab.sections ?? [])
  const getSelectOptions = (key: string) => {
    if (key === 'default_executor') return configOptions.executor_options || []
    if (key === 'default_identity_provider') return configOptions.identity_mode_options || []
    if (key === 'default_oauth_provider') {
      return [
        { label: t('settings.oauthFallback'), value: '' },
        ...((configOptions.oauth_provider_options || []).filter(option => option.value !== '')),
      ]
    }
    return []
  }
  const providerCatalogs = useMemo<Record<ProviderType, ProviderOption[]>>(() => ({
    mailbox: configOptions.mailbox_providers || [],
    captcha: configOptions.captcha_providers || [],
    sms: configOptions.sms_providers || [],
  }), [configOptions.mailbox_providers, configOptions.captcha_providers, configOptions.sms_providers])
  const providerDrivers = useMemo<Record<ProviderType, ProviderDriver[]>>(() => ({
    mailbox: configOptions.mailbox_drivers || [],
    captcha: configOptions.captcha_drivers || [],
    sms: configOptions.sms_drivers || [],
  }), [configOptions.mailbox_drivers, configOptions.captcha_drivers, configOptions.sms_drivers])
  const unusedProviders = useMemo<Record<ProviderType, ProviderOption[]>>(() => ({
    mailbox: providerCatalogs.mailbox.filter(item => !providerSettings.mailbox.some(setting => setting.provider_key === item.value)),
    captcha: providerCatalogs.captcha.filter(item => !providerSettings.captcha.some(setting => setting.provider_key === item.value)),
    sms: providerCatalogs.sms.filter(item => !providerSettings.sms.some(setting => setting.provider_key === item.value)),
  }), [providerCatalogs, providerSettings])

  useEffect(() => {
    setNewProviderKey(current => {
      const next = { ...current }
      let changed = false
      PROVIDER_TYPES.forEach(providerType => {
        const candidates = unusedProviders[providerType]
        const nextValue = candidates.some(item => item.value === current[providerType]) ? current[providerType] : (candidates[0]?.value || '')
        if (next[providerType] !== nextValue) {
          next[providerType] = nextValue
          changed = true
        }
      })
      if (!changed) {
        return current
      }
      return next
    })
  }, [unusedProviders])

  useEffect(() => {
    setProviderDefinitionForm(current => {
      const next = { ...current }
      let changed = false
      PROVIDER_TYPES.forEach(providerType => {
        const drivers = providerDrivers[providerType]
        const currentForm = current[providerType]
        const driver = drivers.find(item => item.driver_type === currentForm.driver_type) || drivers[0] || null
        const nextDriverType = driver?.driver_type || ''
        const nextAuthMode = driver?.auth_modes?.some(mode => mode.value === currentForm.auth_mode)
          ? currentForm.auth_mode
          : (driver?.default_auth_mode || driver?.auth_modes?.[0]?.value || '')
        if (currentForm.driver_type !== nextDriverType || currentForm.auth_mode !== nextAuthMode) {
          next[providerType] = {
            ...currentForm,
            driver_type: nextDriverType,
            auth_mode: nextAuthMode,
          }
          changed = true
        }
      })
      return changed ? next : current
    })
  }, [providerDrivers])

  const updateProviderDefinitionForm = <K extends keyof ProviderDefinitionForm>(
    providerType: ProviderType,
    key: K,
    value: ProviderDefinitionForm[K],
  ) => {
    setProviderDefinitionForm(current => {
      const next = {
        ...current,
        [providerType]: {
          ...current[providerType],
          [key]: value,
        },
      }
      if (key === 'driver_type') {
        const drivers = providerDrivers[providerType]
        const driverType = typeof value === 'string' ? value : ''
        const driver = drivers.find(item => item.driver_type === driverType) || null
        next[providerType].auth_mode = driver?.default_auth_mode || driver?.auth_modes?.[0]?.value || ''
        next[providerType].config = {}
        next[providerType].auth = {}
      }
      return next
    })
  }

  const updateProviderSetting = (providerType: ProviderType, providerKey: string, updater: (item: ProviderSetting) => ProviderSetting) => {
    setProviderSettings(current => ({
      ...current,
      [providerType]: current[providerType].map(item => item.provider_key === providerKey ? updater(item) : item),
    }))
  }

  const updateProviderSettingField = (providerType: ProviderType, providerKey: string, field: ProviderFieldDef, value: string) => {
    updateProviderSetting(providerType, providerKey, item => {
      if (field.category === 'auth') {
        return { ...item, auth: { ...item.auth, [field.key]: value } }
      }
      return { ...item, config: { ...item.config, [field.key]: value } }
    })
  }

  const saveProviderSetting = async (providerType: ProviderType, item: ProviderSetting) => {
    const stateKey = `${providerType}:${item.provider_key}`
    setProviderSaving(current => ({ ...current, [stateKey]: true }))
    setProviderError(current => ({ ...current, [providerType]: '' }))
    try {
      await persistProviderSetting({
        id: item.id || undefined,
        provider_type: providerType,
        provider_key: item.provider_key,
        display_name: item.display_name,
        auth_mode: item.auth_mode,
        enabled: item.enabled,
        is_default: item.is_default,
        config: item.config,
        auth: item.auth,
        metadata: item.metadata || {},
      })
      await loadConfigData()
      setProviderNotice(current => ({ ...current, [providerType]: `已保存 ${item.catalog_label || item.provider_key} 配置` }))
      setProviderSaved(current => ({ ...current, [stateKey]: true }))
      setTimeout(() => setProviderSaved(current => ({ ...current, [stateKey]: false })), 2000)
    } catch (error) {
      setProviderError(current => ({ ...current, [providerType]: getErrorMessage(error, '保存 provider 配置失败') }))
    } finally {
      setProviderSaving(current => ({ ...current, [stateKey]: false }))
    }
  }

  const createProviderSetting = async (providerType: ProviderType, providerKey: string) => {
    if (!providerKey) return
    const catalog = providerCatalogs[providerType].find(item => item.value === providerKey)
    if (!catalog) return
    const existing = providerSettings[providerType].some(item => item.provider_key === providerKey)
    if (existing) {
      setProviderDialog({ providerType, providerKey, readOnly: false })
      return
    }
    const stateKey = `${providerType}:${providerKey}`
    setProviderCreating(current => ({ ...current, [stateKey]: true }))
    setProviderError(current => ({ ...current, [providerType]: '' }))
    try {
      await persistNewProviderSetting({
        provider_type: providerType,
        provider_key: providerKey,
        display_name: catalog.label,
        auth_mode: catalog.default_auth_mode || catalog.auth_modes?.[0]?.value || '',
        enabled: true,
        is_default: providerSettings[providerType].length === 0,
        config: {},
        auth: {},
        metadata: {},
      })
      await loadConfigData()
      setProviderNotice(current => ({ ...current, [providerType]: `已新增 ${catalog.label}` }))
      setProviderAddDialog(null)
    } catch (error) {
      setProviderError(current => ({ ...current, [providerType]: getErrorMessage(error, '新增 provider 失败') }))
    } finally {
      setProviderCreating(current => ({ ...current, [stateKey]: false }))
    }
  }

  const createProviderDefinitionAndSetting = async (providerType: ProviderType) => {
    const payload = providerDefinitionForm[providerType]
    const driverList = providerDrivers[providerType]
    const driver = driverList.find(item => item.driver_type === payload.driver_type) || null
    const definitionKey = `${providerType}:${payload.provider_key || 'new'}`
    if (!payload.provider_key || !payload.label || !payload.driver_type) {
      setProviderError(current => ({ ...current, [providerType]: '请先填写 Provider 名称、Key 和驱动族' }))
      return
    }
    setProviderDefinitionCreating(current => ({ ...current, [definitionKey]: true }))
    setProviderError(current => ({ ...current, [providerType]: '' }))
    try {
      await createProviderDefinitionWithSetting({
        definition: {
          provider_type: providerType,
          provider_key: payload.provider_key,
          label: payload.label,
          description: payload.description || '',
          driver_type: payload.driver_type,
          enabled: true,
          default_auth_mode: payload.auth_mode || driver?.default_auth_mode || '',
          metadata: {},
        },
        setting: {
          provider_type: providerType,
          provider_key: payload.provider_key,
          display_name: payload.label,
          auth_mode: payload.auth_mode || driver?.default_auth_mode || '',
          enabled: true,
          is_default: providerSettings[providerType].length === 0,
          config: payload.config || {},
          auth: payload.auth || {},
          metadata: {},
        },
      })
      await loadConfigData()
      setProviderNotice(current => ({ ...current, [providerType]: `已创建动态 provider ${payload.label}` }))
      setProviderCreateDialog(null)
      setProviderDefinitionForm(current => ({
        ...current,
        [providerType]: {
          provider_key: '',
          label: '',
          description: '',
          driver_type: driver?.driver_type || '',
          auth_mode: driver?.default_auth_mode || driver?.auth_modes?.[0]?.value || '',
          config: {},
          auth: {},
        },
      }))
    } catch (error) {
      setProviderError(current => ({ ...current, [providerType]: getErrorMessage(error, '创建动态 provider 失败') }))
    } finally {
      setProviderDefinitionCreating(current => ({ ...current, [definitionKey]: false }))
    }
  }

  const dialogItem = providerDialog.providerType
    ? providerSettings[providerDialog.providerType].find(item => item.provider_key === providerDialog.providerKey) || null
    : null

  const mailboxCount = providerSettings.mailbox.length
  const captchaCount = providerSettings.captcha.length
  const smsCount = providerSettings.sms.length
  const solverLabel = solverRunning === null ? '—' : solverRunning ? t('advanced.solver.running') : t('advanced.solver.stopped')
  const currentTabMeta = TABS.find(item => item.id === activeTab) ?? TABS[0]
  const currentProviderTab = PROVIDER_TYPES.includes(activeTab as ProviderType) ? activeTab as ProviderType : null
  const currentDescription = currentProviderTab
    ? PROVIDER_META[currentProviderTab].usageHint
    : activeTab === 'register'
      ? t('settings.defaultStrategy.desc')
      : activeTab === 'chatgpt'
        ? t('settings.chatgpt.cpaDesc')
        : '管理注册链路依赖的配置项。'

  const renderProviderPanel = (providerType: ProviderType) => {
    const catalog = providerCatalogs[providerType] || []
    const settings = providerSettings[providerType]
    const meta = PROVIDER_META[providerType]

    return (
      <>
        {optionsError && (
          <StateNotice tone="danger">{optionsError}</StateNotice>
        )}
        {providerError[providerType] && (
          <StateNotice tone="danger">{providerError[providerType]}</StateNotice>
        )}
        {providerNotice[providerType] && !providerError[providerType] && (
          <StateNotice tone="success">{providerNotice[providerType]}</StateNotice>
        )}
        <StateNotice tone="info">{t(PROVIDER_USAGE_KEYS[providerType])}</StateNotice>
        {providerType === 'mailbox' && (
          <SectionCard
            title="自动收件规则"
            description="这些规则由后端自动执行，不需要额外选择；前端在这里展示实际优先级和 fallback。"
            contentClassName="space-y-3"
          >
            <MailboxReceiveRulesOverview />
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-hover)] px-3 py-2 text-xs leading-relaxed text-[var(--text-muted)]">
              注册任务日志中出现“使用 Microsoft IMAP IDLE 快速收件”表示已走实时收件；如果 Microsoft 直连失败，会自动退回对应 Provider 的原取件接口。
            </div>
          </SectionCard>
        )}
        {providerType === 'mailbox' && (
          <SectionCard
            title="Hotmail/Outlook 邮箱导入"
            description="直接导入四列邮箱池到 Hotmail/Outlook 本地 provider，可追加、替换并设为默认收码邮箱。"
            actions={
              <Button size="sm" onClick={() => setHotmailImportOpen(true)} className="shrink-0">
                <Upload className="mr-2 h-4 w-4" />
                导入 Hotmail/Outlook
              </Button>
            }
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                  <FileText className="h-4 w-4 text-[var(--accent)]" />
                  支持 TXT / CSV / 粘贴导入
                </div>
                <div className="mt-1 text-xs text-[var(--text-muted)]">
                  格式：email----password----client_id----refresh_token。
                </div>
              </div>
            </div>
          </SectionCard>
        )}
        {providerType === 'captcha' && (
          <SectionCard
            title={t('settings.currentPolicy')}
            description="协议模式与浏览器模式会读取不同的验证码求解策略。"
          >
            <div className="text-sm text-[var(--text-secondary)]">{getCaptchaStrategyLabel('protocol', configOptions.captcha_policy, configOptions.captcha_providers, language)}</div>
            <div className="text-sm text-[var(--text-secondary)] mt-2">{getCaptchaStrategyLabel('headless', configOptions.captcha_policy, configOptions.captcha_providers, language)}</div>
          </SectionCard>
        )}
        <SectionCard
          title={meta.listTitle}
          description={meta.listDescription(settings.length)}
        >
          <ProviderCards
            providerType={providerType}
            catalog={catalog}
            settings={settings}
            onReload={loadConfigData}
            onCreateCustom={() => {
              // Reset form before opening
              const drivers = providerDrivers[providerType] || []
              const firstDriver = drivers[0]
              setProviderDefinitionForm(current => ({
                ...current,
                [providerType]: {
                  provider_key: '',
                  label: '',
                  description: '',
                  driver_type: firstDriver?.driver_type || '',
                  auth_mode: firstDriver?.default_auth_mode || firstDriver?.auth_modes?.[0]?.value || '',
                  config: {},
                  auth: {},
                },
              }))
              setProviderCreateDialog(providerType)
            }}
          />
        </SectionCard>
      </>
    )
  }

  // Filter tabs: when embedded, exclude platform_caps (moved to Advanced)
  const visibleTabs = embedded
    ? TABS.filter(t => t.id !== 'platform_caps')
    : TABS

  return (
    <div className="space-y-4">
      <PageToolbar
        title={getTabLabel(currentTabMeta.id, currentTabMeta.label)}
        description={currentDescription}
        badges={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="default">{t('settings.configuration')}</Badge>
            <Badge variant={solverRunning ? 'success' : solverRunning === false ? 'danger' : 'secondary'}>{solverLabel}</Badge>
          </div>
        }
        actions={
          <Button size="sm" variant="outline" onClick={loadConfigData}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            {t('common.refresh')}
          </Button>
        }
      />

      {!embedded && (
        <MetricGrid>
          <KpiCard label={t('settings.title.mailbox')} value={mailboxCount} icon={PROVIDER_META.mailbox.icon} />
          <KpiCard label={t('settings.title.captcha')} value={captchaCount} icon={PROVIDER_META.captcha.icon} />
          <KpiCard label={t('settings.title.sms')} value={smsCount} icon={PROVIDER_META.sms.icon} />
          <KpiCard label={t('advanced.solver.title')} value={solverLabel} icon={Orbit} />
          <KpiCard label={t('settings.modules')} value={TABS.length} icon={Package2} />
        </MetricGrid>
      )}

      {/* Horizontal tab bar — only show when not navigated via sidebar */}
      {!(embedded && defaultTab) && (
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--chip-bg)] p-1">
        {visibleTabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={cn(
              'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-all',
              activeTab === id
                ? 'bg-[var(--accent)] text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {getTabLabel(id, label)}
          </button>
        ))}
      </div>
      )}

        <div className="space-y-4">
          {activeTab === 'platform_caps' ? (
            <PlatformCapsTab />
          ) : (
            <>
              {activeTab === 'register' && (
                <StateNotice tone="info">{t('settings.registerHelp')}</StateNotice>
              )}
              {currentProviderTab && renderProviderPanel(currentProviderTab)}
              {!currentProviderTab && sections.map(({ section, desc, items }) => (
                <SectionCard key={section} title={section} description={desc}>
                  {items.map(field => (
                    <Field key={field.key} field={field} form={form} setForm={setForm}
                      showSecret={showSecret} setShowSecret={setShowSecret}
                      selectOptions={getSelectOptions(field.key)} />
                  ))}
                </SectionCard>
              ))}
              {!currentProviderTab && (
                <Button onClick={save} disabled={saving} className="w-full">
                  <Save className="h-4 w-4 mr-2" />
                  {saved ? `${t('common.saved')} ✓` : saving ? t('common.saving') : t('common.saveSettings')}
                </Button>
              )}
            </>
          )}
        </div>
      {providerDialog.providerType && dialogItem && (
        <ProviderDetailModal
          title={PROVIDER_META[providerDialog.providerType].detailTitle}
          item={dialogItem}
          readOnly={providerDialog.readOnly}
          saving={providerSaving[`${providerDialog.providerType}:${dialogItem.provider_key}`]}
          saved={providerSaved[`${providerDialog.providerType}:${dialogItem.provider_key}`]}
          showSecret={showSecret}
          setShowSecret={setShowSecret}
          onClose={() => setProviderDialog({ providerType: null, providerKey: '', readOnly: false })}
          onEdit={() => setProviderDialog(current => ({ ...current, readOnly: false }))}
          onChangeName={(value: string) => updateProviderSetting(providerDialog.providerType as ProviderType, dialogItem.provider_key, item => ({ ...item, display_name: value }))}
          onChangeAuthMode={(value: string) => updateProviderSetting(providerDialog.providerType as ProviderType, dialogItem.provider_key, item => ({ ...item, auth_mode: value }))}
          onChangeField={(field: ProviderFieldDef, value: string) => updateProviderSettingField(providerDialog.providerType as ProviderType, dialogItem.provider_key, field, value)}
          onSave={() => saveProviderSetting(providerDialog.providerType as ProviderType, dialogItem)}
        />
      )}
      {providerAddDialog && (
        <AddProviderModal
          title={PROVIDER_META[providerAddDialog].addTitle}
          subtitle={PROVIDER_META[providerAddDialog].addDialogHint}
          providers={unusedProviders[providerAddDialog]}
          selectedKey={newProviderKey[providerAddDialog]}
          creating={Boolean(newProviderKey[providerAddDialog] && providerCreating[`${providerAddDialog}:${newProviderKey[providerAddDialog]}`])}
          onSelect={(value: string) => setNewProviderKey(current => ({ ...current, [providerAddDialog]: value }))}
          onClose={() => setProviderAddDialog(null)}
          onCreate={(providerKey: string) => createProviderSetting(providerAddDialog, providerKey)}
        />
      )}
      {providerCreateDialog && (
        <CreateProviderDefinitionModal
          title={PROVIDER_META[providerCreateDialog].createTitle}
          providerType={providerCreateDialog}
          drivers={providerDrivers[providerCreateDialog]}
          form={providerDefinitionForm[providerCreateDialog]}
          creating={Boolean(providerDefinitionCreating[`${providerCreateDialog}:${providerDefinitionForm[providerCreateDialog].provider_key || 'new'}`])}
          showSecret={showSecret}
          setShowSecret={setShowSecret}
          onChange={(key, value) => updateProviderDefinitionForm(providerCreateDialog, key, value)}
          onClose={() => setProviderCreateDialog(null)}
          onCreate={() => createProviderDefinitionAndSetting(providerCreateDialog)}
        />
      )}
      {hotmailImportOpen && (
        <HotmailOutlookImportModal
          existingSetting={providerSettings.mailbox.find(item => item.provider_key === 'local_ms_pool') || null}
          onClose={() => setHotmailImportOpen(false)}
          onImported={async (result: HotmailOutlookImportResponse) => {
            await loadConfigData()
            setProviderNotice(current => ({
              ...current,
              mailbox: result?.message || 'Hotmail/Outlook 邮箱导入完成',
            }))
          }}
        />
      )}
    </div>
  )
}
