import { type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, Phone, ShieldCheck, X, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ProviderFailoverSelector, type ProviderFailoverOption } from '@/components/settings/ProviderFailoverSelector'
import { useI18n } from '@/lib/i18n-context'
import { BROWSER_MODE_OPTIONS } from '../model'

type BaseOperationalDialogProps = {
  selectedCount: number
  busy: boolean
  browserMode: string
  concurrency: number
  onBrowserModeChange: (value: string) => void
  onConcurrencyChange: (value: number) => void
  onClose: () => void
  onConfirm: () => void | Promise<void>
}

type GetRtDialogProps = BaseOperationalDialogProps & {
  smsProviders: string[]
  smspoolKey: string
  smspoolMaxPrice: string
  smsapiPhone: string
  smsapiUrl: string
  recordHar: boolean
  phoneReuseCount: number
  onSmsProvidersChange: (value: string[]) => void
  onSmspoolKeyChange: (value: string) => void
  onSmspoolMaxPriceChange: (value: string) => void
  onSmsapiPhoneChange: (value: string) => void
  onSmsapiUrlChange: (value: string) => void
  onRecordHarChange: (value: boolean) => void
  onPhoneReuseCountChange: (value: number) => void
}

const GET_RT_SMS_PROVIDER_OPTIONS: ProviderFailoverOption[] = [
  {
    provider_key: 'smspool',
    display_name: 'SMSPool',
    description: '自动租美国号，适合批量任务；失败后可切换到备用服务。',
    enabled: true,
    is_default: true,
  },
  {
    provider_key: 'smsapi',
    display_name: 'SmsApi 固定号',
    description: '使用自有号码 + 查询 URL，可粘贴多行号码池。',
    enabled: true,
  },
]

function normalizeConcurrency(value: number) {
  return Math.max(Number(value || 1), 1)
}

