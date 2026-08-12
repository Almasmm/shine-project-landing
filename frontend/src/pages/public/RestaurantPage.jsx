import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ChevronDown, Users, MapPin, Phone } from 'lucide-react'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { money } from '@/lib/format'
import { Skeleton, ErrorState } from '@/components/ui'

/*
 * Per-restaurant page in the landing design language:
 * hero → about → menu (own dishes) → two halls → gallery → CTA to /#booking.
 */

const GOLD = '#C9A84C'
const DARK = '#0F0F0F'
const CREAM = '#FAF8F3'

function GoldLine({ className }) {
  return <div className={cn('mx-auto h-px w-[60px]', className)} style={{ background: GOLD }} />
}

export default function RestaurantPage() {
  const { slug } = useParams()
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.scrollTo(0, 0)
    return () => window.removeEventListener('scroll', onScroll)
  }, [slug])

  const { data: r, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-restaurant', slug],
    queryFn: () => api.get(`/public/restaurants/${slug}`).then((res) => res.data.data),
  })

  useEffect(() => {
    if (r) document.title = `${r.name} — Maison Group`
  }, [r])

  if (isError) {
    return (
      <div className="flex min-h-screen items-center justify-center" style={{ background: CREAM }}>
        <ErrorState onRetry={refetch} />
      </div>
    )
  }

  return (
    <div style={{ background: CREAM }} className="text-[#1a1917]">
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
          <Link
            to="/#booking"
            className="border px-5 py-2.5 text-[12px] font-semibold uppercase tracking-[0.14em] transition-all hover:bg-[#C9A84C] hover:text-[#0F0F0F]"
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
            <ChevronDown className="absolute bottom-8 left-1/2 z-10 h-7 w-7 -translate-x-1/2 animate-bounce text-white/60" />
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

          {/* MENU */}
          <section className="py-24 text-center" style={{ background: '#F5F0E8' }}>
            <div className="mx-auto max-w-[680px] px-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.35em]" style={{ color: GOLD }}>Кухня {r.name}</p>
              <h2 className="mt-4 font-serif text-4xl font-medium lg:text-5xl">Меню</h2>
              <GoldLine className="mt-7" />

              <div className="mt-14 space-y-12">
                {(r.menu || []).map((group) => (
                  <div key={group.category}>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.3em]" style={{ color: GOLD }}>
                      {group.category}
                    </p>
                    <div className="mt-6 space-y-7">
                      {group.items.map((dish) => (
                        <div key={dish.id}>
                          <div className="flex items-baseline justify-center gap-3">
                            <p className="font-serif text-[20px] leading-snug">{dish.name}</p>
                          </div>
                          <p className="mt-1 text-[13px] text-[#1a1917]/55">{money(dish.price, { compact: false })}</p>
                        </div>
                      ))}
                    </div>
                    <div className="mx-auto mt-9 h-px w-[36px] bg-[#C9A84C]/40" />
                  </div>
                ))}
                {!r.menu?.length && (
                  <p className="text-[14px] text-[#1a1917]/60">Меню сезона обновляется — уточните у менеджера.</p>
                )}
              </div>
              <p className="mt-4 text-[12.5px] font-light text-[#1a1917]/55">
                Банкетные сеты и дегустационные меню — по запросу под ваше событие
              </p>
            </div>
          </section>

          {/* HALLS */}
          <section className="py-24" style={{ background: CREAM }}>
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
                        to="/#booking"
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

          {/* GALLERY (per-restaurant) */}
          {r.gallery?.length > 0 && (
            <section className="py-20" style={{ background: DARK }}>
              <div className="mx-auto max-w-5xl px-5 text-center">
                <p className="text-[11px] font-semibold uppercase tracking-[0.35em]" style={{ color: GOLD }}>Атмосфера</p>
                <div className="mt-10 grid grid-cols-2 gap-2 md:grid-cols-4">
                  {r.gallery.map((src, i) => (
                    <div key={i} className="group overflow-hidden">
                      <img
                        src={src}
                        alt={`${r.name} — фото ${i + 1}`}
                        loading="lazy"
                        className="aspect-square w-full object-cover transition-transform duration-700 group-hover:scale-[1.07]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* CTA + CONTACTS */}
          <section className="py-24 text-center" style={{ background: CREAM }}>
            <div className="mx-auto max-w-xl px-6">
              <h2 className="font-serif text-4xl font-medium">Провести событие в {r.name}</h2>
              <GoldLine className="mt-7" />
              <div className="mt-8 flex flex-col items-center gap-2 text-[13.5px] font-light text-[#1a1917]/70">
                <p className="flex items-center gap-2"><MapPin className="h-4 w-4" style={{ color: GOLD }} /> {r.address}</p>
                <p className="flex items-center gap-2"><Phone className="h-4 w-4" style={{ color: GOLD }} /> {r.phone}</p>
              </div>
              <Link
                to="/#booking"
                className="mt-9 inline-block px-8 py-4 text-[12px] font-semibold uppercase tracking-[0.16em] text-[#0F0F0F] transition-opacity hover:opacity-90"
                style={{ background: GOLD }}
              >
                Забронировать событие
              </Link>
              <p className="mt-6">
                <Link to="/" className="text-[12px] uppercase tracking-[0.14em] text-[#1a1917]/50 transition-colors hover:text-[#1a1917]">
                  ← Вернуться на главную
                </Link>
              </p>
            </div>
          </section>
        </>
      )}
    </div>
  )
}
