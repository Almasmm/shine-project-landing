import { useEffect, useRef, useState } from 'react'
import { MapPin, Menu, MessageCircle, Phone, X } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { RESTAURANTS } from '@/data/restaurants'

export const BRAND = 'Shine project'
export const BRAND_TAGLINE = 'By Nurakhmetova'
const DASHBOARD_URL = import.meta.env.VITE_DASHBOARD_URL || 'http://localhost:5174'

export const img = (id, width) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=80`

export function EditorialHeading({ children, id }) {
  return (
    <div className="editorial-heading" data-reveal>
      <h2 id={id} className="font-serif">{children}</h2>
      <span className="editorial-rule" aria-hidden="true" />
    </div>
  )
}

export function RestaurantHours({ restaurant }) {
  return (
    <div className="venue-hours">
      <dl aria-label="Часы работы">
        {restaurant.opening_hours.map(([days, hours]) => (
          <div key={days}>
            <dt>{days}</dt>
            <dd className="tabular-nums">{hours}</dd>
          </div>
        ))}
      </dl>
      {restaurant.visit_note && <p className="mt-1">{restaurant.visit_note}</p>}
    </div>
  )
}

const navigation = [
  ['formats', 'Мероприятия'],
  ['gallery', 'Галерея'],
  ['location', 'Контакты'],
]

function Wordmark({ onClick, className = '' }) {
  return (
    <Link to="/" onClick={onClick} className={`site-wordmark ${className}`} aria-label={`${BRAND}, главная`}>
      <span>{BRAND}</span>
      <span className="site-signature">{BRAND_TAGLINE}</span>
    </Link>
  )
}

function RestaurantNavLinks({ currentPath, selectionSearch, onClick }) {
  return RESTAURANTS.map(({ slug, name }) => {
    const path = `/restaurants/${slug}`
    return (
      <Link
        key={slug}
        to={path}
        state={{ selectionSearch }}
        onClick={onClick}
        aria-current={currentPath === path ? 'page' : undefined}
        className="site-nav-link site-venue-link"
      >
        {name}
      </Link>
    )
  })
}

export function SiteHeader({ bookingTo = '/booking', overlay = false }) {
  const { pathname, hash, key, search, state } = useLocation()
  const [scrolled, setScrolled] = useState(false)
  const menu = useRef(null)
  const currentPath = pathname.replace(/\/$/, '')
  const canBook = currentPath !== '/booking'
  const selectionSearch = pathname === '/' ? search : state?.selectionSearch

  useEffect(() => {
    if (!overlay) return
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [overlay])

  useEffect(() => { menu.current?.close() }, [key])

  const closeMenu = () => menu.current.close()
  const sectionTo = (id) => ({ pathname: '/', search: pathname === '/' ? search : '', hash: `#${id}` })

  return (
    <>
      <a className="site-skip-link" href="#main-content">К содержанию</a>
      <header className={`site-header z-40 text-ivory ${overlay ? 'fixed inset-x-0 top-0' : 'sticky top-0'} ${!overlay || scrolled ? 'site-header-solid' : ''}`}>
        <div className="site-shell">
          <div className="site-header-inner">
            <Wordmark />
            <nav aria-label="Основная навигация" className="site-desktop-nav">
              <div className="site-desktop-venues" role="group" aria-label="Рестораны">
                <RestaurantNavLinks currentPath={currentPath} selectionSearch={selectionSearch} />
              </div>
              <div className="site-desktop-sections">
                {navigation.map(([id, name]) => (
                  <Link
                    key={id}
                    to={sectionTo(id)}
                    aria-current={pathname === '/' && hash === `#${id}` ? 'location' : undefined}
                    className="site-nav-link"
                  >
                    {name}
                  </Link>
                ))}
              </div>
            </nav>
            <div className="site-header-actions">
              {canBook && (
                <Link to={bookingTo} state={{ selectionSearch }} className="site-reserve" aria-label="Забронировать зал">
                  <span className="hidden min-[375px]:inline">Забронировать</span>
                  <span className="min-[375px]:hidden">Бронь</span>
                </Link>
              )}
              <button
                type="button"
                aria-label="Открыть меню"
                aria-haspopup="dialog"
                aria-controls="site-nav"
                onClick={() => menu.current.showModal()}
                className="site-menu-toggle"
              >
                <Menu aria-hidden="true" className="size-[22px]" strokeWidth={1.5} />
              </button>
            </div>
          </div>
          <nav aria-label="Рестораны" className="site-mobile-venues">
            <RestaurantNavLinks currentPath={currentPath} selectionSearch={selectionSearch} />
          </nav>
        </div>
      </header>

      <dialog
        ref={menu}
        id="site-nav"
        aria-label="Меню сайта"
        className="site-nav-dialog bg-charcoal text-ivory"
        onClick={(event) => {
          if (event.target === event.currentTarget && event.clientX < event.currentTarget.getBoundingClientRect().left) closeMenu()
        }}
      >
        <div className="flex items-center justify-between gap-4 border-b border-gold/20 pb-5">
          <Wordmark onClick={closeMenu} />
          <button type="button" onClick={closeMenu} aria-label="Закрыть меню" className="cursor-pointer p-2">
            <X aria-hidden="true" className="size-6" strokeWidth={1.5} />
          </button>
        </div>
        <nav aria-label="Рестораны" className="site-drawer-venues mt-3">
          <RestaurantNavLinks currentPath={currentPath} selectionSearch={selectionSearch} onClick={closeMenu} />
        </nav>
        <nav aria-label="Разделы сайта" className="mt-3 grid divide-y divide-white/12">
          {[['restaurants', 'Все залы'], ...navigation, ['faq', 'Вопросы']].map(([id, name]) => (
            <Link key={id} to={sectionTo(id)} onClick={closeMenu} className="py-3 font-serif text-3xl leading-none">{name}</Link>
          ))}
        </nav>
        {canBook && <Link to={bookingTo} state={{ selectionSearch }} onClick={closeMenu} className="site-button mt-6">Забронировать зал</Link>}
      </dialog>
    </>
  )
}

