import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function DataTableShell({
  children,
  className,
  scrollClassName,
}: {
  children: ReactNode
  className?: string
  scrollClassName?: string
}) {
  return (
    <section className={cn('data-table-shell min-h-0 overflow-hidden', className)}>
      <div className="flex h-full min-h-0 flex-col">
        <div className={cn('min-h-0 flex-1 overflow-auto', scrollClassName)}>
          {children}
        </div>
      </div>
    </section>
  )
}
