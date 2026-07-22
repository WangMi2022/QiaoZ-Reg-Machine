import {
  WORKSPACE_EMAIL_TYPE_LABELS,
  WORKSPACE_EMAIL_TYPES,
  type WorkspaceEmailType,
} from '@/lib/workspace-ids'

export type EmailTypeFilter = WorkspaceEmailType | 'all'

export const WORKSPACE_EMAIL_TYPE_OPTIONS = WORKSPACE_EMAIL_TYPES.map((type) => ({
  value: type,
  label: WORKSPACE_EMAIL_TYPE_LABELS[type],
}))

export const WORKSPACE_EMAIL_TYPE_BADGE_CLASS: Record<WorkspaceEmailType, string> = {
  third_party: 'border-slate-500/25 bg-slate-500/10 text-slate-500',
  gmail: 'border-red-500/25 bg-red-500/10 text-red-500',
  hotline: 'border-orange-500/25 bg-orange-500/10 text-orange-500',
  outlook: 'border-blue-500/25 bg-blue-500/10 text-blue-500',
  icloud: 'border-sky-500/25 bg-sky-500/10 text-sky-500',
}

export function getWorkspaceEmailTypeLabel(type: WorkspaceEmailType) {
  return WORKSPACE_EMAIL_TYPE_LABELS[type] || type
}
