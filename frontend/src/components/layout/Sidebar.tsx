import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  ChevronDown,
  ChevronRight,
  Languages,
  Monitor,
  Moon,
  PanelLeft,
  PanelLeftClose,
  Sun,
  X,
} from 'lucide-react'
import {
  NAV_GROUPS,
  getNavLabel,
  isNavItemActive,
  type NavGroup,
  type NavItem,
} from '@/config/navigation'
import { useI18n } from '@/lib/use-i18n'
import { cn } from '@/lib/utils'
import type { ThemeMode } from '@/hooks/use-theme-mode'
import { BrandLogo } from './BrandLogo'

type SidebarProps = {
  theme: ThemeMode
  toggleTheme: () => void
  collapsed: boolean
  setCollapsed: (value: boolean) => void
  mobileOpen: boolean
  onMobileClose: () => void
}

const SIDEBAR_GROUP_STORAGE_KEY = 'sidebar-collapsed-groups-v3'
const ALL_SIDEBAR_GROUP_KEYS = [
  ...NAV_GROUPS.map(group => `main:${group.id}`),
]

function createDefaultCollapsedGroups() {
  return new Set(['main:settings-system', 'main:settings-config', 'main:settings-resources'])
}

function readCollapsedGroups() {
  try {
    const raw = localStorage.getItem(SIDEBAR_GROUP_STORAGE_KEY)
    if (!raw) return null
    const list = JSON.parse(raw)
    if (!Array.isArray(list)) return null
    return new Set(list.filter((item): item is string => typeof item === 'string' && ALL_SIDEBAR_GROUP_KEYS.includes(item)))
  } catch {
    return null
  }
}

function SidebarLink({
  item,
  collapsed,
  active,
  onNavigate,
}: {
  item: NavItem
  collapsed: boolean
  active: boolean
  onNavigate: () => void
}) {
  const { t } = useI18n()
  const Icon = item.icon
  const label = getNavLabel(item, t)

  return (
    <NavLink
      to={item.path}
      title={collapsed ? label : item.description || label}
      aria-label={label}
      data-tooltip={collapsed ? label : undefined}
      onClick={onNavigate}
      className={cn(
        'sidebar-nav-link group',
        active && 'sidebar-nav-link-active',
        collapsed && 'sidebar-nav-link-collapsed',
      )}
    >
      <Icon className={cn('sidebar-nav-icon', active && 'sidebar-nav-icon-active')} />
      <span className="sidebar-nav-text min-w-0 flex-1 truncate">
        <span className="block truncate">{label}</span>
        {item.description ? (
          <span className="sidebar-nav-description">
            {item.description}
          </span>
        ) : null}
      </span>
    </NavLink>
  )
}

