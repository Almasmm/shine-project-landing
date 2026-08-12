import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useQuery, useMutation } from '@tanstack/react-query'
import { Menu as MenuIcon, X, ChevronDown, ArrowRight, MapPin, Clock, Users } from 'lucide-react'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { money } from '@/lib/format'
import BookingWidget from './EventBooking'

/*
 * Single-page immersive landing for Maison Group.
 * Palette: #0F0F0F / #FAF8F3 / #F5F0E8 / #C9A84C. Sharp edges, thin gold
 * dividers, centered editorial typography (Cormorant Garamond + Inter light).
 */

const GOLD = '#C9A84C'
const DARK = '#0F0F0F'
const CREAM = '#FAF8F3'

const NAV_LINKS = [
  ['#restaurants', 'Рестораны'],
  ['#menu', 'Кухня'],
  ['#private', 'Мероприятия'],
  ['#cellar', 'Вино'],
  ['#press', 'Пресса'],
  ['#location', 'Контакты'],
]

const img = (id, w = 1600) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`

function GoldLine({ className }) {
  return <div className={cn('mx-auto h-px w-[60px]', className)} style={{ background: GOLD }} />
}

function SectionLabel({ children }) {
  return (
    <p className="text-[11px] font-semibold uppercase tracking-[0.35em]" style={{ color: GOLD }}>
      {children}
    </p>
  )
}

export default function Landing() {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()

  useEffect(() => {
    document.title = 'Maison Group — рестораны и частные мероприятия в Алматы'
    const onScroll = () => setScrolled(window.scrollY > 60)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Support /#section deep links and legacy route redirects.
  useEffect(() => {
    if (location.hash) {
      const el = document.querySelector(location.hash)
      if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth' }), 60)
    }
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
      {/* ------------------------------------------------------------- NAV --- */}
      <header
        className={cn(
          'fixed inset-x-0 top-0 z-40 transition-all duration-300',
          scrolled ? 'bg-[#0F0F0F]/95 py-3 backdrop-blur-sm' : 'bg-transparent py-6'
        )}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 lg:px-10">
          <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="cursor-pointer font-serif text-[19px] font-medium uppercase text-white" style={{ letterSpacing: '4px' }}>
            Maison
          </button>

          <nav className="hidden items-center gap-8 xl:flex">
            {NAV_LINKS.map(([hash, label]) => (
              <button
                key={hash}
                onClick={() => goTo(hash)}
                className="cursor-pointer text-[12px] font-medium uppercase tracking-[0.14em] text-white/70 transition-colors hover:text-white"
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-4">
            <button
              onClick={() => goTo('#booking')}
              className="hidden cursor-pointer border px-5 py-2.5 text-[12px] font-semibold uppercase tracking-[0.14em] transition-all hover:bg-[#C9A84C] hover:text-[#0F0F0F] md:block"
              style={{ borderColor: GOLD, color: GOLD }}
            >
              Забронировать событие
            </button>
            <button onClick={() => setMobileOpen(true)} className="cursor-pointer p-1 text-white xl:hidden">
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
            <button onClick={() => setMobileOpen(false)} className="cursor-pointer p-1 text-white">
              <X className="h-6 w-6" />
            </button>
          </div>
          <nav className="flex flex-1 flex-col items-center justify-center gap-7">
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
              className="mt-6 cursor-pointer border px-8 py-3.5 text-[13px] font-semibold uppercase tracking-[0.14em]"
              style={{ borderColor: GOLD, color: GOLD }}
            >
              Забронировать событие
            </button>
          </nav>
        </div>
      )}

      {/* ------------------------------------------------------------ HERO --- */}
      <section className="relative flex h-screen items-center justify-center overflow-hidden">
        <img
          src={img('photo-1414235077428-338989a2e8c0', 2400)}
          alt="Авторская подача — рестораны Maison Group"
          className="absolute inset-0 h-full w-full scale-105 object-cover animate-[kenburns_28s_ease-in-out_infinite_alternate]"
        />
        <style>{`@keyframes kenburns { from { transform: scale(1.05) translateY(0); } to { transform: scale(1.13) translateY(-14px); } }`}</style>
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/45 to-black/70" />
        <div className="relative z-10 px-5 text-center">
          <h1 className="font-serif text-[42px] font-medium uppercase leading-tight text-white sm:text-[52px]" style={{ letterSpacing: '10px' }}>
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
              onClick={() => goTo('#menu')}
              className="cursor-pointer border px-7 py-3.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-white transition-all hover:bg-white/10"
              style={{ borderColor: GOLD }}
            >
              Дегустационное меню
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
        <button onClick={() => goTo('#philosophy')} className="absolute bottom-8 left-1/2 z-10 -translate-x-1/2 cursor-pointer text-white/60 transition-colors hover:text-white">
          <ChevronDown className="h-7 w-7 animate-bounce" />
        </button>
      </section>

      {/* ------------------------------------------------------ PHILOSOPHY --- */}
      <section id="philosophy" className="py-28 text-center" style={{ background: DARK }}>
        <div className="mx-auto max-w-[640px] px-6">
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
        </div>
      </section>

      {/* ----------------------------------------------------- RESTAURANTS --- */}
      <section id="restaurants" className="py-28" style={{ background: CREAM }}>
        <div className="mx-auto max-w-7xl px-5 lg:px-10">
          <div className="text-center">
            <SectionLabel>Три ресторана</SectionLabel>
            <h2 className="mt-4 font-serif text-4xl font-medium lg:text-5xl">Один дом. Три характера.</h2>
            <GoldLine className="mt-7" />
          </div>

          <div className="mt-16 space-y-20">
            {(restaurants || []).map((r, i) => (
              <div
                key={r.id}
                className={cn(
                  'grid items-center gap-10 lg:grid-cols-2 lg:gap-16',
                  i % 2 === 1 && 'lg:[&>*:first-child]:order-2'
                )}
              >
                <div className="group overflow-hidden">
                  <img
                    src={r.cover_image}
                    alt={r.name}
                    loading="lazy"
                    className="aspect-[4/3] w-full object-cover transition-transform duration-1000 group-hover:scale-[1.05]"
                  />
                </div>
                <div className={cn('lg:px-4', i % 2 === 1 ? 'lg:text-right' : '')}>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.3em]" style={{ color: GOLD }}>
                    {r.concept}
                  </p>
                  <h3 className="mt-3 font-serif text-4xl font-medium">{r.name}</h3>
                  <p className="mt-4 max-w-lg text-[14.5px] font-light leading-[1.85] text-[#1a1917]/70 lg:inline-block">
                    {r.short_description}
                  </p>
                  <div className={cn('mt-5 flex flex-wrap gap-x-6 gap-y-1 text-[12px] uppercase tracking-[0.12em] text-[#1a1917]/50', i % 2 === 1 && 'lg:justify-end')}>
                    <span>{r.district}</span>
                    <span>до {r.capacity} гостей</span>
                    <span>чек от {money(r.average_check, { compact: true })}</span>
                  </div>
                  {/* Two event halls of this restaurant */}
                  <div className={cn('mt-6 grid max-w-lg gap-3 sm:grid-cols-2', i % 2 === 1 && 'lg:ml-auto')}>
                    {(r.event_spaces || []).map((space) => (
                      <div key={space.id} className="border p-4 text-left" style={{ borderColor: '#C9A84C40' }}>
                        <p className="font-serif text-[17px] leading-snug">{space.name}</p>
                        <p className="mt-1.5 flex items-center gap-1.5 text-[11.5px] uppercase tracking-[0.1em] text-[#1a1917]/50">
                          <Users className="h-3.5 w-3.5" style={{ color: GOLD }} />
                          {space.minimum_guests}–{space.capacity} гостей
                        </p>
                      </div>
                    ))}
                  </div>
                  <div className={cn('mt-7 flex flex-wrap gap-x-8 gap-y-3', i % 2 === 1 && 'lg:justify-end')}>
                    <Link
                      to={`/restaurants/${r.slug}`}
                      className="cursor-pointer border-b pb-1 text-[12px] font-semibold uppercase tracking-[0.16em] transition-opacity hover:opacity-70"
                      style={{ borderColor: GOLD, color: '#8a6d33' }}
                    >
                      Меню и галерея
                    </Link>
                    <button
                      onClick={() => goTo('#booking')}
                      className="cursor-pointer border-b border-transparent pb-1 text-[12px] font-semibold uppercase tracking-[0.16em] text-[#1a1917]/60 transition-colors hover:text-[#1a1917]"
                    >
                      Провести событие
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ MENU --- */}
      <section id="menu" className="py-28 text-center" style={{ background: '#F5F0E8' }}>
        <div className="mx-auto max-w-[680px] px-6">
          <SectionLabel>Гастрономия группы</SectionLabel>
          <h2 className="mt-4 font-serif text-4xl font-medium lg:text-5xl">Дегустационный сет Aurum</h2>
          <p className="mt-2 text-[13px] uppercase tracking-[0.2em] text-[#1a1917]/50">Осень · 7 подач</p>

          <div className="mt-14 space-y-10">
            {[
              ['Амюз-буш', 'Велюте из томленого картофеля, трюфельная пена, масло чеснока', null],
              ['Первая подача', 'Тартар из говядины, каперсы, хлеб на закваске', 'Просекко Extra Brut, Вальдоббьядене'],
              ['Вторая подача', 'Севиче из сибаса, юдзу, авокадо', 'Санкт-Урбан Рислинг, Мозель 2023'],
              ['Рыбная подача', 'Осетрина, соус из кумыса, полынь', 'Мерсо, Бургундия 2022'],
              ['Основная подача', 'Томленая ягнятина, печеный инжир, жю', 'Шамболь-Мюзиньи 2021'],
              ['Пре-десерт', 'Сорбет из облепихи, гранита из шампанского', null],
              ['Десерт', 'Крем-брюле с горным медом, копченая соль', 'Баньюльс, Руссильон 2020'],
            ].map(([course, dish, wine]) => (
              <div key={course}>
                <p className="text-[11px] font-semibold uppercase tracking-[0.3em]" style={{ color: GOLD }}>{course}</p>
                <p className="mt-2.5 font-serif text-[21px] leading-snug">{dish}</p>
                {wine && <p className="mt-1.5 text-[12.5px] font-light italic text-[#1a1917]/55">Винная пара — {wine}</p>}
                <div className="mx-auto mt-8 h-px w-[36px] bg-[#C9A84C]/40" />
              </div>
            ))}
          </div>

          <div className="mt-4 space-y-1.5 text-[13.5px] text-[#1a1917]/70">
            <p>Сет из 7 подач — <span className="font-medium text-[#1a1917]">45 000 ₸</span> на гостя</p>
            <p>Винное сопровождение — 24 000 ₸ · Вегетарианский сет — по запросу</p>
          </div>
          <button
            onClick={() => goTo('#booking')}
            className="mt-10 cursor-pointer px-8 py-4 text-[12px] font-semibold uppercase tracking-[0.16em] text-[#0F0F0F] transition-opacity hover:opacity-90"
            style={{ background: GOLD }}
          >
            Забронировать дегустацию
          </button>
        </div>
      </section>

      {/* --------------------------------------------------------- GALLERY --- */}
      <section className="py-20" style={{ background: DARK }}>
        <div className="mx-auto grid max-w-5xl grid-cols-3 gap-2 px-5 md:grid-cols-6">
          {[
            ['photo-1432139555190-58524dae6a55', 'Авторская подача'],
            ['photo-1550966871-3ed3cdb5ed0c', 'Зал при свечах'],
            ['photo-1577219491135-ce391730fb2c', 'Кухня'],
            ['photo-1510812431401-41d2bd2722f3', 'Винный погреб'],
            ['photo-1506976785307-8732e854ad03', 'Продукты'],
            ['photo-1519225421980-715cb0215aed', 'Банкет'],
          ].map(([id, caption]) => (
            <div key={id} className="group relative overflow-hidden">
              <img
                src={img(id, 600)}
                alt={caption}
                loading="lazy"
                className="aspect-square w-full object-cover transition-transform duration-700 group-hover:scale-[1.07]"
              />
              <div className="absolute inset-0 flex items-end bg-black/0 p-2.5 opacity-0 transition-all duration-300 group-hover:bg-black/45 group-hover:opacity-100">
                <p className="text-[10px] uppercase tracking-[0.14em] text-white">{caption}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* --------------------------------------------------------- PROCESS --- */}
      <section className="py-28 text-center" style={{ background: DARK }}>
        <div className="mx-auto max-w-5xl px-6">
          <SectionLabel>Как это работает</SectionLabel>
          <h2 className="mt-4 font-serif text-4xl font-medium text-[#F5F0E8] lg:text-5xl">
            Как рождается ваше событие
          </h2>
          <GoldLine className="mt-7" />
          <div className="mt-16 grid gap-12 md:grid-cols-3">
            {[
              ['01', 'Заявка и дата', 'Вы выбираете ресторан, зал и дату — система сразу показывает свободное время. Менеджер связывается в течение часа.'],
              ['02', 'Дегустация и меню', 'Шеф выбранного ресторана собирает банкетное меню под ваш формат. Проводим дегустацию, согласуем детали и сервировку.'],
              ['03', 'Ваш вечер', 'Персональная команда зала ведет событие от первого гостя до последнего тоста. Вам остается только праздновать.'],
            ].map(([num, title, text]) => (
              <div key={num}>
                <p className="font-serif text-[40px] font-medium" style={{ color: GOLD }}>{num}</p>
                <h3 className="mt-3 font-serif text-[22px] font-medium text-[#F5F0E8]">{title}</h3>
                <p className="mx-auto mt-3 max-w-xs text-[13.5px] font-light leading-[1.85] text-[#F5F0E8]/65">{text}</p>
              </div>
            ))}
          </div>
          <div className="mx-auto mt-14 max-w-xl border-t pt-8" style={{ borderColor: '#C9A84C30' }}>
            <p className="font-serif text-[18px] italic leading-relaxed text-[#F5F0E8]/85">
              «Три кухни, три шефа, одна команда сервиса — событие любого масштаба мы делаем как для своих.»
            </p>
            <p className="mt-3 text-[11px] uppercase tracking-[0.2em]" style={{ color: GOLD }}>Команда Maison Group</p>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------- CELLAR --- */}
      <section id="cellar" className="py-28 text-center" style={{ background: CREAM }}>
        <div className="mx-auto max-w-6xl px-5">
          <SectionLabel>Винная программа</SectionLabel>
          <h2 className="mt-4 font-serif text-4xl font-medium lg:text-5xl">Винный погреб</h2>
          <p className="mt-3 text-[13px] uppercase tracking-[0.2em] text-[#1a1917]/50">
            2 000+ бутылок · Старый Свет · Натуральные и биодинамические
          </p>
          <GoldLine className="mt-7" />

          <div className="mx-auto mt-14 grid max-w-4xl gap-10 md:grid-cols-3">
            {[
              ['По бокалам', '12 позиций в ротации, обновляются еженедельно под текущее меню', 'от 4 500 ₸'],
              ['Выбор сомелье', 'Винное путешествие, собранное командой под дегустационный сет', '24 000 ₸ на гостя'],
              ['Частный погреб', 'Резервная карта: редкие вертикали и коллекционные миллезимы', 'по запросу'],
            ].map(([title, text, price]) => (
              <div key={title}>
                <h3 className="font-serif text-[22px] font-medium">{title}</h3>
                <p className="mt-3 text-[13.5px] font-light leading-relaxed text-[#1a1917]/65">{text}</p>
                <p className="mt-3 text-[12px] font-semibold uppercase tracking-[0.14em]" style={{ color: '#8a6d33' }}>{price}</p>
              </div>
            ))}
          </div>

          <div className="mx-auto mt-16 grid max-w-4xl grid-cols-2 gap-x-8 gap-y-4 border-y py-8 md:grid-cols-4" style={{ borderColor: '#C9A84C40' }}>
            {[
              ['Barolo, Giacomo Conterno', '2021 · 68 000 ₸'],
              ['Pouilly-Fumé, Dagueneau', '2022 · 52 000 ₸'],
              ['Châteauneuf-du-Pape, Rayas', '2020 · 130 000 ₸'],
              ['Krug Grande Cuvée', 'NV · 150 000 ₸'],
            ].map(([name, detail]) => (
              <div key={name}>
                <p className="font-serif text-[15.5px] leading-snug">{name}</p>
                <p className="mt-1 text-[11.5px] uppercase tracking-[0.12em] text-[#1a1917]/50">{detail}</p>
              </div>
            ))}
          </div>

          <button
            onClick={() => goTo('#booking')}
            className="group mt-10 inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-semibold uppercase tracking-[0.16em] transition-opacity hover:opacity-70"
            style={{ color: '#8a6d33' }}
          >
            Забронировать винный ужин <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </button>
        </div>
      </section>

      {/* --------------------------------------------------- PRIVATE DINING --- */}
      <section id="private" className="relative flex min-h-[85vh] items-center overflow-hidden">
        <img
          src={img('photo-1464366400600-7168b8af9bc3', 2200)}
          alt="Приватный зал с длинным столом"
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
          <p className="mt-3 text-[13px] text-white/70">
            8–150 гостей · банкетное меню от 25 000 ₸ на гостя
          </p>
          <button
            onClick={() => goTo('#booking')}
            className="mt-10 cursor-pointer border px-8 py-4 text-[12px] font-semibold uppercase tracking-[0.16em] text-white transition-all hover:bg-[#C9A84C] hover:text-[#0F0F0F]"
            style={{ borderColor: GOLD }}
          >
            Обсудить мероприятие
          </button>
        </div>
      </section>

      {/* ----------------------------------------------------------- PRESS --- */}
      <section id="press" className="py-24 text-center" style={{ background: DARK }}>
        <div className="mx-auto max-w-6xl px-5">
          <h2 className="font-serif text-4xl font-medium text-[#F5F0E8]">Признание</h2>
          <GoldLine className="mt-6" />
          <div className="mt-14 grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['Esquire Kazakhstan', '«Мастер-класс сезонной сдержанности»'],
              ['Ресторанная премия GQ', 'Ресторан года — Aurum, 2024'],
              ['Forbes Kazakhstan', '«Лучшая винная карта страны» — The Cellar'],
              ['World Culinary Awards', 'Номинант — Лучший ресторан Центральной Азии, 2025'],
            ].map(([source, quote]) => (
              <div key={source}>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em]" style={{ color: GOLD }}>{source}</p>
                <p className="mt-3 font-serif text-[18px] italic leading-relaxed text-[#F5F0E8]/85">{quote}</p>
              </div>
            ))}
          </div>
          <p className="mt-12 text-[10.5px] uppercase tracking-[0.2em] text-[#F5F0E8]/30">
            Демонстрационный проект — упоминания вымышлены
          </p>
        </div>
      </section>

      {/* --------------------------------------------------------- BOOKING --- */}
      <section id="booking" className="py-24" style={{ background: CREAM }}>
        <div className="mx-auto mb-2 max-w-2xl px-5 text-center">
          <SectionLabel>Бронирование</SectionLabel>
          <h2 className="mt-4 font-serif text-4xl font-medium lg:text-5xl">Забронируйте ваше событие</h2>
          <p className="mt-4 text-[14px] font-light leading-relaxed text-[#1a1917]/65">
            Система покажет свободные даты и время в реальном времени. Для компаний от 8 гостей —
            персональный менеджер свяжется с вами в течение часа.
          </p>
          <GoldLine className="mt-7" />
        </div>
        <BookingWidget embedded />
        <p className="mt-6 text-center text-[13px] text-[#1a1917]/55">
          Бронирования принимаются ежедневно · отмена — не позднее чем за 24 часа ·{' '}
          <span className="whitespace-nowrap">events@maison-group.example · +7 (727) 000-00-00</span>
        </p>
      </section>

      {/* -------------------------------------------------- LOCATION & HOURS --- */}
      <section id="location" className="grid lg:grid-cols-2" style={{ background: '#F5F0E8' }}>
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
              <div key={r.id} className="flex items-baseline justify-between gap-4 border-b pb-3" style={{ borderColor: '#C9A84C30' }}>
                <div>
                  <p className="font-serif text-[18px]">{r.name}</p>
                  <p className="text-[12.5px] font-light text-[#1a1917]/60">{r.address}</p>
                </div>
                <p className="whitespace-nowrap text-[12px] text-[#1a1917]/50">{r.phone}</p>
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

      {/* ---------------------------------------------------------- FOOTER --- */}
      <Footer />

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

function Footer() {
  const [email, setEmail] = useState('')
  const [subscribed, setSubscribed] = useState(false)

  const subscribe = useMutation({
    mutationFn: () =>
      api.post('/public/contact', {
        name: 'Подписка на рассылку',
        email,
        message: `Прошу добавить ${email} в список рассылки сезонных меню и событий.`,
      }),
    onSuccess: () => setSubscribed(true),
  })

  return (
    <footer className="pb-24 pt-20 text-center md:pb-20" style={{ background: DARK }}>
      <p className="font-serif text-[22px] uppercase text-white" style={{ letterSpacing: '6px' }}>Maison</p>
      <p className="mt-4 text-[12.5px] font-light text-[#F5F0E8]/55">
        г. Алматы, пр. Аль-Фараби, 77/8 · +7 (727) 000-00-00
      </p>
      <div className="mt-6 flex justify-center gap-6 text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: GOLD }}>
        <span className="cursor-pointer transition-opacity hover:opacity-70">Instagram</span>
        <span className="cursor-pointer transition-opacity hover:opacity-70">Facebook</span>
      </div>

      <div className="mx-auto mt-10 max-w-sm px-6">
        {subscribed ? (
          <p className="text-[13px]" style={{ color: GOLD }}>Спасибо! Вы в списке — ждите сезонные анонсы.</p>
        ) : (
          <>
            <p className="text-[12px] uppercase tracking-[0.18em] text-[#F5F0E8]/50">
              Анонсы сезонных меню и событий
            </p>
            <div className="mt-4 flex border" style={{ borderColor: '#C9A84C60' }}>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ваш@email.com"
                className="min-w-0 flex-1 bg-transparent px-4 py-3 text-[13px] text-white outline-none placeholder:text-white/30"
              />
              <button
                onClick={() => email.includes('@') && subscribe.mutate()}
                disabled={subscribe.isPending}
                className="cursor-pointer px-5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0F0F0F] disabled:opacity-60"
                style={{ background: GOLD }}
              >
                Подписаться
              </button>
            </div>
          </>
        )}
      </div>

      <div className="mx-auto mt-12 max-w-4xl border-t px-6 pt-8" style={{ borderColor: '#ffffff14' }}>
        <p className="text-[11.5px] text-[#F5F0E8]/40">
          © 2026 Maison Restaurant Group · Демо-проект, все рестораны вымышлены ·{' '}
          <Link to="/login" className="transition-colors hover:text-[#F5F0E8]/70">Вход для сотрудников</Link>
        </p>
      </div>
    </footer>
  )
}
