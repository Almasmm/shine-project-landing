import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { KZ } from './i18n-kz'

/*
 * Интерфейс на двух языках (§8): русский и казахский.
 *
 * Gettext-подход: ключ словаря — русская строка как есть. t('Забронировать')
 * возвращает казахский перевод в режиме kz и саму строку в режиме ru.
 * Непереведенная строка всегда безопасно падает обратно на русский.
 * Контент из БД (описания ресторанов, названия блюд) — данные, не интерфейс:
 * он показывается на языке ввода.
 */

const I18nContext = createContext({ locale: 'ru', setLocale: () => {}, t: (s) => s })

/*
 * Текущая локаль на уровне модуля — для tr() вне хуков (глубокие
 * компоненты, ui-kit, колбэки). Провайдер оборачивает все приложение,
 * поэтому смена локали перерисовывает поддерево и tr() пересчитывается.
 */
let currentLocale = localStorage.getItem('locale') === 'kz' ? 'kz' : 'ru'

/** Перевод без хука: tr('Строка') / tr('Всего {n}', { n: 5 }). */
export function tr(str, vars) {
  let out = currentLocale === 'kz' ? (KZ[str] ?? str) : str
  if (vars) {
    for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, v)
  }
  return out
}

export function I18nProvider({ children }) {
  const [locale, setLocaleState] = useState(() => localStorage.getItem('locale') === 'kz' ? 'kz' : 'ru')

  useEffect(() => {
    currentLocale = locale
    localStorage.setItem('locale', locale)
    document.documentElement.lang = locale === 'kz' ? 'kk' : 'ru'
  }, [locale])

  const setLocale = useCallback((l) => {
    const v = l === 'kz' ? 'kz' : 'ru'
    currentLocale = v // синхронно, до перерисовки поддерева — иначе tr() отстает на рендер
    setLocaleState(v)
  }, [])

  const t = useCallback(
    (str, vars) => {
      let out = locale === 'kz' ? (KZ[str] ?? str) : str
      if (vars) {
        for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, v)
      }
      return out
    },
    [locale]
  )

  return <I18nContext.Provider value={{ locale, setLocale, t }}>{children}</I18nContext.Provider>
}

export function useI18n() {
  return useContext(I18nContext)
}

/** Переключатель RU / QAZ — публичный сайт и дашборд. */
export function LangSwitch({ dark = false, className = '' }) {
  const { locale, setLocale } = useI18n()

  const base = 'cursor-pointer px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] transition-colors'
  const active = dark ? 'text-[#C9A84C]' : 'text-gold-dark'
  const idle = dark ? 'text-white/50 hover:text-white' : 'text-stone hover:text-espresso'

  return (
    <span className={`inline-flex items-center ${className}`}>
      <button className={`${base} ${locale === 'ru' ? active : idle}`} onClick={() => setLocale('ru')}>Рус</button>
      <span className={dark ? 'text-white/30' : 'text-stone/40'}>·</span>
      <button className={`${base} ${locale === 'kz' ? active : idle}`} onClick={() => setLocale('kz')}>Қаз</button>
    </span>
  )
}
