import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Footer, SiteHeader } from '@/components/public'

export default function NotFound() {
  useEffect(() => {
    document.title = 'Страница не найдена — Shine project'
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  return (
    <>
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="missing-page">
        <div className="site-shell">
          <div className="missing-page-copy">
            <span className="missing-page-code">404</span>
            <h1 className="font-serif">Страница не найдена</h1>
            <p>Ссылка могла устареть. Выберите ресторан или оставьте заявку на мероприятие.</p>
            <div className="flex flex-wrap gap-3">
              <Link to="/#restaurants" className="site-button site-button-paper">Выбрать ресторан</Link>
              <Link to="/booking" className="site-text-link inline-flex min-h-11 items-center px-2 text-sm">Открыть бронирование</Link>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  )
}
