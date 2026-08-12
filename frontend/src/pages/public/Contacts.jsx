import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { MapPin, Phone, Mail, Check } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { Button, Input, Textarea, Field } from '@/components/ui'

export default function Contacts() {
  useEffect(() => {
    document.title = 'Контакты — Maison Group'
  }, [])

  const [form, setForm] = useState({ name: '', phone: '', email: '', message: '' })
  const [errors, setErrors] = useState({})
  const [sent, setSent] = useState(false)

  const submit = useMutation({
    mutationFn: () => api.post('/public/contact', form),
    onSuccess: () => setSent(true),
    onError: (e) => setErrors(apiError(e).errors),
  })

  return (
    <div className="mx-auto max-w-6xl px-5 pb-24 pt-32 lg:px-8">
      <p className="text-[12px] font-semibold uppercase tracking-[0.3em] text-gold-dark">Контакты</p>
      <h1 className="mt-3 font-serif text-4xl font-semibold text-espresso lg:text-5xl">Свяжитесь с нами</h1>

      <div className="mt-12 grid gap-12 lg:grid-cols-2">
        <div className="space-y-6">
          {[
            [MapPin, 'Головной офис', 'г. Алматы, пр. Аль-Фараби, 77/8 (демо-адрес)'],
            [Phone, 'Телефон', '+7 (727) 000-00-00'],
            [Mail, 'Email', 'hello@maison-group.example'],
          ].map(([Icon, label, value]) => (
            <div key={label} className="flex items-start gap-4 rounded-2xl bg-cream p-6">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gold/15">
                <Icon className="h-5 w-5 text-gold-dark" />
              </span>
              <div>
                <p className="text-[12px] uppercase tracking-wider text-stone">{label}</p>
                <p className="mt-1 text-[15px] font-medium text-espresso">{value}</p>
              </div>
            </div>
          ))}
          <p className="text-[13px] leading-relaxed text-mist">
            По вопросам мероприятий лучше оставить заявку на странице «Мероприятия» — так менеджер сразу увидит
            все детали. Для остального — форма справа.
          </p>
        </div>

        <div className="rounded-3xl border border-espresso/8 bg-white p-8 shadow-card">
          {sent ? (
            <div className="flex h-full flex-col items-center justify-center py-14 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-profit-soft">
                <Check className="h-7 w-7 text-profit" />
              </div>
              <h2 className="mt-6 font-serif text-2xl font-semibold text-espresso">Сообщение отправлено</h2>
              <p className="mt-2 max-w-sm text-[14px] text-walnut/75">
                Спасибо! Мы получили ваше сообщение и ответим в ближайшее время.
              </p>
            </div>
          ) : (
            <>
              <h2 className="font-serif text-2xl font-semibold text-espresso">Написать нам</h2>
              <div className="mt-6 space-y-5">
                <Field label="Имя" error={errors.name?.[0]} required>
                  <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} error={errors.name} />
                </Field>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label="Телефон" error={errors.phone?.[0]}>
                    <Input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} error={errors.phone} />
                  </Field>
                  <Field label="Email" error={errors.email?.[0]}>
                    <Input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} error={errors.email} />
                  </Field>
                </div>
                <Field label="Сообщение" error={errors.message?.[0]} required>
                  <Textarea rows={5} value={form.message} onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))} error={errors.message} />
                </Field>
                <Button variant="gold" size="lg" className="w-full" loading={submit.isPending} onClick={() => submit.mutate()}>
                  Отправить
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
