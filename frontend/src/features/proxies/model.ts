import type { LucideIcon } from 'lucide-react'
import { Activity, CircleOff, Globe2, ShieldCheck } from 'lucide-react'

export type ProxyRecord = {
  id: number
  url: string
  region?: string
  is_active?: boolean
  success_count?: number
  fail_count?: number
}

export type ProxyMetric = {
  key: string
  label: string
  value: number
  icon: LucideIcon
  tone: string
}

export function getProxyStats(proxies: ProxyRecord[]) {
  return {
    total: proxies.length,
    active: proxies.filter((item) => item.is_active).length,
    success: proxies.reduce((sum, item) => sum + Number(item.success_count || 0), 0),
    fail: proxies.reduce((sum, item) => sum + Number(item.fail_count || 0), 0),
  }
}

export function buildProxyMetrics(proxies: ProxyRecord[], labels: { count: string; enabled: string; success: string; fail: string }): ProxyMetric[] {
  const stats = getProxyStats(proxies)
  return [
    { key: 'count', label: labels.count, value: stats.total, icon: Globe2, tone: 'text-[var(--accent)]' },
    { key: 'enabled', label: labels.enabled, value: stats.active, icon: ShieldCheck, tone: 'text-emerald-400' },
    { key: 'success', label: labels.success, value: stats.success, icon: Activity, tone: 'text-[var(--accent)]' },
    { key: 'fail', label: labels.fail, value: stats.fail, icon: CircleOff, tone: 'text-red-400' },
  ]
}