function VenueContactActions({ restaurant }) {
  const { name, phone, phoneHref, gis_url, whatsapp_url } = restaurant
  return (
    <div className="footer-venue-actions">
      <a href={phoneHref} className="footer-venue-phone site-footer-link" aria-label={`Позвонить в ${name} по номеру ${phone}`}>
        <Phone aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.5} />
        <span className="tabular-nums">{phone}</span>
      </a>
      <a href={gis_url} target="_blank" rel="noreferrer" className="site-footer-link" aria-label={`Маршрут в 2ГИС: ${name}`}>
        <MapPin aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.5} />
        <span>Маршрут</span>
      </a>
      <a href={whatsapp_url} target="_blank" rel="noreferrer" className="site-footer-link" aria-label={`Написать в WhatsApp: ${name}`}>
        <MessageCircle aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.5} />
        <span>WhatsApp</span>
      </a>
    </div>
  )
}

export function Footer({ landing = false, restaurant }) {
  const { search } = useLocation()
  return (
    <footer id={landing ? 'location' : restaurant ? 'contacts' : undefined} className="site-footer bg-charcoal text-ivory" aria-label="Адреса и контакты">
      <div className="site-shell">
        {landing ? (
          <>
            <div className="site-footer-intro site-footer-landing-intro" data-reveal>
              <div>
                <h2 className="font-serif text-[clamp(2.7rem,6vw,5rem)] leading-[0.94]">Адреса ресторанов</h2>
                <p className="mt-3 max-w-lg leading-relaxed text-ivory/75">Позвоните или напишите в ресторан, чтобы договориться о просмотре зала.</p>
              </div>
              <Link to="/booking" className="site-button">Оставить заявку</Link>
            </div>
            <div className="site-footer-venues">
              {RESTAURANTS.map((restaurant, index) => (
                <article key={restaurant.slug} className="footer-venue" data-reveal data-reveal-delay={index * 75}>
                  <h3 className="font-serif text-[clamp(2.1rem,4vw,3.1rem)] leading-none">
                    <Link to={`/restaurants/${restaurant.slug}`} className="site-footer-link">{restaurant.name}</Link>
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-ivory/80">{restaurant.address}</p>
                  <div className="mt-3 grow"><RestaurantHours restaurant={restaurant} /></div>
                  <VenueContactActions restaurant={restaurant} />
                </article>
              ))}
            </div>
          </>
        ) : restaurant ? (
          <div className="site-footer-intro site-footer-restaurant">
            <div>
              <h2 className="font-serif text-[clamp(2.4rem,5vw,4.2rem)] leading-none">Контакты {restaurant.name}</h2>
              <p className="mt-3 text-ivory/80">{restaurant.address}</p>
              <div className="mt-3"><RestaurantHours restaurant={restaurant} /></div>
            </div>
            <VenueContactActions restaurant={restaurant} />
          </div>
        ) : (
          <div className="site-footer-intro site-footer-intro-compact">
            <Wordmark />
            <Link to="/#location" className="site-footer-link text-sm">Телефоны и адреса ресторанов</Link>
          </div>
        )}
        <div className="site-footer-bottom">
          {(landing || restaurant) && <Wordmark />}
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {restaurant && <Link to="/#location" className="site-footer-link">Другие рестораны</Link>}
            <Link to={{ pathname: '/', search: landing ? search : '', hash: '#faq' }} className="site-footer-link">Вопросы и ответы</Link>
            <a href={`${DASHBOARD_URL}/login`} className="site-footer-link">Вход для сотрудников</a>
          </div>
          <p className="text-xs leading-relaxed text-ivory/65">© 2026 {BRAND}. Демо-проект</p>
        </div>
      </div>
    </footer>
  )
}
