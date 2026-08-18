import { useEffect, useState } from 'react'
import Lightbox from '@/components/public/Lightbox'
import { Link, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Menu as MenuIcon, X, ChevronDown, MapPin, Clock, Users, Quote } from 'lucide-react'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { money } from '@/lib/format'
import { useI18n, LangSwitch } from '@/lib/i18n'
import BookingWidget from './EventBooking'
import {
  GOLD, GOLD_DEEP, DARK, CREAM, LINEN, CONTACTS, BRAND, BRAND_TAGLINE, img,
  GoldLine, SectionLabel, SectionHead, Accordion, ScrollProgress, Reveal, Footer,
} from '@/components/public'

/*
 * Single-page immersive landing for Shine project by Nurakhmetova — сеть банкетных
 * ресторанов Absent · Diamond · Qurmet. Дизайн-язык прежний:
 * hero · philosophy(dark) · restaurants · formats · process+gallery(dark) ·
 * private(image) · voices · faq · booking · location · footer.
 * Все строки — через t(): интерфейс двуязычный (рус/қаз).
 */

const NAV_LINKS = [
  ['#restaurants', 'Рестораны'],
  ['#formats', 'Форматы'],
  ['#private', 'Мероприятия'],
  ['#faq', 'Вопросы'],
  ['#location', 'Контакты'],
]

/* Форматы событий — карточка открывает форму брони с типом и числом гостей. */
const FORMATS = [
  {
    type: 'WEDDING',
    title: 'Свадьбы',
    guests: 120,
    text: 'Большой зал со сценой и подиумом для молодоженов, дастархан по вашим традициям и команда, которая ведет той от встречи гостей до последнего танца.',
    image: 'photo-1519741497674-611481863552',
    meta: '80–250 гостей',
  },
  {
    type: 'KUDALYK',
    title: 'Кудалык и беташар',
    guests: 40,
    text: 'Камерный зал для сватовства и семейных церемоний: дастархан со всеми обычаями, отдельный вход и спокойная атмосфера для двух семей.',
    image: 'photo-1464366400600-7168b8af9bc3',
    meta: '20–60 гостей',
  },
  {
    type: 'ANNIVERSARY',
    title: 'Юбилеи',
    guests: 60,
    text: 'Той для юбиляра: сцена для поздравлений, экран для фильма о герое вечера, живая музыка и меню под гостей всех поколений.',
    image: 'photo-1511795409834-ef04bbd61622',
    meta: '30–120 гостей',
  },
  {
    type: 'AS',
    title: 'Ас — поминальный обед',
    guests: 50,
    text: 'Дневной зал на 1,5–3 часа: сдержанная сервировка, традиционное меню и внимательный сервис. Всё пройдет достойно и вовремя.',
    image: 'photo-1414235077428-338989a2e8c0',
    meta: '20–100 гостей',
  },
]

const VOICES = [
  ['Свадьбу на 180 гостей провели в Absent — от кудалыка до тоя всё вела одна команда. Родители до сих пор благодарят.', 'Айгерим и Даулет', 'Свадьба, Большой зал Absent'],
  ['Юбилей отца на 60 гостей в зале Gold. Меню собрали под старшее поколение, бешбармак — как дома. Ни одной накладки за вечер.', 'Марат Сулейменов', 'Юбилей, Diamond'],
  ['Проводили ас в малом зале Qurmet. Всё организовали за один день, спокойно и с уважением к традициям.', 'Семья Ахметовых', 'Ас, Qurmet'],
]

