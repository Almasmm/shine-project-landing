import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { ChevronDown, ChevronLeft, ChevronRight, Maximize2, Plus, UsersRound } from 'lucide-react'
import { RESTAURANTS } from '@/data/restaurants'
import { hallLimits } from '@/lib/utils'
import ResponsiveImage from '@/components/public/ResponsiveImage'
import { BRAND, BRAND_TAGLINE, EditorialHeading, Footer, SiteHeader, img } from '@/components/public'

const Lightbox = lazy(() => import('@/components/public/Lightbox'))

const heroPhoto = 'photo-1519167758481-83f550bb49b3'

const capacityEventTypes = { banquet: 'BANQUET', memorial: 'AS' }
const hallPlural = new Intl.PluralRules('ru')
const hallsLabel = (count) => `${count} ${{ one: 'зал', few: 'зала', many: 'залов', other: 'зала' }[hallPlural.select(count)]}`

function matchingHalls(restaurant, guests, type) {
  return restaurant.event_spaces.flatMap((hall) => {
    const capacities = hallLimits(hall).filter(({ key, closed, min, max }) =>
      !closed && (!type || key === (type === 'AS' ? 'memorial' : 'banquet')) && (!guests || (guests >= min && guests <= max)),
    )
    return capacities.length ? [{ hall, capacities }] : []
  })
}

function bookingPath(restaurant, guests, type, match) {
  const params = new URLSearchParams({ restaurant })
  if (match) params.set('space', match.hall.id)
  if (guests) params.set('guests', guests)
  const eventType = type || (guests && match?.capacities.length === 1 ? capacityEventTypes[match.capacities[0].key] : '')
  if (eventType) params.set('type', eventType)
  return `/booking?${params}`
}

const formats = [
  ['WEDDING', 'Свадьбы', 'photo-1519741497674-611481863552', 'Залы со сценой и местом для танцев.'],
  ['KUDALYK', 'Кудалык и беташар', 'photo-1511795409834-ef04bbd61622', 'Камерные залы для семейных церемоний.'],
  ['ANNIVERSARY', 'Юбилеи', 'photo-1464366400600-7168b8af9bc3', 'Меню и рассадка по числу гостей.'],
  ['AS', 'Поминальные обеды', 'photo-1414235077428-338989a2e8c0', 'Дневные залы и традиционное меню.'],
]
const filterFormats = [
  ['', 'Все форматы'],
  ['BANQUET', 'Банкет'],
  ...formats.map(([type, label]) => [type, type === 'AS' ? 'Поминальный обед' : label]),
]

const gallery = [
  [heroPhoto, 'Банкетный зал'],
  ['photo-1519225421980-715cb0215aed', 'Сервировка длинного стола'],
  ['photo-1522413452208-996ff3f3e740', 'Праздничная сервировка'],
  ['photo-1529636798458-92182e662485', 'Оформление свадебной церемонии'],
]
const galleryImages = gallery.map(([photo]) => img(photo, 1600))
const galleryCaptions = gallery.map(([, caption]) => caption)

const bookingSteps = [
  ['Выберите зал', 'Сравните площадки по формату и числу гостей.'],
  ['Укажите дату', 'Добавьте время, формат мероприятия и число гостей.'],
  ['Согласуйте детали', 'Администратор проверит дату и рассчитает смету по выбранному меню.'],
]

const questions = [
  {
    question: 'Как подобрать зал по числу гостей?',
    answer: 'Укажите число гостей и формат. Подбор покажет подходящие залы Absent, Diamond и Qurmet, а вместимость для выбранной рассадки подтвердит администратор.',
    action: { label: 'Подобрать зал', hash: '#restaurants' },
  },
  {
    question: 'Когда дата считается забронированной?',
    answer: 'Укажите желаемую дату в заявке. Администратор проверит, свободен ли зал. После согласования условий дата закрепляется задатком.',
    action: { label: 'Оставить заявку', path: '/booking' },
  },
  {
    question: 'Как рассчитывается стоимость банкета?',
    answer: 'Администратор рассчитает смету по выбранному меню, числу мест и дополнительным услугам.',
    action: { label: 'Запросить смету', path: '/booking?type=BANQUET' },
  },
  {
    question: 'Можно ли посмотреть зал заранее?',
    answer: 'Да. Позвоните в ресторан и договоритесь с администратором о времени просмотра.',
    action: { label: 'Адреса и телефоны', hash: '#location' },
  },
  {
    question: 'Можно ли привезти свои продукты и напитки?',
    answer: 'Условия согласуйте с администратором при составлении меню. Он подскажет, какие продукты и напитки можно привезти и как их передать ресторану.',
  },
]

