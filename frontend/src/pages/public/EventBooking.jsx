import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { useQuery, useMutation } from '@tanstack/react-query'
import { Check, ChevronLeft, ChevronRight, Minus, Plus, Loader2 } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { cn, EVENT_TYPES, BOOKING_OPTIONS } from '@/lib/utils'
import { money } from '@/lib/format'
import { useI18n } from '@/lib/i18n'

/*
 * Multi-step event booking widget in the landing design language:
 * sharp edges, thin gold borders, serif headings, dark summary panel.
 * The business logic (availability, halls, capacity, submit) is unchanged.
 */

const GOLD = '#C9A84C'
const GOLD_DIM = '#C9A84C66'
const DARK = '#0F0F0F'

const STEPS = ['Ресторан', 'Дата', 'Время', 'Гости и формат', 'Контакты', 'Подтверждение']
// 1.5–3 часа — Ас (поминальный обед), банкеты — до 6 часов.
const DURATIONS = [1.5, 2, 3, 4, 5, 6]
const durationLabel = (d, t = (s) => s) => (d === 6 ? t('6+ часов') : d === 1.5 ? t('1,5 часа') : t('{n} часа', { n: d }))

/* Landing-styled field primitives (scoped to this widget) */
function LField({ label, error, required, children, className }) {
  return (
    <div className={className}>
      <label className="block text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#1a1917]/60">
        {label}
        {required && <span style={{ color: GOLD }}> *</span>}
      </label>
      <div className="mt-2">{children}</div>
      {error && <p className="mt-1.5 text-[12px] text-[#a33]">{error}</p>}
    </div>
  )
}

function LInput({ error, className, ...props }) {
  return (
    <input
      className={cn(
        'w-full border bg-white px-3.5 py-3 text-[14px] text-[#1a1917] outline-none transition-colors placeholder:text-[#1a1917]/30 focus:border-[#C9A84C]',
        className
      )}
      style={{ borderColor: error ? '#a33' : GOLD_DIM }}
      {...props}
    />
  )
}

function LTextarea({ className, ...props }) {
  return (
    <textarea
      rows={4}
      className={cn(
        'w-full border bg-white px-3.5 py-3 text-[14px] text-[#1a1917] outline-none transition-colors placeholder:text-[#1a1917]/30 focus:border-[#C9A84C]',
        className
      )}
      style={{ borderColor: GOLD_DIM }}
      {...props}
    />
  )
}

function GoldButton({ children, outline = false, disabled, loading, onClick, className }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled || loading}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center gap-2 px-7 py-3.5 text-[12px] font-semibold uppercase tracking-[0.16em] transition-all disabled:cursor-not-allowed disabled:opacity-40',
        outline ? 'border hover:bg-[#C9A84C] hover:text-[#0F0F0F]' : 'text-[#0F0F0F] hover:opacity-90',
        className
      )}
      style={outline ? { borderColor: GOLD, color: '#8a6d33' } : { background: GOLD }}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  )
}

