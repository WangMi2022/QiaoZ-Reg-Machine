import { useCallback, useEffect, useState } from 'react'
import { BrowserRouter } from 'react-router-dom'
import { LoginScreen } from '@/components/auth/LoginScreen'
import { AppErrorBoundary } from '@/components/feedback/AppErrorBoundary'
import { AppShell } from '@/components/layout/AppShell'
import { useThemeMode } from '@/hooks/use-theme-mode'
import type { ThemeMode } from '@/hooks/use-theme-mode'
import { I18nProvider } from '@/lib/i18n-context'
import { useI18n } from '@/lib/use-i18n'
import { checkAuthRequirement, hasAuthToken } from '@/features/auth'

function LoadingScreen() {
  const { t } = useI18n()
  return (
    <div className="flex h-screen items-center justify-center bg-[var(--bg-base)] text-sm text-[var(--text-muted)]">
      <div className="flex items-center gap-3 rounded-lg bg-[var(--bg-card)] px-5 py-3 shadow-[var(--shadow-card)]">
        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[var(--accent)]" />
        {t('app.loading')}
      </div>
    </div>
  )
}

function AppContent() {
  const { theme, setTheme, toggleTheme } = useThemeMode()
  const [authState, setAuthState] = useState<'loading' | 'open' | 'locked' | 'authed'>('loading')
  const setThemeFromSettings = useCallback((nextTheme: string) => {
    const normalized: ThemeMode = nextTheme === 'dark' || nextTheme === 'system' ? nextTheme : 'light'
    setTheme(normalized)
  }, [setTheme])

  useEffect(() => {
    checkAuthRequirement()
      .then((data) => {
        if (!data.required) setAuthState('open')
        else if (hasAuthToken()) setAuthState('authed')
        else setAuthState('locked')
      })
      .catch(() => setAuthState('open'))
  }, [])

  if (authState === 'loading') return <LoadingScreen />
  if (authState === 'locked') return <LoginScreen onLogin={() => setAuthState('authed')} />

  return (
    <BrowserRouter>
      <AppErrorBoundary>
        <AppShell theme={theme} setTheme={setThemeFromSettings} toggleTheme={toggleTheme} />
      </AppErrorBoundary>
    </BrowserRouter>
  )
}

export default function App() {
  return (
    <I18nProvider>
      <AppContent />
    </I18nProvider>
  )
}
