import { KpiCard } from '@/components/layout/PageBlocks'
import type { TaskMetric } from '../model'

export function TaskMetricCard({ metric }: { metric: TaskMetric }) {
  return (
    <KpiCard
      label={metric.label}
      value={metric.value}
      icon={metric.icon}
      tone={metric.tone}
    />
  )
}
