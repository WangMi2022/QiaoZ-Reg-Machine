import type { ReactNode } from 'react'
import { Card } from '@/components/ui/card'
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
    <Card className={cn('min-h-0 overflow-hidden p-0 border border-[var(--border)] shadow-sm', className)}>
      <div className="flex h-full min-h-0 flex-col">
        <div className={cn('min-h-0 flex-1 overflow-auto', scrollClassName)}>
          {children}
        </div>
      </div>
    </Card>
  )
}
