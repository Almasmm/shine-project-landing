import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Plus, Minus } from 'lucide-react'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useI18n } from '@/lib/i18n'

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
  phone: '+7 (7172) 00-00-00',
  phoneHref: 'tel:+77172000000',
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

/* ---------------------------------------------------------------- Footer --- */
export function Footer() {
  const { t } = useI18n()
  const [email, setEmail] = useState('')
  const [subscribed, setSubscribed] = useState(false)
  const [touched, setTouched] = useState(false)

  const subscribe = useMutation({
    mutationFn: () =>
      api.post('/public/contact', {
        name: 'Подписка на рассылку',
        email,
        message: `Прошу добавить ${email} в список рассылки анонсов и событий.`,
      }),
    onSuccess: () => setSubscribed(true),
  })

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
                    if (valid) subscribe.mutate()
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
                    disabled={subscribe.isPending}
                    className="cursor-pointer px-5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0F0F0F] disabled:opacity-60"
                    style={{ background: GOLD }}
                  >
                    {subscribe.isPending ? '...' : 'ОК'}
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
