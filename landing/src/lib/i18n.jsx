import { createContext, useContext } from 'react'

const translate = (str, vars) => {
  let out = str
  if (vars) for (const [key, value] of Object.entries(vars)) out = out.replaceAll(`{${key}}`, value)
  return out
}

const I18nContext = createContext({ locale: 'ru', setLocale: () => {}, t: translate })

export function tr(str, vars) { return translate(str, vars) }
export function I18nProvider({ children }) {
  return <I18nContext.Provider value={{ locale: 'ru', setLocale: () => {}, t: translate }}>{children}</I18nContext.Provider>
}
export function useI18n() { return useContext(I18nContext) }
export function LangSwitch() { return null }
