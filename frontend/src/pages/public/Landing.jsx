import { useEffect, useState } from 'react'
import Lightbox from '@/components/public/Lightbox'
import { Link, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Menu as MenuIcon, X, ChevronDown, MapPin, Clock, Users, Quote } from 'lucide-react'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { money } from '@/lib/format'
import BookingWidget from './EventBooking'
import {
  GOLD, GOLD_DEEP, DARK, CREAM, LINEN, CONTACTS, img,
  GoldLine, SectionLabel, SectionHead, Accordion, ScrollProgress, Reveal, Footer,
} from '@/components/public'

/*
 * Single-page immersive landing for Maison Group.
 * Section rhythm alternates light → dark so no two heavy blocks collide:
 * hero · philosophy(dark) · restaurants · formats · process+gallery(dark) ·
 * private(image) · voices · faq · booking · location · footer.
 */

const NAV_LINKS = [
  ['#restaurants', 'Рестораны'],
  ['#formats', 'Форматы'],
  ['#private', 'Мероприятия'],
  ['#faq', 'Вопросы'],
  ['#location', 'Контакты'],
]

/* Event formats — each card deep-links into the booking widget with the type
 * and a sensible guest count already selected. */
const FORMATS = [
  {
    type: 'WEDDING',
    title: 'Свадьбы',
    guests: 80,
    text: 'Банкетный зал, выездная церемония на террасе, свадебный торт от кондитерского цеха и репетиция ужина накануне.',
    image: 'photo-1519741497674-611481863552',
    meta: '40–150 гостей',
  },
  {
    type: 'CORPORATE',
    title: 'Корпоративы',
    guests: 50,
    text: 'Фуршет или банкет, зона для презентации с проектором и звуком, отдельный вход и парковка для гостей.',
    image: 'photo-1511795409834-ef04bbd61622',
    meta: '20–150 гостей',
  },
  {
    type: 'ANNIVERSARY',
    title: 'Юбилеи и дни рождения',
    guests: 30,
    text: 'Приватный зал, авторское меню под предпочтения виновника торжества, живая музыка и персональный менеджер вечера.',
    image: 'photo-1464366400600-7168b8af9bc3',
    meta: '10–80 гостей',
  },
  {
    type: 'PRIVATE_DINNER',
    title: 'Частные и винные ужины',
    guests: 12,
    text: 'Шеф-стол на кухне, дегустационное меню из шести подач и винное сопровождение от сомелье группы.',
    image: 'photo-1510812431401-41d2bd2722f3',
    meta: '8–24 гостя',
  },
]

const VOICES = [
  ['Свадьбу на 120 гостей провели в Aurum — от дегустации до последнего тоста всё вела одна команда. Ни одного вопроса за вечер.', 'Динара и Алишер', 'Свадьба, банкетный зал Aurum'],
  ['Годовой корпоратив в Ember & Oak. Отдельный вход, звук, свет — привезли только людей, всё остальное сделали за нас.', 'Марат Сулейменов', 'Корпоратив на 90 человек'],
  ['Юбилей мамы в приватном зале. Шеф собрал меню под её вкусы, включая блюда без глютена. Она до сих пор вспоминает.', 'Асель Нурланова', 'Юбилей, 40 гостей'],
]

const FAQ = [
  ['За сколько нужно бронировать зал?', 'Для свадеб и больших банкетов рекомендуем бронировать за 2–3 месяца, для камерных ужинов и деловых встреч достаточно 5–7 дней. Даты в высокий сезон (май, сентябрь, декабрь) уходят раньше — система бронирования сразу покажет, что свободно.'],
  ['Сколько стоит мероприятие?', 'Банкетное меню начинается от 25 000 ₸ на гостя и зависит от формата, набора подач и напитков. Аренда зала входит в стоимость при достижении минимального депозита. Точную смету менеджер присылает после согласования меню.'],
  ['Можно ли составить своё меню?', 'Да. Шеф выбранного ресторана собирает банкетное меню под ваш формат и учитывает ограничения гостей — вегетарианские, халяль, без глютена и лактозы. Перед мероприятием проводим дегустацию для двух человек.'],
  ['Что входит в организацию?', 'Зал с сервировкой, посуда и текстиль, работа кухни и сервиса, персональный менеджер события. Декор, живая музыка, ведущий и фотограф — по запросу через наших подрядчиков.'],
  ['Можно ли приехать посмотреть зал?', 'Конечно. Оставьте заявку на бронирование или позвоните — договоримся на удобное время до 17:00, пока залы свободны от гостей.'],
  ['Как отменить или перенести бронь?', 'Отмена без удержания — не позднее чем за 24 часа до мероприятия. Перенос даты возможен один раз без потери депозита при наличии свободного слота.'],
]

