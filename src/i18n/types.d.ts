import 'i18next'
import type en from './en'

// Makes t('…') type-checked: a key that is not in the English dictionary is a compile error.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation'
    resources: { translation: typeof en }
    returnNull: false
  }
}
