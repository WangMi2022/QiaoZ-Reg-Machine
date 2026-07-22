import { apiFetch } from '@/lib/utils'
import type { DashboardStats, DesktopState } from './model'

export function getDashboardStats(): Promise<DashboardStats> {
  return apiFetch('/accounts/stats') as Promise<DashboardStats>
}

export function getDesktopState(platform: string): Promise<DesktopState> {
  return apiFetch(`/platforms/${platform}/desktop-state`) as Promise<DesktopState>
}
