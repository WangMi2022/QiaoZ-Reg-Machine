import { useContext } from 'react'
import { DEFAULT_LANGUAGE, translate } from '@/lib/i18n'
import { I18nContext, type I18nContextValue } from '@/lib/i18n-state'

const FALLBACK_I18N: I18nContextValue = {
  language: DEFAULT_LANGUAGE,
  setLanguage: () => {},
  toggleLanguage: () => {},
  t: (key, params) => translate(key, DEFAULT_LANGUAGE, params),
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext) || FALLBACK_I18N
}
