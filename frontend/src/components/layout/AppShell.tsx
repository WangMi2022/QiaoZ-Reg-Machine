import { useEffect, useState } from 'react'
import UpdateBanner from '@/components/UpdateBanner'
import type { ThemeMode } from '@/hooks/use-theme-mode'
import { AppRoutes } from '@/routes/AppRoutes'
import { Sidebar } from './Sidebar'
import { TopNavbar } from './TopNavbar'

type AppShellProps = {
  theme: ThemeMode
  setTheme: (theme: string) => void
  toggleTheme: () => void
}

export function AppShell({ theme, setTheme, toggleTheme }: AppShellProps) {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar-collapsed') === 'true')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  useEffect(() => {
    localStorage.setItem('sidebar-collapsed', String(collapsed))
  }, [collapsed])

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        跳到主要内容
      </a>
      <Sidebar
        theme={theme}
        toggleTheme={toggleTheme}
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        mobileOpen={mobileNavOpen}
        onMobileClose={() => setMobileNavOpen(false)}
      />
      <div className="app-main">
        <TopNavbar
          collapsed={collapsed}
          setCollapsed={setCollapsed}
          onOpenMobileNav={() => setMobileNavOpen(true)}
        />
        <UpdateBanner />
        <main id="main-content" className="app-workspace">
          <div className="newapi-content-stack">
            <AppRoutes theme={theme} setTheme={setTheme} />
          </div>
        </main>
      </div>
    </div>
  )
}
