import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { GOLD, GOLD_DEEP, CREAM, GoldLine, Footer } from '@/components/public'
import { useI18n } from '@/lib/i18n'

/*
 * 404 in the landing language. A dead URL should still feel like the brand
 * and offer the two things a lost guest actually wants: the menu and a table.
 */
export default function NotFound() {
  const { t } = useI18n()
  useEffect(() => {
    document.title = t('Страница не найдена — Shine project')
  }, [t])

  return (
    <div className="flex min-h-screen flex-col" style={{ background: CREAM }}>
      <div className="flex flex-1 items-center justify-center px-6 py-28 text-center">
        <div className="max-w-lg">
          <p className="font-serif text-[72px] font-medium leading-none" style={{ color: GOLD }}>
            404
          </p>
          <h1 className="mt-6 font-serif text-4xl font-medium text-[#1a1917]">{t('Стол не накрыт')}</h1>
          <GoldLine className="mt-7" />
          <p className="mt-7 text-[14.5px] font-light leading-[1.85] text-[#1a1917]/65">
            {t('Такой страницы у нас нет — возможно, ссылка устарела. Вернитесь на главную или перейдите к бронированию события.')}
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/"
              className="px-8 py-4 text-[12px] font-semibold uppercase tracking-[0.16em] text-[#0F0F0F] transition-opacity hover:opacity-90"
              style={{ background: GOLD }}
            >
              {t('На главную')}
            </Link>
            <Link
              to="/#booking"
              className="border px-8 py-4 text-[12px] font-semibold uppercase tracking-[0.16em] transition-colors hover:bg-[#C9A84C] hover:text-[#0F0F0F]"
              style={{ borderColor: GOLD, color: GOLD_DEEP }}
            >
              {t('Забронировать событие')}
            </Link>
          </div>
        </div>
      </div>
      <Footer />
    </div>
  )
}
