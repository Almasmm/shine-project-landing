import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ChevronDown, Users, MapPin, Phone } from 'lucide-react'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { money } from '@/lib/format'
import { Skeleton, ErrorState } from '@/components/ui'
import Lightbox from '@/components/public/Lightbox'
import {
  GOLD, GOLD_DEEP, DARK, CREAM, LINEN, CONTACTS,
  GoldLine, ScrollProgress, Footer,
} from '@/components/public'

/*
 * Per-restaurant page in the landing design language:
 * hero → about → menu (own dishes) → two halls → gallery → sister restaurants
 * → CTA to /#booking → shared footer.
 */

const SECTIONS = [
  ['#menu', 'Меню'],
  ['#halls', 'Залы'],
  ['#gallery', 'Галерея'],
  ['#contacts', 'Контакты'],
]

export default function RestaurantPage() {
  const { slug } = useParams()
  const [scrolled, setScrolled] = useState(false)
  const [lightbox, setLightbox] = useState(null)
  const [category, setCategory] = useState('all')

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.scrollTo(0, 0)
    setCategory('all')
    return () => window.removeEventListener('scroll', onScroll)
  }, [slug])

  const { data: r, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-restaurant', slug],
    queryFn: () => api.get(`/public/restaurants/${slug}`).then((res) => res.data.data),
  })

  // Sister restaurants power the cross-navigation block near the bottom.
  const { data: allRestaurants } = useQuery({
    queryKey: ['public-restaurants'],
    queryFn: () => api.get('/public/restaurants').then((res) => res.data.data),
    staleTime: 300000,
  })
  const others = (allRestaurants || []).filter((x) => x.slug !== slug)

  useEffect(() => {
    if (!r) return
    document.title = `${r.name} — ${r.concept} · Maison Group`
    const meta = document.querySelector('meta[name="description"]')
    const original = meta?.getAttribute('content')
    meta?.setAttribute(
      'content',
      `${r.name} — ${r.short_description} ${r.address}. Два зала для частных мероприятий, банкетное меню под ваш формат.`
    )
    return () => {
      if (meta && original) meta.setAttribute('content', original)
    }
  }, [r])

  const goTo = (hash) => document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth' })

  const menuGroups = r?.menu || []
  // Default to the first category once the menu arrives.
  useEffect(() => {
    if (menuGroups.length && !menuGroups.some((g) => g.category === category)) {
      setCategory(menuGroups[0].category)
    }
  }, [menuGroups, category])

  const activeGroup = menuGroups.find((g) => g.category === category) || menuGroups[0]

  if (isError) {
    return (
      <div className="flex min-h-screen items-center justify-center" style={{ background: CREAM }}>
        <ErrorState onRetry={refetch} />
      </div>
    )
  }

  return (
    <div style={{ background: CREAM }} className="text-[#1a1917]">
      <ScrollProgress />

      {/* NAV */}
      <header
        className={cn(
          'fixed inset-x-0 top-0 z-40 transition-all duration-300',
          scrolled ? 'bg-[#0F0F0F]/95 py-3 backdrop-blur-sm' : 'bg-transparent py-6'
        )}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 lg:px-10">
          <Link to="/" className="flex items-center gap-3 text-white transition-opacity hover:opacity-80">
            <ArrowLeft className="h-4 w-4" />
            <span className="font-serif text-[19px] uppercase" style={{ letterSpacing: '4px' }}>Maison</span>
          </Link>

          {/* Jump between the sections of this restaurant */}
          <nav className="hidden items-center gap-7 lg:flex">
            {SECTIONS.map(([hash, label]) => (
              <button
                key={hash}
                onClick={() => goTo(hash)}
                className="cursor-pointer text-[12px] font-medium uppercase tracking-[0.14em] text-white/70 transition-colors hover:text-white"
              >
                {label}
              </button>
            ))}
          </nav>
          {/* Hidden on small screens — the sticky bottom bar covers mobile. */}
          <Link
            to={r ? `/?restaurant=${r.id}#booking` : '/#booking'}
            className="hidden border px-5 py-2.5 text-[12px] font-semibold uppercase tracking-[0.14em] transition-all hover:bg-[#C9A84C] hover:text-[#0F0F0F] md:block"
            style={{ borderColor: GOLD, color: GOLD }}
          >
            Забронировать событие
          </Link>
        </div>
      </header>

      {isLoading || !r ? (
        <div className="px-5 pt-32">
          <Skeleton className="mx-auto h-[60vh] max-w-6xl" />
        </div>
      ) : (
        <>
          {/* HERO */}
          <section className="relative flex h-[88vh] items-center justify-center overflow-hidden">
            <img src={r.cover_image} alt={r.name} className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/40 to-black/70" />
            <div className="relative z-10 px-5 text-center">
              <p className="text-[12px] uppercase tracking-[0.3em] text-white/70">{r.concept}</p>
              <h1 className="mt-4 font-serif text-[46px] font-medium uppercase leading-tight text-white sm:text-[58px]" style={{ letterSpacing: '8px' }}>
                {r.name}
              </h1>
              <GoldLine className="my-6" />
              <p className="mx-auto max-w-xl font-serif text-[20px] italic leading-relaxed text-[#F5F0E8]">
                {r.short_description}
              </p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-x-8 gap-y-2 text-[12px] uppercase tracking-[0.16em] text-white/60">
                <span>{r.district}</span>
                <span>до {r.capacity} гостей</span>
                <span>чек от {money(r.average_check, { compact: true })}</span>
              </div>
            </div>
            <ChevronDown className="absolute bottom-8 left-1/2 z-10 h-7 w-7 -translate-x-1/2 animate-bounce text-white/60 motion-reduce:animate-none" />
          </section>

          {/* ABOUT */}
          <section className="py-24 text-center" style={{ background: DARK }}>
            <div className="mx-auto max-w-[640px] px-6">
              <GoldLine />
              <div className="mt-8 space-y-5 text-[15px] font-light leading-[1.9] text-[#F5F0E8]/80">
                {r.description?.split('\n\n').map((para, i) => <p key={i}>{para}</p>)}
              </div>
              {r.chef_name && (
                <p className="mt-8 font-serif text-[17px] italic" style={{ color: GOLD }}>
                  — {r.chef_name}, шеф-повар
                </p>
              )}
              <GoldLine className="mt-8" />
            </div>
          </section>

          {/* MENU — real menu with dish photography */}
          <section id="menu" className="py-24" style={{ background: LINEN }}>
            <div className="mx-auto max-w-6xl px-5">
              <div className="text-center">
                <p className="text-[11px] font-semibold uppercase tracking-[0.35em]" style={{ color: GOLD }}>Кухня {r.name}</p>
                <h2 className="mt-4 font-serif text-4xl font-medium lg:text-5xl">Меню</h2>
                <GoldLine className="mt-7" />
              </div>

              {menuGroups.length ? (
                <div className="mt-14 grid gap-10 lg:grid-cols-[210px_1fr] lg:gap-16">
                  {/* Categories — sticky sidebar on desktop, chips on mobile */}
                  <aside className="lg:sticky lg:top-28 lg:self-start">
                    <p className="mb-4 hidden text-[10.5px] font-semibold uppercase tracking-[0.22em] text-[#1a1917]/40 lg:block">
                      Категории
                    </p>
                    <div className="flex flex-wrap gap-2 lg:flex-col lg:gap-0">
                      {menuGroups.map((g) => {
                        const active = g.category === activeGroup?.category
                        return (
                          <button
                            key={g.category}
                            onClick={() => setCategory(g.category)}
                            className={cn(
                              'cursor-pointer border px-4 py-2.5 text-[11.5px] font-semibold uppercase tracking-[0.14em] transition-all',
                              'lg:w-full lg:border-0 lg:border-l-2 lg:py-3 lg:pl-4 lg:pr-2 lg:text-left',
                              active
                                ? 'border-[#C9A84C] bg-[#C9A84C] text-[#0F0F0F] lg:bg-transparent lg:text-[#8a6d33]'
                                : 'border-[#1a191722] text-[#1a1917aa] hover:border-[#C9A84C60] lg:border-[#1a191718] lg:hover:text-[#1a1917]'
                            )}
                          >
                            <span className="flex items-center justify-between gap-3">
                              {g.category}
                              <span className={cn('text-[10.5px]', active ? 'text-[#0F0F0F99] lg:text-[#8a6d3399]' : 'text-[#1a191755]')}>
                                {g.items.length}
                              </span>
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </aside>

                  {/* Dishes of the selected category */}
                  <div>
                    <div className="grid gap-8 sm:grid-cols-2 xl:grid-cols-3">
                      {(activeGroup?.items || []).map((dish) => (
                        <div key={dish.id} className="group bg-white" style={{ boxShadow: '0 0 0 1px #C9A84C30' }}>
                          {dish.image && (
                            <div className="overflow-hidden">
                              <img
                                src={dish.image}
                                alt={dish.name}
                                loading="lazy"
                                className="aspect-[4/3] w-full object-cover transition-transform duration-700 group-hover:scale-[1.05]"
                              />
                            </div>
                          )}
                          <div className="p-5">
                            <div className="flex items-baseline justify-between gap-4">
                              <h3 className="font-serif text-[19px] leading-snug">{dish.name}</h3>
                              <p className="whitespace-nowrap text-[13.5px] font-medium" style={{ color: '#8a6d33' }}>
                                {money(dish.price, { compact: false })}
                              </p>
                            </div>
                            {dish.description && (
                              <p className="mt-2 text-[12.5px] font-light leading-relaxed text-[#1a1917]/60">
                                {dish.description}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-14 text-center text-[14px] text-[#1a1917]/60">
                  Меню сезона обновляется — уточните у менеджера.
                </p>
              )}

              <p className="mt-12 text-center text-[12.5px] font-light text-[#1a1917]/55">
                Банкетные сеты и дегустационные меню — по запросу под ваше событие
              </p>
            </div>
          </section>

          {/* HALLS */}
          <section id="halls" className="py-24" style={{ background: CREAM }}>
            <div className="mx-auto max-w-6xl px-5 text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.35em]" style={{ color: GOLD }}>Пространства</p>
              <h2 className="mt-4 font-serif text-4xl font-medium lg:text-5xl">Два зала {r.name}</h2>
              <GoldLine className="mt-7" />
              <div className="mt-14 grid gap-8 md:grid-cols-2">
                {(r.event_spaces || []).map((space) => (
                  <div key={space.id} className="group text-left">
                    <div className="overflow-hidden">
                      <img
                        src={space.image}
                        alt={space.name}
                        loading="lazy"
                        className="aspect-[16/10] w-full object-cover transition-transform duration-1000 group-hover:scale-[1.05]"
                      />
                    </div>
                    <div className="border border-t-0 p-6" style={{ borderColor: '#C9A84C40' }}>
                      <div className="flex items-baseline justify-between gap-4">
                        <h3 className="font-serif text-[24px] font-medium">{space.name}</h3>
                        <p className="flex items-center gap-1.5 whitespace-nowrap text-[12px] uppercase tracking-[0.1em] text-[#1a1917]/50">
                          <Users className="h-3.5 w-3.5" style={{ color: GOLD }} />
                          {space.minimum_guests}–{space.capacity} гостей
                        </p>
                      </div>
                      {space.description && (
                        <p className="mt-2.5 text-[13.5px] font-light leading-relaxed text-[#1a1917]/65">{space.description}</p>
                      )}
                      <Link
                        to={`/?restaurant=${r.id}&space=${space.id}#booking`}
                        className="mt-5 inline-block border-b pb-1 text-[12px] font-semibold uppercase tracking-[0.16em] transition-opacity hover:opacity-70"
                        style={{ borderColor: GOLD, color: '#8a6d33' }}
                      >
                        Забронировать этот зал
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* GALLERY (per-restaurant) — large editorial grid */}
          {r.gallery?.length > 0 && (
            <section id="gallery" className="py-24" style={{ background: DARK }}>
              <div className="mx-auto max-w-7xl px-5 lg:px-8">
                <div className="text-center">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.35em]" style={{ color: GOLD }}>Атмосфера</p>
                  <h2 className="mt-4 font-serif text-4xl font-medium text-[#F5F0E8] lg:text-5xl">{r.name} в деталях</h2>
                  <GoldLine className="mt-7" />
                </div>
                <div className="mt-14 grid grid-cols-2 gap-3 md:grid-cols-4 md:grid-rows-2 md:gap-4">
                  {r.gallery.map((src, i) => (
                    <button
                      key={i}
                      onClick={() => setLightbox(i)}
                      className={cn(
                        'group relative cursor-pointer overflow-hidden',
                        i === 0 && 'col-span-2 row-span-2',
                        i === 1 && 'col-span-2 md:col-span-2'
                      )}
                    >
                      <img
                        src={src}
                        alt={`${r.name} — фото ${i + 1}`}
                        loading="lazy"
                        className={cn(
                          'h-full w-full object-cover transition-transform duration-1000 group-hover:scale-[1.05]',
                          i === 0 && 'aspect-square md:aspect-auto md:min-h-[560px]',
                          i === 1 && 'aspect-[2/1] md:h-full',
                          i > 1 && 'aspect-square'
                        )}
                      />
                      <div className="pointer-events-none absolute inset-0 bg-black/0 transition-colors duration-300 group-hover:bg-black/20" />
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* SISTER RESTAURANTS */}
          {others.length > 0 && (
            <section className="py-24" style={{ background: LINEN }}>
              <div className="mx-auto max-w-6xl px-5">
                <div className="text-center">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.35em]" style={{ color: GOLD }}>
                    Другие рестораны группы
                  </p>
                  <h2 className="mt-4 font-serif text-4xl font-medium">Продолжить знакомство</h2>
                  <GoldLine className="mt-7" />
                </div>
                <div className="mt-12 grid gap-8 md:grid-cols-2">
                  {others.map((o) => (
                    <Link key={o.id} to={`/restaurants/${o.slug}`} className="group flex h-full flex-col bg-white">
                      <div className="overflow-hidden">
                        <img
                          src={o.cover_image}
                          alt={o.name}
                          loading="lazy"
                          className="aspect-[16/9] w-full object-cover transition-transform duration-1000 group-hover:scale-[1.05]"
                        />
                      </div>
                      <div className="flex flex-1 flex-col border border-t-0 p-6" style={{ borderColor: '#C9A84C33' }}>
                        <p className="text-[10.5px] font-semibold uppercase tracking-[0.2em]" style={{ color: GOLD_DEEP }}>
                          {o.concept}
                        </p>
                        <h3 className="mt-2 font-serif text-[26px] font-medium">{o.name}</h3>
                        <p className="mt-2 flex-1 text-[13.5px] font-light leading-relaxed text-[#1a1917]/65">
                          {o.short_description}
                        </p>
                        <span
                          className="mt-4 inline-block self-start border-b pb-1 text-[11.5px] font-semibold uppercase tracking-[0.16em] transition-opacity group-hover:opacity-70"
                          style={{ borderColor: GOLD, color: GOLD_DEEP }}
                        >
                          Смотреть меню
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* CTA + CONTACTS */}
          <section id="contacts" className="py-24 text-center" style={{ background: CREAM }}>
            <div className="mx-auto max-w-xl px-6">
              <h2 className="font-serif text-4xl font-medium">Провести событие в {r.name}</h2>
              <GoldLine className="mt-7" />
              <div className="mt-8 flex flex-col items-center gap-2 text-[13.5px] font-light text-[#1a1917]/70">
                <p className="flex items-center gap-2"><MapPin className="h-4 w-4" style={{ color: GOLD }} /> {r.address}</p>
                <p className="flex items-center gap-2">
                  <Phone className="h-4 w-4" style={{ color: GOLD }} />
                  <a href={`tel:${(r.phone || '').replace(/[^\d+]/g, '')}`} className="transition-colors hover:text-[#1a1917]">
                    {r.phone}
                  </a>
                </p>
              </div>
              <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
                <Link
                  to={`/?restaurant=${r.id}#booking`}
                  className="px-8 py-4 text-[12px] font-semibold uppercase tracking-[0.16em] text-[#0F0F0F] transition-opacity hover:opacity-90"
                  style={{ background: GOLD }}
                >
                  Забронировать событие
                </Link>
                <a
                  href={CONTACTS.phoneHref}
                  className="border px-8 py-4 text-[12px] font-semibold uppercase tracking-[0.16em] transition-colors hover:bg-[#C9A84C] hover:text-[#0F0F0F]"
                  style={{ borderColor: GOLD, color: GOLD_DEEP }}
                >
                  Позвонить
                </a>
              </div>
              <p className="mt-6">
                <Link to="/" className="text-[12px] uppercase tracking-[0.14em] text-[#1a1917]/50 transition-colors hover:text-[#1a1917]">
                  ← Вернуться на главную
                </Link>
              </p>
            </div>
          </section>

          <Footer />
        </>
      )}

      {r && lightbox !== null && (
        <Lightbox images={r.gallery || []} index={lightbox} onIndex={setLightbox} onClose={() => setLightbox(null)} />
      )}

      {/* Mobile sticky reserve bar */}
      {r && (
        <div className="fixed inset-x-0 bottom-0 z-30 p-3 md:hidden">
          <Link
            to={`/?restaurant=${r.id}#booking`}
            className="block w-full cursor-pointer py-4 text-center text-[13px] font-semibold uppercase tracking-[0.16em] text-[#0F0F0F]"
            style={{ background: GOLD, boxShadow: '0 8px 30px rgba(0,0,0,0.35)' }}
          >
            Забронировать событие
          </Link>
        </div>
      )}
    </div>
  )
}