const FAQ = [
  ['За сколько нужно бронировать зал?', 'Свадьбы и большие тои в сезон (июнь–сентябрь) бронируют за 2–4 месяца. Кудалык и юбилеи — за 3–4 недели, ас — можно накануне. Календарь на сайте сразу показывает свободные даты и время.'],
  ['Как проходит оплата?', 'Три этапа: задаток при бронировании закрепляет дату, закупочный платеж — примерно половина остатка — вносится за одну-две недели до события, финальный расчет — в день тоя. Оплата наличными или картой.'],
  ['Возвращается ли задаток при отмене?', 'Задаток не возвращается — это закреплено договором в соответствии со ст. 337–338 Гражданского кодекса РК. Перенос на свободную дату возможен по согласованию с администратором, задаток при этом сохраняется.'],
  ['За что мы платим — за гостей или за места?', 'За заявленные места: например, 36 гостей плюс подиум на 4 персоны — это 40 мест. Если гостей придет меньше, сумма не пересчитывается; если больше — доплата по цене за место.'],
  ['Можно ли привезти свое мясо и напитки?', 'Да, это обычная практика: мясо на бешбармак, алкоголь и соки многие привозят сами. Принимаем по акту под счет, остатки возвращаем после тоя. Такие продукты не входят в стоимость меню.'],
  ['Можно ли посмотреть зал заранее?', 'Конечно. Оставьте заявку или позвоните — администратор покажет залы в удобное время до начала вечерних событий.'],
]

const GALLERY = [
  ['photo-1519225421980-715cb0215aed', 'Большой зал'],
  ['photo-1464366400600-7168b8af9bc3', 'Дастархан'],
  ['photo-1519741497674-611481863552', 'Той'],
  ['photo-1478146896981-b80fe463b330', 'Сервировка'],
  ['photo-1529636798458-92182e662485', 'Первый танец'],
  ['photo-1522413452208-996ff3f3e740', 'Праздничный стол'],
]