export default function EventBookingPage({ embedded = false }) {
  const { t, locale } = useI18n()
  const dateLocale = locale === 'kz' ? 'kk-KZ' : 'ru-RU'

  useEffect(() => {
    if (!embedded) document.title = t('Организовать мероприятие — Shine project')
  }, [embedded, t])

  const [params] = useSearchParams()
  const [step, setStep] = useState(0)
  const [done, setDone] = useState(null)
  const [errors, setErrors] = useState({})

  const [form, setForm] = useState({
    restaurant_id: params.get('restaurant') ? Number(params.get('restaurant')) : null,
    help_choose: false,
    event_space_id: params.get('space') ? Number(params.get('space')) : null,
    date: '',
    start_time: '',
    duration: 3,
    guests: Number(params.get('guests')) > 0 ? Number(params.get('guests')) : 20,
    event_type: EVENT_TYPES[params.get('type')] ? params.get('type') : '',
    options: [],
    comment: '',
    name: '',
    phone: '',
    email: '',
  })

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const widgetRef = useRef(null)

  // Deep links preselect the widget even when it is already mounted on the
  // landing page: ?restaurant=1&space=3 (hall) and ?type=WEDDING&guests=80
  // (format cards). Only fields the link actually carries are touched.
  useEffect(() => {
    const rid = params.get('restaurant') ? Number(params.get('restaurant')) : null
    const sid = params.get('space') ? Number(params.get('space')) : null
    const type = EVENT_TYPES[params.get('type')] ? params.get('type') : null
    const guests = Number(params.get('guests'))

    if (!rid && !type && !(guests > 0)) return

    setForm((f) => {
      const next = { ...f }
      if (rid) {
        next.restaurant_id = rid
        next.event_space_id = sid ?? null
        if (rid !== f.restaurant_id || (sid ?? null) !== f.event_space_id) next.start_time = ''
      }
      if (type) next.event_type = type
      if (guests > 0) next.guests = guests
      // Bail out to the previous object when nothing actually changed, so the
      // effect can't loop on an unchanged query string.
      const same = Object.keys(next).every((k) => next[k] === f[k])
      return same ? f : next
    })
  }, [params])

  // Keep the widget in view when the user moves between steps.
  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    widgetRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [step])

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
      const key = Object.keys(fieldErrors)[0]
      if (['date'].includes(key)) setStep(1)
      else if (['start_time', 'duration'].includes(key)) setStep(2)
      else if (['guests', 'event_type', 'event_space_id'].includes(key)) setStep(3)
      else if (['name', 'phone', 'email'].includes(key)) setStep(4)
    },
  })

  /*
   * §3 ТЗ: границы зала зависят от типа мероприятия — на поминки (Ас)
   * столы ставятся плотнее, чем на банкет. Пустая вместимость означает,
   * что зал такие мероприятия не проводит вовсе.
   */
  const spaceLimits = useCallback(
    (space) => {
      const memorial = form.event_type === 'AS'
      const max = memorial ? space.capacity_memorial : space.capacity_banquet
      const min = memorial ? space.min_guests_memorial : space.min_guests_banquet
      return max ? { min: min || 0, max } : null
    },
    [form.event_type]
  )

  const spaceCapacity = useMemo(() => {
    if (!form.event_space_id || !detail) return restaurant?.capacity ?? 500
    const space = detail.event_spaces?.find((s) => s.id === form.event_space_id)
    return (space && spaceLimits(space)?.max) ?? restaurant?.capacity ?? 500
  }, [form.event_space_id, detail, restaurant, spaceLimits])

  const canNext = [
    Boolean(form.restaurant_id),
    Boolean(form.date),
    Boolean(form.start_time),
    Boolean(form.event_type && form.guests >= 1),
    Boolean(form.name && form.phone && /\S+@\S+\.\S+/.test(form.email)),
    true,
  ][step]

  const minDate = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)

  /* ------------------------------------------------------------ Success --- */
  if (done) {
    return (
      <div className={cn('mx-auto flex max-w-2xl flex-col items-center px-5 text-center', embedded ? 'py-16' : 'min-h-[80vh] justify-center pt-24')}>
        <div className="flex h-16 w-16 items-center justify-center border" style={{ borderColor: GOLD }}>
          <Check className="h-7 w-7" style={{ color: GOLD }} />
        </div>
        <h2 className="mt-8 font-serif text-4xl font-medium text-[#1a1917]">{t('Заявка отправлена')}</h2>
        <div className="mx-auto my-6 h-px w-[60px]" style={{ background: GOLD }} />
        <p className="max-w-md text-[15px] font-light leading-[1.85] text-[#1a1917]/70">
          {t('Мы получили вашу заявку — администратор свяжется с вами для подтверждения деталей.')} {t('Номер вашей заявки —')}{' '}
          <span className="font-medium text-[#1a1917]">{done.data?.public_id}</span>.
        </p>
        {!embedded && (
          <div className="mt-9">
            <Link to="/">
              <GoldButton outline>{t('На главную')}</GoldButton>
            </Link>
          </div>
        )}
      </div>
    )
  }

  return (
    <div ref={widgetRef} className={cn('mx-auto max-w-6xl scroll-mt-24 px-5 lg:px-8', embedded ? 'pb-4 pt-10' : 'pb-24 pt-32')}>
      {/* ------------------------------------------------------- Stepper --- */}
      <ol className="mb-12 flex flex-wrap items-center justify-center gap-x-2 gap-y-3 sm:gap-x-4">
        {STEPS.map((label, i) => (
          <li key={label} className="flex items-center gap-2 sm:gap-4">
            <button
              onClick={() => i < step && setStep(i)}
              className={cn('group flex items-center gap-2.5', i < step && 'cursor-pointer')}
            >
              <span
                className={cn(
                  'flex h-9 w-9 items-center justify-center border font-serif text-[15px] transition-colors',
                  i === step && 'text-[#0F0F0F]',
                  i > step && 'text-[#1a1917]/35'
                )}
                style={{
                  borderColor: i <= step ? GOLD : '#1a191722',
                  background: i === step ? GOLD : 'transparent',
                  color: i < step ? '#8a6d33' : undefined,
                }}
              >
                {i < step ? <Check className="h-4 w-4" /> : i + 1}
              </span>
              <span
                className={cn(
                  'hidden text-[11px] font-semibold uppercase tracking-[0.14em] lg:inline',
                  i === step ? 'text-[#1a1917]' : 'text-[#1a1917]/40'
                )}
              >
                {t(label)}
              </span>
            </button>
            {i < STEPS.length - 1 && <span className="hidden h-px w-8 sm:block" style={{ background: GOLD_DIM }} />}
          </li>
        ))}
      </ol>

      <div className="grid items-start gap-10 lg:grid-cols-[1fr_320px]">
        {/* ------------------------------------------------------ Content --- */}
        <div className="border bg-white/60 p-6 sm:p-10" style={{ borderColor: GOLD_DIM }}>
          {/* Step 1: restaurant */}
          {step === 0 && (
            <div>
              <h3 className="text-center font-serif text-3xl font-medium">{t('Выберите ресторан')}</h3>
              <div className="mx-auto mt-5 h-px w-[40px]" style={{ background: GOLD }} />
              {loadingRestaurants ? (
                <div className="mt-10 grid gap-5 sm:grid-cols-3">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="aspect-[4/5] animate-pulse bg-[#1a1917]/8" />
                  ))}
                </div>
              ) : (
                <div className="mt-10 grid gap-5 sm:grid-cols-3">
                  {(restaurants || []).map((r) => {
                    const active = form.restaurant_id === r.id
                    return (
                      <button
                        key={r.id}
                        onClick={() => set({ restaurant_id: r.id, event_space_id: null, start_time: '', help_choose: false })}
                        className="group cursor-pointer border text-left transition-all"
                        style={{ borderColor: active ? GOLD : '#1a191718', borderWidth: active ? 2 : 1 }}
                      >
                        <div className="relative overflow-hidden">
                          <img
                            src={r.cover_image}
                            alt={r.name}
                            loading="lazy"
                            className="aspect-[16/10] w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
                          />
                          {active && (
                            <span className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center text-[#0F0F0F]" style={{ background: GOLD }}>
                              <Check className="h-4 w-4" />
                            </span>
                          )}
                        </div>
                        <div className="p-4">
                          <p className="font-serif text-[20px] leading-tight">{r.name}</p>
                          <p className="mt-1 text-[11.5px] uppercase tracking-[0.1em] text-[#1a1917]/50">
                            {r.cuisine}
                          </p>
                          <p className="mt-1.5 text-[12px] text-[#1a1917]/55">
                            {r.district} · {t('до {n} гостей', { n: r.capacity })}
                          </p>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
              <label className="mt-8 flex cursor-pointer items-center justify-center gap-3 border px-5 py-4" style={{ borderColor: GOLD_DIM }}>
                <input
                  type="checkbox"
                  checked={form.help_choose}
                  onChange={(e) => set({ help_choose: e.target.checked })}
                  className="h-4 w-4 accent-[#C9A84C]"
                />
                <span className="text-[13.5px] font-light text-[#1a1917]/80">
                  {t('Помогите подобрать ресторан — администратор предложит лучший вариант под ваш формат')}
                </span>
              </label>
            </div>
          )}

          {/* Step 2: date */}
          {step === 1 && (
            <div className="text-center">
              <h3 className="font-serif text-3xl font-medium">{t('Когда планируете событие?')}</h3>
              <div className="mx-auto mt-5 h-px w-[40px]" style={{ background: GOLD }} />
              <p className="mt-4 text-[13.5px] font-light text-[#1a1917]/60">{t('Прошедшие даты недоступны')}</p>
              <div className="mx-auto mt-8 max-w-xs">
                <LField label={t('Дата мероприятия')} error={errors.date?.[0]} required>
                  <LInput
                    type="date"
                    min={minDate}
                    value={form.date}
                    error={errors.date}
                    onChange={(e) => {
                      set({ date: e.target.value, start_time: '' })
                      setErrors((er) => ({ ...er, date: undefined }))
                    }}
                    className="py-3.5 text-center text-[16px]"
                  />
                </LField>
                {restaurant && (
                  <p className="mt-6 border px-4 py-3 text-[13px] font-light text-[#1a1917]/70" style={{ borderColor: GOLD_DIM }}>
                    {restaurant.name} · {restaurant.district} · 10:00 — 24:00
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Step 3: time & hall */}
          {step === 2 && (
            <div>
              <h3 className="text-center font-serif text-3xl font-medium">{t('Время и зал')}</h3>
              <div className="mx-auto mt-5 h-px w-[40px]" style={{ background: GOLD }} />
              <div className="mt-10 grid gap-10 lg:grid-cols-2">
                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#1a1917]/60">{t('Длительность')}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {DURATIONS.map((d) => {
                      const active = form.duration === d
                      return (
                        <button
                          key={d}
                          onClick={() => set({ duration: d, start_time: '' })}
                          className="cursor-pointer border px-4 py-2.5 text-[13px] transition-all"
                          style={{
                            borderColor: active ? GOLD : '#1a191722',
                            background: active ? GOLD : 'transparent',
                            color: active ? '#0F0F0F' : '#1a1917',
                          }}
                        >
                          {durationLabel(d, t)}
                        </button>
                      )
                    })}
                  </div>

                  {detail?.event_spaces?.length > 0 && (
                    <div className="mt-8">
                      <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#1a1917]/60">{t('Зал')}</p>
                      <div className="mt-3 space-y-2">
                        <button
                          onClick={() => set({ event_space_id: null, start_time: '' })}
                          className="w-full cursor-pointer border px-4 py-3 text-left text-[13.5px] font-light transition-all"
                          style={{ borderColor: !form.event_space_id ? GOLD : '#1a191722', borderWidth: !form.event_space_id ? 2 : 1 }}
                        >
                          {t('Решу позже вместе с администратором')}
                        </button>
                        {detail.event_spaces.map((s) => {
                          const active = form.event_space_id === s.id
                          const limits = spaceLimits(s)
                          return (
                            <button
                              key={s.id}
                              disabled={!limits}
                              onClick={() => set({ event_space_id: s.id, start_time: '' })}
                              className="flex w-full items-baseline justify-between gap-3 border px-4 py-3 text-left transition-all disabled:cursor-not-allowed disabled:opacity-45 enabled:cursor-pointer"
                              style={{ borderColor: active ? GOLD : '#1a191722', borderWidth: active ? 2 : 1 }}
                            >
                              <span className="font-serif text-[16px]">{s.name}</span>
                              <span className="whitespace-nowrap text-[11px] uppercase tracking-[0.08em] text-[#1a1917]/50">
                                {!limits
                                  ? t('не проводятся')
                                  : limits.min
                                    ? t('{min}–{max} гостей', { min: limits.min, max: limits.max })
                                    : t('до {n} гостей', { n: limits.max })}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#1a1917]/60">{t('Время начала')}</p>
                  {errors.start_time && <p className="mt-2 text-[12px] text-[#a33]">{errors.start_time[0]}</p>}
                  {!form.date ? (
                    <p className="mt-3 border px-4 py-8 text-center text-[13px] font-light text-[#1a1917]/50" style={{ borderColor: GOLD_DIM }}>
                      {t('Сначала выберите дату')}
                    </p>
                  ) : loadingSlots ? (
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      {Array.from({ length: 9 }).map((_, i) => (
                        <div key={i} className="h-11 animate-pulse bg-[#1a1917]/8" />
                      ))}
                    </div>
                  ) : (
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      {(slots || []).map((slot) => {
                        const active = form.start_time === slot.time
                        return (
                          <button
                            key={slot.time}
                            disabled={!slot.available}
                            onClick={() => {
                              set({ start_time: slot.time })
                              setErrors((er) => ({ ...er, start_time: undefined }))
                            }}
                            className={cn(
                              'border py-3 text-[13.5px] transition-all',
                              !slot.available ? 'cursor-not-allowed text-[#1a1917]/25 line-through' : 'cursor-pointer'
                            )}
                            style={{
                              borderColor: !slot.available ? '#1a191714' : active ? GOLD : '#1a191722',
                              background: active ? GOLD : 'transparent',
                              color: active ? '#0F0F0F' : undefined,
                            }}
                          >
                            {slot.time}
                          </button>
                        )
                      })}
                    </div>
                  )}
                  <p className="mt-3 text-[11.5px] font-light text-[#1a1917]/45">
                    {t('Недоступное время занято подтвержденными мероприятиями (с учетом перерыва между событиями)')}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Step 4: guests & format */}
          {step === 3 && (
            <div>
              <h3 className="text-center font-serif text-3xl font-medium">{t('Гости и формат')}</h3>
              <div className="mx-auto mt-5 h-px w-[40px]" style={{ background: GOLD }} />
              <div className="mt-10 grid gap-12 lg:grid-cols-2">
                <div>
                  <p className="text-center text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#1a1917]/60">
                    {t('Количество гостей')}
                  </p>
                  {errors.guests && <p className="mt-2 text-center text-[12px] text-[#a33]">{errors.guests[0]}</p>}
                  <div className="mt-5 flex items-center justify-center gap-6">
                    <button
                      onClick={() => set({ guests: Math.max(1, form.guests - 5) })}
                      className="flex h-11 w-11 cursor-pointer items-center justify-center border transition-colors hover:bg-[#C9A84C] hover:text-[#0F0F0F]"
                      style={{ borderColor: GOLD }}
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <div className="w-28 text-center">
                      <input
                        type="number"
                        value={form.guests}
                        min={1}
                        max={spaceCapacity}
                        onChange={(e) => set({ guests: Math.max(1, Number(e.target.value || 1)) })}
                        className="w-full bg-transparent text-center font-serif text-[54px] font-medium text-[#1a1917] outline-none"
                      />
                      <p className="text-[10px] uppercase tracking-[0.2em] text-[#1a1917]/50">{t('гостей')}</p>
                    </div>
                    <button
                      onClick={() => set({ guests: Math.min(spaceCapacity, form.guests + 5) })}
                      className="flex h-11 w-11 cursor-pointer items-center justify-center border transition-colors hover:bg-[#C9A84C] hover:text-[#0F0F0F]"
                      style={{ borderColor: GOLD }}
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="mt-3 text-center text-[11.5px] font-light text-[#1a1917]/45">
                    {t(form.event_space_id ? 'Вместимость выбранного зала — до {n} гостей' : 'Вместимость ресторана — до {n} гостей', { n: spaceCapacity })}
                  </p>

                  <div className="mt-9">
                    <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#1a1917]/60">{t('Дополнительно')}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {Object.entries(BOOKING_OPTIONS).map(([key, label]) => {
                        const active = form.options.includes(key)
                        return (
                          <button
                            key={key}
                            onClick={() =>
                              set({ options: active ? form.options.filter((o) => o !== key) : [...form.options, key] })
                            }
                            className="cursor-pointer border px-3.5 py-2 text-[12px] transition-all"
                            style={{
                              borderColor: active ? GOLD : '#1a191722',
                              background: active ? '#C9A84C22' : 'transparent',
                              color: active ? '#8a6d33' : '#1a1917cc',
                            }}
                          >
                            {t(label)}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>

                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#1a1917]/60">{t('Тип мероприятия')}</p>
                  {errors.event_type && <p className="mt-2 text-[12px] text-[#a33]">{errors.event_type[0]}</p>}
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {Object.entries(EVENT_TYPES).map(([key, label]) => {
                      const active = form.event_type === key
                      return (
                        <button
                          key={key}
                          onClick={() => set({ event_type: key })}
                          className="cursor-pointer border px-2 py-3.5 text-center transition-all"
                          style={{
                            borderColor: active ? GOLD : '#1a191722',
                            background: active ? GOLD : 'transparent',
                          }}
                        >
                          <span className={cn('text-[12px] leading-tight', active ? 'font-medium text-[#0F0F0F]' : 'text-[#1a1917]/80')}>
                            {t(label)}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                  <div className="mt-6">
                    <LField label={t('Расскажите, каким вы представляете ваше мероприятие')}>
                      <LTextarea
                        value={form.comment}
                        onChange={(e) => set({ comment: e.target.value })}
                        placeholder={t('Формат, атмосфера, особые пожелания...')}
                      />
                    </LField>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Step 5: contacts */}
          {step === 4 && (
            <div className="mx-auto max-w-md">
              <h3 className="text-center font-serif text-3xl font-medium">{t('Как с вами связаться?')}</h3>
              <div className="mx-auto mt-5 h-px w-[40px]" style={{ background: GOLD }} />
              <div className="mt-9 space-y-6">
                <LField label={t('Ваше имя')} error={errors.name?.[0]} required>
                  <LInput value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder={t('Имя и фамилия')} error={errors.name} />
                </LField>
                <LField label={t('Телефон')} error={errors.phone?.[0]} required>
                  <LInput value={form.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="+7 (___) ___-__-__" error={errors.phone} />
                </LField>
                <LField label={t('Email')} error={errors.email?.[0]} required>
                  <LInput type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} placeholder="you@example.com" error={errors.email} />
                </LField>
              </div>
            </div>
          )}

          {/* Step 6: summary */}
          {step === 5 && (
            <div className="mx-auto max-w-lg">
              <h3 className="text-center font-serif text-3xl font-medium">{t('Проверьте детали')}</h3>
              <div className="mx-auto mt-5 h-px w-[40px]" style={{ background: GOLD }} />
              <dl className="mt-9 border" style={{ borderColor: GOLD_DIM }}>
                {[
                  [t('Ресторан'), restaurant?.name + (form.help_choose ? t(' (нужна помощь с выбором)') : '')],
                  [t('Зал'), detail?.event_spaces?.find((s) => s.id === form.event_space_id)?.name || t('Определим с администратором')],
                  [t('Дата'), form.date ? new Date(form.date + 'T00:00:00').toLocaleDateString(dateLocale, { day: 'numeric', month: 'long', year: 'numeric' }) : '—'],
                  [t('Начало'), form.start_time],
                  [t('Длительность'), durationLabel(form.duration, t)],
                  [t('Гостей'), form.guests],
                  [t('Тип'), t(EVENT_TYPES[form.event_type])],
                  [t('Опции'), form.options.length ? form.options.map((o) => t(BOOKING_OPTIONS[o])).join(', ') : '—'],
                  [t('Контакт'), `${form.name} · ${form.phone}`],
                  [t('Email'), form.email],
                ].map(([label, value], i) => (
                  <div
                    key={label}
                    className="flex justify-between gap-6 px-5 py-3"
                    style={i > 0 ? { borderTop: `1px solid ${GOLD_DIM}` } : undefined}
                  >
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#1a1917]/50">{label}</dt>
                    <dd className="text-right text-[13.5px]">{value}</dd>
                  </div>
                ))}
              </dl>
              {restaurant && (
                <p className="mt-5 text-center text-[12.5px] font-light text-[#1a1917]/55">
                  {t('Ориентировочный бюджет от {sum} — уточним при подтверждении', { sum: money(form.guests * Number(restaurant.average_check || 0), { compact: true }) })}
                </p>
              )}
            </div>
          )}

          {/* Navigation */}
          <div className="mt-12 flex items-center justify-between border-t pt-7" style={{ borderColor: GOLD_DIM }}>
            <button
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              disabled={step === 0}
              className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.14em] text-[#1a1917]/50 transition-colors hover:text-[#1a1917] disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" /> {t('Назад')}
            </button>
            {step < STEPS.length - 1 ? (
              <GoldButton disabled={!canNext} onClick={() => setStep((s) => s + 1)}>
                {t('Далее')} <ChevronRight className="h-4 w-4" />
              </GoldButton>
            ) : (
              <GoldButton loading={submit.isPending} onClick={() => submit.mutate()}>
                {t('Отправить заявку')}
              </GoldButton>
            )}
          </div>
        </div>

        {/* ------------------------------------------- Sticky dark summary --- */}
        <aside className="sticky top-24 hidden lg:block" style={{ background: DARK }}>
          {restaurant ? (
            <img src={restaurant.cover_image} alt={restaurant.name} className="aspect-[16/9] w-full object-cover" />
          ) : (
            <div className="flex aspect-[16/9] items-center justify-center text-[11px] uppercase tracking-[0.2em] text-white/40">
              {t('Выберите ресторан')}
            </div>
          )}
          <div className="p-6">
            <p className="text-[10px] font-semibold uppercase tracking-[0.24em]" style={{ color: GOLD }}>
              {t('Ваша заявка')}
            </p>
            <p className="mt-2 font-serif text-[24px] font-medium text-[#F5F0E8]">
              {restaurant?.name || t('Ресторан не выбран')}
            </p>
            <dl className="mt-5 space-y-2.5 border-t pt-5" style={{ borderColor: '#ffffff1a' }}>
              {[
                [t('Дата'), form.date ? new Date(form.date + 'T00:00:00').toLocaleDateString(dateLocale, { day: 'numeric', month: 'long' }) : '—'],
                [t('Начало'), form.start_time || '—'],
                [t('Длительность'), durationLabel(form.duration, t)],
                [t('Гостей'), form.guests],
                [t('Формат'), form.event_type ? t(EVENT_TYPES[form.event_type]) : '—'],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between text-[13px]">
                  <dt className="font-light text-[#F5F0E8]/50">{label}</dt>
                  <dd className="text-[#F5F0E8]">{value}</dd>
                </div>
              ))}
            </dl>
            {restaurant && (
              <p className="mt-5 border-t pt-4 text-[12px] font-light leading-relaxed text-[#F5F0E8]/55" style={{ borderColor: '#ffffff1a' }}>
                {t('Ориентировочный бюджет от')}{' '}
                <span style={{ color: GOLD }}>{money(form.guests * Number(restaurant.average_check || 0), { compact: true })}</span>
                {' '}{t('— уточним при подтверждении')}
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
