import { useLocation } from 'react-router-dom'
import { Bell, ChevronRight, CircleHelp, Languages, Menu, Search, UserRound } from 'lucide-react'
import { getPageLabel } from '@/config/navigation'
import { useI18n } from '@/lib/i18n-context'

type TopNavbarProps = {
  collapsed: boolean
  setCollapsed: (value: boolean) => void
}

export function TopNavbar({ collapsed, setCollapsed }: TopNavbarProps) {
  const { t, toggleLanguage } = useI18n()
  const location = useLocation()
  const title = getPageLabel(location.pathname, t)

  return (
    <header className="newapi-navbar">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className="newapi-icon-btn"
          aria-label={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
          title={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
        >
          <Menu className="h-4 w-4" />
        </button>
        <div className="hidden min-w-0 items-center gap-2 text-xs text-[var(--text-muted)] md:flex">
          <span>控制台</span>
          <ChevronRight className="h-4 w-4" />
          <span className="truncate font-medium text-[var(--text-heading)]">{title}</span>
        </div>
      </div>

      <label className="newapi-search" aria-label="Search">
        <Search className="h-4 w-4 text-[var(--text-muted)]" />
        <input
          aria-label="Search"
          placeholder="搜索账号、任务或设置..."
          className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-[var(--text-muted)]"
        />
      </label>

      <div className="flex items-center gap-1.5">
        <button type="button" onClick={toggleLanguage} className="newapi-icon-btn" title={t('sidebar.languageToggle')} aria-label={t('sidebar.languageToggle')}>
          <Languages className="h-4 w-4" />
        </button>
        <button type="button" className="newapi-icon-btn" aria-label="帮助">
          <CircleHelp className="h-4 w-4" />
        </button>
        <button type="button" className="newapi-icon-btn" aria-label="通知">
          <Bell className="h-4 w-4" />
        </button>
        <button type="button" className="newapi-avatar-btn" aria-label="用户">
          <UserRound className="h-4 w-4" />
        </button>
      </div>
    </header>
  )
}