const GALLERY = [
  ['photo-1432139555190-58524dae6a55', 'Авторская подача'],
  ['photo-1550966871-3ed3cdb5ed0c', 'Зал при свечах'],
  ['photo-1577219491135-ce391730fb2c', 'Кухня'],
  ['photo-1510812431401-41d2bd2722f3', 'Винный погреб'],
  ['photo-1506976785307-8732e854ad03', 'Продукты'],
  ['photo-1464366400600-7168b8af9bc3', 'Банкет'],
]

export default function Landing() {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [activeSection, setActiveSection] = useState('')
  const [lightbox, setLightbox] = useState(null)
  const location = useLocation()

  // Scrollspy: highlight the nav link of the topmost section in view.
  useEffect(() => {
    const ids = NAV_LINKS.map(([hash]) => hash.slice(1))
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible.length) setActiveSection('#' + visible[0].target.id)
      },
      { rootMargin: '-30% 0px -60% 0px' }
    )
    ids.forEach((id) => {
      const el = document.getElementById(id)
      if (el) observer.observe(el)
    })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    document.title = 'Maison Group — рестораны и частные мероприятия в Алматы'
    const onScroll = () => setScrolled(window.scrollY > 60)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Lock body scroll while the mobile overlay nav is open.
  useEffect(() => {
    if (!mobileOpen) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [mobileOpen])

  // Close the overlay on Esc.
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && setMobileOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Support /#section deep links and legacy route redirects.
  // Lazy images above the target keep shifting the layout after the first
  // scroll, so re-align a few times until the anchor settles.
  useEffect(() => {
    if (!location.hash) return
    const timers = [60, 400, 900, 1600].map((ms) =>
      setTimeout(() => {
        document.querySelector(location.hash)?.scrollIntoView({
          behavior: ms > 60 ? 'auto' : 'smooth',
        })
      }, ms)
    )
    return () => timers.forEach(clearTimeout)
  }, [location.hash])

  const goTo = (hash) => {
    setMobileOpen(false)
    document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth' })
  }

  const { data: restaurants } = useQuery({
    queryKey: ['public-restaurants'],
    queryFn: () => api.get('/public/restaurants').then((r) => r.data.data),
  })

  return (
    <div style={{ background: CREAM }} className="text-[#1a1917]">
      <ScrollProgress />

      <a
        href="#booking"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:bg-[#C9A84C] focus:px-4 focus:py-2 focus:text-[12px] focus:font-semibold focus:uppercase focus:text-[#0F0F0F]"
      >
        Перейти к бронированию
      </a>

      {/* ------------------------------------------------------------- NAV --- */}
      <header
        className={cn(
          'fixed inset-x-0 top-0 z-40 transition-all duration-300',
          scrolled ? 'bg-[#0F0F0F]/95 py-3 backdrop-blur-sm' : 'bg-transparent py-6'
        )}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 lg:px-10">
          <button
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="cursor-pointer font-serif text-[19px] font-medium uppercase text-white"
            style={{ letterSpacing: '4px' }}
          >
            Maison
          </button>

          <nav className="hidden items-center gap-7 xl:flex">
            {NAV_LINKS.map(([hash, label]) => (
              <button
                key={hash}
                onClick={() => goTo(hash)}
                className={cn(
                  'cursor-pointer text-[12px] font-medium uppercase tracking-[0.14em] transition-colors hover:text-white',
                  activeSection === hash ? 'text-[#C9A84C]' : 'text-white/70'
                )}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-4">
            <a
              href={CONTACTS.phoneHref}
              className="hidden text-[12.5px] font-light tracking-[0.05em] text-white/70 transition-colors hover:text-white lg:block"
            >
              {CONTACTS.phone}
            </a>
            <button
              onClick={() => goTo('#booking')}
              className="hidden cursor-pointer border bg-transparent px-5 py-2.5 text-[12px] font-semibold uppercase tracking-[0.14em] transition-all hover:bg-[#C9A84C] hover:text-[#0F0F0F] md:block"
              style={{ borderColor: GOLD, color: GOLD }}
            >
              Забронировать
            </button>
            <button
              onClick={() => setMobileOpen(true)}
              aria-label="Открыть меню"
              className="cursor-pointer p-1 text-white xl:hidden"
            >
              <MenuIcon className="h-6 w-6" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile full-screen overlay nav */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex flex-col" style={{ background: DARK }}>
          <div className="flex items-center justify-between px-5 py-6">
            <p className="font-serif text-[19px] uppercase text-white" style={{ letterSpacing: '4px' }}>Maison</p>
            <button onClick={() => setMobileOpen(false)} aria-label="Закрыть меню" className="cursor-pointer p-1 text-white">
              <X className="h-6 w-6" />
            </button>
          </div>
          <nav className="flex flex-1 flex-col items-center justify-center gap-6">
            {NAV_LINKS.map(([hash, label]) => (
              <button
                key={hash}
                onClick={() => goTo(hash)}
                className="cursor-pointer font-serif text-3xl text-[#F5F0E8]/85 transition-colors hover:text-white"
              >
                {label}
              </button>
            ))}
            <button
              onClick={() => goTo('#booking')}
              className="mt-6 cursor-pointer border bg-transparent px-8 py-3.5 text-[13px] font-semibold uppercase tracking-[0.14em]"
              style={{ borderColor: GOLD, color: GOLD }}
            >
              Забронировать событие
            </button>
            <a href={CONTACTS.phoneHref} className="mt-2 text-[14px] font-light text-white/60">
              {CONTACTS.phone}
            </a>
          </nav>
        </div>
      )}

      {/* ------------------------------------------------------------ HERO --- */}
      <section className="relative flex h-screen items-center justify-center overflow-hidden">
        <img
          src={img('photo-1414235077428-338989a2e8c0', 2400)}
          alt="Авторская подача — рестораны Maison Group"
          fetchPriority="high"
          decoding="async"
          className="absolute inset-0 h-full w-full scale-105 object-cover animate-[kenburns_28s_ease-in-out_infinite_alternate] motion-reduce:animate-none"
        />
        <style>{`@keyframes kenburns { from { transform: scale(1.05) translateY(0); } to { transform: scale(1.13) translateY(-14px); } }`}</style>
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/45 to-black/70" />
        <div className="relative z-10 px-5 text-center">
          <h1
            className="font-serif text-[42px] font-medium uppercase leading-tight text-white sm:text-[52px]"
            style={{ letterSpacing: '10px' }}
          >
            Maison Group
          </h1>
          <p className="mt-4 text-[13px] uppercase tracking-[0.3em] text-white/75">
            Три ресторана · Алматы · Est. 2016
          </p>
          <GoldLine className="my-7" />
          <p className="mx-auto max-w-xl font-serif text-[22px] italic leading-relaxed text-[#F5F0E8]">
            Праздник сезона, вкуса и мастерства — от ужина на двоих до свадьбы на сто пятьдесят гостей
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <button
              onClick={() => goTo('#restaurants')}
              className="cursor-pointer border bg-transparent px-7 py-3.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-white transition-all hover:bg-white/10"
              style={{ borderColor: GOLD }}
            >
              Наши рестораны
            </button>
            <button
              onClick={() => goTo('#booking')}
              className="cursor-pointer px-7 py-3.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-[#0F0F0F] transition-opacity hover:opacity-90"
              style={{ background: GOLD }}
            >
              Забронировать событие
            </button>
          </div>
        </div>
        <button
          onClick={() => goTo('#philosophy')}
          aria-label="К следующему разделу"
          className="absolute bottom-8 left-1/2 z-10 -translate-x-1/2 cursor-pointer text-white/60 transition-colors hover:text-white"
        >
          <ChevronDown className="h-7 w-7 animate-bounce motion-reduce:animate-none" />
        </button>
      </section>

      {/* ------------------------------------------------------ PHILOSOPHY --- */}
      <section id="philosophy" className="py-28 text-center" style={{ background: DARK }}>
        <Reveal className="mx-auto max-w-[640px] px-6">
          <GoldLine />
          <h2 className="mt-8 font-serif text-4xl font-medium text-[#F5F0E8] lg:text-5xl">От земли — к столу</h2>
          <p className="mt-8 text-[15.5px] font-light leading-[1.9] text-[#F5F0E8]/80">
            В Maison каждое блюдо начинается с продукта. Мы работаем напрямую с фермерами, сыроварами и
            рыбаками Алматинской области, а кухни трех наших ресторанов превращают их труд в три разных
            гастрономических языка — от французской классики Aurum до огня и дыма Ember&nbsp;&amp;&nbsp;Oak.
            Меню меняется вместе с сезоном: честное, красивое, глубокое по вкусу.
          </p>
          <p className="mt-8 font-serif text-[17px] italic text-[#C9A84C]">— Алексей Ким, бренд-шеф группы</p>
          <GoldLine className="mt-8" />
        </Reveal>

        {/* Group facts — quiet numbers, not marketing badges */}
        <div className="mx-auto mt-20 grid max-w-4xl grid-cols-2 gap-y-10 px-6 md:grid-cols-4">
          {[
            ['10', 'лет группе'],
            ['3', 'ресторана'],
            ['6', 'залов и террас'],
            ['150', 'гостей максимум'],
          ].map(([n, label], i) => (
            <Reveal key={label} delay={i * 80}>
              <p className="font-serif text-[40px] font-medium" style={{ color: GOLD }}>{n}</p>
              <p className="mt-1 text-[11.5px] uppercase tracking-[0.18em] text-[#F5F0E8]/50">{label}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ----------------------------------------------------- RESTAURANTS --- */}
      <section id="restaurants" className="py-28" style={{ background: CREAM }}>
        <div className="mx-auto max-w-7xl px-5 lg:px-10">
          <SectionHead label="Три ресторана" title="Один дом. Три характера." />

          <div className="mt-16 space-y-20">
            {(restaurants || []).map((r, i) => (
              <Reveal
                key={r.id}
                className={cn(
                  'grid items-center gap-10 lg:grid-cols-2 lg:gap-16',
                  i % 2 === 1 && 'lg:[&>*:first-child]:order-2'
                )}
              >
                <Link to={`/restaurants/${r.slug}`} className="group block overflow-hidden">
                  <img
                    src={r.cover_image}
                    alt={r.name}
                    loading="lazy"
                    className="aspect-[4/3] w-full object-cover transition-transform duration-1000 group-hover:scale-[1.05]"
                  />
                </Link>
                <div className={cn('lg:px-4', i % 2 === 1 ? 'lg:text-right' : '')}>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.3em]" style={{ color: GOLD }}>
                    {r.concept}
                  </p>
                  <h3 className="mt-3 font-serif text-4xl font-medium">
                    <Link to={`/restaurants/${r.slug}`} className="transition-opacity hover:opacity-70">
                      {r.name}
                    </Link>
                  </h3>
                  <p className="mt-4 max-w-lg text-[14.5px] font-light leading-[1.85] text-[#1a1917]/70 lg:inline-block">
                    {r.short_description}
                  </p>
                  <div
                    className={cn(
                      'mt-5 flex flex-wrap gap-x-6 gap-y-1 text-[12px] uppercase tracking-[0.12em] text-[#1a1917]/50',
                      i % 2 === 1 && 'lg:justify-end'
                    )}
                  >
                    <span>{r.district}</span>
                    <span>до {r.capacity} гостей</span>
                    <span>чек от {money(r.average_check, { compact: true })}</span>
                  </div>
                  {/* Two event halls of this restaurant */}
                  <div className={cn('mt-6 grid max-w-lg gap-3 sm:grid-cols-2', i % 2 === 1 && 'lg:ml-auto')}>
                    {(r.event_spaces || []).map((space) => (
                      <Link
                        key={space.id}
                        to={`/?restaurant=${r.id}&space=${space.id}#booking`}
                        className="border p-4 text-left transition-colors hover:bg-white"
                        style={{ borderColor: '#C9A84C40' }}
                      >
                        <p className="font-serif text-[17px] leading-snug">{space.name}</p>
                        <p className="mt-1.5 flex items-center gap-1.5 text-[11.5px] uppercase tracking-[0.1em] text-[#1a1917]/50">
                          <Users className="h-3.5 w-3.5" style={{ color: GOLD }} />
                          {space.minimum_guests}–{space.capacity} гостей
                        </p>
                      </Link>
                    ))}
                  </div>
                  <div className={cn('mt-7 flex flex-wrap gap-x-8 gap-y-3', i % 2 === 1 && 'lg:justify-end')}>
                    <Link
                      to={`/restaurants/${r.slug}`}
                      className="cursor-pointer border-b pb-1 text-[12px] font-semibold uppercase tracking-[0.16em] transition-opacity hover:opacity-70"
                      style={{ borderColor: GOLD, color: GOLD_DEEP }}
                    >
                      Меню и галерея
                    </Link>
                    <Link
                      to={`/?restaurant=${r.id}#booking`}
                      className="cursor-pointer border-b border-transparent pb-1 text-[12px] font-semibold uppercase tracking-[0.16em] text-[#1a1917]/60 transition-colors hover:text-[#1a1917]"
                    >
                      Провести событие
                    </Link>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------- FORMATS --- */}
      <section id="formats" className="py-28" style={{ background: LINEN }}>
        <div className="mx-auto max-w-7xl px-5 lg:px-10">
          <SectionHead
            label="Форматы"
            title="Какое у вас событие?"
            subtitle="Выберите формат — форма бронирования откроется с уже заполненным типом события и подходящим числом гостей."
          />
          <div className="mt-14 grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
            {FORMATS.map((f, i) => (
              <Reveal key={f.type} delay={i * 70}>
                <Link
                  to={`/?type=${f.type}&guests=${f.guests}#booking`}
                  className="group flex h-full flex-col bg-white transition-shadow duration-300"
                  style={{ boxShadow: '0 0 0 1px #C9A84C33' }}
                >
                  <div className="overflow-hidden">
                    <img
                      src={img(f.image, 800)}
                      alt={f.title}
                      loading="lazy"
                      className="aspect-[4/3] w-full object-cover transition-transform duration-1000 group-hover:scale-[1.06]"
                    />
                  </div>
                  <div className="flex flex-1 flex-col p-6">
                    <p className="text-[10.5px] font-semibold uppercase tracking-[0.2em]" style={{ color: GOLD_DEEP }}>
                      {f.meta}
                    </p>
                    <h3 className="mt-2 font-serif text-[24px] font-medium leading-snug">{f.title}</h3>
                    <p className="mt-3 flex-1 text-[13.5px] font-light leading-[1.8] text-[#1a1917]/65">{f.text}</p>
                    <span
                      className="mt-5 inline-block self-start border-b pb-1 text-[11.5px] font-semibold uppercase tracking-[0.16em] transition-opacity group-hover:opacity-70"
                      style={{ borderColor: GOLD, color: GOLD_DEEP }}
                    >
                      Подобрать дату
                    </span>
                  </div>
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------- PROCESS + GALLERY --- */}
      <section className="pt-28" style={{ background: DARK }}>
        <div className="mx-auto max-w-5xl px-6 text-center">
          <SectionHead label="Как это работает" title="Как рождается ваше событие" dark />
          <div className="mt-16 grid gap-12 md:grid-cols-3">
            {[
              ['01', 'Заявка и дата', 'Вы выбираете ресторан, зал и дату — система сразу показывает свободное время. Менеджер связывается в течение часа.'],
              ['02', 'Дегустация и меню', 'Шеф выбранного ресторана собирает банкетное меню под ваш формат. Проводим дегустацию, согласуем детали и сервировку.'],
              ['03', 'Ваш вечер', 'Персональная команда зала ведет событие от первого гостя до последнего тоста. Вам остается только праздновать.'],
            ].map(([num, title, text], i) => (
              <Reveal key={num} delay={i * 100}>
                <p className="font-serif text-[40px] font-medium" style={{ color: GOLD }}>{num}</p>
                <h3 className="mt-3 font-serif text-[22px] font-medium text-[#F5F0E8]">{title}</h3>
                <p className="mx-auto mt-3 max-w-xs text-[13.5px] font-light leading-[1.85] text-[#F5F0E8]/65">{text}</p>
              </Reveal>
            ))}
          </div>
          <div className="mx-auto mt-14 max-w-xl border-t pt-8" style={{ borderColor: '#C9A84C30' }}>
            <p className="font-serif text-[18px] italic leading-relaxed text-[#F5F0E8]/85">
              «Три кухни, три шефа, одна команда сервиса — событие любого масштаба мы делаем как для своих.»
            </p>
            <p className="mt-3 text-[11px] uppercase tracking-[0.2em]" style={{ color: GOLD }}>Команда Maison Group</p>
          </div>
        </div>

        {/* Gallery strip closes the dark block */}
        <div className="mx-auto mt-20 grid max-w-5xl grid-cols-3 gap-2 px-5 pb-20 md:grid-cols-6">
          {GALLERY.map(([id, caption], i) => (
            <button
              key={id}
              onClick={() => setLightbox(i)}
              aria-label={`Открыть фото: ${caption}`}
              className="group relative cursor-pointer overflow-hidden"
            >
              <img
                src={img(id, 600)}
                alt={caption}
                loading="lazy"
                className="aspect-square w-full object-cover transition-transform duration-700 group-hover:scale-[1.07]"
              />
              <div className="absolute inset-0 flex items-end bg-black/0 p-2.5 opacity-0 transition-all duration-300 group-hover:bg-black/45 group-hover:opacity-100">
                <p className="text-[10px] uppercase tracking-[0.14em] text-white">{caption}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* --------------------------------------------------- PRIVATE DINING --- */}
      <section id="private" className="relative flex min-h-[85vh] items-center overflow-hidden">
        <img
          src={img('photo-1519225421980-715cb0215aed', 2200)}
          alt="Приватный зал с длинным столом"
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-black/60" />
        <div className="relative z-10 mx-auto max-w-3xl px-6 py-28 text-center">
          <SectionLabel>Private Dining &amp; Events</SectionLabel>
          <h2 className="mt-4 font-serif text-4xl font-medium text-white lg:text-6xl">Частные мероприятия</h2>
          <GoldLine className="mt-7" />
          <p className="mx-auto mt-8 max-w-xl text-[15.5px] font-light leading-[1.9] text-white/85">
            Шесть залов и террас в трех ресторанах — от приватной комнаты на четырнадцать персон до
            банкетного зала под большое торжество. Индивидуальное меню, персональный менеджер,
            сценарий вечера под ваше событие.
          </p>
          <p className="mt-7 text-[12.5px] uppercase tracking-[0.2em] text-white/60">
            Свадьбы · Юбилеи · Корпоративы · Винные ужины · Деловые встречи
          </p>
          <p className="mt-3 text-[13px] text-white/70">8–150 гостей · банкетное меню от 25 000 ₸ на гостя</p>
          <button
            onClick={() => goTo('#booking')}
            className="mt-10 cursor-pointer border bg-transparent px-8 py-4 text-[12px] font-semibold uppercase tracking-[0.16em] text-white transition-all hover:bg-[#C9A84C] hover:text-[#0F0F0F]"
            style={{ borderColor: GOLD }}
          >
            Обсудить мероприятие
          </button>
        </div>
      </section>

      {/* ---------------------------------------------------------- VOICES --- */}
      <section className="py-28" style={{ background: CREAM }}>
        <div className="mx-auto max-w-6xl px-5 lg:px-10">
          <SectionHead label="Гости" title="О наших вечерах" />
          <div className="mt-14 grid gap-8 md:grid-cols-3">
            {VOICES.map(([text, name, role], i) => (
              <Reveal key={name} delay={i * 90}>
                <figure className="flex h-full flex-col border p-7" style={{ borderColor: '#C9A84C33' }}>
                  <Quote className="h-5 w-5 shrink-0" style={{ color: GOLD }} />
                  <blockquote className="mt-4 flex-1 font-serif text-[18px] italic leading-[1.7] text-[#1a1917]/85">
                    {text}
                  </blockquote>
                  <figcaption className="mt-6 border-t pt-4" style={{ borderColor: '#C9A84C26' }}>
                    <p className="text-[13px] font-medium">{name}</p>
                    <p className="mt-0.5 text-[11.5px] uppercase tracking-[0.12em] text-[#1a1917]/45">{role}</p>
                  </figcaption>
                </figure>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- FAQ --- */}
      <section id="faq" className="py-28" style={{ background: LINEN }}>
        <div className="mx-auto max-w-3xl px-5">
          <SectionHead label="Вопросы" title="Что обычно спрашивают" />
          <div className="mt-12">
            <Accordion items={FAQ} />
          </div>
          <p className="mt-10 text-center text-[13.5px] font-light text-[#1a1917]/60">
            Не нашли ответ? Напишите на{' '}
            <a href={`mailto:${CONTACTS.email}`} className="border-b" style={{ borderColor: GOLD, color: GOLD_DEEP }}>
              {CONTACTS.email}
            </a>{' '}
            или позвоните{' '}
            <a href={CONTACTS.phoneHref} className="whitespace-nowrap border-b" style={{ borderColor: GOLD, color: GOLD_DEEP }}>
              {CONTACTS.phone}
            </a>
          </p>
        </div>
      </section>

      {/* --------------------------------------------------------- BOOKING --- */}
      <section id="booking" className="py-24" style={{ background: CREAM }}>
        <div className="mx-auto mb-2 max-w-2xl px-5 text-center">
          <SectionHead
            label="Бронирование"
            title="Забронируйте ваше событие"
            subtitle="Система покажет свободные даты и время в реальном времени. Для компаний от 8 гостей — персональный менеджер свяжется с вами в течение часа."
          />
        </div>
        <BookingWidget embedded />
        <p className="mt-6 text-center text-[13px] text-[#1a1917]/55">
          Бронирования принимаются ежедневно · отмена — не позднее чем за 24 часа ·{' '}
          <span className="whitespace-nowrap">
            <a href={`mailto:${CONTACTS.email}`} className="hover:text-[#1a1917]">{CONTACTS.email}</a>
            {' · '}
            <a href={CONTACTS.phoneHref} className="hover:text-[#1a1917]">{CONTACTS.phone}</a>
          </span>
        </p>
      </section>

      {/* -------------------------------------------------- LOCATION & HOURS --- */}
      <section id="location" className="grid lg:grid-cols-2" style={{ background: LINEN }}>
        <div className="relative min-h-[420px] overflow-hidden">
          <img
            src={img('photo-1559339352-11d035aa65de', 1600)}
            alt="Терраса ресторана"
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-black/25" />
          <div className="absolute bottom-8 left-8 text-white">
            <p className="text-[11px] uppercase tracking-[0.24em]">Алматы</p>
            <p className="mt-1 font-serif text-2xl">Три адреса в центре города</p>
          </div>
        </div>
        <div className="px-8 py-16 lg:px-14">
          <SectionLabel>Адреса и часы</SectionLabel>
          <div className="mt-8 space-y-4">
            {(restaurants || []).map((r) => (
              <div
                key={r.id}
                className="flex items-baseline justify-between gap-4 border-b pb-3"
                style={{ borderColor: '#C9A84C30' }}
              >
                <div>
                  <p className="font-serif text-[18px]">
                    <Link to={`/restaurants/${r.slug}`} className="transition-opacity hover:opacity-70">{r.name}</Link>
                  </p>
                  <p className="text-[12.5px] font-light text-[#1a1917]/60">{r.address}</p>
                </div>
                <a
                  href={`tel:${(r.phone || '').replace(/[^\d+]/g, '')}`}
                  className="whitespace-nowrap text-[12px] text-[#1a1917]/50 transition-colors hover:text-[#1a1917]"
                >
                  {r.phone}
                </a>
              </div>
            ))}
          </div>
          <div className="mt-8 grid gap-6 text-[13.5px] font-light text-[#1a1917]/75 sm:grid-cols-2">
            <div className="flex items-start gap-3">
              <Clock className="mt-0.5 h-4 w-4 shrink-0" style={{ color: GOLD }} />
              <div>
                <p>Вс–Чт: 12:00 — 00:00</p>
                <p>Пт–Сб: 12:00 — 02:00</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0" style={{ color: GOLD }} />
              <p>Валет-паркинг у всех ресторанов · Дресс-код: smart casual</p>
            </div>
          </div>
        </div>
      </section>

      <Footer />

      {lightbox !== null && (
        <Lightbox
          images={GALLERY.map(([id]) => img(id, 1800))}
          index={lightbox}
          onIndex={setLightbox}
          onClose={() => setLightbox(null)}
        />
      )}

      {/* Mobile sticky reserve bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 p-3 md:hidden">
        <button
          onClick={() => goTo('#booking')}
          className="w-full cursor-pointer py-4 text-[13px] font-semibold uppercase tracking-[0.16em] text-[#0F0F0F] shadow-modal"
          style={{ background: GOLD }}
        >
          Забронировать событие
        </button>
      </div>
    </div>
  )
}
