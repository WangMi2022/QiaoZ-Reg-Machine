export function BrandLogo({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="newapi-logo-mark" aria-hidden="true">
        <span>G</span>
      </div>
      {!collapsed && (
        <span className="truncate text-[1.22rem] font-bold tracking-[-0.02em] text-[var(--text-heading)]">
          GPT注册机
        </span>
      )}
    </div>
  )
}
