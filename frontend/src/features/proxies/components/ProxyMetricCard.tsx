import { KpiCard } from '@/components/layout/PageBlocks'
import type { ProxyMetric } from '../model'

export function ProxyMetricCard({ metric }: { metric: ProxyMetric }) {
  return (
    <KpiCard
      label={metric.label}
      value={metric.value}
      icon={metric.icon}
      tone={metric.tone}
    />
  )
}
