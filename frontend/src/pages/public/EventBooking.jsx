import { useEffect, useMemo, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { useQuery, useMutation } from '@tanstack/react-query'
import {
  Check, ChevronLeft, ChevronRight, Minus, Plus, CalendarDays, Clock, Users,
  PartyPopper, Cake, Briefcase, GlassWater, Heart, Utensils, Presentation, Star, CircleEllipsis,
} from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { cn, EVENT_TYPES, BOOKING_OPTIONS } from '@/lib/utils'
import { Button, Input, Textarea, Field, Skeleton } from '@/components/ui'
import { money } from '@/lib/format'

const STEPS = ['Ресторан', 'Дата', 'Время', 'Гости и формат', 'Контакты', 'Подтверждение']

const TYPE_ICONS = {
  BIRTHDAY: Cake, WEDDING: Heart, CORPORATE: Briefcase, BANQUET: Utensils,
  BUSINESS_DINNER: GlassWater, PRIVATE_DINNER: Star, PRESENTATION: Presentation,
  ANNIVERSARY: PartyPopper, OTHER: CircleEllipsis,
}

const DURATIONS = [2, 3, 4, 5, 6]

export default function EventBookingPage({ embedded = false }) {
  useEffect(() => {
    document.title = 'Организовать мероприятие — Maison Group'
  }, [])

  const [params] = useSearchParams()
  const [step, setStep] = useState(0)
  const [done, setDone] = useState(null)
  const [errors, setErrors] = useState({})

  const [form, setForm] = useState({
    restaurant_id: params.get('restaurant') ? Number(params.get('restaurant')) : null,
    help_choose: false,
    event_space_id: null,
    date: '',
    start_time: '',
    duration: 3,
    guests: 20,
    event_type: '',
    options: [],
    comment: '',
    name: '',
    phone: '',
    email: '',
  })

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))

  const { data: restaurants, isLoading: loadingRestaurants } = useQuery({
    queryKey: ['public-restaurants'],
    queryFn: () => api.get('/public/restaurants').then((r) => r.data.data),
  })

  const restaurant = useMemo(
    () => restaurants?.find((r) => r.id === form.restaurant_id),
    [restaurants, form.restaurant_id]
  )

  const { data: detail } = useQuery({
    queryKey: ['public-restaurant', restaurant?.slug],
    queryFn: () => api.get(`/public/restaurants/${restaurant.slug}`).then((r) => r.data.data),
    enabled: Boolean(restaurant?.slug),
  })

  const { data: slots, isFetching: loadingSlots } = useQuery({
    queryKey: ['availability', restaurant?.slug, form.date, form.duration, form.event_space_id],
    queryFn: () =>
      api
        .get(`/public/restaurants/${restaurant.slug}/availability`, {
          params: { date: form.date, duration: form.duration, event_space_id: form.event_space_id || undefined },
        })
        .then((r) => r.data.data),
    enabled: Boolean(restaurant?.slug && form.date),
  })

  const submit = useMutation({
    mutationFn: () =>
      api.post('/public/bookings', {
        ...form,
        event_space_id: form.event_space_id || null,
      }),
    onSuccess: (res) => setDone(res.data),
    onError: (e) => {
      const { errors: fieldErrors } = apiError(e)
      setErrors(fieldErrors)
      // Jump back to the step containing the first invalid field.
      const key = Object.keys(fieldErrors)[0]
      if (['date'].includes(key)) setStep(1)
      else if (['start_time', 'duration'].includes(key)) setStep(2)
      else if (['guests', 'event_type', 'event_space_id'].includes(key)) setStep(3)
      else if (['name', 'phone', 'email'].includes(key)) setStep(4)
    },
  })

  const spaceCapacity = useMemo(() => {
    if (!form.event_space_id || !detail) return restaurant?.capacity ?? 500
    return detail.event_spaces?.find((s) => s.id === form.event_space_id)?.capacity ?? restaurant?.capacity ?? 500
  }, [form.event_space_id, detail, restaurant])

  const canNext = [
    Boolean(form.restaurant_id),
    Boolean(form.date),
    Boolean(form.start_time),
    Boolean(form.event_type && form.guests >= 1),
    Boolean(form.name && form.phone && /\S+@\S+\.\S+/.test(form.email)),
    true,
  ][step]

  const minDate = new Date(Date.now() + 86400000 * 0).toISOString().slice(0, 10)

  if (done) {
    return (
      <div className={cn('mx-auto flex max-w-2xl flex-col items-center justify-center px-5 text-center', embedded ? 'py-16' : 'min-h-[80vh] pt-24')}>
        <div className="flex h-20 w-20 animate-fade-up items-center justify-center rounded-full bg-profit-soft">
          <Check className="h-9 w-9 text-profit" />
        </div>
        <h1 className="mt-8 animate-fade-up font-serif text-4xl font-semibold text-espresso" style={{ animationDelay: '100ms' }}>
          Заявка отправлена
        </h1>
        <p className="mt-4 max-w-md animate-fade-up text-[15.5px] leading-relaxed text-walnut/80" style={{ animationDelay: '200ms' }}>
          {done.message} Номер вашей заявки — <span className="font-semibold text-espresso">{done.data?.public_id}</span>.
        </p>
        <div className="mt-10 flex animate-fade-up gap-4" style={{ animationDelay: '300ms' }}>
          <Link to="/#restaurants"><Button variant="outline">К ресторанам</Button></Link>
          <Link to="/"><Button variant="gold">На главную</Button></Link>
        </div>
      </div>
    )
  }

  return (
    <div className={cn('mx-auto max-w-5xl px-5 lg:px-8', embedded ? 'pb-4 pt-8' : 'pb-24 pt-32')}>
      {!embedded && (
        <div className="mb-10 text-center">
          <p className="text-[12px] font-semibold uppercase tracking-[0.3em] text-gold-dark">Maison Group Events</p>
          <h1 className="mt-3 font-serif text-4xl font-semibold text-espresso lg:text-5xl">Организуйте мероприятие</h1>
          <p className="mx-auto mt-4 max-w-xl text-[15px] text-walnut/80">
            Шесть шагов — и наш менеджер займется вашим событием.
          </p>
        </div>
      )}

      {/* Stepper */}
      <ol className="mb-10 flex items-center justify-center gap-1 sm:gap-2">
        {STEPS.map((label, i) => (
          <li key={label} className="flex items-center gap-1 sm:gap-2">
            <button
              onClick={() => i < step && setStep(i)}
              className={cn(
                'flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-semibold transition-colors',
                i < step ? 'cursor-pointer bg-profit text-white' : i === step ? 'bg-espresso text-ivory' : 'bg-cream text-stone'
              )}
            >
              {i < step ? <Check className="h-4 w-4" /> : i + 1}
            </button>
            <span className={cn('hidden text-[12.5px] font-medium lg:inline', i === step ? 'text-espresso' : 'text-stone')}>
              {label}
            </span>
            {i < STEPS.length - 1 && <span className="mx-1 hidden h-px w-6 bg-espresso/15 sm:block" />}
          </li>
        ))}
      </ol>

      <div className="grid items-start gap-8 lg:grid-cols-[1fr_320px]">
      <div className="rounded-2xl bg-white p-6 shadow-card sm:p-9">
        {/* ------------------------------------------------ Step 1: restaurant */}
        {step === 0 && (
          <div>
            <h2 className="font-serif text-2xl font-semibold text-espresso">Выберите ресторан</h2>
            {loadingRestaurants ? (
              <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-44 rounded-xl" />)}
              </div>
            ) : (
              <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {(restaurants || []).map((r) => (
                  <button
                    key={r.id}
                    onClick={() => set({ restaurant_id: r.id, event_space_id: null, start_time: '', help_choose: false })}
                    className={cn(
                      'group cursor-pointer overflow-hidden rounded-xl border-2 text-left transition-all',
                      form.restaurant_id === r.id ? 'border-gold shadow-card-hover' : 'border-transparent shadow-card hover:border-espresso/15'
                    )}
                  >
                    <div className="relative aspect-[16/9] overflow-hidden">
                      <img src={r.cover_image} alt={r.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                      {form.restaurant_id === r.id && (
                        <span className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full bg-gold text-white">
                          <Check className="h-4 w-4" />
                        </span>
                      )}
                    </div>
                    <div className="p-4">
                      <p className="font-serif text-lg font-semibold text-espresso">{r.name}</p>
                      <p className="text-[12.5px] text-stone">{r.cuisine} · {r.district}</p>
                      <p className="mt-1 text-[12.5px] text-stone">до {r.capacity} гостей</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
            <label className="mt-6 flex cursor-pointer items-center gap-3 rounded-xl bg-cream px-5 py-4">
              <input
                type="checkbox"
                checked={form.help_choose}
                onChange={(e) => set({ help_choose: e.target.checked })}
                className="h-4 w-4 accent-gold"
              />
              <span className="text-[14px] text-walnut">
                Помогите подобрать ресторан — менеджер предложит лучший вариант под ваш формат
              </span>
            </label>
          </div>
        )}

        {/* ------------------------------------------------------ Step 2: date */}
        {step === 1 && (
          <div>
            <h2 className="font-serif text-2xl font-semibold text-espresso">Когда планируете событие?</h2>
            <p className="mt-2 text-[14px] text-stone">Выберите дату — прошедшие даты недоступны.</p>
            <div className="mt-6 max-w-sm">
              <Field label="Дата мероприятия" error={errors.date?.[0]} required>
                <div className="relative">
                  <CalendarDays className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-gold" />
                  <Input
                    type="date"
                    min={minDate}
                    value={form.date}
                    error={errors.date}
                    onChange={(e) => {
                      set({ date: e.target.value, start_time: '' })
                      setErrors((er) => ({ ...er, date: undefined }))
                    }}
                    className="h-12 pl-11 text-[15px]"
                  />
                </div>
              </Field>
              {restaurant && (
                <p className="mt-4 rounded-xl bg-cream px-4 py-3 text-[13.5px] text-walnut">
                  {restaurant.name} · {restaurant.district}. Часы работы: 12:00–00:00.
                </p>
              )}
            </div>
          </div>
        )}

        {/* ------------------------------------------------------ Step 3: time */}
        {step === 2 && (
          <div>
            <h2 className="font-serif text-2xl font-semibold text-espresso">Время и длительность</h2>
            <div className="mt-6 grid gap-8 lg:grid-cols-2">
              <div>
                <p className="mb-3 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wider text-walnut">
                  <Clock className="h-4 w-4 text-gold" /> Длительность
                </p>
                <div className="flex flex-wrap gap-2.5">
                  {DURATIONS.map((d) => (
                    <button
                      key={d}
                      onClick={() => set({ duration: d, start_time: '' })}
                      className={cn(
                        'cursor-pointer rounded-xl border-2 px-5 py-3 text-[14px] font-medium transition-all',
                        form.duration === d ? 'border-gold bg-warn-soft text-gold-dark' : 'border-espresso/12 text-walnut hover:border-espresso/30'
                      )}
                    >
                      {d === 6 ? '6+ часов' : `${d} часа`}
                    </button>
                  ))}
                </div>

                {detail?.event_spaces?.length > 0 && (
                  <div className="mt-8">
                    <p className="mb-3 text-[13px] font-semibold uppercase tracking-wider text-walnut">Зал (по желанию)</p>
                    <div className="space-y-2.5">
                      <button
                        onClick={() => set({ event_space_id: null, start_time: '' })}
                        className={cn(
                          'w-full cursor-pointer rounded-xl border-2 px-4 py-3 text-left text-[13.5px] transition-all',
                          !form.event_space_id ? 'border-gold bg-warn-soft' : 'border-espresso/12 hover:border-espresso/30'
                        )}
                      >
                        Решу позже вместе с менеджером
                      </button>
                      {detail.event_spaces.map((s) => (
                        <button
                          key={s.id}
                          onClick={() => set({ event_space_id: s.id, start_time: '' })}
                          className={cn(
                            'flex w-full cursor-pointer items-center justify-between rounded-xl border-2 px-4 py-3 text-left transition-all',
                            form.event_space_id === s.id ? 'border-gold bg-warn-soft' : 'border-espresso/12 hover:border-espresso/30'
                          )}
                        >
                          <span className="text-[13.5px] font-medium text-espresso">{s.name}</span>
                          <span className="text-[12px] text-stone">{s.minimum_guests}–{s.capacity} гостей</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <p className="mb-3 text-[13px] font-semibold uppercase tracking-wider text-walnut">Время начала</p>
                {errors.start_time && <p className="mb-2 text-[13px] text-loss">{errors.start_time[0]}</p>}
                {!form.date ? (
                  <p className="rounded-xl bg-cream px-4 py-6 text-center text-[13.5px] text-stone">Сначала выберите дату</p>
                ) : loadingSlots ? (
                  <div className="grid grid-cols-3 gap-2.5">
                    {Array.from({ length: 9 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-xl" />)}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2.5">
                    {(slots || []).map((slot) => (
                      <button
                        key={slot.time}
                        disabled={!slot.available}
                        onClick={() => {
                          set({ start_time: slot.time })
                          setErrors((er) => ({ ...er, start_time: undefined }))
                        }}
                        className={cn(
                          'rounded-xl border-2 py-3 text-[14px] font-medium transition-all',
                          !slot.available
                            ? 'cursor-not-allowed border-espresso/6 bg-cream/60 text-mist line-through'
                            : form.start_time === slot.time
                              ? 'cursor-pointer border-gold bg-warn-soft text-gold-dark'
                              : 'cursor-pointer border-espresso/12 text-walnut hover:border-espresso/30'
                        )}
                      >
                        {slot.time}
                      </button>
                    ))}
                  </div>
                )}
                <p className="mt-3 text-[12.5px] text-mist">
                  Недоступное время уже занято подтвержденными мероприятиями.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* --------------------------------------------- Step 4: guests + type */}
        {step === 3 && (
          <div>
            <h2 className="font-serif text-2xl font-semibold text-espresso">Гости и формат</h2>
            <div className="mt-6 grid gap-10 lg:grid-cols-2">
              <div>
                <p className="mb-3 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wider text-walnut">
                  <Users className="h-4 w-4 text-gold" /> Количество гостей
                </p>
                {errors.guests && <p className="mb-2 text-[13px] text-loss">{errors.guests[0]}</p>}
                <div className="flex items-center gap-5">
                  <button
                    onClick={() => set({ guests: Math.max(1, form.guests - 5) })}
                    className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border-2 border-espresso/15 text-espresso transition-colors hover:border-gold hover:text-gold-dark"
                  >
                    <Minus className="h-5 w-5" />
                  </button>
                  <div className="w-28 text-center">
                    <input
                      type="number"
                      value={form.guests}
                      min={1}
                      max={spaceCapacity}
                      onChange={(e) => set({ guests: Math.max(1, Number(e.target.value || 1)) })}
                      className="tabular-nums w-full bg-transparent text-center font-serif text-5xl font-semibold text-espresso outline-none"
                    />
                    <p className="text-[12px] uppercase tracking-wider text-stone">гостей</p>
                  </div>
                  <button
                    onClick={() => set({ guests: Math.min(spaceCapacity, form.guests + 5) })}
                    className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border-2 border-espresso/15 text-espresso transition-colors hover:border-gold hover:text-gold-dark"
                  >
                    <Plus className="h-5 w-5" />
                  </button>
                </div>
                <p className="mt-3 text-[12.5px] text-mist">
                  Вместимость {form.event_space_id ? 'выбранного зала' : 'ресторана'} — до {spaceCapacity} гостей.
                </p>

                <div className="mt-8">
                  <p className="mb-3 text-[13px] font-semibold uppercase tracking-wider text-walnut">Дополнительно</p>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(BOOKING_OPTIONS).map(([key, label]) => {
                      const active = form.options.includes(key)
                      return (
                        <button
                          key={key}
                          onClick={() =>
                            set({ options: active ? form.options.filter((o) => o !== key) : [...form.options, key] })
                          }
                          className={cn(
                            'cursor-pointer rounded-full border px-3.5 py-2 text-[12.5px] font-medium transition-all',
                            active ? 'border-gold bg-warn-soft text-gold-dark' : 'border-espresso/15 text-walnut hover:border-espresso/35'
                          )}
                        >
                          {label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              <div>
                <p className="mb-3 text-[13px] font-semibold uppercase tracking-wider text-walnut">Тип мероприятия</p>
                {errors.event_type && <p className="mb-2 text-[13px] text-loss">{errors.event_type[0]}</p>}
                <div className="grid grid-cols-3 gap-2.5">
                  {Object.entries(EVENT_TYPES).map(([key, label]) => {
                    const Icon = TYPE_ICONS[key]
                    return (
                      <button
                        key={key}
                        onClick={() => set({ event_type: key })}
                        className={cn(
                          'flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 px-2 py-4 transition-all',
                          form.event_type === key ? 'border-gold bg-warn-soft' : 'border-espresso/12 hover:border-espresso/30'
                        )}
                      >
                        <Icon className={cn('h-5 w-5', form.event_type === key ? 'text-gold-dark' : 'text-stone')} />
                        <span className="text-center text-[12px] font-medium leading-tight text-espresso">{label}</span>
                      </button>
                    )
                  })}
                </div>
                <div className="mt-6">
                  <Field label="Расскажите, каким вы представляете ваше мероприятие">
                    <Textarea
                      value={form.comment}
                      onChange={(e) => set({ comment: e.target.value })}
                      placeholder="Формат, атмосфера, особые пожелания..."
                    />
                  </Field>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* -------------------------------------------------- Step 5: contacts */}
        {step === 4 && (
          <div className="mx-auto max-w-md">
            <h2 className="text-center font-serif text-2xl font-semibold text-espresso">Как с вами связаться?</h2>
            <div className="mt-7 space-y-5">
              <Field label="Ваше имя" error={errors.name?.[0]} required>
                <Input value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="Имя и фамилия" error={errors.name} />
              </Field>
              <Field label="Телефон" error={errors.phone?.[0]} required>
                <Input value={form.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="+7 (___) ___-__-__" error={errors.phone} />
              </Field>
              <Field label="Email" error={errors.email?.[0]} required>
                <Input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} placeholder="you@example.com" error={errors.email} />
              </Field>
            </div>
          </div>
        )}

        {/* --------------------------------------------------- Step 6: summary */}
        {step === 5 && (
          <div className="mx-auto max-w-lg">
            <h2 className="text-center font-serif text-2xl font-semibold text-espresso">Проверьте детали</h2>
            <dl className="mt-7 divide-y divide-espresso/8 rounded-2xl border border-espresso/10">
              {[
                ['Ресторан', restaurant?.name + (form.help_choose ? ' (нужна помощь с выбором)' : '')],
                ['Зал', detail?.event_spaces?.find((s) => s.id === form.event_space_id)?.name || 'Определим с менеджером'],
                ['Дата', form.date ? new Date(form.date + 'T00:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'],
                ['Начало', form.start_time],
                ['Длительность', form.duration === 6 ? '6+ часов' : `${form.duration} часа`],
                ['Гостей', form.guests],
                ['Тип', EVENT_TYPES[form.event_type]],
                ['Опции', form.options.length ? form.options.map((o) => BOOKING_OPTIONS[o]).join(', ') : '—'],
                ['Контакт', `${form.name} · ${form.phone}`],
                ['Email', form.email],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-6 px-5 py-3.5">
                  <dt className="text-[13.5px] text-stone">{label}</dt>
                  <dd className="text-right text-[13.5px] font-medium text-espresso">{value}</dd>
                </div>
              ))}
            </dl>
            {restaurant && (
              <p className="mt-4 text-center text-[13px] text-mist">
                Ориентировочный бюджет от {money(form.guests * Number(restaurant.average_check || 0), { compact: true })} — уточним при подтверждении.
              </p>
            )}
          </div>
        )}

        {/* ------------------------------------------------------- Navigation */}
        <div className="mt-10 flex items-center justify-between border-t border-espresso/8 pt-6">
          <Button variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
            <ChevronLeft className="h-4 w-4" /> Назад
          </Button>
          {step < STEPS.length - 1 ? (
            <Button variant="primary" disabled={!canNext} onClick={() => setStep((s) => s + 1)}>
              Далее <ChevronRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button variant="gold" size="lg" loading={submit.isPending} onClick={() => submit.mutate()}>
              Отправить заявку
            </Button>
          )}
        </div>
      </div>

      {/* Sticky live summary (desktop) */}
      <aside className="sticky top-24 hidden overflow-hidden rounded-2xl bg-white shadow-card lg:block">
        {restaurant ? (
          <img src={restaurant.cover_image} alt={restaurant.name} className="aspect-[16/9] w-full object-cover" />
        ) : (
          <div className="flex aspect-[16/9] items-center justify-center bg-cream text-[12.5px] text-stone">
            Выберите ресторан
          </div>
        )}
        <div className="p-5">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-gold-dark">Ваша заявка</p>
          <p className="mt-1 font-serif text-xl font-semibold text-espresso">
            {restaurant?.name || 'Ресторан не выбран'}
          </p>
          <dl className="mt-4 space-y-2 border-t border-espresso/8 pt-4">
            {[
              ['Дата', form.date ? new Date(form.date + 'T00:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) : '—'],
              ['Начало', form.start_time || '—'],
              ['Длительность', form.duration === 6 ? '6+ часов' : `${form.duration} часа`],
              ['Гостей', form.guests],
              ['Формат', EVENT_TYPES[form.event_type] || '—'],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between text-[13px]">
                <dt className="text-stone">{label}</dt>
                <dd className="font-medium text-espresso">{value}</dd>
              </div>
            ))}
          </dl>
          {restaurant && (
            <p className="mt-4 rounded-lg bg-cream px-3 py-2.5 text-[12px] leading-relaxed text-walnut/80">
              Ориентировочный бюджет от {money(form.guests * Number(restaurant.average_check || 0), { compact: true })} — уточним при подтверждении.
            </p>
          )}
        </div>
      </aside>
      </div>
    </div>
  )
}
