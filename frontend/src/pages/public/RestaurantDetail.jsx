import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { MapPin, Phone, Clock, Users, Banknote, Mail, ChefHat } from 'lucide-react'
import { api } from '@/lib/api'
import { money } from '@/lib/format'
import { Button, Skeleton, ErrorState } from '@/components/ui'
import { BOOKING_OPTIONS } from '@/lib/utils'

const DAYS = { mon: 'Пн', tue: 'Вт', wed: 'Ср', thu: 'Чт', fri: 'Пт', sat: 'Сб', sun: 'Вс' }

export default function RestaurantDetail() {
  const { slug } = useParams()

  const { data: r, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-restaurant', slug],
    queryFn: () => api.get(`/public/restaurants/${slug}`).then((res) => res.data.data),
  })

  useEffect(() => {
    if (r) document.title = `${r.name} — Maison Group`
  }, [r])

  if (isError) return <div className="pt-32"><ErrorState onRetry={refetch} /></div>

  if (isLoading || !r) {
    return (
      <div className="mx-auto max-w-7xl px-5 pt-32 lg:px-8">
        <Skeleton className="h-[420px] rounded-3xl" />
        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-64 rounded-2xl lg:col-span-2" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    )
  }

  return (
    <div className="pb-24">
      {/* Hero */}
      <section className="relative flex min-h-[70vh] items-end overflow-hidden">
        <img src={r.cover_image} alt={r.name} className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/85 via-ink/30 to-ink/40" />
        <div className="relative z-10 mx-auto w-full max-w-7xl px-5 pb-14 pt-40 lg:px-8">
          <p className="text-[12px] font-semibold uppercase tracking-[0.3em] text-gold-light">{r.concept}</p>
          <h1 className="mt-3 font-serif text-5xl font-semibold text-white lg:text-7xl">{r.name}</h1>
          <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-white/80">{r.short_description}</p>
          <div className="mt-8 flex flex-wrap gap-4">
            <Link to={`/events?restaurant=${r.id}`}>
              <Button variant="gold" size="lg">Провести мероприятие</Button>
            </Link>
            <a href={`tel:${r.phone}`}>
              <Button variant="outline" size="lg" className="border-white/50 text-white hover:border-white hover:bg-white/10">
                {r.phone}
              </Button>
            </a>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        {/* Info strip */}
        <div className="-mt-0 grid gap-px overflow-hidden rounded-b-2xl bg-espresso/10 sm:grid-cols-2 lg:grid-cols-4">
          {[
            [MapPin, 'Адрес', r.address],
            [Users, 'Вместимость', `до ${r.capacity} гостей`],
            [Banknote, 'Средний чек', money(r.average_check)],
            [Clock, 'Часы работы', r.opening_hours ? `${r.opening_hours.mon} (пн–чт)` : '12:00–00:00'],
          ].map(([Icon, label, value]) => (
            <div key={label} className="flex items-center gap-3.5 bg-white px-6 py-5">
              <Icon className="h-5 w-5 shrink-0 text-gold" />
              <div>
                <p className="text-[11.5px] uppercase tracking-wider text-stone">{label}</p>
                <p className="text-[13.5px] font-medium text-espresso">{value}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-16 grid gap-14 lg:grid-cols-[1.6fr_1fr]">
          <div>
            <h2 className="font-serif text-3xl font-semibold text-espresso">О ресторане</h2>
            <div className="mt-5 space-y-4 text-[15px] leading-relaxed text-walnut/90">
              {r.description?.split('\n\n').map((p, i) => <p key={i}>{p}</p>)}
            </div>

            {r.chef_name && (
              <div className="mt-10 rounded-2xl bg-cream p-7">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gold/15">
                    <ChefHat className="h-5 w-5 text-gold-dark" />
                  </span>
                  <div>
                    <p className="text-[11.5px] uppercase tracking-wider text-stone">Шеф-повар</p>
                    <p className="font-serif text-xl font-semibold text-espresso">{r.chef_name}</p>
                  </div>
                </div>
                <p className="mt-4 text-[14.5px] leading-relaxed text-walnut/85">{r.chef_story}</p>
              </div>
            )}

            {/* Gallery */}
            {r.gallery?.length > 0 && (
              <div className="mt-12">
                <h2 className="font-serif text-3xl font-semibold text-espresso">Атмосфера</h2>
                <div className="mt-6 grid grid-cols-2 gap-4">
                  {r.gallery.map((src, i) => (
                    <img
                      key={i}
                      src={src}
                      alt={`${r.name} — фото ${i + 1}`}
                      loading="lazy"
                      className={`w-full rounded-2xl object-cover ${i === 0 ? 'col-span-2 aspect-[21/10]' : 'aspect-[4/3]'}`}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          <aside className="space-y-6">
            {/* Event spaces */}
            <div className="rounded-2xl border border-espresso/10 bg-white p-6 shadow-card">
              <h3 className="font-serif text-2xl font-semibold text-espresso">Залы для мероприятий</h3>
              <div className="mt-5 space-y-5">
                {r.event_spaces?.map((s) => (
                  <div key={s.id} className="group overflow-hidden rounded-xl border border-espresso/8">
                    {s.image && (
                      <img src={s.image} alt={s.name} loading="lazy" className="aspect-[16/8] w-full object-cover" />
                    )}
                    <div className="p-4">
                      <div className="flex items-center justify-between">
                        <p className="font-semibold text-espresso">{s.name}</p>
                        <p className="text-[12.5px] text-stone">до {s.capacity} гостей</p>
                      </div>
                      {s.description && <p className="mt-1.5 text-[13px] leading-relaxed text-walnut/75">{s.description}</p>}
                    </div>
                  </div>
                ))}
              </div>
              <Link to={`/events?restaurant=${r.id}`} className="mt-6 block">
                <Button variant="gold" className="w-full">Забронировать зал</Button>
              </Link>
            </div>

            {/* Event options */}
            {r.event_options?.length > 0 && (
              <div className="rounded-2xl bg-cream p-6">
                <h3 className="text-[13px] font-semibold uppercase tracking-wider text-walnut">Для вашего события</h3>
                <div className="mt-4 flex flex-wrap gap-2">
                  {r.event_options.map((o) => (
                    <span key={o} className="rounded-full bg-white px-3 py-1.5 text-[12.5px] text-walnut shadow-sm">
                      {BOOKING_OPTIONS[o] || o}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Contacts + hours */}
            <div className="rounded-2xl border border-espresso/10 bg-white p-6 shadow-card">
              <h3 className="text-[13px] font-semibold uppercase tracking-wider text-walnut">Контакты</h3>
              <ul className="mt-4 space-y-3 text-[13.5px] text-walnut">
                <li className="flex items-center gap-3"><MapPin className="h-4 w-4 text-gold" /> {r.address}</li>
                <li className="flex items-center gap-3"><Phone className="h-4 w-4 text-gold" /> {r.phone}</li>
                <li className="flex items-center gap-3"><Mail className="h-4 w-4 text-gold" /> {r.email}</li>
              </ul>
              {r.opening_hours && (
                <div className="mt-5 border-t border-espresso/8 pt-4">
                  <h4 className="text-[12px] font-semibold uppercase tracking-wider text-stone">Часы работы</h4>
                  <ul className="mt-2.5 space-y-1.5">
                    {Object.entries(r.opening_hours).map(([day, hours]) => (
                      <li key={day} className="flex justify-between text-[13px] text-walnut">
                        <span className="text-stone">{DAYS[day] || day}</span>
                        <span className="tabular-nums">{hours}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="mt-5 overflow-hidden rounded-xl bg-cream">
                <div className="flex aspect-[16/9] items-center justify-center text-center">
                  <div>
                    <MapPin className="mx-auto h-6 w-6 text-gold" />
                    <p className="mt-2 px-6 text-[13px] text-walnut/70">{r.address}, {r.district}</p>
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}
