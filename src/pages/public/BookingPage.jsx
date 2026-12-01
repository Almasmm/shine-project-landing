import { useEffect } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import EventBooking from './EventBooking'
import { Footer, SiteHeader } from '@/components/public'

export default function BookingPage() {
  const { state } = useLocation()
  useEffect(() => {
    document.title = 'Бронирование зала — Shine project'
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  return (
    <>
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="booking-page">
        <div className="site-shell booking-intro">
          <Link to={{ pathname: '/', search: state?.selectionSearch, hash: '#restaurants' }} className="booking-back">
            <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />
            Рестораны и залы
          </Link>
          <div className="booking-intro-title">
            <h1 className="font-serif">Бронирование зала</h1>
            <p>Администратор уточнит, свободен ли зал, и рассчитает смету.</p>
          </div>
        </div>
        <EventBooking />
      </main>
      <Footer />
    </>
  )
}
