import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'

import {
  LANGUAGE_STORAGE_KEY,
  getStoredLanguage,
  normalizeLanguage,
  translate,
  type Language,
} from '@/lib/i18n'
import { I18nContext, type I18nContextValue } from '@/lib/i18n-state'

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(() => getStoredLanguage())

  const setLanguage = useCallback((nextLanguage: Language) => {
    setLanguageState(normalizeLanguage(nextLanguage))
  }, [])

  const toggleLanguage = useCallback(() => {
    setLanguageState(current => current === 'zh-CN' ? 'en-US' : 'zh-CN')
  }, [])

  useEffect(() => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language)
    document.documentElement.lang = language
  }, [language])

  const value = useMemo<I18nContextValue>(() => ({
    language,
    setLanguage,
    toggleLanguage,
    t: (key, params) => translate(key, language, params),
  }), [language, setLanguage, toggleLanguage])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}