function OperationalDialogFrame({
  title,
  description,
  selectedCount,
  busy,
  onClose,
  children,
  confirmLabel,
  confirmIcon,
  onConfirm,
}: {
  title: string
  description: string
  selectedCount: number
  busy: boolean
  onClose: () => void
  children: ReactNode
  confirmLabel: string
  confirmIcon: ReactNode
  onConfirm: () => void | Promise<void>
}) {
  const { t } = useI18n()

  return createPortal(
    <div className="dialog-backdrop" onClick={() => !busy && onClose()}>
      <div className="dialog-panel dialog-panel-lg flex max-h-[86vh] flex-col" onClick={event => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
            <div className="mt-1 text-xs text-[var(--text-muted)]">{description}</div>
          </div>
          <button
            type="button"
            onClick={() => !busy && onClose()}
            className="rounded-full p-2 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            aria-label={`关闭${title}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto px-6 py-4">{children}</div>
        <div className="flex justify-end gap-2 border-t border-[var(--border)] px-6 py-3">
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
            {t('common.close')}
          </Button>
          <Button size="sm" onClick={onConfirm} disabled={busy || selectedCount === 0}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : confirmIcon}
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

function BrowserRunFields({
  browserMode,
  concurrency,
  onBrowserModeChange,
  onConcurrencyChange,
}: Pick<BaseOperationalDialogProps, 'browserMode' | 'concurrency' | 'onBrowserModeChange' | 'onConcurrencyChange'>) {
  return (
    <>
      <div>
        <label className="mb-1 block text-xs text-[var(--text-muted)]" htmlFor="account-browser-mode">
          Browser mode
        </label>
        <select
          id="account-browser-mode"
          value={browserMode}
          onChange={event => onBrowserModeChange(event.target.value)}
          className="control-surface control-surface-compact w-full"
        >
          {BROWSER_MODE_OPTIONS.map(option => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="mb-1 block text-xs text-[var(--text-muted)]" htmlFor="account-action-concurrency">
          Concurrency
        </label>
        <input
          id="account-action-concurrency"
          type="number"
          min={1}
          value={concurrency}
          onChange={event => onConcurrencyChange(normalizeConcurrency(Number(event.target.value || 1)))}
          className="control-surface control-surface-compact w-full text-center"
        />
      </div>
    </>
  )
}

export function CodexOAuthConfirmDialog(props: BaseOperationalDialogProps) {
  return (
    <OperationalDialogFrame
      title="Codex OAuth"
      description={`已选 ${props.selectedCount} 个账号。选择浏览器模式和并发数后开始授权。`}
      selectedCount={props.selectedCount}
      busy={props.busy}
      onClose={props.onClose}
      confirmLabel="Start"
      confirmIcon={<ShieldCheck className="mr-2 h-4 w-4" />}
      onConfirm={props.onConfirm}
    >
      <BrowserRunFields {...props} />
    </OperationalDialogFrame>
  )
}

export function GetRtConfirmDialog(props: GetRtDialogProps) {
  return (
    <OperationalDialogFrame
      title="获取rt（refresh_token）"
      description={`已选 ${props.selectedCount} 个账号。使用浏览器 OAuth + 手机验证跳过获取 refresh_token。`}
      selectedCount={props.selectedCount}
      busy={props.busy}
      onClose={props.onClose}
      confirmLabel="开始获取"
      confirmIcon={<Zap className="mr-2 h-4 w-4" />}
      onConfirm={props.onConfirm}
    >
      <BrowserRunFields {...props} />
      <div>
        <label className="mb-1 block text-xs text-[var(--text-muted)]" htmlFor="get-rt-phone-reuse-count">
          Phone reuse count
        </label>
        <input
          id="get-rt-phone-reuse-count"
          type="number"
          min={3}
          value={props.phoneReuseCount}
          onChange={event => props.onPhoneReuseCountChange(Math.max(Number(event.target.value || 3), 3))}
          className="control-surface control-surface-compact w-full text-center"
        />
        <div className="mt-1 text-[11px] text-[var(--text-muted)]">
          One phone is reused for at least 3 successful accounts, then the task switches to a new phone.
        </div>
      </div>
      <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] px-4 py-3 transition-colors hover:border-[var(--accent)]/60">
        <input
          type="checkbox"
          checked={props.recordHar}
          onChange={event => props.onRecordHarChange(event.target.checked)}
          className="mt-0.5 h-4 w-4 cursor-pointer accent-[var(--accent)]"
        />
        <div className="flex-1 text-xs text-[var(--text-secondary)]">
          <div className="text-sm font-medium text-[var(--text-primary)]">Capture Camoufox HAR</div>
          <div className="mt-0.5">Saves the OAuth browser network log to tools/captures. Use camoufox_headed or camoufox_headless.</div>
          {props.recordHar && !props.browserMode.startsWith('camoufox_') ? (
            <div className="mt-2 text-[11px] text-amber-400">Current browser mode does not support HAR recording. Switch to Camoufox to write a HAR file.</div>
          ) : null}
        </div>
      </label>
      <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
              <Phone className="h-4 w-4 text-[var(--accent)]" />
              手机号接码（可选）
            </div>
            <div className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
              可多选服务形成失败重试链；浏览器进入 add_phone 时先使用 #1，租号、提交或收码失败后自动切换 #2 / #3。
            </div>
          </div>
          <span className="rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-2 py-1 text-[10px] text-[var(--text-muted)]">
            已选 {props.smsProviders.length}
          </span>
        </div>
        <ProviderFailoverSelector
          providers={GET_RT_SMS_PROVIDER_OPTIONS}
          selectedKeys={props.smsProviders}
          onChange={props.onSmsProvidersChange}
          title="GetRT 接码服务失败重试顺序"
          description="点击服务卡片即可多选；任务会按 #1 → #2 顺序创建号码池，当前服务失败后切换到下一个。"
          emptyText="未启用手机号接码；如果 OAuth 过程要求 add_phone，本任务会在该步骤失败。"
          compact
        />
        {props.smsProviders.includes('smspool') ? (
          <>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-muted)]" htmlFor="get-rt-smspool-key">SMSPool API Key（留空用内置默认 key）</label>
              <input
                id="get-rt-smspool-key"
                type="text"
                value={props.smspoolKey}
                onChange={event => props.onSmspoolKeyChange(event.target.value)}
                placeholder="SMSPool API key"
                className="control-surface control-surface-compact w-full"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-muted)]" htmlFor="get-rt-smspool-max-price">价格上限 USD（默认 0.13）</label>
              <input
                id="get-rt-smspool-max-price"
                type="text"
                value={props.smspoolMaxPrice}
                onChange={event => props.onSmspoolMaxPriceChange(event.target.value.replace(/[^0-9.]/g, ''))}
                placeholder="0.13"
                className="control-surface control-surface-compact w-full text-center font-mono"
              />
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">租美国号（country=1），OpenAI/ChatGPT service=671</div>
          </>
        ) : null}
        {props.smsProviders.includes('smsapi') ? (
          <>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-muted)]" htmlFor="get-rt-smsapi-phone">手机号 + 查询 URL（支持 +1XXXXXXXX----URL 格式）</label>
              <textarea
                id="get-rt-smsapi-phone"
                value={props.smsapiPhone}
                onChange={event => props.onSmsapiPhoneChange(event.target.value)}
                rows={3}
                placeholder={"+17857019646----https://xxx/api/sms/recordText?key=xxx\n+17857019647----https://xxx/api/sms/recordText?key=yyy"}
                className="control-surface control-surface-compact w-full resize-none font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-muted)]" htmlFor="get-rt-smsapi-url">查询 URL（与手机号分开填写时用；上面的手机号字段已含 ----URL 则无需填写）</label>
              <input
                id="get-rt-smsapi-url"
                type="text"
                value={props.smsapiUrl}
                onChange={event => props.onSmsapiUrlChange(event.target.value)}
                placeholder="https://mail-api.yuecheng.shop/api/sms/recordText?key=xxx"
                className="control-surface control-surface-compact w-full"
              />
            </div>
          </>
        ) : null}
        <div className="text-[11px] text-[var(--text-muted)]">浏览器填表时自动去除 +1 区号，使用本地号码格式。</div>
      </div>
    </OperationalDialogFrame>
  )
}

export function GetRtBypassConfirmDialog(props: BaseOperationalDialogProps) {
  return (
    <OperationalDialogFrame
      title="获取rt（绕过手机号）"
      description={`已选 ${props.selectedCount} 个账号。拦截 session/select 跳过手机验证。`}
      selectedCount={props.selectedCount}
      busy={props.busy}
      onClose={props.onClose}
      confirmLabel="开始"
      confirmIcon={<ShieldCheck className="mr-2 h-4 w-4" />}
      onConfirm={props.onConfirm}
    >
      <BrowserRunFields {...props} />
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-hover)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        拦截 POST session/select 响应，将 phone_otp_* 替换为 consent 类型，浏览器直接跳授权同意页。
      </div>
    </OperationalDialogFrame>
  )
}
