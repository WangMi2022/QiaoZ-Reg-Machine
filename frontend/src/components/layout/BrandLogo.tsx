import { Blocks } from 'lucide-react'

export function BrandLogo({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="newapi-logo-mark" aria-hidden="true">
        <Blocks className="h-[18px] w-[18px]" />
      </div>
      <span className={collapsed ? 'brand-copy brand-copy-collapsed' : 'brand-copy'}>
        <span className="block truncate text-base font-bold text-[var(--text-heading)]">QiaoZ</span>
        <span className="mt-1 block text-[9px] font-semibold uppercase text-[var(--text-muted)]">Reg Machine</span>
      </span>
    </div>
  )
}
