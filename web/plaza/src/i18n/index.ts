import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

import zh from './zh.json'

void i18n.use(initReactI18next).init({
  resources: {
    zh: zh as { translation: Record<string, string> },
  },
  lng: 'zh',
  fallbackLng: 'zh',
  interpolation: { escapeValue: false },
})

export default i18n