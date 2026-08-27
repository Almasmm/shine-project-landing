import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Plus, Minus, Menu as MenuIcon, X } from 'lucide-react'
import { RESTAURANTS } from '@/data/restaurants'
import { submitSubmission } from '@/lib/submissions'
import { cn } from '@/lib/utils'
import { useI18n, LangSwitch } from '@/lib/i18n'

/*
 * Shared building blocks of the public site (landing + per-restaurant pages).
 * Everything here speaks one language: #0F0F0F / #FAF8F3 / #F5F0E8 / #C9A84C,
 * sharp edges, thin gold dividers, Cormorant Garamond headings.
 */

export const GOLD = '#C9A84C'
export const GOLD_DEEP = '#8a6d33'
export const DARK = '#0F0F0F'
export const CREAM = '#FAF8F3'
export const LINEN = '#F5F0E8'

export const CONTACTS = {
  phone: '+7-778-111-06-61',
  phoneHref: 'tel:+77781110661',
  email: 'hello@shineproject.kz',
  address: 'г. Астана',
  instagram: 'https://instagram.com/',
  facebook: 'https://facebook.com/',
}

/** Бренд сети (§1 ТЗ) — латиницей, одинаково в обоих языках. */
export const BRAND = 'Shine project'

/** Подпись под названием сети (§1 ТЗ). */
export const BRAND_TAGLINE = 'By Nurakhmetova'
export const DASHBOARD_URL = import.meta.env.VITE_DASHBOARD_URL || 'http://localhost:5174'

