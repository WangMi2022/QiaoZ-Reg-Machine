import type { HTMLAttributes, ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

type SectionCardProps = {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  contentClassName?: string
  padded?: boolean
}

export function SectionCard({
  title,
  description,
  actions,
  children,
  className,
  contentClassName,
  padded = true,
}: SectionCardProps) {
  const hasHeader = title || description || actions
  return (
    <section className={cn('section-card', className)}>
      {hasHeader ? (
        <div className="section-card-header">
          <div className="min-w-0">
            {title ? <h2 className="section-card-title">{title}</h2> : null}
            {description ? <p className="section-card-description">{description}</p> : null}
          </div>
          {actions ? <div className="section-card-actions">{actions}</div> : null}
        </div>
      ) : null}
      <div className={cn(padded && 'section-card-content', contentClassName)}>
        {children}
      </div>
    </section>
  )
}

type PageToolbarProps = {
  title?: ReactNode
  description?: ReactNode
  badges?: ReactNode
  actions?: ReactNode
  className?: string
}

export function PageToolbar({ title, description, badges, actions, className }: PageToolbarProps) {
  return (
    <div className={cn('page-toolbar', className)}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {title ? <h2 className="page-toolbar-title">{title}</h2> : null}
          {badges}
        </div>
        {description ? <p className="page-toolbar-description">{description}</p> : null}
      </div>
      {actions ? <div className="page-toolbar-actions">{actions}</div> : null}
    </div>
  )
}

type MetricGridProps = {
  children: ReactNode
  className?: string
}

export function MetricGrid({ children, className }: MetricGridProps) {
  return <div className={cn('metric-grid grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4', className)}>{children}</div>
}

type KpiCardProps = {
  label: ReactNode
  value: ReactNode
  icon?: LucideIcon
  tone?: string
  hint?: ReactNode
  className?: string
}

export function KpiCard({ label, value, icon: Icon, tone = 'text-[var(--accent)]', hint, className }: KpiCardProps) {
  return (
    <div className={cn('kpi-card', className)}>
      <div className="min-w-0">
        <div className="kpi-label">{label}</div>
        <div className="kpi-value">{value}</div>
        {hint ? <div className="kpi-hint">{hint}</div> : null}
      </div>
      {Icon ? (
        <div className="kpi-icon">
          <Icon className={cn('h-5 w-5', tone)} />
        </div>
      ) : null}
    </div>
  )
}

type StateNoticeProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode
  tone?: 'default' | 'info' | 'warning' | 'danger' | 'success'
}

export function StateNotice({ children, tone = 'default', className, ...props }: StateNoticeProps) {
  return <div className={cn('state-notice', `state-notice-${tone}`, className)} {...props}>{children}</div>
}
