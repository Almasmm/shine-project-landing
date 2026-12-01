import ResponsiveImage from '@/components/public/ResponsiveImage'
import { img } from '@/components/public'
import { cloneElement, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Copy, Loader2, Mail, MapPin, MessageCircle, Minus, Pencil, Phone, Plus, UserRound } from 'lucide-react'
import { RESTAURANTS } from '@/data/restaurants'
import { submitSubmission } from '@/lib/submissions'
import { cn, EVENT_TYPES, BOOKING_OPTIONS, hallLimits } from '@/lib/utils'
import { useI18n } from '@/lib/i18n'

const bookingCover = img('photo-1519741497674-611481863552', 960)

const STEPS = ['Ресторан', 'Дата', 'Время и зал', 'Гости и формат', 'Контакты', 'Проверка']
// 1.5–3 часа — Ас (поминальный обед), банкеты — до 6 часов.
const DURATIONS = [1.5, 2, 3, 4, 5, 6]
const durationLabel = (d, t = (s) => s) => (d === 6 ? t('6+ часов') : d === 1.5 ? t('1,5 часа') : t('{n} часа', { n: d }))

const OPENS_AT = 10
const CLOSES_AT = 24

/* Slots run from opening to the last start that still fits before closing. */
function slotsFor(duration) {
  const last = CLOSES_AT - Math.ceil(duration)
  const out = []
  for (let hour = OPENS_AT; hour <= last; hour += 1) out.push(`${String(hour).padStart(2, '0')}:00`)
  return out
}

const venueDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Almaty', year: 'numeric', month: '2-digit', day: '2-digit',
})
const venueHour = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Almaty', hour: '2-digit', hourCycle: 'h23',
})
const todayISO = () => venueDay.format()

function DateChoices({ today, value, onChange, locale }) {
  const label = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' })
  const start = new Date(`${today}T12:00:00Z`)
  const options = [['Сегодня', 0], ['Завтра', 1], ['В субботу', (6 - start.getUTCDay() + 7) % 7 || 7]]
  const dates = new Set()
  return (
    <div className="booking-date-choices" role="group" aria-label="Ближайшие даты">
      {options.map(([name, offset]) => {
        const date = new Date(start)
        date.setUTCDate(date.getUTCDate() + offset)
        const iso = date.toISOString().slice(0, 10)
        if (dates.has(iso)) return null
        dates.add(iso)
        return (
          <button key={iso} type="button" aria-pressed={value === iso} className="booking-choice booking-date-choice"
            onClick={() => onChange(iso)}>
            <span>{name}</span><strong>{label.format(date)}</strong>
          </button>
        )
      })}
    </div>
  )
}

function LField({ label, description, error, required, children, className, icon: Icon }) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="form-label">
        {label}
        {required && <span aria-hidden="true" className="text-brass"> *</span>}
      </label>
      {description && <p id={`${id}-hint`} className="form-hint">{description}</p>}
      <div className={cn('form-field', Icon && 'form-field-icon')}>
        {Icon && <Icon aria-hidden="true" className="form-control-icon" strokeWidth={1.5} />}
        {cloneElement(children, {
          id, required, 'aria-invalid': error ? true : undefined,
          'aria-describedby': [description && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined,
        })}
      </div>
      {error && <p id={`${id}-error`} className="form-error">{error}</p>}
    </div>
  )
}

function LInput(props) { return <input className="form-control" {...props} /> }
function LTextarea(props) { return <textarea rows={4} className="form-control" {...props} /> }

