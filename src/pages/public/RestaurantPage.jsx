import ResponsiveImage from '@/components/public/ResponsiveImage'
import { lazy, Suspense, useEffect, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { restaurantBySlug } from '@/data/restaurants'
import { hallLimits } from '@/lib/utils'
import { money } from '@/lib/format'
import { EditorialHeading, Footer, SiteHeader } from '@/components/public'
import NotFound from './NotFound'

const Lightbox = lazy(() => import('@/components/public/Lightbox'))

function BanquetMenu({ restaurant, bookingTo }) {
  const [menuIndex, setMenuIndex] = useState(0)
  const menus = restaurant.banquet_menus
  const selected = menus[menuIndex]
  const price = Number(selected?.price_per_seat)

  return (
    <section id="menu" aria-labelledby="menu-heading">
      <EditorialHeading id="menu-heading">Банкетное меню</EditorialHeading>
      {menus.length > 1 && (
        <div className="banquet-menu-options" role="group" aria-label="Варианты меню">
          {menus.map((menu, index) => (
            <button key={menu.id} type="button" aria-pressed={menuIndex === index}
              aria-controls="banquet-menu-details" onClick={() => setMenuIndex(index)}>
              {menu.name}
            </button>
          ))}
        </div>
      )}
      <div id="banquet-menu-details" className="banquet-menu-sheet">
        <div className="banquet-menu-summary" aria-live={menus.length > 1 ? 'polite' : undefined}>
          <h3 className="banquet-menu-name font-serif">{selected?.name || restaurant.cuisine}</h3>
          {price > 0 ? (
            <p className="banquet-menu-price">
              <strong className="font-serif">{money(price)}</strong>
              <span>за гостя</span>
            </p>
          ) : <p className="text-sm text-walnut">Стоимость по запросу</p>}
        </div>
        {selected ? (
          <>
            {selected.description && <p className="mt-4 max-w-lg text-walnut">{selected.description}</p>}
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              {(selected.categories || []).map((group) => (
                <div key={group.category} className="border-t border-brass/20 pt-3">
                  <h4 className="font-medium">{group.category}</h4>
                  <ul className="mt-1 space-y-1 text-sm text-walnut">
                    {group.items.map((item, index) => (
                      <li key={index}>{item.name}{item.provided_by === 'client' && ' (от заказчика)'}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <p className="mt-4 max-w-lg text-sm text-walnut">
              Оплата за заявленные места. Обычный стол сервируется двумя тарелками каждого блюда, подиум — одной.
            </p>
          </>
        ) : (
          <p className="mt-4 max-w-md leading-relaxed text-walnut">Укажите дату и число гостей. Администратор согласует состав меню и рассчитает смету.</p>
        )}
        <Link to={`${bookingTo}&type=BANQUET`} className="site-button site-button-paper mt-5 gap-2">
          Запросить меню и смету
          <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.5} />
        </Link>
      </div>
    </section>
  )
}

function HallCard({ hall, bookingTo }) {
  const capacities = hallLimits(hall)

  return (
    <article className="restaurant-hall">
      <ResponsiveImage src={hall.image} sizes="auto, (min-width: 640px) min(47vw, 800px), 95vw" className="aspect-[16/10] w-full object-cover" />
      <h3 className="mt-4 font-serif text-[clamp(1.95rem,3vw,2.6rem)] leading-none">{hall.name}</h3>
      {hall.description && <p className="mt-3 text-sm leading-relaxed text-walnut">{hall.description}</p>}
      <div className="mt-auto pt-5">
        <dl className="restaurant-hall-capacity">
          {capacities.map(({ key, label, text, closed }) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd className={closed ? 'restaurant-hall-unavailable' : 'restaurant-hall-limit'}>
                {closed ? 'Не проводят' : <>{text} <span>гостей</span></>}
              </dd>
            </div>
          ))}
        </dl>
        <Link
          to={`${bookingTo}&space=${hall.id}`}
          aria-label={`Забронировать зал «${hall.name}»`}
          className="restaurant-hall-booking"
        >
          <span>Забронировать зал</span>
          <ArrowUpRight aria-hidden="true" className="size-4" strokeWidth={1.5} />
        </Link>
      </div>
    </article>
  )
}

function RestaurantDetails({ restaurant }) {
  const { pathname, search, hash, key, state } = useLocation()
  const [lightbox, setLightbox] = useState(null)
  const { name, address, phone, phoneHref, gis_url, gis_photos_url, short_description, cover_image, capacity, event_spaces, gallery } = restaurant
  const bookingTo = `/booking?restaurant=${restaurant.id}`
  const sections = [['halls', 'Залы'], ['menu', 'Меню'], ...(gallery.length ? [['gallery', 'Фото']] : []), ['contacts', 'Контакты']]
  const sectionTo = (id) => ({ pathname, search, hash: `#${id}` })

  useEffect(() => {
    document.title = `${restaurant.name} — банкетные залы · Shine project`
    const description = document.querySelector('meta[name="description"]')
    const original = description?.getAttribute('content')
    description?.setAttribute('content', `${restaurant.name}. ${restaurant.short_description} ${restaurant.address}`)
    return () => {
      if (original !== null && original !== undefined) description.setAttribute('content', original)
    }
  }, [restaurant])

  useEffect(() => {
    const target = document.getElementById(hash.slice(1))
    if (target) target.scrollIntoView()
    else window.scrollTo({ top: 0, behavior: 'instant' })
  }, [restaurant, hash, key])

  return (
    <>
      <SiteHeader bookingTo={bookingTo} />
      <main id="main-content" tabIndex={-1}>
        <section aria-labelledby="restaurant-name" className="border-b border-espresso/10 bg-porcelain">
          <div className="site-shell restaurant-intro">
            <div className="restaurant-intro-copy">
              <Link to={{ pathname: '/', search: state?.selectionSearch, hash: '#restaurants' }} className="site-text-link inline-flex min-h-11 items-center text-sm">Все рестораны</Link>
              <h1 id="restaurant-name" className="restaurant-title font-serif">{name}</h1>
              <p className="mt-4 max-w-md leading-relaxed text-walnut">{short_description}</p>
              <p className="editorial-price mt-5 font-serif text-[clamp(1.8rem,3.2vw,2.65rem)] leading-none">
                До {capacity} гостей
              </p>
              <p className="mt-2 text-sm text-walnut">Общая вместимость по данным 2ГИС</p>
              <div className="venue-visit mt-5">
                <a href={gis_url} target="_blank" rel="noreferrer" className="site-text-link">{address}</a>
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
                  <a href={phoneHref} className="site-text-link">{phone}</a>
                  <Link to={sectionTo('contacts')} state={state} className="site-text-link">Часы работы и WhatsApp</Link>
                </div>
              </div>
              <Link to={sectionTo('halls')} state={state} className="site-button site-button-paper mt-6">Выбрать зал</Link>
            </div>
            <figure className="restaurant-intro-figure">
              <ResponsiveImage src={cover_image} priority sizes="(min-width: 1024px) min(51vw, 865px), 95vw"
                frameClassName="restaurant-intro-frame" className="restaurant-intro-image w-full object-cover" />
              <figcaption>
                <span>Иллюстративное фото</span>
                <a href={gis_photos_url} target="_blank" rel="noreferrer" className="site-text-link">
                  Фотографии {name} в 2ГИС
                </a>
              </figcaption>
            </figure>
          </div>
        </section>

        <nav className="restaurant-section-nav border-b border-brass/20 bg-ivory" aria-label={`Разделы ресторана ${name}`}>
          <div className="site-shell flex flex-wrap gap-x-6 sm:gap-x-9">
            {sections.map(([id, label]) => (
              <Link key={id} to={sectionTo(id)} state={state} aria-current={hash === `#${id}` ? 'location' : undefined} className="restaurant-section-link">
                {label}
              </Link>
            ))}
          </div>
        </nav>

        <section id="halls" aria-labelledby="halls-heading" className="site-shell py-11 sm:py-17">
          <EditorialHeading id="halls-heading">Залы и вместимость</EditorialHeading>
          <p className="mt-4 text-sm leading-relaxed text-walnut">Вместимость в подборе предварительная. Точное число мест для вашего формата подтвердит администратор.</p>
          <div className="restaurant-halls-grid mt-7 sm:mt-10" style={{ '--hall-columns': Math.min(event_spaces.length, 3) }}>
            {event_spaces.map((hall) => <HallCard key={hall.id} hall={hall} bookingTo={bookingTo} />)}
          </div>
        </section>

        <div className="border-t border-espresso/10 bg-oat">
          <div className="site-shell grid gap-10 py-11 sm:py-17 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
            <BanquetMenu restaurant={restaurant} bookingTo={bookingTo} />
            {gallery.length > 0 && (
              <section id="gallery" aria-labelledby="restaurant-gallery-heading" className="min-w-0">
                <EditorialHeading id="restaurant-gallery-heading">Фотографии</EditorialHeading>
                <div className="mt-5 grid grid-cols-2 gap-2.5 sm:gap-3">
                  {gallery.map((src, index) => (
                    <button
                      key={src}
                      type="button"
                      aria-label={`Открыть фото ${index + 1}`}
                      onClick={() => setLightbox(index)}
                      className="photo-link cursor-pointer"
                    >
                      <ResponsiveImage src={src} sizes="(min-width: 1024px) min(25vw, 435px), 46vw" widths={[240, 400, 640, 960]} className="aspect-[4/3] w-full object-cover" />
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-sm text-walnut">Фото на сайте иллюстративные.</p>
              </section>
            )}
          </div>
        </div>
      </main>
      <Footer restaurant={restaurant} />

      {lightbox !== null && (
        <Suspense>
          <Lightbox images={gallery} index={lightbox} onIndex={setLightbox} onClose={() => setLightbox(null)} />
        </Suspense>
      )}
    </>
  )
}

export default function RestaurantPage() {
  const { slug } = useParams()
  const restaurant = restaurantBySlug(slug)
  return restaurant ? <RestaurantDetails key={slug} restaurant={restaurant} /> : <NotFound />
}
