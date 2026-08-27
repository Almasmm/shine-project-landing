import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useI18n } from '@/lib/i18n'
import EventBooking from './EventBooking'
import {
  GOLD, CREAM, CONTACTS,
  SectionHead, ScrollProgress, Footer, SiteHeader,
} from '@/components/public'

/*
 * Standalone booking page: the six-step widget that used to live in the
 * #booking section of the landing. Reached from every "Забронировать" CTA,
 * with the preselection query the cards carry (?restaurant=1&space=3,
 * ?type=WEDDING&guests=120).
 */

export default function BookingPage() {
  const { t } = useI18n()

  useEffect(() => {
    document.title = t('Забронировать событие — Shine project')
    window.scrollTo(0, 0)
  }, [t])

  return (
    <div style={{ background: CREAM }} className="text-[#1a1917]">
      <ScrollProgress />

      <SiteHeader solid />

      <main className="px-0 pb-24 pt-32">
        <div className="mx-auto mb-2 max-w-2xl px-5 text-center">
          <SectionHead
            label={t('Бронирование')}
            title={t('Забронируйте ваше событие')}
            subtitle={t('Шесть коротких шагов: ресторан, дата, зал и формат. Администратор перезвонит в течение часа, подтвердит свободные дату и зал и рассчитает смету.')}
          />
        </div>

        <EventBooking embedded />

        <p className="mt-6 text-center text-[13px] text-[#1a1917]/55">
          {t('Заявки принимаются ежедневно · дата закрепляется задатком ·')}{' '}
          <span className="whitespace-nowrap">
            <a href={`mailto:${CONTACTS.email}`} className="hover:text-[#1a1917]">{CONTACTS.email}</a>
            {' · '}
            <a href={CONTACTS.phoneHref} className="hover:text-[#1a1917]">{CONTACTS.phone}</a>
          </span>
        </p>

        <p className="mt-10 text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-2 border px-7 py-3.5 text-[12px] font-semibold uppercase tracking-[0.16em] transition-all hover:bg-[#C9A84C] hover:text-[#0F0F0F]"
            style={{ borderColor: GOLD, color: '#8a6d33' }}
          >
            <ArrowLeft className="h-4 w-4" />
            {t('Вернуться на главную')}
          </Link>
        </p>
      </main>

      <Footer />
    </div>
  )
}
