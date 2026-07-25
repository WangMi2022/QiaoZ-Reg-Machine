import { Link, useLocation } from 'react-router-dom'
import { Bell, Menu, PanelLeftClose, Settings2 } from 'lucide-react'
import { getPageLabel, getPageSection } from '@/config/navigation'
import { useI18n } from '@/lib/use-i18n'
import { GlobalSearch } from './GlobalSearch'

type TopNavbarProps = {
  collapsed: boolean
  setCollapsed: (value: boolean) => void
  onOpenMobileNav: () => void
}

export function TopNavbar({ collapsed, setCollapsed, onOpenMobileNav }: TopNavbarProps) {
  const { t } = useI18n()
  const location = useLocation()
  const title = getPageLabel(location.pathname, t)
  const section = getPageSection(location.pathname)

  return (
    <header className="newapi-navbar">
      <div className="navbar-leading">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="newapi-icon-btn navbar-mobile-menu"
          aria-label="打开资源导航"
          title="打开资源导航"
        >
          <Menu className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className="newapi-icon-btn navbar-desktop-menu"
          aria-label={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
          title={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
        >
          {collapsed ? <Menu className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
        <div className="navbar-context">
          <span>{section}</span>
          <strong>{title}</strong>
        </div>
      </div>

      <GlobalSearch />

      <div className="navbar-actions">
        <Link to="/history" className="navbar-status" aria-label="查看任务历史">
          <span className="navbar-status-dot" />
          <span>系统正常</span>
        </Link>
        <Link to="/history" className="newapi-icon-btn" aria-label="任务通知" title="任务通知">
          <Bell className="h-4 w-4" />
        </Link>
        <Link to="/settings/general" className="newapi-icon-btn" aria-label="系统设置" title="系统设置">
          <Settings2 className="h-4 w-4" />
        </Link>
        <Link to="/settings/about" className="newapi-avatar-btn" aria-label="关于 QiaoZ" title="关于 QiaoZ">QZ</Link>
      </div>
    </header>
  )
}
