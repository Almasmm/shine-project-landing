import { useEffect, useMemo, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { RESTAURANTS } from '@/data/restaurants'
import { submitSubmission } from '@/lib/submissions'
import { cn, EVENT_TYPES } from '@/lib/utils'
import { useI18n } from '@/lib/i18n'

const GOLD = '#C9A84C'
const GOLD_DIM = '#C9A84C66'

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#1a1917]/60">{label}</span>
      <span className="mt-2 block">{children}</span>
    </label>
  )
}

const fieldClass = 'w-full border bg-white px-3.5 py-3 text-[14px] text-[#1a1917] outline-none transition-colors focus:border-[#C9A84C]'
const fieldStyle = { borderColor: GOLD_DIM }

export default function EventBooking({ embedded = false }) {
  const { t } = useI18n()
  const [params] = useSearchParams()
  const initialRestaurant = Number(params.get('restaurant')) || RESTAURANTS[0].id
  const [form, setForm] = useState({
    restaurant_id: initialRestaurant,
    event_space_id: Number(params.get('space')) || '',
    date: '',
    start_time: '',
    event_type: EVENT_TYPES[params.get('type')] ? params.get('type') : '',
    guests: Number(params.get('guests')) || 20,
    name: '',
    phone: '',
    email: '',
    comment: '',
  })
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(null)

  useEffect(() => {
    if (!embedded) document.title = t('Организовать мероприятие — Shine project')
  }, [embedded, t])

  const restaurant = useMemo(
    () => RESTAURANTS.find((item) => item.id === Number(form.restaurant_id)),
    [form.restaurant_id]
  )
  const halls = restaurant?.event_spaces || []
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }))

  const submit = async (event) => {
    event.preventDefault()
    setSubmitting(true)
    const hall = halls.find((item) => item.id === Number(form.event_space_id))
    const result = await submitSubmission('booking', {
      ...form,
      restaurant: restaurant?.name || '',
      hall: hall?.name || '',
      event_type_label: EVENT_TYPES[form.event_type] || form.event_type,
    })
    setSubmitting(false)
    setDone(result.data?.public_id || result.data?.data?.public_id || 'LOCAL')
  }

  if (done) {
    return (
      <div className={cn('mx-auto flex max-w-2xl flex-col items-center px-5 text-center', embedded ? 'py-16' : 'min-h-[80vh] justify-center pt-24')}>
        <div className="flex h-16 w-16 items-center justify-center border" style={{ borderColor: GOLD }}>
          <Check className="h-7 w-7" style={{ color: GOLD }} />
        </div>
        <h2 className="mt-8 font-serif text-4xl font-medium">{t('Заявка отправлена')}</h2>
        <p className="mt-5 max-w-md text-[15px] font-light leading-[1.85] text-[#1a1917]/70">
          {t('Мы получили вашу заявку — администратор свяжется с вами для подтверждения деталей.')}
        </p>
        <p className="mt-2 text-[12px] text-[#1a1917]/50">{t('Номер вашей заявки —')} {done}</p>
      </div>
    )
  }

  return (
    <div className={cn('mx-auto max-w-5xl scroll-mt-24 px-5 lg:px-8', embedded ? 'pb-4 pt-10' : 'pb-24 pt-32')}>
      <div className="text-center">
        <p className="text-[11px] font-semibold uppercase tracking-[0.3em]" style={{ color: GOLD }}>{t('Организовать мероприятие')}</p>
        <h2 className="mt-4 font-serif text-4xl font-medium">{t('Оставьте заявку')}</h2>
        <p className="mx-auto mt-4 max-w-2xl text-[14px] font-light leading-relaxed text-[#1a1917]/60">
          {t('Выберите удобные дату и время. Администратор свяжется с вами и подтвердит детали.')}
        </p>
      </div>

      <form onSubmit={submit} className="mt-10 border bg-white/60 p-6 sm:p-10" style={{ borderColor: GOLD_DIM }} noValidate>
        <div className="grid gap-6 md:grid-cols-2">
          <Field label={t('Ресторан')}>
            <select
              value={form.restaurant_id}
              onChange={(event) => setForm((current) => ({ ...current, restaurant_id: Number(event.target.value), event_space_id: '' }))}
              className={fieldClass}
              style={fieldStyle}
            >
              {RESTAURANTS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </Field>

          <Field label={t('Зал')}>
            <select value={form.event_space_id} onChange={set('event_space_id')} className={fieldClass} style={fieldStyle}>
              <option value="">{t('Определим с администратором')}</option>
              {halls.map((hall) => (
                <option key={hall.id} value={hall.id}>
                  {hall.name} — {t('до {n} гостей', { n: hall.capacity })}
                </option>
              ))}
            </select>
          </Field>

          <Field label={t('Дата')}>
            <input type="date" value={form.date} onChange={set('date')} className={fieldClass} style={fieldStyle} />
          </Field>

          <Field label={t('Время')}>
            <input type="time" value={form.start_time} onChange={set('start_time')} className={fieldClass} style={fieldStyle} />
          </Field>

          <Field label={t('Тип мероприятия')}>
            <select value={form.event_type} onChange={set('event_type')} className={fieldClass} style={fieldStyle}>
              <option value="">{t('Выберите формат')}</option>
              {Object.entries(EVENT_TYPES).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
            </select>
          </Field>

          <Field label={t('Количество гостей')}>
            <input type="number" min="1" value={form.guests} onChange={set('guests')} className={fieldClass} style={fieldStyle} />
          </Field>

          <Field label={t('Ваше имя')}>
            <input value={form.name} onChange={set('name')} className={fieldClass} style={fieldStyle} placeholder={t('Имя и фамилия')} />
          </Field>

          <Field label={t('Телефон')}>
            <input value={form.phone} onChange={set('phone')} className={fieldClass} style={fieldStyle} placeholder="+7 (___) ___-__-__" />
          </Field>

          <Field label={t('Email')}>
            <input type="email" value={form.email} onChange={set('email')} className={fieldClass} style={fieldStyle} placeholder="you@example.com" />
          </Field>

          <Field label={t('Комментарий')}>
            <textarea rows="4" value={form.comment} onChange={set('comment')} className={fieldClass} style={fieldStyle} placeholder={t('Формат, атмосфера, особые пожелания...')} />
          </Field>
        </div>

        <div className="mt-8 flex justify-center">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex cursor-pointer items-center gap-2 px-8 py-4 text-[12px] font-semibold uppercase tracking-[0.16em] text-[#0F0F0F] disabled:opacity-50"
            style={{ background: GOLD }}
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {t('Отправить заявку')}
          </button>
        </div>
      </form>
    </div>
  )
}