export default function Landing() {
  const { t, locale } = useI18n()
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
    document.title = t('Shine project — банкетные рестораны Астаны: свадьбы, юбилеи, кудалык')
    const onScroll = () => setScrolled(window.scrollY > 60)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [t, locale])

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
        {t('Перейти к бронированию')}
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
            {BRAND}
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
                {t(label)}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-4">
            <LangSwitch dark />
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
              {t('Забронировать')}
            </button>
            <button
              onClick={() => setMobileOpen(true)}
              aria-label={t('Открыть меню')}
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
            <p className="font-serif text-[19px] uppercase text-white" style={{ letterSpacing: '4px' }}>{BRAND}</p>
            <button onClick={() => setMobileOpen(false)} aria-label={t('Закрыть меню')} className="cursor-pointer p-1 text-white">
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
                {t(label)}
              </button>
            ))}
            <button
              onClick={() => goTo('#booking')}
              className="mt-6 cursor-pointer border bg-transparent px-8 py-3.5 text-[13px] font-semibold uppercase tracking-[0.14em]"
              style={{ borderColor: GOLD, color: GOLD }}
            >
              {t('Забронировать событие')}
            </button>
            <LangSwitch dark className="mt-4" />
            <a href={CONTACTS.phoneHref} className="mt-2 text-[14px] font-light text-white/60">
              {CONTACTS.phone}
            </a>
          </nav>
        </div>
      )}

      {/* ------------------------------------------------------------ HERO --- */}
      <section className="relative flex h-screen items-center justify-center overflow-hidden">
        <img
          src={img('photo-1519225421980-715cb0215aed', 2400)}
          alt={t('Банкетный зал Shine project')}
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
            {BRAND}
          </h1>
          <p className="mt-2 font-serif text-[17px] italic text-white/80" style={{ letterSpacing: '2px' }}>
            {BRAND_TAGLINE}
          </p>
          <p className="mt-4 text-[13px] uppercase tracking-[0.3em] text-white/75">
            {t('Три банкетных ресторана · Астана')}
          </p>
          <GoldLine className="my-7" />
          <p className="mx-auto max-w-xl font-serif text-[22px] italic leading-relaxed text-[#F5F0E8]">
            {t('Той, каким он должен быть: от кудалыка на сорок гостей до свадьбы на двести пятьдесят')}
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <button
              onClick={() => goTo('#restaurants')}
              className="cursor-pointer border bg-transparent px-7 py-3.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-white transition-all hover:bg-white/10"
              style={{ borderColor: GOLD }}
            >
              {t('Наши рестораны')}
            </button>
            <button
              onClick={() => goTo('#booking')}
              className="cursor-pointer px-7 py-3.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-[#0F0F0F] transition-opacity hover:opacity-90"
              style={{ background: GOLD }}
            >
              {t('Забронировать событие')}
            </button>
          </div>
        </div>
        <button
          onClick={() => goTo('#philosophy')}
          aria-label={t('К следующему разделу')}
          className="absolute bottom-8 left-1/2 z-10 -translate-x-1/2 cursor-pointer text-white/60 transition-colors hover:text-white"
        >
          <ChevronDown className="h-7 w-7 animate-bounce motion-reduce:animate-none" />
        </button>
      </section>

      {/* ------------------------------------------------------ PHILOSOPHY --- */}
      <section id="philosophy" className="py-28 text-center" style={{ background: DARK }}>
        <Reveal className="mx-auto max-w-[640px] px-6">
          <GoldLine />
          <h2 className="mt-8 font-serif text-4xl font-medium text-[#F5F0E8] lg:text-5xl">{t('Дастархан — это уважение')}</h2>
          <p className="mt-8 text-[15.5px] font-light leading-[1.9] text-[#F5F0E8]/80">
            {t('Той — это не просто банкет. Это день, ради которого семья собирается из трех городов, и стол, о котором будут говорить еще год. Мы накрываем дастархан по всем традициям: бешбармак из конины, казы собственного посола, баурсаки из печи — и ведем событие так, чтобы хозяевам осталось только принимать поздравления.')}
          </p>
          <p className="mt-8 font-serif text-[17px] italic text-[#C9A84C]">{t('— Бахыт Омаров, бренд-шеф сети')}</p>
          <GoldLine className="mt-8" />
        </Reveal>

        {/* Group facts — quiet numbers, not marketing badges */}
        <div className="mx-auto mt-20 grid max-w-4xl grid-cols-2 gap-y-10 px-6 md:grid-cols-4">
          {[
            ['3', 'ресторана'],
            ['7', 'залов'],
            ['870', 'гостей одновременно'],
            ['1200+', 'тоев проведено'],
          ].map(([n, label], i) => (
            <Reveal key={label} delay={i * 80}>
              <p className="font-serif text-[40px] font-medium" style={{ color: GOLD }}>{n}</p>
              <p className="mt-1 text-[11.5px] uppercase tracking-[0.18em] text-[#F5F0E8]/50">{t(label)}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ----------------------------------------------------- RESTAURANTS --- */}
      <section id="restaurants" className="py-28" style={{ background: CREAM }}>
        <div className="mx-auto max-w-7xl px-5 lg:px-10">
          <SectionHead label={t('Три ресторана')} title={t('Выберите свой зал')} />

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
                    <span>{t('до {n} гостей', { n: r.capacity })}</span>
                    <span>{t('от {price} за место', { price: money(r.average_check, { compact: true }) })}</span>
                  </div>
                  {/* Залы этого ресторана — сразу в форму брони */}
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
                          {t('{min}–{max} гостей', { min: space.minimum_guests, max: space.capacity })}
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
                      {t('Меню и залы')}
                    </Link>
                    <Link
                      to={`/?restaurant=${r.id}#booking`}
                      className="cursor-pointer border-b border-transparent pb-1 text-[12px] font-semibold uppercase tracking-[0.16em] text-[#1a1917]/60 transition-colors hover:text-[#1a1917]"
                    >
                      {t('Провести событие')}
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
            label={t('Форматы')}
            title={t('Какое у вас событие?')}
            subtitle={t('Выберите формат — форма бронирования откроется с уже заполненным типом события и подходящим числом гостей.')}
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
                      alt={t(f.title)}
                      loading="lazy"
                      className="aspect-[4/3] w-full object-cover transition-transform duration-1000 group-hover:scale-[1.06]"
                    />
                  </div>
                  <div className="flex flex-1 flex-col p-6">
                    <p className="text-[10.5px] font-semibold uppercase tracking-[0.2em]" style={{ color: GOLD_DEEP }}>
                      {t(f.meta)}
                    </p>
                    <h3 className="mt-2 font-serif text-[24px] font-medium leading-snug">{t(f.title)}</h3>
                    <p className="mt-3 flex-1 text-[13.5px] font-light leading-[1.8] text-[#1a1917]/65">{t(f.text)}</p>
                    <span
                      className="mt-5 inline-block self-start border-b pb-1 text-[11.5px] font-semibold uppercase tracking-[0.16em] transition-opacity group-hover:opacity-70"
                      style={{ borderColor: GOLD, color: GOLD_DEEP }}
                    >
                      {t('Подобрать дату')}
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
          <SectionHead label={t('Как это работает')} title={t('Три шага до вашего тоя')} dark />
          <div className="mt-16 grid gap-12 md:grid-cols-3">
            {[
              ['01', 'Заявка и дата', 'Вы выбираете ресторан, зал и время — календарь сразу показывает, что свободно. Администратор перезвонит в течение часа.'],
              ['02', 'Меню и задаток', 'Выбираете банкетное меню с ценой за место, согласуете детали и вносите задаток — дата закреплена за вами.'],
              ['03', 'Ваш той', 'Официанты за каждым столом, кухня и администратор ведут событие от первого гостя до последнего тоста. Вам остается праздновать.'],
            ].map(([num, title, text], i) => (
              <Reveal key={num} delay={i * 100}>
                <p className="font-serif text-[40px] font-medium" style={{ color: GOLD }}>{num}</p>
                <h3 className="mt-3 font-serif text-[22px] font-medium text-[#F5F0E8]">{t(title)}</h3>
                <p className="mx-auto mt-3 max-w-xs text-[13.5px] font-light leading-[1.85] text-[#F5F0E8]/65">{t(text)}</p>
              </Reveal>
            ))}
          </div>
          <div className="mx-auto mt-14 max-w-xl border-t pt-8" style={{ borderColor: '#C9A84C30' }}>
            <p className="font-serif text-[18px] italic leading-relaxed text-[#F5F0E8]/85">
              {t('«Каждый той мы делаем как для своей семьи — поэтому к нам возвращаются со следующим поколением.»')}
            </p>
            <p className="mt-3 text-[11px] uppercase tracking-[0.2em]" style={{ color: GOLD }}>{t('Команда Shine project')}</p>
          </div>
        </div>

        {/* Gallery strip closes the dark block */}
        <div className="mx-auto mt-20 grid max-w-5xl grid-cols-3 gap-2 px-5 pb-20 md:grid-cols-6">
          {GALLERY.map(([id, caption], i) => (
            <button
              key={id}
              onClick={() => setLightbox(i)}
              aria-label={t('Открыть фото: {caption}', { caption: t(caption) })}
              className="group relative cursor-pointer overflow-hidden"
            >
              <img
                src={img(id, 600)}
                alt={t(caption)}
                loading="lazy"
                className="aspect-square w-full object-cover transition-transform duration-700 group-hover:scale-[1.07]"
              />
              <div className="absolute inset-0 flex items-end bg-black/0 p-2.5 opacity-0 transition-all duration-300 group-hover:bg-black/45 group-hover:opacity-100">
                <p className="text-[10px] uppercase tracking-[0.14em] text-white">{t(caption)}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* --------------------------------------------------- PRIVATE EVENTS --- */}
      <section id="private" className="relative flex min-h-[85vh] items-center overflow-hidden">
        <img
          src={img('photo-1519741497674-611481863552', 2200)}
          alt={t('Свадебный банкет')}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-black/60" />
        <div className="relative z-10 mx-auto max-w-3xl px-6 py-28 text-center">
          <SectionLabel>Toi &amp; Events</SectionLabel>
          <h2 className="mt-4 font-serif text-4xl font-medium text-white lg:text-6xl">{t('Ваш той — наша работа')}</h2>
          <GoldLine className="mt-7" />
          <p className="mx-auto mt-8 max-w-xl text-[15.5px] font-light leading-[1.9] text-white/85">
            {t('Семь залов в трех ресторанах — от камерного зала на сорок гостей до Большого зала Absent на двести пятьдесят. Банкетное меню с ценой за место, свой дастархан, сцена, подиум для молодоженов и команда, которая ведет вечер.')}
          </p>
          <p className="mt-7 text-[12.5px] uppercase tracking-[0.2em] text-white/60">
            {t('Свадьбы · Кудалык · Юбилеи · Беташар · Ас')}
          </p>
          <p className="mt-3 text-[13px] text-white/70">{t('20–250 гостей · банкетное меню от 11 000 ₸ за место')}</p>
          <button
            onClick={() => goTo('#booking')}
            className="mt-10 cursor-pointer border bg-transparent px-8 py-4 text-[12px] font-semibold uppercase tracking-[0.16em] text-white transition-all hover:bg-[#C9A84C] hover:text-[#0F0F0F]"
            style={{ borderColor: GOLD }}
          >
            {t('Обсудить мероприятие')}
          </button>
        </div>
      </section>

      {/* ---------------------------------------------------------- VOICES --- */}
      <section className="py-28" style={{ background: CREAM }}>
        <div className="mx-auto max-w-6xl px-5 lg:px-10">
          <SectionHead label={t('Гости')} title={t('О наших тоях')} />
          <div className="mt-14 grid gap-8 md:grid-cols-3">
            {VOICES.map(([text, name, role], i) => (
              <Reveal key={name} delay={i * 90}>
                <figure className="flex h-full flex-col border p-7" style={{ borderColor: '#C9A84C33' }}>
                  <Quote className="h-5 w-5 shrink-0" style={{ color: GOLD }} />
                  <blockquote className="mt-4 flex-1 font-serif text-[18px] italic leading-[1.7] text-[#1a1917]/85">
                    {t(text)}
                  </blockquote>
                  <figcaption className="mt-6 border-t pt-4" style={{ borderColor: '#C9A84C26' }}>
                    <p className="text-[13px] font-medium">{name}</p>
                    <p className="mt-0.5 text-[11.5px] uppercase tracking-[0.12em] text-[#1a1917]/45">{t(role)}</p>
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
          <SectionHead label={t('Вопросы')} title={t('Что обычно спрашивают')} />
          <div className="mt-12">
            <Accordion items={FAQ.map(([q, a]) => [t(q), t(a)])} />
          </div>
          <p className="mt-10 text-center text-[13.5px] font-light text-[#1a1917]/60">
            {t('Не нашли ответ? Напишите на')}{' '}
            <a href={`mailto:${CONTACTS.email}`} className="border-b" style={{ borderColor: GOLD, color: GOLD_DEEP }}>
              {CONTACTS.email}
            </a>{' '}
            {t('или позвоните')}{' '}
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
            label={t('Бронирование')}
            title={t('Забронируйте ваше событие')}
            subtitle={t('Календарь показывает свободные даты и время каждого зала в реальном времени. Администратор перезвонит в течение часа и рассчитает смету.')}
          />
        </div>
        <BookingWidget embedded />
        <p className="mt-6 text-center text-[13px] text-[#1a1917]/55">
          {t('Заявки принимаются ежедневно · дата закрепляется задатком ·')}{' '}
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
            src={img('photo-1478146896981-b80fe463b330', 1600)}
            alt={t('Банкетный зал')}
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-black/25" />
          <div className="absolute bottom-8 left-8 text-white">
            <p className="text-[11px] uppercase tracking-[0.24em]">{t('Астана')}</p>
            <p className="mt-1 font-serif text-2xl">{t('Три адреса в городе')}</p>
          </div>
        </div>
        <div className="px-8 py-16 lg:px-14">
          <SectionLabel>{t('Адреса и часы')}</SectionLabel>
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
                <p>{t('Ежедневно: 10:00 — 24:00')}</p>
                <p>{t('Дневные события — с 10:00, банкеты — до 24:00')}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0" style={{ color: GOLD }} />
              <p>{t('Парковка у всех ресторанов · залы для дневных и вечерних событий')}</p>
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
          {t('Забронировать событие')}
        </button>
      </div>
    </div>
  )
}
