import type { LucideIcon } from 'lucide-react'
import { CheckCircle, Clock, Users, XCircle } from 'lucide-react'

export type DashboardStats = {
  total?: number
  by_platform?: Record<string, number>
  by_plan_state?: Record<string, number>
  by_display_status?: Record<string, number>
  by_validity_status?: Record<string, number>
  by_lifecycle_status?: Record<string, number>
}

export type DesktopState = Record<string, unknown> & {
  platform?: string
  display_name?: string
  app_name?: string
  available?: boolean
  installed?: boolean
  configured?: boolean
  running?: boolean
  ready?: boolean
  ready_label?: string
  status_label?: string
  message?: string
}

export type DashboardMetric = {
  key: string
  label: string
  value: number | string
  icon: LucideIcon
  color: string
}

export const PLATFORM_COLORS: Record<string, string> = {
  trae: 'text-blue-400',
  tavily: 'text-purple-400',
  cursor: 'text-emerald-400',
}

export const DASHBOARD_STATUS_VARIANT: Record<string, 'default' | 'success' | 'warning' | 'danger' | 'secondary'> = {
  registered: 'default',
  trial: 'success',
  subscribed: 'success',
  expired: 'warning',
  invalid: 'danger',
  free: 'secondary',
  eligible: 'secondary',
  unknown: 'secondary',
  valid: 'success',
}

export function buildDashboardMetrics(stats: DashboardStats | null, labels: { total: string; trial: string; subscribed: string; invalid: string }): DashboardMetric[] {
  return [
    { key: 'total', label: labels.total, value: stats?.total ?? '-', icon: Users, color: 'text-[var(--text-accent)]' },
    { key: 'trial', label: labels.trial, value: stats?.by_plan_state?.trial ?? 0, icon: Clock, color: 'text-amber-400' },
    { key: 'subscribed', label: labels.subscribed, value: stats?.by_plan_state?.subscribed ?? 0, icon: CheckCircle, color: 'text-emerald-400' },
    { key: 'invalid', label: labels.invalid, value: (stats?.by_display_status?.expired ?? 0) + (stats?.by_validity_status?.invalid ?? 0), icon: XCircle, color: 'text-red-400' },
  ]
}
