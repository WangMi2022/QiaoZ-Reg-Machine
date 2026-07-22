import type { LucideIcon } from 'lucide-react'
import { KpiCard } from '@/components/layout/PageBlocks'
import { Badge } from '@/components/ui/badge'
import type { MailboxCheckResult } from '../model'

export function MailboxStatCard({
  label,
  value,
  icon: Icon,
  tone = 'default',
}: {
  label: string
  value: number | string
  icon: LucideIcon
  tone?: 'default' | 'success' | 'danger' | 'warning'
}) {
  const toneClass = tone === 'success'
    ? 'text-emerald-500'
    : tone === 'danger'
      ? 'text-red-500'
      : tone === 'warning'
        ? 'text-amber-500'
        : 'text-[var(--accent)]'
  return (
    <KpiCard label={label} value={value} icon={Icon} tone={toneClass} />
  )
}

export function MailboxStatusBadge({ result }: { result: MailboxCheckResult }) {
  if (result.status === 'alive') return <Badge variant="success">存活</Badge>
  if (result.status === 'unsupported') return <Badge variant="warning">缺配置</Badge>
  if (result.status === 'unknown') return <Badge variant="warning">未知</Badge>
  return <Badge variant="danger">失效</Badge>
}
