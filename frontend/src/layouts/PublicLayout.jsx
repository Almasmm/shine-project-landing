import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { Menu, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui'

const NAV = [
  { to: '/', label: 'Главная' },
  { to: '/restaurants', label: 'Рестораны' },
  { to: '/events', label: 'Мероприятия' },
  { to: '/about', label: 'О нас' },
  { to: '/contacts', label: 'Контакты' },
]

export default function PublicLayout() {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const transparentHero = location.pathname === '/'

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
    setMobileOpen(false)
  }, [location.pathname])

  const dark = transparentHero && !scrolled

  return (
    <div className="min-h-screen bg-ivory">
      <header
        className={cn(
          'fixed inset-x-0 top-0 z-40 transition-all duration-300',
          dark ? 'bg-transparent py-5' : 'bg-ivory/92 py-3 shadow-[0_1px_0_rgba(43,33,26,0.08)] backdrop-blur-md'
        )}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 lg:px-8">
          <Link to="/" className="flex items-center gap-3">
            <span
              className={cn(
                'flex h-10 w-10 items-center justify-center rounded-lg font-serif text-xl font-semibold transition-colors',
                dark ? 'bg-white/15 text-white backdrop-blur' : 'bg-espresso text-ivory'
              )}
            >
              M
            </span>
            <div>
              <p className={cn('font-serif text-lg font-semibold leading-tight tracking-wide', dark ? 'text-white' : 'text-espresso')}>
                Maison Group
              </p>
              <p className={cn('text-[10px] uppercase tracking-[0.22em]', dark ? 'text-white/70' : 'text-stone')}>
                Restaurants · Events
              </p>
            </div>
          </Link>

          <nav className="hidden items-center gap-7 lg:flex">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  cn(
                    'text-[13.5px] font-medium tracking-wide transition-colors',
                    dark
                      ? isActive
                        ? 'text-white'
                        : 'text-white/75 hover:text-white'
                      : isActive
                        ? 'text-gold-dark'
                        : 'text-walnut hover:text-espresso'
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden items-center gap-3 lg:flex">
            <Link to="/events">
              <Button variant={dark ? 'gold' : 'gold'} size="md">
                Провести мероприятие
              </Button>
            </Link>
            <Link to="/login">
              <Button
                variant="outline"
                size="md"
                className={dark ? 'border-white/40 text-white hover:border-white hover:bg-white/10' : ''}
              >
                Войти
              </Button>
            </Link>
          </div>

          <button
            onClick={() => setMobileOpen(true)}
            className={cn('rounded-lg p-2 lg:hidden cursor-pointer', dark ? 'text-white' : 'text-espresso')}
          >
            <Menu className="h-6 w-6" />
          </button>
        </div>
      </header>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 bg-charcoal lg:hidden">
          <div className="flex items-center justify-between px-5 py-5">
            <p className="font-serif text-xl font-semibold text-ivory">Maison Group</p>
            <button onClick={() => setMobileOpen(false)} className="p-2 text-ivory cursor-pointer">
              <X className="h-6 w-6" />
            </button>
          </div>
          <nav className="flex flex-col gap-1 px-5 pt-6">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className="rounded-lg px-3 py-3 font-serif text-2xl text-ivory/85 hover:bg-white/5 hover:text-white"
              >
                {item.label}
              </NavLink>
            ))}
            <div className="mt-6 flex flex-col gap-3 px-3">
              <Link to="/events">
                <Button variant="gold" className="w-full">Провести мероприятие</Button>
              </Link>
              <Link to="/login">
                <Button variant="outline" className="w-full border-white/40 text-white">Войти</Button>
              </Link>
            </div>
          </nav>
        </div>
      )}

      <main>
        <Outlet />
      </main>

      <Footer />
    </div>
  )
}

function Footer() {
  return (
    <footer className="bg-charcoal text-ivory">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 sm:grid-cols-2 lg:grid-cols-4 lg:px-8">
        <div>
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-gold font-serif text-xl font-semibold text-white">
              M
            </span>
            <p className="font-serif text-lg font-semibold">Maison Group</p>
          </div>
          <p className="mt-4 max-w-xs text-[13.5px] leading-relaxed text-ivory/60">
            Группа ресторанов премиального сегмента. Шесть концепций, одна философия: особенные моменты заслуживают особенного места.
          </p>
          <p className="mt-4 text-[11.5px] uppercase tracking-wider text-ivory/40">
            Демонстрационный проект. Все рестораны вымышлены.
          </p>
        </div>
        <div>
          <p className="mb-4 text-[12px] font-semibold uppercase tracking-[0.18em] text-gold-light">Рестораны</p>
          <ul className="space-y-2.5 text-[13.5px] text-ivory/70">
            {['Aurum', 'Ember & Oak', 'Levantine', 'Kokoro', 'Fiorentina', 'The Cellar'].map((n) => (
              <li key={n}>
                <Link to="/restaurants" className="transition-colors hover:text-gold-light">{n}</Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="mb-4 text-[12px] font-semibold uppercase tracking-[0.18em] text-gold-light">Компания</p>
          <ul className="space-y-2.5 text-[13.5px] text-ivory/70">
            <li><Link to="/events" className="transition-colors hover:text-gold-light">Мероприятия</Link></li>
            <li><Link to="/about" className="transition-colors hover:text-gold-light">О нас</Link></li>
            <li><Link to="/contacts" className="transition-colors hover:text-gold-light">Контакты</Link></li>
            <li><Link to="/login" className="transition-colors hover:text-gold-light">Вход для сотрудников</Link></li>
          </ul>
        </div>
        <div>
          <p className="mb-4 text-[12px] font-semibold uppercase tracking-[0.18em] text-gold-light">Контакты</p>
          <ul className="space-y-2.5 text-[13.5px] text-ivory/70">
            <li>г. Алматы, пр. Аль-Фараби, 77/8</li>
            <li>+7 (727) 000-00-00</li>
            <li>hello@maison-group.example</li>
            <li className="pt-2 text-ivory/50">Ежедневно 12:00 — 00:00</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-5 text-[12.5px] text-ivory/45 lg:px-8">
          <p>© {new Date().getFullYear()} Maison Restaurant Group. Демо-проект.</p>
          <div className="flex gap-6">
            <span className="cursor-pointer transition-colors hover:text-ivory/70">Политика конфиденциальности</span>
            <span className="cursor-pointer transition-colors hover:text-ivory/70">Условия</span>
          </div>
        </div>
      </div>
    </footer>
  )
}
