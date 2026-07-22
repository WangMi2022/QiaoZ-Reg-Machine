import { KpiCard } from '@/components/layout/PageBlocks'
import type { DashboardMetric } from '../model'

export function DashboardMetricCard({ metric }: { metric: DashboardMetric }) {
  return (
    <KpiCard
      label={metric.label}
      value={metric.value}
      icon={metric.icon}
      tone={metric.color}
    />
  )
}
