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

  useEffect(() => {
    localStorage.setItem('sidebar-collapsed', String(collapsed))
  }, [collapsed])

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--bg-base)]">
      <a href="#main-content" className="skip-link">
        跳到主要内容
      </a>
      <Sidebar theme={theme} toggleTheme={toggleTheme} collapsed={collapsed} setCollapsed={setCollapsed} />
      <main id="main-content" className="min-w-0 flex-1 overflow-y-auto">
        <div className="w-full min-w-0 px-3 py-3 sm:px-4 lg:px-5">
          <TopNavbar collapsed={collapsed} setCollapsed={setCollapsed} />
          <UpdateBanner />
          <div className="newapi-content-stack">
            <AppRoutes theme={theme} setTheme={setTheme} />
          </div>
        </div>
      </main>
    </div>
  )
}
