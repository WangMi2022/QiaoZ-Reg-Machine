import { createElement, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import {
  getPageDescription,
  getPageIcon,
  getPageLabel,
  getPageSection,
} from '@/config/navigation'
import { useI18n } from '@/lib/use-i18n'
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
  const pageIcon = getPageIcon(location.pathname)

  return (
    <section className={cn('page-scaffold', fixedContent && 'page-scaffold-fixed')}>
      <header className="page-scaffold-header">
        <div className="page-scaffold-heading">
          <div className="page-scaffold-icon" aria-hidden="true">
            {createElement(pageIcon, { className: 'h-4 w-4' })}
          </div>
          <div className="min-w-0">
            <div className="page-breadcrumb">
              <span>控制台</span>
              <ChevronRight className="h-3.5 w-3.5" />
              <span>{section}</span>
            </div>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
        </div>
      </header>

      <div className={cn('page-scaffold-content', fixedContent && 'overflow-hidden')}>
        {children}
      </div>
    </section>
  )
}
