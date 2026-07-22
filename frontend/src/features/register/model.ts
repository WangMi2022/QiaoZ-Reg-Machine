import type { ProviderSetting } from '@/lib/config-options'

export type RegisterForm = Record<string, unknown> & {
  platform: string
  email: string
  password: string
  count: number
  proxy: string
  executor_type: string
  captcha_solver: string
  identity_provider: string
  oauth_provider: string
  oauth_email_hint: string
  chrome_user_data_dir: string
  chrome_cdp_url: string
  mail_provider: string
  sms_provider: string
  sms_providers: string[]
}

export type RegisterTask = Record<string, unknown> & {
  id?: string
  task_id?: string
  status?: string
  progress?: string
  success?: number
  error_count?: number
  error?: string
  errors?: string[]
  cashier_urls?: string[]
}

export type RegisterTaskPayload = {
  platform: string
  email: string | null
  password: string | null
  count: number
  proxy: string | null
  executor_type: string
  captcha_solver: string
  extra: Record<string, unknown>
}

export const DEFAULT_REGISTER_FORM: RegisterForm = {
  platform: '',
  email: '',
  password: '',
  count: 1,
  proxy: '',
  executor_type: '',
  captcha_solver: 'auto',
  identity_provider: '',
  oauth_provider: '',
  oauth_email_hint: '',
  chrome_user_data_dir: '',
  chrome_cdp_url: '',
  mail_provider: '',
  sms_provider: '',
  sms_providers: [],
}

export function getProviderSetting(settings: ProviderSetting[] = [], providerKey: string) {
  return settings.find(item => item.provider_key === providerKey) || null
}

export function getProviderMergedValues(setting: ProviderSetting | null) {
  return {
    ...(setting?.config || {}),
    ...(setting?.auth || {}),
  } as Record<string, unknown>
}

export function getDefaultProviderKey(settings: ProviderSetting[] = []) {
  return settings.find(item => item.is_default)?.provider_key || settings[0]?.provider_key || ''
}

export function buildRegisterTaskPayload(form: RegisterForm, providerFieldKeys: string[]): RegisterTaskPayload {
  const extra: Record<string, unknown> = {
    identity_provider: form.identity_provider,
    oauth_provider: form.oauth_provider,
    oauth_email_hint: form.oauth_email_hint,
    chrome_user_data_dir: form.chrome_user_data_dir || undefined,
    chrome_cdp_url: form.chrome_cdp_url || undefined,
  }
  if (form.mail_provider) {
    extra.mail_provider = form.mail_provider
  }
  const smsProviderChain = Array.isArray(form.sms_providers)
    ? form.sms_providers.map(item => String(item || '').trim()).filter(Boolean)
    : (form.sms_provider ? [String(form.sms_provider)] : [])
  if (Array.isArray(form.sms_providers)) {
    extra.sms_provider_only_selected = true
  }
  if (smsProviderChain.length > 0) {
    extra.sms_providers = smsProviderChain
    extra.sms_provider = smsProviderChain[0]
    extra.sms_provider_fallbacks = smsProviderChain.slice(1)
  }
  providerFieldKeys.forEach(fieldKey => {
    if (form[fieldKey] !== undefined) {
      extra[fieldKey] = form[fieldKey]
    }
  })
  return {
    platform: form.platform,
    email: form.email || null,
    password: form.password || null,
    count: Number(form.count || 1),
    proxy: form.proxy || null,
    executor_type: form.executor_type,
    captcha_solver: 'auto',
    extra,
  }
}

export function getRegisterTaskId(task: RegisterTask | null | undefined) {
  return String(task?.task_id || task?.id || '')
}

export function getRegisterTaskErrors(task: RegisterTask | null | undefined): string[] {
  return Array.isArray(task?.errors) ? task.errors : []
}