function HallBookingList({ restaurant, matches, guests, type, selectionState, className = '' }) {
  const listId = useId()

  return (
    <ul className={`divide-y divide-espresso/15 border-y border-espresso/15 ${className}`}>
      {matches.map((match) => {
        const capacityId = `${listId}-${match.hall.id}`
        return (
          <li key={match.hall.id}>
            <Link
              to={bookingPath(restaurant.id, guests, type, match)}
              state={selectionState}
              className="group flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-3 transition-colors hover:text-brass"
              aria-label={`Забронировать зал «${match.hall.name}», ${restaurant.name}`}
              aria-describedby={capacityId}
            >
              <span className="font-serif text-[1.5rem] leading-none underline decoration-brass/35 underline-offset-4 group-hover:decoration-brass">{match.hall.name}</span>
              <span id={capacityId} className="text-sm leading-relaxed text-walnut">
                {match.capacities.map(({ label, text }) => `${label} ${text}`).join(' · ')} гостей
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

function HallComparison({ matches, guests, type, search, open, validGuests }) {
  if (!open) return <section id="hall-comparison" hidden />

  return (
    <section id="hall-comparison" aria-label="Сравнение залов" className="hall-comparison mt-5 sm:mt-7">
      {validGuests && matches.some((list) => list.length) ? (
        <>
          <div className="grid gap-x-6 gap-y-5 md:grid-cols-3 lg:gap-x-10">
            {RESTAURANTS.map((restaurant, index) => (
              <article key={restaurant.slug} className="min-w-0">
                <div className="min-h-19">
                  <h3 className="font-serif text-[clamp(2rem,4vw,2.75rem)] leading-none">{restaurant.name}</h3>
                  <a
                    href={restaurant.gis_url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`${restaurant.name} в 2ГИС`}
                    className="site-text-link mt-2 inline-block pb-2 text-sm"
                  >
                    {restaurant.address.replace(/^г\. Астана, /, '')}
                  </a>
                </div>
                {matches[index].length ? (
                  <HallBookingList
                    restaurant={restaurant}
                    matches={matches[index]}
                    guests={guests}
                    type={type}
                    selectionState={{ selectionSearch: search }}
                  />
                ) : (
                  <p className="border-t border-espresso/15 py-3 text-sm leading-relaxed text-walnut">Нет подходящих залов.</p>
                )}
              </article>
            ))}
          </div>
          <p className="mt-5 max-w-xl text-sm leading-relaxed text-walnut">Выберите зал, чтобы перейти к заявке. Точную вместимость подтвердит администратор.</p>
        </>
      ) : (
        <p className="text-sm leading-relaxed text-walnut">Уточните число гостей или измените формат мероприятия.</p>
      )}
    </section>
  )
}

function RestaurantSummary({ restaurant, matches, guests, type }) {
  const { search } = useLocation()
  const { id, name, slug, address, gis_url, short_description, capacity, cover_image } = restaurant
  const detailsTo = `/restaurants/${slug}`
  const selectionState = { selectionSearch: search }
  const onlyMatch = (guests || type) && matches.length === 1 ? matches[0] : undefined

  if (!matches.length) {
    return (
      <div className="border-b border-brass/20 pb-6">
        <h3 className="font-serif text-3xl leading-tight">В {name} нет залов под выбранные параметры</h3>
        <Link to={detailsTo} state={selectionState} className="site-text-link mt-3 inline-flex min-h-11 items-center text-sm">Посмотреть все залы ресторана</Link>
      </div>
    )
  }

  return (
    <article className="restaurant-summary grid items-center gap-7 sm:gap-9 lg:grid-cols-[1.2fr_1fr] lg:gap-16">
      <Link
        to={detailsTo}
        state={selectionState}
        className="photo-link block"
        aria-label={`Залы ресторана ${name}`}
      >
        <ResponsiveImage
          src={cover_image}
          sizes="(min-width: 1024px) min(50vw, 860px), 95vw"
          alt=""
          className="aspect-[16/9] w-full object-cover lg:aspect-[5/4]"
        />
      </Link>
      <div>
        <h3 className="sr-only">{name}</h3>
        <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-2">
          <p className="editorial-price font-serif text-3xl leading-none sm:text-4xl">До {capacity} гостей</p>
          <a href={gis_url} target="_blank" rel="noreferrer" aria-label={`${address} в 2ГИС`} className="site-text-link inline-block text-sm">
            {address.replace(/^г\. Астана, /, '')}
          </a>
        </div>
        <p className="mt-2 text-sm text-walnut">Общая вместимость по данным 2ГИС. Стоимость банкета по запросу.</p>
        <p className="mt-4 max-w-[32rem] leading-relaxed text-walnut">{short_description}</p>
        <HallBookingList restaurant={restaurant} matches={matches} guests={guests} type={type} selectionState={selectionState} className="mt-6" />
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link to={bookingPath(id, guests, type, onlyMatch)} state={selectionState} className="site-button site-button-paper">Забронировать</Link>
          <Link to={detailsTo} state={selectionState} className="site-text-link inline-block py-2 text-sm" aria-label={`Залы и меню ресторана ${name}`}>Залы и меню</Link>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-walnut">Вместимость конкретного зала уточнит администратор.</p>
      </div>
    </article>
  )
}

function RestaurantShowcase() {
  const { search } = useLocation()
  const navigate = useNavigate()
  const [shareFeedback, setShareFeedback] = useState(null)
  const tabs = useRef(null)
  const params = new URLSearchParams(search)
  const comparing = params.get('view') === 'compare'
  const guestInput = params.get('guests') || ''
  const requestedType = params.get('type')
  const type = filterFormats.some(([value]) => value === requestedType) ? requestedType : ''
  const guests = Number(guestInput)
  const validGuests = !guestInput || (Number.isSafeInteger(guests) && guests > 0)
  const matches = RESTAURANTS.map((restaurant) => matchingHalls(restaurant, validGuests ? guests : 0, type))
  const total = matches.reduce((sum, list) => sum + list.length, 0)
  const requestedVenue = RESTAURANTS.findIndex(({ slug }) => slug === params.get('venue'))
  const selected = requestedVenue >= 0 ? requestedVenue : Math.max(0, matches.findIndex((list) => list.length))
  const currentFeedback = shareFeedback?.search === search ? shareFeedback : null

  function setSelection(nextParams) {
    setShareFeedback(null)
    navigate({ pathname: '/', search: nextParams.toString(), hash: '#restaurants' }, {
      replace: true,
      state: { keepRestaurantScroll: true },
    })
  }

  function selectRestaurant(index) {
    params.set('venue', RESTAURANTS[index].slug)
    setSelection(params)
  }

  function changeFilter(nextInput, nextType) {
    if (nextInput) params.set('guests', nextInput)
    else params.delete('guests')
    if (nextType) params.set('type', nextType)
    else params.delete('type')

    const count = Number(nextInput)
    if ((!nextInput || (Number.isSafeInteger(count) && count > 0)) &&
        !matchingHalls(RESTAURANTS[selected], count, nextType).length) {
      params.delete('venue')
    }
    setSelection(params)
  }

  function resetFilters() {
    for (const key of ['guests', 'type', 'venue']) params.delete(key)
    setSelection(params)
  }

  function toggleComparison() {
    if (comparing) params.delete('view')
    else params.set('view', 'compare')
    setSelection(params)
  }

  async function copySelection() {
    const link = new URL('/', window.location.href)
    link.hash = 'restaurants'
    if (guests) link.searchParams.set('guests', guests)
    if (type) link.searchParams.set('type', type)
    link.searchParams.set('venue', RESTAURANTS[selected].slug)
    if (comparing) link.searchParams.set('view', 'compare')
    try {
      await navigator.clipboard.writeText(link.href)
      setShareFeedback({ search, copied: true })
    } catch {
      setShareFeedback({ search, link: link.href })
    }
  }

  function moveSelection(event) {
    const last = RESTAURANTS.length - 1
    const focused = Array.from(tabs.current.children).indexOf(event.target)
    let next
    switch (event.key) {
      case 'ArrowRight':
        next = focused === last ? 0 : focused + 1
        break
      case 'ArrowLeft':
        next = focused <= 0 ? last : focused - 1
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = last
        break
      default:
        return
    }
    event.preventDefault()
    selectRestaurant(next)
    tabs.current.children[next].focus()
  }

  return (
    <section id="restaurants" aria-labelledby="restaurants-title" className="bg-porcelain py-12 text-espresso sm:py-19">
      <div className="site-shell">
        <EditorialHeading id="restaurants-title">Рестораны и залы</EditorialHeading>
        <div data-reveal>
          <div className="hall-filter mt-7 sm:mt-9" role="group" aria-label="Подбор по вместимости">
            <label className="hall-filter-field">
              <span className="form-label">Число гостей</span>
              <span className="form-field form-field-icon">
                <UsersRound aria-hidden="true" className="form-control-icon" strokeWidth={1.5} />
                <input
                  className="form-control"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="1"
                  value={guestInput}
                  onChange={(event) => changeFilter(event.target.value, type)}
                  aria-invalid={!validGuests}
                  aria-describedby={validGuests ? undefined : 'hall-filter-status'}
                  placeholder="60"
                />
              </span>
            </label>
            <div className="hall-filter-field">
              <label htmlFor="hall-filter-format" className="form-label">Формат</label>
              <span className="form-field">
                <select className="form-control" id="hall-filter-format" value={type} onChange={(event) => changeFilter(guestInput, event.target.value)}>
                  {filterFormats.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-brass" strokeWidth={1.5} />
              </span>
            </div>
            <div className="hall-filter-status">
              <p id="hall-filter-status" role="status" className={validGuests ? 'text-brass' : 'text-loss'}>
                {!validGuests ? 'Введите целое число больше нуля' : total ? `В подборке ${hallsLabel(total)}` : 'Подходящих залов нет'}
              </p>
              <div className="flex flex-wrap items-center gap-x-4">
                {validGuests && (guestInput || type || requestedVenue >= 0 || comparing) && (
                  <button type="button" onClick={copySelection} className="site-text-link min-h-11 cursor-pointer">
                    {currentFeedback?.copied ? 'Ссылка скопирована' : 'Скопировать ссылку'}
                  </button>
                )}
                {(guestInput || type || requestedVenue >= 0) && (
                  <button type="button" onClick={resetFilters} className="site-text-link min-h-11 cursor-pointer">Сбросить</button>
                )}
              </div>
              <span className="sr-only" aria-live="polite">{currentFeedback?.copied ? 'Ссылка на подборку скопирована' : ''}</span>
            </div>
            {currentFeedback?.link && (
              <label className="hall-filter-field col-span-full">
                Ссылка на подборку
                <input className="form-control" type="url" readOnly value={currentFeedback.link} onFocus={(event) => event.target.select()} />
              </label>
            )}
          </div>
          <button
            type="button"
            onClick={toggleComparison}
            aria-expanded={comparing}
            aria-controls="hall-comparison"
            className="hall-compare-button mt-4 inline-flex min-h-11 cursor-pointer items-center gap-2 border px-3 text-sm transition-colors sm:mt-6"
          >
            {comparing ? 'Свернуть сравнение' : 'Сравнить залы'}
            <ChevronDown aria-hidden="true" className={`size-4 transition-transform ${comparing ? 'rotate-180' : ''}`} strokeWidth={1.5} />
          </button>
          <HallComparison matches={matches} guests={guests} type={type} search={search} open={comparing} validGuests={validGuests} />
          {!comparing && (
            <>
              <div ref={tabs} role="tablist" aria-label="Выбор ресторана" onKeyDown={moveSelection} className="mt-5 grid grid-cols-3 border-b border-espresso/20 sm:mt-7">
                {RESTAURANTS.map(({ slug, name }, index) => (
                  <button
                    key={slug}
                    id={`restaurant-tab-${slug}`}
                    type="button"
                    role="tab"
                    aria-selected={index === selected}
                    aria-controls={`restaurant-panel-${slug}`}
                    tabIndex={index === selected ? 0 : -1}
                    onClick={() => selectRestaurant(index)}
                    className="restaurant-tab relative cursor-pointer px-1 pb-3 pt-3 text-center sm:pb-4"
                  >
                    <span className="block font-serif text-[clamp(1.55rem,4vw,2.8rem)] leading-none">{name}</span>
                    <span className="mt-1 block text-xs text-walnut">{hallsLabel(matches[index].length)}</span>
                  </button>
                ))}
              </div>
              {RESTAURANTS.map((restaurant, index) => (
                <div
                  key={restaurant.slug}
                  id={`restaurant-panel-${restaurant.slug}`}
                  role="tabpanel"
                  aria-labelledby={`restaurant-tab-${restaurant.slug}`}
                  hidden={index !== selected}
                  className="pt-6 sm:pt-9"
                >
                  <RestaurantSummary restaurant={restaurant} matches={matches[index]} guests={validGuests ? guests : 0} type={type} />
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </section>
  )
}

function EventFormats() {
  const [selected, setSelected] = useState(0)
  const { search } = useLocation()

  function selectionFor(eventType) {
    const params = new URLSearchParams(search)
    params.set('type', eventType)
    params.delete('venue')
    return { pathname: '/', search: params.toString(), hash: '#restaurants' }
  }

  return (
    <section id="formats" aria-labelledby="formats-title" className="border-y border-espresso/10 bg-oat py-13 sm:py-19">
      <div className="site-shell">
        <EditorialHeading id="formats-title">Форматы мероприятий</EditorialHeading>
        <div
          data-reveal
          role="group"
          aria-label="Формат мероприятия"
          className="format-filmstrip mt-8 hidden gap-2.5 lg:grid"
          style={{ gridTemplateColumns: formats.map((_, index) => `minmax(0,${index === selected ? '2.25fr' : '1fr'})`).join(' ') }}
        >
          {formats.map(([type, title, photo, note], index) => {
            const active = index === selected
            return (
              <article key={type} data-active={active} className="format-film-panel bg-charcoal text-ivory">
                <ResponsiveImage
                  src={img(photo, 1000)}
                  sizes={active ? 'min(41vw, 700px)' : 'min(18vw, 310px)'}
                  widths={[320, 640, 960, 1280]}
                  frameClassName="format-film-image"
                />
                <button type="button" aria-label={title} aria-pressed={active} onClick={() => setSelected(index)} className="format-film-select" />
                <div className="format-film-caption">
                  <h3 className="font-serif text-[clamp(1.55rem,3vw,2.8rem)] leading-[0.95]">{title}</h3>
                  {active && (
                    <div className="animate-fade-up">
                      <p className="mt-2 max-w-xs text-sm leading-relaxed text-ivory/80">{note}</p>
                      <Link to={selectionFor(type)} className="site-button mt-4">Подобрать зал</Link>
                    </div>
                  )}
                </div>
              </article>
            )
          })}
        </div>
        <div data-reveal className="mt-8 grid grid-cols-2 gap-x-4 gap-y-7 sm:mt-11 sm:gap-x-6 lg:hidden">
          {formats.map(([key, name, photo, note]) => (
            <Link key={key} to={selectionFor(key)} className="format-link group block border-b border-gold-dark/25 pb-3">
              <div className="photo-link">
                <ResponsiveImage src={img(photo, 680)} sizes="46vw" widths={[240, 400, 640, 960]} className="aspect-[4/3] w-full object-cover" />
              </div>
              <h3 className="mt-3 font-serif text-[clamp(1.45rem,3vw,2rem)] leading-none transition-colors group-hover:text-gold-dark">{name}</h3>
              <p className="mt-2 text-sm leading-relaxed text-walnut">{note}</p>
              <span className="site-text-link mt-3 inline-block text-sm">Подобрать зал</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}

function Gallery({ selected, onSelect, onOpen }) {
  const touchStart = useRef(null)
  const swiped = useRef(false)
  const [displayed, setDisplayed] = useState(selected)
  const [, caption] = gallery[selected]

  function move(direction) {
    onSelect((index) => (index + direction + gallery.length) % gallery.length)
  }

  function handleGalleryKey(event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    move(event.key === 'ArrowRight' ? 1 : -1)
  }

  return (
    <section id="gallery" aria-labelledby="gallery-title" className="bg-charcoal py-13 text-ivory sm:py-19">
      <div className="site-shell">
        <EditorialHeading id="gallery-title">Залы и сервировка</EditorialHeading>
        <div data-reveal className="gallery-layout mt-8 sm:mt-11" onKeyDown={handleGalleryKey}>
          <button
            id="gallery-frame"
            type="button"
            aria-label={`Открыть фото «${caption}»`}
            aria-busy={displayed !== selected || undefined}
            className="gallery-stage"
            onPointerDown={(event) => {
              swiped.current = false
              if (event.pointerType === 'touch') touchStart.current = { x: event.clientX, y: event.clientY }
            }}
            onPointerCancel={() => { touchStart.current = null }}
            onPointerUp={(event) => {
              const start = touchStart.current
              touchStart.current = null
              if (!start || event.pointerType !== 'touch') return
              const x = event.clientX - start.x
              const y = event.clientY - start.y
              if (Math.abs(x) < 45 || Math.abs(x) <= Math.abs(y)) return
              swiped.current = true
              move(x < 0 ? 1 : -1)
            }}
            onClick={(event) => {
              if (!swiped.current || event.detail === 0) onOpen()
            }}
          >
            {gallery.map(([photo], index) => (
              (index === displayed || index === selected) && (
                <ResponsiveImage
                  key={photo}
                  src={img(photo, 1080)}
                  sizes="(min-width: 1024px) min(69vw, 1160px), 95vw"
                  widths={[400, 640, 960, 1280, 1600, 1920]}
                  frameClassName={`gallery-stage-image${index === displayed ? ' is-visible' : ''}`}
                  className="size-full object-cover"
                  onLoad={() => { if (index === selected) setDisplayed(index) }}
                  onError={() => { if (index === selected) setDisplayed(index) }}
                />
              )
            ))}
            <span className="gallery-expand" aria-hidden="true"><Maximize2 className="size-5" strokeWidth={1.5} /></span>
          </button>
          <div className="gallery-sidebar">
            <div className="gallery-meta">
              <p aria-hidden="true" className="gallery-counter text-xs tabular-nums text-gold-light">{selected + 1} из {gallery.length}</p>
              <p aria-live="polite" className="gallery-caption font-serif italic">
                <span className="sr-only">{selected + 1} из {gallery.length}. </span>
                {caption}
              </p>
              <div className="gallery-controls flex items-center gap-1">
                <button type="button" onClick={() => move(-1)} aria-label="Предыдущее фото в галерее" aria-controls="gallery-frame" className="gallery-arrow">
                  <ChevronLeft aria-hidden="true" className="size-5" strokeWidth={1.5} />
                </button>
                <button type="button" onClick={() => move(1)} aria-label="Следующее фото в галерее" aria-controls="gallery-frame" className="gallery-arrow">
                  <ChevronRight aria-hidden="true" className="size-5" strokeWidth={1.5} />
                </button>
              </div>
            </div>
            <div className="gallery-thumbnails" role="group" aria-label="Миниатюры галереи">
              {gallery.map(([photo, title], index) => (
                <button
                  key={photo}
                  type="button"
                  onClick={() => onSelect(index)}
                  aria-label={`Показать фото «${title}»`}
                  aria-pressed={selected === index}
                  aria-controls="gallery-frame"
                  className="gallery-thumbnail"
                >
                  <ResponsiveImage src={img(photo, 360)} sizes="(min-width: 1024px) min(13vw, 215px), 23vw" widths={[160, 320, 640]} />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

function BookingSteps() {
  return (
    <section aria-labelledby="booking-steps-title" className="border-b border-espresso/10 bg-porcelain">
      <div className="site-shell py-11 sm:py-16">
        <EditorialHeading id="booking-steps-title">Как забронировать зал</EditorialHeading>
        <ol className="booking-steps mt-6 grid sm:mt-9 md:grid-cols-3 md:gap-x-8 lg:gap-x-14" data-reveal>
          {bookingSteps.map(([title, description], index) => (
            <li key={title} className="booking-step">
              <span className="booking-step-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
              <div>
                <h3 className="font-serif text-[clamp(1.7rem,3vw,2.35rem)] leading-[0.98]">{title}</h3>
                <p className="mt-2 max-w-[26rem] text-sm leading-relaxed text-walnut sm:text-base">{description}</p>
              </div>
            </li>
          ))}
        </ol>
        <Link to="/booking" className="site-text-link mt-5 inline-flex min-h-11 items-center text-sm sm:mt-6">Перейти к бронированию</Link>
      </div>
    </section>
  )
}

export default function Landing() {
  const { hash, search, key, state } = useLocation()
  const navigationType = useNavigationType()
  const navigate = useNavigate()
  const [galleryIndex, setGalleryIndex] = useState(0)
  const [galleryOpen, setGalleryOpen] = useState(false)
  const content = useRef(null)

  useEffect(() => {
    document.title = `${BRAND} ${BRAND_TAGLINE} — банкетные залы в Астане`
  }, [])

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        observer.unobserve(entry.target)
        if (motion.matches) continue
        entry.target.animate(
          [{ opacity: 0.55, transform: 'translateY(14px)' }, { opacity: 1, transform: 'translateY(0)' }],
          {
            duration: 570,
            delay: Number(entry.target.dataset.revealDelay) || 0,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'backwards',
          },
        )
      }
    }, { threshold: 0.13 })
    content.current.querySelectorAll('[data-reveal]').forEach((element) => observer.observe(element))
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (navigationType === 'REPLACE' && state?.keepRestaurantScroll && hash === '#restaurants') return
    if (hash === '#booking') {
      navigate('/booking' + search, { replace: true })
    } else if (hash) {
      const section = hash === '#philosophy' ? 'restaurants' : hash === '#private' ? 'formats' : hash.slice(1)
      document.getElementById(section)?.scrollIntoView()
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
  }, [hash, search, key, navigate, navigationType, state])

  return (
    <div ref={content}>
      <SiteHeader overlay />
      <main id="main-content" tabIndex={-1}>
        <section className="site-hero-landing bg-charcoal text-ivory" aria-labelledby="landing-heading">
          <div className="site-shell hero-layout">
            <div className="hero-copy min-w-0">
              <h1 id="landing-heading" className="hero-title font-serif leading-[0.89]">Банкетные залы<br /><em className="hero-city">в Астане</em></h1>
              <p className="hero-description mt-4 max-w-md text-base leading-relaxed text-ivory/90">
                Свадьбы, юбилеи, кудалык и поминальные обеды
              </p>
              <div className="hero-actions mt-5 flex flex-wrap items-center gap-2.5 sm:mt-6 sm:gap-4">
                <Link to="/booking" className="site-button">Забронировать</Link>
                <Link to={{ pathname: '/', search, hash: '#restaurants' }} className="site-header-booking">Выбрать зал</Link>
              </div>
            </div>
            <ResponsiveImage
              src={img(heroPhoto, 1600)}
              sizes="(min-width: 928px) min(52vw, 905px), (min-width: 640px) and (max-height: 544px) min(52vw, 905px), 95vw"
              widths={[400, 640, 800, 1080, 1440, 1800]}
              priority
              frameClassName="hero-photo-frame"
              className="site-hero-media"
            />
            <nav className="hero-venues" aria-label="Рестораны Shine Project">
              <p className="hero-venues-label">Рестораны</p>
              <div className="hero-venue-links">
                {RESTAURANTS.map(({ name, slug, capacity }) => (
                  <Link key={slug} to={`/restaurants/${slug}`} state={{ selectionSearch: search }} className="hero-venue-link" aria-label={`Открыть страницу ресторана ${name}`}>
                    <span>{name}</span>
                    <span className="hero-venue-capacity">до {capacity} гостей</span>
                  </Link>
                ))}
              </div>
            </nav>
          </div>
        </section>

        <RestaurantShowcase />

        <EventFormats />
        <Gallery selected={galleryIndex} onSelect={setGalleryIndex} onOpen={() => setGalleryOpen(true)} />
        <BookingSteps />

        <section id="faq" aria-labelledby="faq-title" className="site-shell faq-layout">
          <EditorialHeading id="faq-title">Вопросы и ответы</EditorialHeading>
          <div data-reveal className="faq-list">
            {questions.map(({ question, answer, action }) => (
              <details key={question} className="faq-item">
                <summary>
                  <span className="font-serif">{question}</span>
                  <span className="faq-indicator" aria-hidden="true"><Plus className="size-4" strokeWidth={1.5} /></span>
                </summary>
                <div className="faq-answer">
                  <p>{answer}</p>
                  {action && (
                    <Link
                      to={action.hash ? { pathname: '/', search, hash: action.hash } : action.path}
                      state={action.path ? { selectionSearch: search } : undefined}
                      className="site-text-link faq-action"
                    >
                      {action.label}
                      <ChevronRight className="size-4" aria-hidden="true" strokeWidth={1.5} />
                    </Link>
                  )}
                </div>
              </details>
            ))}
          </div>
        </section>

      </main>
      <Footer landing />
      {galleryOpen && (
        <Suspense>
          <Lightbox
            images={galleryImages}
            captions={galleryCaptions}
            index={galleryIndex}
            onIndex={setGalleryIndex}
            onClose={() => setGalleryOpen(false)}
          />
        </Suspense>
      )}
    </div>
  )
}