export function Sidebar({ theme, toggleTheme, collapsed, setCollapsed, mobileOpen, onMobileClose }: SidebarProps) {
  const { t, toggleLanguage } = useI18n()
  const location = useLocation()
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => readCollapsedGroups() ?? createDefaultCollapsedGroups())

  useEffect(() => {
    localStorage.setItem(SIDEBAR_GROUP_STORAGE_KEY, JSON.stringify([...collapsedGroups]))
  }, [collapsedGroups])

  const toggleGroup = (key: string) => {
    setCollapsedGroups(current => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const renderGroup = ({
    group,
    label,
    active,
    children,
  }: {
    group: NavGroup
    label: string
    active: boolean
    children: NavItem[]
  }) => {
    const groupKey = `main:${group.id}`
    const isOpen = active || !collapsedGroups.has(groupKey)
    const GroupIcon = group.icon || children[0]?.icon

    return (
      <div key={group.id} className={cn('sidebar-group', active && 'sidebar-group-active')}>
        <button
          type="button"
          className={cn(
            'sidebar-group-toggle',
            active && 'sidebar-group-toggle-active',
            collapsed && 'sidebar-group-toggle-collapsed',
          )}
          onClick={() => toggleGroup(groupKey)}
          aria-expanded={isOpen}
          title={collapsed ? label : group.description || label}
          data-tooltip={collapsed ? label : undefined}
        >
          {GroupIcon ? <GroupIcon className="sidebar-group-icon" aria-hidden="true" /> : null}
          <span className="sidebar-group-text min-w-0 flex-1">
            <span className="block truncate">{label}</span>
            {group.description ? <span className="sidebar-group-description">{group.description}</span> : null}
          </span>
          {isOpen ? <ChevronDown className="sidebar-group-chevron" /> : <ChevronRight className="sidebar-group-chevron" />}
        </button>

        {isOpen ? (
          <div className={cn('sidebar-subnav', collapsed && 'sidebar-subnav-collapsed')}>
            {children.map((item) => (
              <SidebarLink
                key={item.path}
                item={item}
                collapsed={collapsed}
                active={isNavItemActive(location.pathname, item)}
                onNavigate={onMobileClose}
              />
            ))}
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <>
      <button
        type="button"
        className={cn('sidebar-mobile-backdrop', mobileOpen && 'sidebar-mobile-backdrop-open')}
        onClick={onMobileClose}
        aria-label="关闭资源导航"
        tabIndex={mobileOpen ? 0 : -1}
      />
    <aside
      className={cn(
        'newapi-sidebar flex h-screen shrink-0 flex-col border-r border-[var(--border)] bg-[var(--bg-surface)] transition-[width] duration-200 ease-out',
        collapsed ? 'newapi-sidebar-collapsed w-[72px]' : 'w-[286px]',
        mobileOpen && 'newapi-sidebar-mobile-open',
      )}
      data-state={collapsed ? 'collapsed' : 'expanded'}
    >
      <div className={cn('sidebar-brand-row flex h-[68px] shrink-0 items-center px-5', collapsed && 'justify-center px-3')}>
        <BrandLogo collapsed={collapsed} />
        <button type="button" className="sidebar-mobile-close" onClick={onMobileClose} aria-label="关闭资源导航">
          <X className="h-4 w-4" />
        </button>
      </div>

      <button
        type="button"
        onClick={() => setCollapsed(!collapsed)}
        className="sidebar-edge-toggle"
        aria-expanded={!collapsed}
        aria-label={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
        title={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
      >
        {collapsed ? <PanelLeft className="h-3.5 w-3.5" /> : <PanelLeftClose className="h-3.5 w-3.5" />}
      </button>

      <nav className="sidebar-nav-scroll min-h-0 flex-1 overflow-y-auto overflow-x-visible px-3 pb-4">
        {NAV_GROUPS.map((group) => {
          const active = group.items.some(item => isNavItemActive(location.pathname, item))
          return (
            <div key={group.id}>
              {renderGroup({
                group,
                label: group.label,
                active,
                children: group.items,
              })}
            </div>
          )
        })}
      </nav>

      <div className={cn('sidebar-footer flex shrink-0 border-t border-[var(--border)] px-3 py-3', collapsed ? 'flex-col items-center gap-2' : 'items-center gap-1')}>
        <button
          type="button"
          onClick={toggleTheme}
          className="sidebar-utility-btn"
          aria-label={theme === 'light' ? t('sidebar.theme.toDark') : theme === 'dark' ? t('sidebar.theme.toLight') : t('sidebar.theme.followSystem')}
          title={theme === 'light' ? t('sidebar.theme.toDark') : theme === 'dark' ? t('sidebar.theme.toLight') : t('sidebar.theme.followSystem')}
        >
          {theme === 'light' ? <Moon className="h-4 w-4" /> : theme === 'system' ? <Monitor className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
        </button>
        <span className="sidebar-theme-label min-w-0 flex-1 truncate text-[0.8125rem] text-[var(--text-muted)]">
          {theme === 'light' ? t('sidebar.theme.light') : theme === 'dark' ? t('sidebar.theme.dark') : t('sidebar.theme.system')}
        </span>
        <button
          type="button"
          onClick={toggleLanguage}
          className="sidebar-utility-btn"
          aria-label={t('sidebar.languageToggle')}
          title={t('sidebar.languageToggle')}
        >
          <Languages className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className="sidebar-utility-btn sidebar-collapse-btn"
          aria-expanded={!collapsed}
          aria-label={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
          title={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
        >
          {collapsed ? <PanelLeft className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>
    </aside>
    </>
  )
}
