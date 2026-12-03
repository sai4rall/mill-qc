import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import type { Lang } from '../lib/types'
import en from './en'
import hi from './hi'
import te from './te'

export const LANGUAGES: ReadonlyArray<{ id: Lang; label: string; short: string }> = [
  { id: 'en', label: 'English', short: 'EN' },
  { id: 'te', label: 'తెలుగు', short: 'తె' },
  { id: 'hi', label: 'हिन्दी', short: 'हि' },
]

const LANG_KEY = 'pf.lang'

export function isLang(value: unknown): value is Lang {
  return value === 'en' || value === 'te' || value === 'hi'
}

function storedLang(): Lang {
  try {
    const v = localStorage.getItem(LANG_KEY)
    return isLang(v) ? v : 'en'
  } catch {
    return 'en'
  }
}

export const resources = {
  en: { translation: en },
  te: { translation: te },
  hi: { translation: hi },
} as const

void i18n.use(initReactI18next).init({
  resources,
  lng: storedLang(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
})

function reflect(lang: string) {
  document.documentElement.lang = lang
  try {
    localStorage.setItem(LANG_KEY, lang)
  } catch {
    // ignore
  }
}

reflect(i18n.language)
i18n.on('languageChanged', reflect)

export default i18n
