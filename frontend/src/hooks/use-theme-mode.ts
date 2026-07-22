import { useCallback, useEffect } from 'react'
import { usePersistentState } from '@/hooks/use-persistent-state'

export type ThemeMode = 'light' | 'dark' | 'system'

function normalizeTheme(value: string | null): ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system' ? value : 'light'
}

function resolveTheme(theme: ThemeMode) {
  if (theme !== 'system') return theme
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

export function useThemeMode() {
  const [theme, setTheme] = usePersistentState<ThemeMode>('theme', 'light', String, normalizeTheme)

  useEffect(() => {
    const applyTheme = () => {
      const effective = resolveTheme(theme)
      document.documentElement.classList.toggle('light', effective === 'light')
    }

    applyTheme()
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const handler = () => {
      if (theme === 'system') applyTheme()
    }
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [theme])

  const toggleTheme = useCallback(() => {
    setTheme(current => (current === 'dark' ? 'light' : current === 'light' ? 'system' : 'dark'))
  }, [setTheme])

  return { theme, setTheme, toggleTheme }
}
