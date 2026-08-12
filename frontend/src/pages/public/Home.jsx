import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, Sparkles, CalendarCheck, UtensilsCrossed, Wine } from 'lucide-react'
import { api } from '@/lib/api'
import { Button, Skeleton } from '@/components/ui'
import RestaurantCard from '@/components/public/RestaurantCard'

const HERO_IMG =
  'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=2400&q=80'

export default function Home() {
  useEffect(() => {
    document.title = 'Maison Group — рестораны и мероприятия в Алматы'
    const meta = document.querySelector('meta[name="description"]')
    if (meta) {
      meta.setAttribute(
        'content',
        'Группа премиальных ресторанов Maison: шесть концепций для ужина, торжества, деловой встречи или частного мероприятия.'
      )
    }
  }, [])

  const { data: restaurants, isLoading } = useQuery({
    queryKey: ['public-restaurants'],
    queryFn: () => api.get('/public/restaurants').then((r) => r.data.data),
  })

  return (
    <div>
      {/* -------------------------------------------------------------- Hero */}
      <section className="relative flex min-h-screen items-center justify-center overflow-hidden">
        <img src={HERO_IMG} alt="Интерьер ресторана Maison Group" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-b from-ink/70 via-ink/45 to-ink/75" />
        <div className="relative z-10 mx-auto max-w-4xl px-5 text-center">
          <p className="animate-fade-up text-[12px] font-semibold uppercase tracking-[0.35em] text-gold-light">
            Private Dining · Events · Restaurants
          </p>
          <h1
            className="mt-6 animate-fade-up font-serif text-[42px] font-semibold leading-[1.08] text-white sm:text-[58px] lg:text-[68px]"
            style={{ animationDelay: '120ms' }}
          >
            Особенные моменты заслуживают особенного места
          </h1>
          <p
            className="mx-auto mt-6 max-w-2xl animate-fade-up text-[16px] leading-relaxed text-white/80 sm:text-[17px]"
            style={{ animationDelay: '240ms' }}
          >
            Выберите ресторан нашей группы для ужина, торжества, деловой встречи или частного мероприятия.
          </p>
          <div className="mt-10 flex animate-fade-up flex-wrap justify-center gap-4" style={{ animationDelay: '360ms' }}>
            <Link to="/restaurants">
              <Button variant="gold" size="lg">Выбрать ресторан</Button>
            </Link>
            <Link to="/events">
              <Button size="lg" variant="outline" className="border-white/50 text-white hover:border-white hover:bg-white/10">
                Организовать мероприятие
              </Button>
            </Link>
          </div>
        </div>
        <a
          href="#restaurants"
          className="absolute bottom-8 left-1/2 z-10 -translate-x-1/2 text-white/60 transition-colors hover:text-white"
          aria-label="Прокрутить вниз"
        >
          <ChevronDown className="h-7 w-7 animate-bounce" />
        </a>
      </section>

      {/* -------------------------------------------------------- Restaurants */}
      <section id="restaurants" className="mx-auto max-w-7xl px-5 py-20 lg:px-8 lg:py-28">
        <div className="mb-12 max-w-2xl">
          <p className="text-[12px] font-semibold uppercase tracking-[0.3em] text-gold-dark">Наши рестораны</p>
          <h2 className="mt-3 font-serif text-4xl font-semibold text-espresso lg:text-5xl">
            Шесть характеров. Одна философия.
          </h2>
          <p className="mt-4 text-[15.5px] leading-relaxed text-walnut/80">
            От гастрономического театра Aurum до закрытого клубного подвала The Cellar — каждый ресторан группы
            создан для своих поводов и своих гостей.
          </p>
        </div>

        {isLoading ? (
          <div className="grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="aspect-[4/5] rounded-2xl" />
            ))}
          </div>
        ) : (
          <div className="grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
            {(restaurants || []).map((r, i) => (
              <RestaurantCard key={r.id} restaurant={r} index={i} />
            ))}
          </div>
        )}
      </section>

      {/* ------------------------------------------------------------- Events */}
      <section className="relative overflow-hidden bg-charcoal py-24">
        <img
          src="https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&w=2000&q=80"
          alt=""
          className="absolute inset-0 h-full w-full object-cover opacity-25"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-charcoal via-charcoal/80 to-charcoal/40" />
        <div className="relative mx-auto max-w-7xl px-5 lg:px-8">
          <div className="max-w-xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.3em] text-gold-light">Мероприятия</p>
            <h2 className="mt-3 font-serif text-4xl font-semibold text-white lg:text-5xl">
              Организуйте мероприятие
            </h2>
            <p className="mt-5 text-[15.5px] leading-relaxed text-white/75">
              Свадьба на сто гостей, юбилей в кругу семьи, корпоратив или закрытый деловой ужин — подберем
              ресторан, зал, меню и сценарий вечера. Оставьте заявку, менеджер свяжется с вами в течение часа.
            </p>
            <ul className="mt-8 space-y-4">
              {[
                [Sparkles, 'Персональный менеджер и индивидуальный сценарий'],
                [UtensilsCrossed, 'Банкетное меню от шеф-поваров шести ресторанов'],
                [Wine, 'Винное сопровождение и авторские коктейли'],
                [CalendarCheck, 'Онлайн-заявка с проверкой свободных дат'],
              ].map(([Icon, text], i) => (
                <li key={i} className="flex items-center gap-3.5 text-[14.5px] text-white/85">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold/20">
                    <Icon className="h-4 w-4 text-gold-light" />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
            <Link to="/events" className="mt-10 inline-block">
              <Button variant="gold" size="lg">Оставить заявку</Button>
            </Link>
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------------- Numbers */}
      <section className="mx-auto max-w-7xl px-5 py-20 lg:px-8">
        <div className="grid gap-8 rounded-3xl bg-cream px-8 py-12 text-center sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['6', 'ресторанов группы'],
            ['15', 'банкетных залов и террас'],
            ['610', 'посадочных мест'],
            ['1 200+', 'мероприятий в год'],
          ].map(([num, label]) => (
            <div key={label}>
              <p className="font-serif text-5xl font-semibold text-gold-dark">{num}</p>
              <p className="mt-2 text-[13.5px] uppercase tracking-wider text-walnut/70">{label}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