function BookingButton({ children, disabled, loading }) {
  return (
    <button
      type="submit"
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className="booking-primary cursor-pointer gap-2 disabled:cursor-not-allowed disabled:opacity-45"
    >
      {loading && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  )
}

function StepHeading({ children }) {
  return <h2 data-step-heading tabIndex={-1} className="booking-step-heading font-serif outline-none">{children}</h2>
}

function BookingReceipt({ receipt, headingRef, restaurant, date, time, guests }) {
  const { t } = useI18n()
  const [copyStatus, setCopyStatus] = useState('')
  const receiptNumber = useRef(null)
  const StatusIcon = receipt.localOnly ? CircleAlert : Check
  const details = [
    [t('Ресторан'), restaurant?.name || t('Подберёт администратор')],
    [t('Дата и время'), [date, time].filter(Boolean).join(', ')],
    [t('Гостей'), guests],
  ].filter(([, value]) => value)

  const copyNumber = async () => {
    try {
      await navigator.clipboard.writeText(receipt.id)
      setCopyStatus(t('Номер скопирован'))
    } catch {
      receiptNumber.current?.focus()
      receiptNumber.current?.select()
      setCopyStatus(t('Номер выделен. Скопируйте его вручную.'))
    }
  }

  return (
    <div className="site-shell">
      <article className="booking-receipt" data-local={receipt.localOnly || undefined} aria-labelledby="booking-receipt-title">
        <div className="booking-receipt-main">
          <span className="booking-receipt-mark"><StatusIcon aria-hidden="true" className="size-5" strokeWidth={1.7} /></span>
          <h2 id="booking-receipt-title" ref={headingRef} tabIndex={-1} className="booking-step-heading font-serif outline-none">
            {receipt.localOnly ? t('Заявка сохранена на устройстве') : t('Заявка отправлена')}
          </h2>
          <p className="max-w-md leading-relaxed text-walnut">
            {receipt.localOnly
              ? t('Сервер не подтвердил получение. Свяжитесь с рестораном, чтобы согласовать дату и зал.')
              : t('Сервер принял заявку. Дату и зал подтвердит администратор ресторана.')}
          </p>
          {receipt.id && (
            <div className="booking-receipt-id">
              <label className="form-label" htmlFor="receipt-number">
                {receipt.localOnly ? t('Номер локальной копии') : t('Номер заявки')}
              </label>
              <div className="booking-receipt-copy">
                <input id="receipt-number" ref={receiptNumber} readOnly value={receipt.id} className="form-control" />
                <button type="button" className="booking-choice" onClick={copyNumber}>
                  <Copy aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.5} />
                  {t('Копировать')}
                </button>
              </div>
              <p role="status" className="form-hint">{copyStatus}</p>
            </div>
          )}
          <div className="booking-receipt-actions">
            {restaurant ? (
              <>
                <a href={restaurant.phoneHref} className="booking-primary">
                  <Phone aria-hidden="true" className="size-4" strokeWidth={1.5} />{t('Позвонить')}
                </a>
                <a href={restaurant.whatsapp_url} target="_blank" rel="noreferrer" className="site-text-link">
                  <MessageCircle aria-hidden="true" className="size-4" strokeWidth={1.5} />WhatsApp
                </a>
              </>
            ) : (
              <Link to="/#location" className="booking-primary">{t('Контакты ресторанов')}</Link>
            )}
            <Link to="/" className="site-text-link">{t('На главную')}</Link>
          </div>
        </div>
        <dl className="booking-receipt-details">
          {details.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </article>
    </div>
  )
}

export default function EventBookingPage() {
  const { t, locale } = useI18n()
  const dateLocale = locale === 'kz' ? 'kk-KZ' : 'ru-RU'

  const [params] = useSearchParams()
  const presetRestaurant = RESTAURANTS.find(({ id }) => id === Number(params.get('restaurant')))
  const presetRestaurantId = presetRestaurant?.id ?? null
  const presetSpaceId = presetRestaurant?.event_spaces.find(({ id }) => id === Number(params.get('space')))?.id ?? null
  const [step, setStep] = useState(presetRestaurantId ? 1 : 0)
  const [done, setDone] = useState(null)
  const [editing, setEditing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(false)
  const [touched, setTouched] = useState({})

  const [form, setForm] = useState({
    restaurant_id: presetRestaurantId,
    help_choose: false,
    event_space_id: presetSpaceId,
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
  const chooseDate = (date) => {
    if (date !== form.date) set({ date, start_time: '' })
  }
  const widgetRef = useRef(null)
  const confirmationRef = useRef(null)

  // Apply booking selections if the URL changes while the form is mounted.
  useEffect(() => {
    const type = EVENT_TYPES[params.get('type')] ? params.get('type') : null
    const guests = Number(params.get('guests'))

    if (!presetRestaurantId && !type && !(guests > 0)) return

    setForm((f) => {
      const next = { ...f }
      if (presetRestaurantId) {
        next.restaurant_id = presetRestaurantId
        next.event_space_id = presetSpaceId
        next.help_choose = false
        if (presetRestaurantId !== f.restaurant_id || presetSpaceId !== f.event_space_id) next.start_time = ''
      }
      if (type) next.event_type = type
      if (guests > 0) next.guests = guests
      // Bail out to the previous object when nothing actually changed, so the
      // effect can't loop on an unchanged query string.
      const same = Object.keys(next).every((k) => next[k] === f[k])
      return same ? f : next
    })
  }, [params, presetRestaurantId, presetSpaceId])

  const previousStep = useRef(step)
  useEffect(() => {
    if (previousStep.current === step) return
    previousStep.current = step
    widgetRef.current?.querySelector('[data-step-heading]')?.focus({ preventScroll: true })
    widgetRef.current?.scrollIntoView({ block: 'start' })
  }, [step])

  useEffect(() => {
    if (!done) return
    confirmationRef.current?.focus({ preventScroll: true })
    confirmationRef.current?.scrollIntoView({ block: 'center' })
  }, [done])

  const restaurant = useMemo(
    () => RESTAURANTS.find((r) => r.id === form.restaurant_id),
    [form.restaurant_id]
  )
  const spaces = useMemo(() => restaurant?.event_spaces || [], [restaurant])
  const selectedHall = spaces.find((space) => space.id === form.event_space_id)
  const selectedDate = form.date ? new Date(`${form.date}T00:00:00`).toLocaleDateString(dateLocale, { day: 'numeric', month: 'long' }) : ''

  // Today's slots that have already started are dropped; the rest stay open.
  const slots = useMemo(() => {
    const all = slotsFor(form.duration)
    if (form.date !== todayISO()) return all
    const currentHour = Number(venueHour.format())
    return all.filter((time) => Number(time.slice(0, 2)) > currentHour)
  }, [form.duration, form.date])

  const submit = async () => {
    setSubmitting(true)
    setSubmitError(false)
    try {
      const result = await submitSubmission('booking', {
        ...form,
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        restaurant: restaurant?.name || '',
        hall: selectedHall?.name || 'Определим с администратором',
        event_type_label: EVENT_TYPES[form.event_type] || form.event_type,
        option_labels: form.options.map((o) => BOOKING_OPTIONS[o]),
      })
      setDone({ id: result.data?.public_id || result.data?.data?.public_id, localOnly: result.saved_locally })
    } catch {
      setSubmitError(true)
    } finally {
      setSubmitting(false)
    }
  }

  /*
   * §3 ТЗ: границы зала зависят от типа мероприятия — на поминки (Ас)
   * столы ставятся плотнее, чем на банкет. Пустая вместимость означает,
   * что зал такие мероприятия не проводит вовсе.
   */
  const spaceLimits = useCallback(
    (space) => {
      const limit = hallLimits(space).find(({ key }) => key === (form.event_type === 'AS' ? 'memorial' : 'banquet'))
      return limit.closed ? null : limit
    },
    [form.event_type]
  )

  // Switching to Ас can invalidate a hall picked on the previous step — some
  // rooms only host banquets. Nothing validates the pair server-side any more,
  // so drop the selection instead of sending an impossible combination.
  const keepsHall = (type) => {
    if (!form.event_space_id) return true
    const space = spaces.find((s) => s.id === form.event_space_id)
    return Boolean(space && (type === 'AS' ? space.capacity_memorial : space.capacity_banquet))
  }

  const selectedLimits = selectedHall ? spaceLimits(selectedHall) : null
  const spaceCapacity = selectedLimits?.max ?? restaurant?.capacity ?? 500
  const minGuests = Math.max(selectedLimits?.min || 0, 1)
  const guestCountValid = Number.isSafeInteger(form.guests) && form.guests >= minGuests &&
    (!selectedHall || Boolean(selectedLimits && form.guests <= selectedLimits.max))

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())
  const errors = {
    name: touched.name && !form.name.trim() ? t('Укажите имя') : undefined,
    phone: touched.phone && !form.phone.trim() ? t('Укажите телефон') : undefined,
    email: touched.email && !emailValid ? t('Укажите корректный email') : undefined,
  }

  const minDate = todayISO()
  const stepsComplete = [
    Boolean(form.restaurant_id || form.help_choose),
    Boolean(form.date && form.date >= minDate),
    Boolean(form.start_time),
    Boolean(form.event_type && guestCountValid),
    Boolean(form.name.trim() && form.phone.trim() && emailValid),
  ]
  const reviewStep = STEPS.length - 1
  const nextIncomplete = stepsComplete.indexOf(false)
  const canNext = step === reviewStep || stepsComplete[step]

  const editStep = (target) => {
    setSubmitError(false)
    setEditing(true)
    setStep(target)
  }

  const advance = (event) => {
    event.preventDefault()
    if (!canNext || submitting) return
    if (step === reviewStep && nextIncomplete < 0) {
      void submit()
    } else if (editing || step === reviewStep) {
      setStep(nextIncomplete < 0 ? reviewStep : nextIncomplete)
      if (nextIncomplete < 0) setEditing(false)
    } else {
      setStep(step + 1)
    }
  }

  if (done) {
    return (
      <BookingReceipt receipt={done} headingRef={confirmationRef} restaurant={restaurant}
        date={selectedDate} time={form.start_time} guests={form.guests} />
    )
  }

  return (
    <div ref={widgetRef} className="site-shell booking-widget">
      <p className="booking-progress-label">
        {t('Шаг {n} из {total}', { n: step + 1, total: STEPS.length })}{' '}
        <span className="text-walnut lg:hidden">{t(STEPS[step])}</span>
      </p>
      <ol aria-label={t('Шаги бронирования')} className="booking-progress">
        {STEPS.map((label, i) => (
          <li key={label} className="min-w-0">
            <button
              type="button"
              disabled={i >= step || submitting}
              aria-current={i === step ? 'step' : undefined}
              aria-label={t('Шаг {n}. {label}', { n: i + 1, label: t(label) })}
              onClick={() => setStep(i)}
              className={cn('booking-progress-step', i < step && 'booking-progress-complete')}
            >
              <span aria-hidden="true" className="booking-progress-number">{i < step ? <Check className="size-3.5" strokeWidth={1.6} /> : i + 1}</span>
              <span className="hidden text-sm lg:inline">{t(label)}</span>
            </button>
          </li>
        ))}
      </ol>

      {restaurant && step > 0 && (
        <div className="booking-mobile-summary">
          <p className="font-serif text-[1.6rem] leading-none">{restaurant.name}</p>
          {selectedHall && <p className="text-sm text-brass">{selectedHall.name}</p>}
          {selectedDate && <p className="text-sm text-walnut">{selectedDate}{form.start_time && ` · ${form.start_time}`}</p>}
        </div>
      )}

      <div className="booking-layout">
        <form className="booking-panel" onSubmit={advance} noValidate>
          <div key={step} className="booking-step-content">
            {/* Step 1: restaurant */}
            {step === 0 && (
              <div>
                <StepHeading>{t('Выберите ресторан')}</StepHeading>
                <div className="booking-venues" role="group" aria-label="Ресторан">
                  {RESTAURANTS.map((r) => {
                    const active = form.restaurant_id === r.id
                    return (
                      <button
                        type="button"
                        key={r.id}
                        onClick={() => set(active
                          ? { help_choose: false }
                          : { restaurant_id: r.id, event_space_id: null, start_time: '', help_choose: false })}
                        aria-pressed={active}
                        className="booking-choice booking-venue group"
                      >
                        <div className="booking-venue-photo">
                          <ResponsiveImage
                            src={r.cover_image}
                            sizes="(min-width: 1024px) min(23vw, 360px), (min-width: 640px) 27vw, 84px"
                            widths={[160, 320, 640, 960]}
                            className="w-full object-cover transition-transform duration-450 group-hover:scale-[1.04]"
                          />
                          {active && (
                            <span className="absolute right-2 top-2 flex size-6 items-center justify-center bg-brass text-ivory">
                              <Check aria-hidden="true" className="size-4" />
                            </span>
                          )}
                        </div>
                        <div className="booking-venue-copy">
                          <p className="font-serif text-[1.65rem] leading-none">{r.name}</p>
                          <p className="mt-1 text-sm leading-tight text-walnut">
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
                <label className="booking-help">
                  <input
                    type="checkbox"
                    checked={form.help_choose}
                    onChange={(e) => set(e.target.checked
                      ? { help_choose: true, restaurant_id: null, event_space_id: null, start_time: '' }
                      : { help_choose: false })}
                    className="form-checkbox"
                  />
                  <span className="text-sm text-walnut">
                    {t('Помогите подобрать ресторан')}
                  </span>
                </label>
              </div>
            )}

            {step === 1 && (
              <div className="booking-date">
                <StepHeading>{t('Когда планируете событие?')}</StepHeading>
                <DateChoices today={minDate} value={form.date} locale={dateLocale}
                  onChange={chooseDate} />
                <LField label={t('Дата мероприятия')} icon={CalendarDays}
                  error={form.date && form.date < minDate ? t('Выберите сегодняшнюю дату или позже') : undefined} required>
                  <LInput type="date" min={minDate} value={form.date}
                    onChange={(event) => chooseDate(event.target.value)} />
                </LField>
              </div>
            )}

            {/* Step 3: time & hall */}
            {step === 2 && (
              <div>
                <StepHeading>{t('Время и зал')}</StepHeading>
                <div className="booking-form-grid">
                  <div>
                    <p className="form-label">{t('Длительность')}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {DURATIONS.map((d) => {
                        const active = form.duration === d
                        return (
                          <button
                            type="button"
                            key={d}
                            onClick={() => set({ duration: d, start_time: '' })}
                            aria-pressed={active}
                            className="booking-choice min-h-11 cursor-pointer border px-3 text-sm"
                          >
                            {durationLabel(d, t)}
                          </button>
                        )
                      })}
                    </div>

                    {spaces.length > 0 && (
                      <div className="mt-8">
                        <p className="form-label">{t('Зал')}</p>
                        <div className="mt-3 space-y-2">
                          <button
                            type="button"
                            onClick={() => set({ event_space_id: null })}
                            aria-pressed={!form.event_space_id}
                            className="booking-choice w-full cursor-pointer border px-3 py-3 text-left text-sm"
                          >
                            {t('Решу позже вместе с администратором')}
                          </button>
                          {spaces.map((s) => {
                            const active = form.event_space_id === s.id
                            const limits = spaceLimits(s)
                            return (
                              <button
                                type="button"
                                key={s.id}
                                disabled={!limits}
                                aria-pressed={active}
                                onClick={() => set({ event_space_id: s.id })}
                                className="booking-choice flex w-full flex-wrap items-baseline justify-between gap-x-2 gap-y-1 border px-3 py-3 text-left disabled:cursor-not-allowed disabled:opacity-45 enabled:cursor-pointer"
                              >
                                <span className="font-serif text-[16px]">{s.name}</span>
                                <span className="whitespace-nowrap text-xs text-walnut">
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
                    <p className="form-label">{t('Время начала')}</p>
                    <p className="form-hint">{t('По времени Астаны')}</p>
                    {!form.date ? (
                      <p className="mt-3 border border-brass/20 px-3 py-5 text-sm text-walnut">
                        {t('Сначала выберите дату')}
                      </p>
                    ) : slots.length === 0 ? (
                      <p className="mt-3 border border-brass/20 px-3 py-5 text-sm text-walnut">
                        {t('На сегодня время вышло — выберите другую дату')}
                      </p>
                    ) : (
                      <div className="mt-3 grid grid-cols-3 gap-2">
                        {slots.map((time) => {
                          const active = form.start_time === time
                          return (
                            <button
                              type="button"
                              key={time}
                              onClick={() => set({ start_time: time })}
                              aria-pressed={active}
                              className="booking-choice min-h-11 cursor-pointer border py-2 text-sm tabular-nums"
                            >
                              {time}
                            </button>
                          )
                        })}
                      </div>
                    )}
                    <p className="mt-3 text-sm leading-relaxed text-walnut">
                      {t('Администратор подтвердит, свободны ли зал и время, и перезвонит вам')}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div>
                <StepHeading>{t('Гости и формат')}</StepHeading>
                <div className="booking-form-grid">
                  <div>
                    <label htmlFor="booking-guests" className="form-label">{t('Количество гостей')}</label>
                    <div className="booking-quantity">
                      <button type="button"
                        onClick={() => set({ guests: Math.max(minGuests, (Number(form.guests) || minGuests) - 5) })}
                        aria-label={t('Убрать пять гостей')} className="booking-choice booking-quantity-button">
                        <Minus aria-hidden="true" className="size-4" />
                      </button>
                      <div className="booking-quantity-field">
                        <input id="booking-guests" type="number" inputMode="numeric" value={form.guests}
                          min={minGuests} max={spaceCapacity} aria-invalid={!guestCountValid}
                          aria-describedby="guest-capacity" className="form-control booking-quantity-input"
                          onChange={(event) => set({ guests: event.target.value === '' ? '' : Number(event.target.value) })} />
                        <span aria-hidden="true" className="booking-quantity-unit">{t('гостей')}</span>
                      </div>
                      <button type="button"
                        onClick={() => set({ guests: Math.min(spaceCapacity, (Number(form.guests) || 0) + 5) })}
                        aria-label={t('Добавить пять гостей')} className="booking-choice booking-quantity-button">
                        <Plus aria-hidden="true" className="size-4" />
                      </button>
                    </div>
                    <p id="guest-capacity" className={cn('form-hint', !guestCountValid && 'form-error')}>
                      {form.guests === ''
                        ? t('Введите количество гостей')
                        : selectedHall
                          ? selectedLimits
                            ? t('Вместимость зала для этого формата: {limit} гостей', { limit: selectedLimits.text })
                            : t('Выбранный зал не подходит для этого формата')
                          : restaurant
                            ? t('Вместимость ресторана — до {n} гостей', { n: spaceCapacity })
                            : t('Вместимость уточнит администратор')}
                    </p>
                  </div>
                  <fieldset className="min-w-0">
                    <legend className="form-label">{t('Тип мероприятия')}</legend>
                    <div className="mt-3 grid grid-cols-2 gap-2 xl:grid-cols-3">
                      {Object.entries(EVENT_TYPES).map(([key, label]) => (
                        <button key={key} type="button" aria-pressed={form.event_type === key}
                          className="booking-choice min-h-11 cursor-pointer px-2 py-2 text-sm leading-tight"
                          onClick={() => set({ event_type: key, event_space_id: keepsHall(key) ? form.event_space_id : null })}>
                          {t(label)}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                </div>
                <details className="booking-extras">
                  <summary>
                    <span>{t('Пожелания и дополнительные услуги')}{form.options.length > 0 && ` (${form.options.length})`}</span>
                    <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
                  </summary>
                  <div className="booking-extras-content">
                    <fieldset>
                      <legend className="form-label">{t('Дополнительные услуги')}</legend>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {Object.entries(BOOKING_OPTIONS).map(([key, label]) => (
                          <label key={key} className="booking-option">
                            <input type="checkbox" className="form-checkbox" checked={form.options.includes(key)}
                              onChange={(event) => set({
                                options: event.target.checked ? [...form.options, key] : form.options.filter((option) => option !== key),
                              })} />
                            {t(label)}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <LField label={t('Пожелания')} description={t('Например, рассадка, подача блюд или оформление зала.')}>
                      <LTextarea value={form.comment} onChange={(event) => set({ comment: event.target.value })} />
                    </LField>
                  </div>
                </details>
              </div>
            )}

            {/* Step 5: contacts */}
            {step === 4 && (
              <div className="max-w-2xl">
                <StepHeading>{t('Как с вами связаться?')}</StepHeading>
                <div className="mt-6 grid gap-5 sm:grid-cols-2">
                  <LField label={t('Ваше имя')} icon={UserRound} error={errors.name} required>
                    <LInput
                      value={form.name}
                      onChange={(e) => set({ name: e.target.value })}
                      onBlur={() => setTouched((s) => ({ ...s, name: true }))}
                      placeholder={t('Имя и фамилия')}
                      autoComplete="name"
                    />
                  </LField>
                  <LField label={t('Телефон')} icon={Phone} error={errors.phone} required>
                    <LInput
                      type="tel"
                      autoComplete="tel"
                      value={form.phone}
                      onChange={(e) => set({ phone: e.target.value })}
                      onBlur={() => setTouched((s) => ({ ...s, phone: true }))}
                      placeholder="+7 (___) ___-__-__"
                    />
                  </LField>
                  <LField label={t('Email')} icon={Mail} error={errors.email} required className="sm:col-span-2">
                    <LInput
                      type="email"
                      autoComplete="email"
                      value={form.email}
                      onChange={(e) => set({ email: e.target.value })}
                      onBlur={() => setTouched((s) => ({ ...s, email: true }))}
                      placeholder="you@example.com"
                    />
                  </LField>
                </div>
              </div>
            )}

            {step === reviewStep && (
              <div className="booking-review">
                <StepHeading>{t('Проверьте детали')}</StepHeading>
                <div className="booking-review-groups">
                  {[
                    [0, 'Ресторан', [[null, restaurant?.name || t('Подберёт администратор')]]],
                    [1, 'Дата', [[null, form.date && new Date(`${form.date}T00:00:00`).toLocaleDateString(dateLocale, {
                      day: 'numeric', month: 'long', year: 'numeric',
                    })]]],
                    [2, 'Время и зал', [
                      ['Начало', form.start_time],
                      ['Длительность', durationLabel(form.duration, t)],
                      ['Зал', selectedHall?.name || t('Определим с администратором')],
                    ]],
                    [3, 'Гости и формат', [
                      ['Гостей', form.guests],
                      ['Формат', EVENT_TYPES[form.event_type]],
                      ['Дополнительные услуги', form.options.map((option) => BOOKING_OPTIONS[option]).join(', ')],
                      ['Пожелания', form.comment.trim()],
                    ]],
                    [4, 'Контакты', [['Имя', form.name.trim()], ['Телефон', form.phone.trim()], ['Email', form.email.trim()]]],
                  ].map(([target, title, rows]) => (
                    <section key={target} className="booking-review-group" aria-labelledby={`review-section-${target}`}>
                      <div className="booking-review-heading">
                        <h3 id={`review-section-${target}`} className="font-serif">{t(title)}</h3>
                        <button type="button" className="booking-review-edit" onClick={() => editStep(target)} disabled={submitting}
                          aria-label={t('Изменить: {title}', { title: t(title) })}>
                          <Pencil aria-hidden="true" className="size-3.5" strokeWidth={1.5} />
                          <span>{t('Изменить')}</span>
                        </button>
                      </div>
                      {rows[0][0] === null ? (
                        <p className="booking-review-value">{rows[0][1]}</p>
                      ) : (
                        <dl className="booking-review-data">
                          {rows.filter(([, value]) => value).map(([label, value]) => (
                            <div key={label}>
                              <dt>{t(label)}</dt>
                              <dd>{value}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
                    </section>
                  ))}
                </div>
                <p className="mt-5 text-sm text-walnut">{t('Стоимость уточнит администратор.')}</p>
              </div>
            )}

          </div>

          {/* Navigation */}
          {submitError && (
            <p role="alert" className="mt-5 text-sm text-loss">
              {t('Не удалось сохранить заявку. Попробуйте ещё раз или свяжитесь с рестораном.')}{' '}
              {restaurant
                ? <a href={restaurant.phoneHref} className="underline">{restaurant.phone}</a>
                : <Link to="/#location" className="underline">Телефоны ресторанов</Link>}
            </p>
          )}
          <div className="booking-actions">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              disabled={step === 0 || submitting}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-sm text-walnut transition-colors hover:text-brass disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" /> {t('Назад')}
            </button>
            {step < reviewStep ? (
              <BookingButton disabled={!canNext}>
                {t(editing && nextIncomplete < 0 ? 'Вернуться к проверке' : 'Далее')} <ChevronRight className="h-4 w-4" />
              </BookingButton>
            ) : (
              <BookingButton loading={submitting}>
                {t(submitting ? 'Отправляем…' : 'Отправить заявку')}
              </BookingButton>
            )}
          </div>
        </form>

        <aside className="booking-rail" aria-label={t('Ваша заявка')}>
          <ResponsiveImage
            src={(step > 0 && restaurant?.cover_image) || bookingCover}
            sizes="min(27vw, 405px)"
            widths={[320, 480, 640, 960]}
            frameClassName="booking-rail-photo"
            className="w-full object-cover"
          />
          <div className="booking-rail-details">
            <p className="text-sm text-gold-light">{t('Ваша заявка')}</p>
            <p className="booking-rail-name font-serif">{restaurant?.name || 'Shine project'}</p>
            {restaurant ? (
              <p className="booking-rail-address"><MapPin aria-hidden="true" size={16} strokeWidth={1.5} />{restaurant.address}</p>
            ) : (
              <p className="mt-3 text-sm text-ivory/75">Банкетные залы в Астане</p>
            )}
            <dl className="booking-rail-summary">
              {[
                [t('Зал'), selectedHall?.name],
                [t('Дата'), selectedDate],
                [t('Время'), form.start_time && `${form.start_time} · ${durationLabel(form.duration, t)}`],
                [t('Гостей'), step >= 4 && form.guests],
                [t('Формат'), form.event_type && t(EVENT_TYPES[form.event_type])],
              ].filter(([, value]) => value).map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3 py-2 text-sm">
                  <dt className="text-ivory/70">{label}</dt>
                  <dd className="text-right text-ivory">{value}</dd>
                </div>
              ))}
              {!selectedHall && !selectedDate && !form.event_type && (
                <div className="flex justify-between gap-3 py-2 text-sm">
                  <dt className="text-ivory/70">{t('Стоимость')}</dt>
                  <dd className="text-right text-ivory">{t('По запросу')}</dd>
                </div>
              )}
            </dl>
          </div>
        </aside>
      </div>
    </div>
  )
}
