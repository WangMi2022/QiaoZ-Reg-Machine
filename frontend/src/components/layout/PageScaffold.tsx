import type { ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import {
  getPageDescription,
  getPageIcon,
  getPageLabel,
  getPageSection,
} from '@/config/navigation'
import { useI18n } from '@/lib/i18n-context'
import { cn } from '@/lib/utils'

type PageScaffoldProps = {
  children: ReactNode
  fixedContent?: boolean
}

export function PageScaffold({ children, fixedContent = false }: PageScaffoldProps) {
  const { t } = useI18n()
  const location = useLocation()
  const title = getPageLabel(location.pathname, t)
  const description = getPageDescription(location.pathname)
  const section = getPageSection(location.pathname)
  const Icon = getPageIcon(location.pathname)

  return (
    <section className={cn('page-scaffold', fixedContent && 'page-scaffold-fixed')}>
      <header className="page-scaffold-header">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className="page-scaffold-icon" aria-hidden="true">
            <Icon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="mb-1 hidden items-center gap-1.5 text-xs text-[var(--text-muted)] sm:flex">
              <span>控制台</span>
              <ChevronRight className="h-3.5 w-3.5" />
              <span>{section}</span>
            </div>
            <h1 className="truncate text-lg font-semibold tracking-[-0.03em] text-[var(--text-heading)]">
              {title}
            </h1>
            <p className="mt-0.5 max-w-3xl text-xs leading-5 text-[var(--text-muted)]">
              {description}
            </p>
          </div>
        </div>
      </header>

      <div className={cn('page-scaffold-content', fixedContent && 'overflow-hidden')}>
        {children}
      </div>
    </section>
  )
}
