import { CheckCircle2, Clock3, XCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { getEffectiveLivenessStatus, getLivenessBadgeClass, getLivenessLabel, type EmailGroupItem } from '../model'

export function LivenessStatusBadge({ item }: { item: EmailGroupItem }) {
  const status = getEffectiveLivenessStatus(item)
  const Icon = status === 'alive' ? CheckCircle2 : status === 'dead' ? XCircle : Clock3
  return (
    <span className={cn('inline-flex items-center rounded-full border px-2 py-1 text-xs font-medium', getLivenessBadgeClass(item))}>
      <Icon className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
      {getLivenessLabel(item)}
    </span>
  )
}