/** Unsplash URL helper — one place to tune quality/width. */
export const img = (id, w = 1600) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`

export function GoldLine({ className }) {
  return <div className={cn('mx-auto h-px w-[60px]', className)} style={{ background: GOLD }} />
}

export function SectionLabel({ children, className }) {
  return (
    <p
      className={cn('text-[11px] font-semibold uppercase tracking-[0.35em]', className)}
      style={{ color: GOLD }}
    >
      {children}
    </p>
  )
}

/** Section heading block: label → serif title → gold rule. */
export function SectionHead({ label, title, subtitle, dark }) {
  return (
    <div className="text-center">
      {label && <SectionLabel>{label}</SectionLabel>}
      <h2
        className={cn(
          'mt-4 font-serif text-4xl font-medium lg:text-5xl',
          dark ? 'text-[#F5F0E8]' : 'text-[#1a1917]'
        )}
      >
        {title}
      </h2>
      {subtitle && (
        <p
          className={cn(
            'mx-auto mt-5 max-w-xl text-[14.5px] font-light leading-[1.85]',
            dark ? 'text-[#F5F0E8]/70' : 'text-[#1a1917]/65'
          )}
        >
          {subtitle}
        </p>
      )}
      <GoldLine className="mt-7" />
    </div>
  )
}

/* ------------------------------------------------------------- Accordion ---
 * Used by the FAQ. One panel open at a time; fully keyboard-operable.
 */
export function Accordion({ items }) {
  const [open, setOpen] = useState(0)
  return (
    <div className="divide-y" style={{ borderColor: '#C9A84C33' }}>
      {items.map(([q, a], i) => {
        const isOpen = open === i
        return (
          <div key={q} style={{ borderColor: '#C9A84C33' }} className="border-t last:border-b">
            <button
              onClick={() => setOpen(isOpen ? -1 : i)}
              aria-expanded={isOpen}
              className="flex w-full cursor-pointer items-center justify-between gap-6 py-5 text-left transition-colors hover:opacity-80"
            >
              <span className="font-serif text-[19px] leading-snug text-[#1a1917] sm:text-[21px]">{q}</span>
              {isOpen ? (
                <Minus className="h-4 w-4 shrink-0" style={{ color: GOLD }} />
              ) : (
                <Plus className="h-4 w-4 shrink-0" style={{ color: GOLD }} />
              )}
            </button>
            <div
              className={cn(
                'grid transition-all duration-300 ease-out',
                isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
              )}
            >
              <div className="overflow-hidden">
                <p className="pb-6 pr-10 text-[14px] font-light leading-[1.9] text-[#1a1917]/70">{a}</p>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------- Scroll progress ---
 * A 2px gold hairline showing how far down the page the reader is.
 */
export function ScrollProgress() {
  const [pct, setPct] = useState(0)
  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      setPct(max > 0 ? (window.scrollY / max) * 100 : 0)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])
  return (
    <div className="fixed inset-x-0 top-0 z-50 h-[2px] bg-transparent">
      <div
        className="h-full transition-[width] duration-150 ease-out"
        style={{ width: `${pct}%`, background: GOLD }}
      />
    </div>
  )
}

/* ----------------------------------------------------------- Reveal ------
 * Fades a block up the first time it enters the viewport. Respects
 * prefers-reduced-motion by rendering the final state immediately.
 */
export function Reveal({ children, className, delay = 0 }) {
  const [shown, setShown] = useState(false)
  const [node, setNode] = useState(null)

  useEffect(() => {
    if (!node) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setShown(true)
      return
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShown(true)
          io.disconnect()
        }
      },
      { rootMargin: '0px 0px -12% 0px' }
    )
    io.observe(node)
    return () => io.disconnect()
  }, [node])

  return (
    <div
      ref={setNode}
      className={cn('transition-all duration-[900ms] ease-out', className)}
      style={{
        opacity: shown ? 1 : 0,
        transform: shown ? 'none' : 'translateY(26px)',
        transitionDelay: `${delay}ms`,
      }}
    >
      {children}
    </div>
  )
}

/* ------------------------------------------------------------ SiteHeader ---
 * One header for every page: brand, the three restaurants (each its own
 * page), the landing sections, phone and the booking CTA. Section links
 * carry the /#hash, so they work from a restaurant or the booking page too —
 * the landing scrolls to the section on arrival.
 *
 * The bar is exactly the same height on every page — a restaurant page hangs
 * its own anchors on PageAnchors below the hero instead of growing a second
 * row here, which used to shift the crest and the hero on navigation.
 * `solid` is for pages with no hero image to sit on.
 */
export const SECTION_LINKS = [
  ['#formats', 'Форматы'],
  ['#private', 'Мероприятия'],
  ['#faq', 'Вопросы'],
  ['#location', 'Контакты'],
]

export function SiteHeader({ activeSection = '', activeSlug = '', solid = false, bookingTo = '/booking' }) {
  const { t } = useI18n()
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Lock the page behind the mobile overlay and close it on Esc.
  useEffect(() => {
    if (!mobileOpen) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => e.key === 'Escape' && setMobileOpen(false)
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [mobileOpen])

  // Any navigation closes the overlay.
  useEffect(() => setMobileOpen(false), [location.pathname, location.hash])

  const compact = solid || scrolled

  /*
   * Two tiers, so the row reads instead of crowding: the restaurants sit
   * under the brand as one lockup, the landing sections stay to the right,
   * small and dim.
   */
  const underline = 'relative after:absolute after:-bottom-1.5 after:left-0 after:h-px after:bg-[#C9A84C] after:transition-all after:duration-300 after:content-[""]'
  // Children of the crest: Inter against the brand's Cormorant, two thirds the
  // size, twice the tracking — a different voice, not a smaller echo.
  const brandItem = (active) =>
    cn(
      'font-sans text-[9.5px] font-medium uppercase leading-none transition-colors hover:text-white',
      'relative after:absolute after:-bottom-1 after:left-0 after:h-px after:bg-[#C9A84C] after:transition-all after:duration-300 after:content-[""]',
      active ? 'text-[#C9A84C] after:w-full' : 'text-white/45 after:w-0 hover:after:w-full'
    )
  const navItem = (active) =>
    cn(
      'text-[11px] font-medium uppercase tracking-[0.16em] transition-colors hover:text-white',
      underline,
      active ? 'text-[#C9A84C] after:w-full' : 'text-white/50 after:w-0 hover:after:w-full'
    )

  // On the landing the sections are on this very page, so scroll instead of
  // navigating: a <Link> to the hash we are already on produces no location
  // change and therefore no scroll. Elsewhere the link takes you home first.
  const onLanding = location.pathname === '/'
  const goSection = (hash) => {
    setMobileOpen(false)
    // The overlay locks body scroll — let it unmount before we scroll.
    requestAnimationFrame(() => document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth' }))
  }
  const sectionLink = (hash, label, className) =>
    onLanding ? (
      <button key={hash} onClick={() => goSection(hash)} className={cn('cursor-pointer', className)}>
        {t(label)}
      </button>
    ) : (
      <Link key={hash} to={`/${hash}`} className={className}>
        {t(label)}
      </Link>
    )

  return (
    <>
      <header
        className={cn(
          'fixed inset-x-0 top-0 z-40 transition-all duration-300',
          compact ? 'bg-[#0F0F0F]/95 py-3 backdrop-blur-sm' : 'bg-transparent py-6'
        )}
      >
        {/*
          * Three columns with a 1fr_auto_1fr track so the crest sits on the
          * true centre of the bar no matter how wide the sides run.
          */}
        <div className="mx-auto grid max-w-7xl grid-cols-[1fr_auto_1fr] items-center gap-4 px-5 lg:px-10">
          <div className="flex items-center justify-start">
            <button
              onClick={() => setMobileOpen(true)}
              aria-label={t('Открыть меню')}
              className="cursor-pointer p-1 text-white lg:hidden"
            >
              <MenuIcon className="h-6 w-6" />
            </button>
            <nav className="hidden items-center gap-6 lg:flex">
              {SECTION_LINKS.map(([hash, label]) => sectionLink(hash, label, navItem(activeSection === hash)))}
            </nav>
          </div>

          {/*
            * The crest: the network name carries the weight in the serif, the
            * three restaurants sit beneath it in the sans — smaller, wider,
            * quieter — so they read as its children rather than as siblings.
            */}
          <div className="flex flex-col items-center">
            <Link
              to="/"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className={cn(
                'whitespace-nowrap font-serif font-medium uppercase text-white transition-all duration-300 hover:opacity-80',
                compact ? 'text-[17px]' : 'text-[20px]'
              )}
              style={{ letterSpacing: '5px', marginRight: '-5px' }}
            >
              {BRAND}
            </Link>
            <span
              className={cn('hidden h-px transition-all duration-300 lg:block', compact ? 'my-1 w-5' : 'my-1.5 w-7')}
              style={{ background: '#C9A84C66' }}
              aria-hidden="true"
            />
            <div className="hidden items-center gap-2.5 lg:flex">
              {RESTAURANTS.map((r, i) => (
                <span key={r.slug} className="flex items-center gap-2.5">
                  {i > 0 && <span className="text-[7px]" style={{ color: '#C9A84C88' }}>&#9679;</span>}
                  <Link
                    to={`/restaurants/${r.slug}`}
                    className={brandItem(activeSlug === r.slug)}
                    style={{ letterSpacing: '0.3em', marginRight: '-0.3em' }}
                  >
                    {r.name}
                  </Link>
                </span>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-4">
            <LangSwitch dark />
            <a
              href={CONTACTS.phoneHref}
              className="hidden text-[12px] font-light tracking-[0.04em] text-white/55 transition-colors hover:text-white 2xl:block"
            >
              {CONTACTS.phone}
            </a>
            <Link
              to={bookingTo}
              className="hidden border bg-transparent px-6 py-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] transition-all hover:bg-[#C9A84C] hover:text-[#0F0F0F] md:block"
              style={{ borderColor: GOLD, color: GOLD }}
            >
              {t('Забронировать')}
            </Link>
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
          <nav className="flex flex-1 flex-col items-center justify-center gap-5 overflow-y-auto py-6">
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-white/35">{t('Рестораны')}</p>
            {RESTAURANTS.map((r) => (
              <Link
                key={r.slug}
                to={`/restaurants/${r.slug}`}
                className={cn(
                  'font-serif text-3xl transition-colors hover:text-white',
                  activeSlug === r.slug ? 'text-[#C9A84C]' : 'text-[#F5F0E8]/85'
                )}
              >
                {r.name}
              </Link>
            ))}
            <span className="my-4 h-px w-16" style={{ background: '#ffffff26' }} aria-hidden="true" />
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-white/35">{t('Разделы')}</p>
            {SECTION_LINKS.map(([hash, label]) =>
              sectionLink(hash, label, 'text-[15px] font-light uppercase tracking-[0.16em] text-[#F5F0E8]/75 transition-colors hover:text-white')
            )}
            <Link
              to={bookingTo}
              className="mt-6 border bg-transparent px-8 py-3.5 text-[13px] font-semibold uppercase tracking-[0.14em]"
              style={{ borderColor: GOLD, color: GOLD }}
            >
              {t('Забронировать событие')}
            </Link>
            <LangSwitch dark className="mt-4" />
            <a href={CONTACTS.phoneHref} className="mt-2 text-[14px] font-light text-white/60">
              {CONTACTS.phone}
            </a>
          </nav>
        </div>
      )}
    </>
  )
}

/* ----------------------------------------------------------- PageAnchors ---
 * Anchors within one page (Меню · Залы · Галерея). Sits in the flow under the
 * hero and sticks below the compact header once it gets there, so it never
 * changes the header's height.
 */
export function PageAnchors({ items, onSelect }) {
  const { t } = useI18n()
  return (
    <div className="sticky top-16 z-30 border-y" style={{ background: DARK, borderColor: '#ffffff14' }}>
      <nav className="mx-auto flex max-w-7xl items-center gap-7 overflow-x-auto px-5 py-3.5 lg:px-10">
        {items.map(([hash, label]) => (
          <button
            key={hash}
            onClick={() => onSelect?.(hash)}
            className="shrink-0 cursor-pointer text-[11px] font-medium uppercase tracking-[0.16em] text-white/55 transition-colors hover:text-white"
          >
            {t(label)}
          </button>
        ))}
      </nav>
    </div>
  )
}

/* ---------------------------------------------------------------- Footer --- */
export function Footer() {
  const { t } = useI18n()
  const [email, setEmail] = useState('')
  const [subscribed, setSubscribed] = useState(false)
  const [touched, setTouched] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const subscribe = async () => {
    setSubmitting(true)
    await submitSubmission('newsletter', { email })
    setSubmitting(false)
    setSubscribed(true)
  }

  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)

  return (
    <footer className="pb-24 pt-20 md:pb-20" style={{ background: DARK }}>
      <div className="mx-auto max-w-6xl px-6">
        <div className="grid gap-12 text-center md:grid-cols-3 md:text-left">
          {/* Brand */}
          <div>
            <p className="font-serif text-[22px] uppercase text-white" style={{ letterSpacing: '6px' }}>
              {BRAND}
            </p>
            <p className="mt-1 font-serif text-[13px] italic text-[#C9A84C]" style={{ letterSpacing: '1.5px' }}>
              {BRAND_TAGLINE}
            </p>
            <p className="mt-4 text-[12.5px] font-light leading-relaxed text-[#F5F0E8]/55">
              {t('Три банкетных ресторана в Астане: Absent, Diamond и Qurmet. Свадьбы, юбилеи, кудалык и Ас.')}
            </p>
            <div
              className="mt-5 flex justify-center gap-6 text-[11px] font-semibold uppercase tracking-[0.2em] md:justify-start"
              style={{ color: GOLD }}
            >
              <a href={CONTACTS.instagram} target="_blank" rel="noreferrer noopener" className="transition-opacity hover:opacity-70">
                Instagram
              </a>
              <a href={CONTACTS.facebook} target="_blank" rel="noreferrer noopener" className="transition-opacity hover:opacity-70">
                Facebook
              </a>
            </div>
          </div>

          {/* Contacts */}
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em]" style={{ color: GOLD }}>
              {t('Контакты')}
            </p>
            <div className="mt-5 space-y-2 text-[13px] font-light text-[#F5F0E8]/70">
              <p>{t('г. Астана, пр. Мангилик Ел, 30')}</p>
              <p>
                <a href={CONTACTS.phoneHref} className="transition-colors hover:text-white">{CONTACTS.phone}</a>
              </p>
              <p>
                <a href={`mailto:${CONTACTS.email}`} className="transition-colors hover:text-white">{CONTACTS.email}</a>
              </p>
              <p className="pt-2 text-[12.5px] text-[#F5F0E8]/45">{t('Ежедневно 10:00–24:00')}</p>
            </div>
          </div>

          {/* Newsletter */}
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em]" style={{ color: GOLD }}>
              {t('Рассылка')}
            </p>
            {subscribed ? (
              <p className="mt-5 text-[13px]" style={{ color: GOLD }}>
                {t('Спасибо! Вы в списке — ждите анонсы.')}
              </p>
            ) : (
              <>
                <p className="mt-5 text-[12.5px] font-light text-[#F5F0E8]/55">
                  {t('Анонсы сезонных меню и событий сети.')}
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    setTouched(true)
                    if (valid) subscribe()
                  }}
                  className="mt-4 flex border"
                  style={{ borderColor: touched && !valid ? '#a33' : '#C9A84C60' }}
                  noValidate
                >
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t('ваш@email.com')}
                    aria-label={t('Email для рассылки')}
                    className="min-w-0 flex-1 bg-transparent px-4 py-3 text-[13px] text-white outline-none placeholder:text-white/30"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="cursor-pointer px-5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0F0F0F] disabled:opacity-60"
                    style={{ background: GOLD }}
                  >
                    {submitting ? '...' : 'ОК'}
                  </button>
                </form>
                {touched && !valid && (
                  <p className="mt-2 text-[12px] text-[#e08a8a]">{t('Проверьте адрес почты')}</p>
                )}
              </>
            )}
          </div>
        </div>

        <div className="mt-14 border-t pt-8 text-center" style={{ borderColor: '#ffffff14' }}>
          <p className="text-[11.5px] text-[#F5F0E8]/40">
            © 2026 Shine project by Nurakhmetova · {t('Демо-проект, все рестораны вымышлены')} ·{' '}
            <a href={`${DASHBOARD_URL}/login`} className="transition-colors hover:text-[#F5F0E8]/70">
              {t('Вход для сотрудников')}
            </a>
          </p>
        </div>
      </div>
    </footer>
  )
}
