import type { ProviderOption, ProviderSetting } from '@/lib/config-options'
import { cn } from '@/lib/utils'

type MailboxProviderLike = Partial<ProviderSetting & ProviderOption> & {
  provider_key?: string
  value?: string
}

type MailboxReceiveRule = {
  providerKey: string
  title: string
  mode: string
  fallback: string
  detail: string
  tone: 'fast' | 'normal' | 'external'
}

const RULES: Record<string, MailboxReceiveRule> = {
  local_ms_pool: {
    providerKey: 'local_ms_pool',
    title: 'Hotmail/Outlook 本地邮箱池',
    mode: 'Microsoft IMAP IDLE 实时收件',
    fallback: '失败后回退 Microsoft Graph / 普通 IMAP 轮询',
    detail: '四列邮箱会用 ClientId + RefreshToken 换 Microsoft access_token，再监听 INBOX 和 Junk，新邮件到达立即取码。',
    tone: 'fast',
  },
  local_ms: {
    providerKey: 'local_ms',
    title: 'Hotmail/Outlook 本地邮箱池',
    mode: 'Microsoft IMAP IDLE 实时收件',
    fallback: '失败后回退 Microsoft Graph / 普通 IMAP 轮询',
    detail: '四列邮箱会用 ClientId + RefreshToken 换 Microsoft access_token，再监听 INBOX 和 Junk，新邮件到达立即取码。',
    tone: 'fast',
  },
  faka98_outlook: {
    providerKey: 'faka98_outlook',
    title: '98faka Outlook',
    mode: '优先 Microsoft IMAP IDLE 实时收件',
    fallback: '失败后回退 98faka API 轮询',
    detail: '如果邮箱池是 Outlook/Hotmail 四列，会先直连 Microsoft IMAP；直连失败才调用 98faka 邮箱接口。',
    tone: 'fast',
  },
  nloop_mailbox: {
    providerKey: 'nloop_mailbox',
    title: 'nloop 邮件取件助手',
    mode: 'Outlook/Hotmail 优先 Microsoft IMAP IDLE',
    fallback: '失败后回退 nloop API；iCloud 仍走 nloop',
    detail: 'Outlook/Hotmail 四列账号会优先走 Microsoft 实时收件；iCloud 和非四列邮箱保持 nloop 原逻辑。',
    tone: 'fast',
  },
  outlook_email_api: {
    providerKey: 'outlook_email_api',
    title: 'outlookEmail API',
    mode: '外部 API 取件',
    fallback: '由 outlookEmail 服务端决定收件策略',
    detail: '当前前端任务只调用外部 outlookEmail API，不会强制切换到本地 Microsoft IMAP IDLE。',
    tone: 'external',
  },
}

const RULE_ALIASES: Record<string, string> = {
  local_ms: 'local_ms_pool',
  local_ms_pool: 'local_ms_pool',
  faka98: 'faka98_outlook',
  faka98_outlook: 'faka98_outlook',
  faka98_outlook_api: 'faka98_outlook',
  faka98_outlook_pool: 'faka98_outlook',
  nloop: 'nloop_mailbox',
  nloop_mailbox: 'nloop_mailbox',
  outlook_email: 'outlook_email_api',
  outlook_email_api: 'outlook_email_api',
}

export function getMailboxReceiveRule(providerKey?: string): MailboxReceiveRule | null {
  const key = String(providerKey || '').trim()
  return RULES[RULE_ALIASES[key] || key] || null
}

export function getMailboxReceiveRuleForProvider(provider?: MailboxProviderLike | null): MailboxReceiveRule | null {
  return getMailboxReceiveRule(provider?.provider_key || provider?.value)
}

export function hasFastMailboxReceiveRule(providerKey?: string) {
  return getMailboxReceiveRule(providerKey)?.tone === 'fast'
}

function ruleToneClass(rule: MailboxReceiveRule) {
  if (rule.tone === 'fast') {
    return {
      badge: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-500',
      card: 'border-emerald-500/20 bg-emerald-500/10',
    }
  }
  if (rule.tone === 'external') {
    return {
      badge: 'border-sky-500/25 bg-sky-500/10 text-sky-500',
      card: 'border-sky-500/20 bg-sky-500/10',
    }
  }
  return {
    badge: 'border-[var(--border)] bg-[var(--bg-hover)] text-[var(--text-muted)]',
    card: 'border-[var(--border)] bg-[var(--bg-hover)]',
  }
}

export function MailboxReceiveRuleBadge({ providerKey, className }: { providerKey?: string; className?: string }) {
  const rule = getMailboxReceiveRule(providerKey)
  if (!rule) return null
  const tone = ruleToneClass(rule)
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium',
        tone.badge,
        className,
      )}
      title={`${rule.mode}；${rule.fallback}`}
    >
      {rule.tone === 'fast' ? '快速收件' : '收件规则'}
    </span>
  )
}

export function MailboxReceiveRuleInline({ providerKey, className }: { providerKey?: string; className?: string }) {
  const rule = getMailboxReceiveRule(providerKey)
  if (!rule) return null
  return (
    <div className={cn('mt-1 text-xs leading-relaxed text-[var(--text-muted)]', className)}>
      <span className="font-medium text-[var(--text-secondary)]">收件方式：</span>
      {rule.mode}；{rule.fallback}
    </div>
  )
}

export function MailboxReceiveRuleCallout({
  providerKey,
  title = '当前收件规则',
  className,
}: {
  providerKey?: string
  title?: string
  className?: string
}) {
  const rule = getMailboxReceiveRule(providerKey)
  if (!rule) return null
  const tone = ruleToneClass(rule)
  return (
    <div className={cn('rounded-xl border px-3 py-2.5 text-xs leading-relaxed', tone.card, className)}>
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <span className="font-semibold text-[var(--text-primary)]">{title}</span>
        <MailboxReceiveRuleBadge providerKey={providerKey} />
      </div>
      <div className="text-[var(--text-secondary)]">{rule.title}：{rule.mode}</div>
      <div className="mt-0.5 text-[var(--text-muted)]">{rule.fallback}</div>
      <div className="mt-1 text-[var(--text-muted)]">{rule.detail}</div>
    </div>
  )
}

export function MailboxReceiveRulesOverview({ className }: { className?: string }) {
  const rules = [RULES.local_ms_pool, RULES.faka98_outlook, RULES.nloop_mailbox, RULES.outlook_email_api]
  return (
    <div className={cn('grid gap-2 xl:grid-cols-2', className)}>
      {rules.map(rule => {
        const tone = ruleToneClass(rule)
        return (
          <div key={rule.providerKey} className={cn('rounded-xl border px-3 py-2 text-xs leading-relaxed', tone.card)}>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="min-w-0 flex-1 truncate font-semibold text-[var(--text-primary)]" title={rule.title}>
                {rule.title}
              </span>
              <MailboxReceiveRuleBadge providerKey={rule.providerKey} />
            </div>
            <div className="mt-1 text-[var(--text-secondary)]">{rule.mode}</div>
            <div className="mt-0.5 text-[var(--text-muted)]">{rule.fallback}</div>
            <details className="group mt-1">
              <summary className="cursor-pointer select-none text-[11px] font-medium text-[var(--accent)] outline-none transition-colors hover:text-[var(--accent-hover)]">
                查看细节
              </summary>
              <div className="mt-1 text-[var(--text-muted)]">{rule.detail}</div>
            </details>
          </div>
        )
      })}
    </div>
  )
}
