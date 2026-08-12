import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ChevronLeft, ChevronRight, List, CalendarDays, Users, Phone, Mail } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { Money } from '@/components/dashboard'
import {
  Card, Table, Th, Td, Button, Input, Select, Field, Dialog, Badge,
  Pagination, LoadingState, EmptyState, ErrorState, Textarea,
} from '@/components/ui'
import { formatDate, formatTime, money } from '@/lib/format'
import { cn, EVENT_TYPES, EVENT_STATUSES, BOOKING_OPTIONS } from '@/lib/utils'

export default function EventsCrm() {
  const { params } = useFilters()
  const [view, setView] = useState('list')
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [detailId, setDetailId] = useState(null)

  const listParams = {
    restaurant_id: params.restaurant_id,
    page,
    status: status || undefined,
    search: search || undefined,
  }

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['events', listParams],
    queryFn: () => api.get('/events', { params: listParams }).then((r) => r.data),
    enabled: view === 'list',
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[30px] font-medium text-espresso">Мероприятия</h1>
          <p className="mt-1 text-[13.5px] text-stone">Заявки с сайта и воронка мероприятий</p>
        </div>
        <div className="flex rounded-lg border border-espresso/12 bg-white p-0.5">
          {[
            ['list', 'Список', List],
            ['calendar', 'Календарь', CalendarDays],
          ].map(([value, label, Icon]) => (
            <button
              key={value}
              onClick={() => setView(value)}
              className={cn(
                'flex cursor-pointer items-center gap-1.5 rounded-md px-4 py-2 text-[13px] font-medium transition-colors',
                view === value ? 'bg-espresso text-ivory' : 'text-stone hover:text-espresso'
              )}
            >
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </div>
      </div>

      {view === 'list' ? (
        <Card>
          <div className="flex flex-wrap gap-3 px-6 pb-2 pt-5">
            <Input placeholder="Поиск по номеру, имени, телефону..." className="max-w-xs" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} />
            <Select className="max-w-[200px]" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
              <option value="">Все статусы</option>
              {Object.entries(EVENT_STATUSES).map(([v, m]) => <option key={v} value={v}>{m.label}</option>)}
            </Select>
          </div>

          {isLoading ? (
            <LoadingState rows={8} />
          ) : !data?.data?.length ? (
            <EmptyState title="Заявок нет" description="Новые заявки с лендинга появятся здесь автоматически." />
          ) : (
            <>
              <Table>
                <thead>
                  <tr>
                    <Th>Заявка</Th>
                    <Th>Клиент</Th>
                    <Th>Ресторан / зал</Th>
                    <Th>Дата и время</Th>
                    <Th className="text-right">Гостей</Th>
                    <Th>Тип</Th>
                    <Th className="text-right">Бюджет</Th>
                    <Th>Статус</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((ev) => {
                    const meta = EVENT_STATUSES[ev.status] || EVENT_STATUSES.NEW
                    return (
                      <tr key={ev.id} className="cursor-pointer hover:bg-cream/50" onClick={() => setDetailId(ev.id)}>
                        <Td className="font-medium">{ev.public_id}</Td>
                        <Td>
                          <p className="font-medium">{ev.customer?.name}</p>
                          <p className="whitespace-nowrap text-[12px] text-mist">{ev.customer?.phone}</p>
                        </Td>
                        <Td>
                          <p>{ev.restaurant?.name}</p>
                          <p className="text-[12px] text-mist">{ev.event_space?.name || 'Зал не выбран'}</p>
                        </Td>
                        <Td className="whitespace-nowrap">
                          {formatDate(ev.date)}
                          <span className="ml-1.5 text-stone">{formatTime(ev.start_time)}–{formatTime(ev.end_time)}</span>
                        </Td>
                        <Td className="tabular-nums text-right">{ev.guests}</Td>
                        <Td className="text-stone">{EVENT_TYPES[ev.event_type] || ev.event_type}</Td>
                        <Td className="text-right"><Money value={ev.estimated_budget} /></Td>
                        <Td><Badge tone={meta.tone}>{meta.label}</Badge></Td>
                      </tr>
                    )
                  })}
                </tbody>
              </Table>
              <Pagination meta={data} onPage={setPage} />
            </>
          )}
        </Card>
      ) : (
        <EventCalendar restaurantParams={params} onSelect={setDetailId} />
      )}

      {detailId && <EventDetail id={detailId} onClose={() => setDetailId(null)} />}
    </div>
  )
}

/* ------------------------------------------------------------- Calendar ---- */
function EventCalendar({ restaurantParams, onSelect }) {
  const [anchor, setAnchor] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const [mode, setMode] = useState('month') // month | week

  const range = useMemo(() => {
    if (mode === 'week') {
      const start = new Date(anchor)
      start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
      const end = new Date(start)
      end.setDate(end.getDate() + 6)
      return { from: start, to: end }
    }
    const from = new Date(anchor.getFullYear(), anchor.getMonth(), 1)
    const to = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)
    return { from, to }
  }, [anchor, mode])

  const iso = (d) => d.toISOString().slice(0, 10)

  const { data, isLoading } = useQuery({
    queryKey: ['events-calendar', restaurantParams.restaurant_id, iso(range.from), iso(range.to)],
    queryFn: () =>
      api.get('/events/calendar', {
        params: { restaurant_id: restaurantParams.restaurant_id, from: iso(range.from), to: iso(range.to) },
      }).then((r) => r.data.data),
  })

  const byDay = useMemo(() => {
    const map = {}
    for (const ev of data || []) {
      const key = String(ev.date).slice(0, 10)
      ;(map[key] ||= []).push(ev)
    }
    return map
  }, [data])

  const days = useMemo(() => {
    const list = []
    const start = new Date(range.from)
    if (mode === 'month') start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
    const end = new Date(range.to)
    if (mode === 'month') end.setDate(end.getDate() + (6 - ((end.getDay() + 6) % 7)))
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      list.push(new Date(d))
    }
    return list
  }, [range, mode])

  const shift = (dir) => {
    const next = new Date(anchor)
    if (mode === 'week') next.setDate(next.getDate() + dir * 7)
    else next.setMonth(next.getMonth() + dir)
    setAnchor(next)
  }

  const today = iso(new Date())
  const title = anchor.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => shift(-1)}><ChevronLeft className="h-4 w-4" /></Button>
          <p className="min-w-40 text-center font-sans text-[15px] font-semibold capitalize text-espresso">{title}</p>
          <Button variant="outline" size="icon" onClick={() => shift(1)}><ChevronRight className="h-4 w-4" /></Button>
        </div>
        <div className="flex rounded-lg border border-espresso/12 p-0.5">
          {[['month', 'Месяц'], ['week', 'Неделя']].map(([v, l]) => (
            <button
              key={v}
              onClick={() => setMode(v)}
              className={cn(
                'cursor-pointer rounded-md px-3.5 py-1.5 text-[12.5px] font-medium',
                mode === v ? 'bg-espresso text-ivory' : 'text-stone hover:text-espresso'
              )}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl bg-espresso/10 text-center">
        {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d) => (
          <div key={d} className="bg-cream py-2 text-[11.5px] font-semibold uppercase tracking-wider text-stone">{d}</div>
        ))}
        {days.map((day) => {
          const key = iso(day)
          const events = byDay[key] || []
          const outside = mode === 'month' && day.getMonth() !== anchor.getMonth()
          return (
            <div key={key} className={cn('min-h-[104px] bg-white p-1.5 text-left', outside && 'opacity-40')}>
              <p className={cn(
                'mb-1 inline-flex h-6 w-6 items-center justify-center rounded-full text-[12px]',
                key === today ? 'bg-gold font-bold text-white' : 'text-stone'
              )}>
                {day.getDate()}
              </p>
              <div className="space-y-1">
                {events.slice(0, 3).map((ev) => {
                  const meta = EVENT_STATUSES[ev.status] || EVENT_STATUSES.NEW
                  return (
                    <button
                      key={ev.id}
                      onClick={() => onSelect(ev.id)}
                      className={cn(
                        'block w-full cursor-pointer truncate rounded-md px-1.5 py-1 text-left text-[11px] font-medium transition-opacity hover:opacity-80',
                        meta.tone === 'green' && 'bg-profit-soft text-profit',
                        meta.tone === 'gold' && 'bg-warn-soft text-gold-dark',
                        meta.tone === 'blue' && 'bg-[#e8eef7] text-[#3a5f9f]',
                        meta.tone === 'red' && 'bg-loss-soft text-loss',
                        meta.tone === 'neutral' && 'bg-cream text-stone'
                      )}
                    >
                      {formatTime(ev.start_time)} {ev.restaurant?.name} · {ev.guests} г.
                    </button>
                  )
                })}
                {events.length > 3 && <p className="px-1.5 text-[10.5px] text-mist">еще {events.length - 3}</p>}
              </div>
            </div>
          )
        })}
      </div>
      {isLoading && <p className="mt-3 text-center text-[12.5px] text-mist">Загрузка событий…</p>}
    </Card>
  )
}

/* --------------------------------------------------------------- Detail ---- */
function EventDetail({ id, onClose }) {
  const qc = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['event', id],
    queryFn: () => api.get(`/events/${id}`).then((r) => r.data.data),
  })

  const [form, setForm] = useState(null)

  const update = useMutation({
    mutationFn: (payload) => api.put(`/events/${id}`, payload),
    onSuccess: () => {
      toast.success('Заявка обновлена')
      qc.invalidateQueries({ queryKey: ['events'] })
      qc.invalidateQueries({ queryKey: ['events-calendar'] })
      qc.invalidateQueries({ queryKey: ['event', id] })
    },
    onError: (e) => {
      const err = apiError(e)
      toast.error(err.errors.status?.[0] || err.message)
    },
  })

  const ev = data
  const f = form || {
    status: ev?.status || 'NEW',
    estimated_budget: ev?.estimated_budget || '',
    agreed_amount: ev?.agreed_amount || '',
    final_amount: ev?.final_amount || '',
    comment: ev?.comment || '',
  }

  return (
    <Dialog open onOpenChange={onClose} title={ev ? `Заявка ${ev.public_id}` : 'Загрузка...'} wide>
      {isLoading || !ev ? (
        <LoadingState rows={5} />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 rounded-xl bg-cream p-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['Ресторан', ev.restaurant?.name],
              ['Зал', ev.event_space?.name || 'Не выбран'],
              ['Дата', formatDate(ev.date)],
              ['Время', `${formatTime(ev.start_time)}–${formatTime(ev.end_time)} (${ev.duration_hours} ч)`],
              ['Тип', EVENT_TYPES[ev.event_type] || ev.event_type],
              ['Гостей', ev.guests],
              ['Менеджер', ev.manager?.name || 'Не назначен'],
              ['Создана', formatDate(ev.created_at)],
            ].map(([label, value]) => (
              <div key={label}>
                <p className="text-[11.5px] uppercase tracking-wider text-stone">{label}</p>
                <p className="mt-1 text-[13.5px] font-medium text-espresso">{value}</p>
              </div>
            ))}
          </div>

          {/* Customer */}
          <div className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-xl border border-espresso/10 px-5 py-4">
            <p className="flex items-center gap-2 text-[14px] font-semibold text-espresso">
              <Users className="h-4 w-4 text-gold" /> {ev.customer?.name}
            </p>
            <a href={`tel:${ev.customer?.phone}`} className="flex items-center gap-2 text-[13.5px] text-walnut hover:text-gold-dark">
              <Phone className="h-4 w-4 text-gold" /> {ev.customer?.phone}
            </a>
            <a href={`mailto:${ev.customer?.email}`} className="flex items-center gap-2 text-[13.5px] text-walnut hover:text-gold-dark">
              <Mail className="h-4 w-4 text-gold" /> {ev.customer?.email}
            </a>
          </div>

          {ev.options?.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {ev.options.map((o) => (
                <span key={o} className="rounded-full bg-cream px-3 py-1.5 text-[12.5px] text-walnut">
                  {BOOKING_OPTIONS[o] || o}
                </span>
              ))}
            </div>
          )}

          {/* Manage */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Статус">
              <Select value={f.status} onChange={(e) => setForm({ ...f, status: e.target.value })}>
                {Object.entries(EVENT_STATUSES).map(([v, m]) => <option key={v} value={v}>{m.label}</option>)}
              </Select>
            </Field>
            <Field label="Оценка бюджета, ₸">
              <Input type="number" min="0" value={f.estimated_budget} onChange={(e) => setForm({ ...f, estimated_budget: e.target.value })} />
            </Field>
            <Field label="Согласованная сумма, ₸">
              <Input type="number" min="0" value={f.agreed_amount} onChange={(e) => setForm({ ...f, agreed_amount: e.target.value })} />
            </Field>
            <Field label="Итоговая сумма, ₸">
              <Input type="number" min="0" value={f.final_amount} onChange={(e) => setForm({ ...f, final_amount: e.target.value })} />
            </Field>
          </div>
          <Field label="Комментарий">
            <Textarea rows={3} value={f.comment || ''} onChange={(e) => setForm({ ...f, comment: e.target.value })} />
          </Field>

          {f.status === 'CONFIRMED' && ev.status !== 'CONFIRMED' && (
            <p className="rounded-xl bg-warn-soft px-4 py-3 text-[13px] text-gold-dark">
              При подтверждении система проверит, что зал свободен в это время.
            </p>
          )}

          <EventFinance event={ev} />

          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={onClose}>Закрыть</Button>
            <Button
              variant="gold"
              loading={update.isPending}
              onClick={() =>
                update.mutate({
                  status: f.status,
                  estimated_budget: f.estimated_budget || null,
                  agreed_amount: f.agreed_amount || null,
                  final_amount: f.final_amount || null,
                  comment: f.comment || null,
                })
              }
            >
              Сохранить изменения
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  )
}

/* ------------------------------------------------------- Event financials --- */
function EventFinance({ event }) {
  const qc = useQueryClient()
  const [payForm, setPayForm] = useState(null)

  const { data: fin } = useQuery({
    queryKey: ['event-finance', event.id],
    queryFn: () => api.get(`/events/${event.id}/profitability`).then((r) => r.data.data),
  })

  const { data: accounts } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => api.get('/accounts').then((r) => r.data.data),
    staleTime: 300000,
  })

  const addPayment = useMutation({
    mutationFn: () => api.post(`/events/${event.id}/payments`, payForm),
    onSuccess: () => {
      toast.success('Платеж проведен: деньги на счете, cash flow обновлен')
      setPayForm(null)
      qc.invalidateQueries({ queryKey: ['event-finance', event.id] })
      qc.invalidateQueries({ queryKey: ['event', event.id] })
      qc.invalidateQueries({ queryKey: ['events'] })
      qc.invalidateQueries({ queryKey: ['accounts'] })
    },
    onError: (e) => toast.error(apiError(e).errors?.amount?.[0] || apiError(e).message),
  })

  if (!fin) return null

  const PAY_STATUS = {
    UNPAID: { label: 'Не оплачено', tone: 'red' },
    PARTIALLY_PAID: { label: 'Частичная оплата', tone: 'gold' },
    PAID: { label: 'Оплачено', tone: 'green' },
  }
  const ps = PAY_STATUS[fin.payment_status] || PAY_STATUS.UNPAID

  return (
    <div className="space-y-4 rounded-xl border border-espresso/10 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-walnut">Финансы мероприятия</p>
        <div className="flex items-center gap-2">
          <Badge tone={ps.tone}>{ps.label}</Badge>
          <Button size="sm" variant="gold" onClick={() => setPayForm({ type: 'deposit', amount: fin.remaining || '', account_id: '', date: new Date().toISOString().slice(0, 10) })}>
            Провести платеж
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ['Получено', fin.received, 'text-profit'],
          ['Возвращено', fin.refunded, 'text-loss'],
          ['Остаток к оплате', fin.remaining, 'text-gold-dark'],
          ['Прямые расходы', fin.direct_costs, 'text-loss'],
          ['Прибыль события', fin.gross_profit, fin.gross_profit >= 0 ? 'text-profit' : 'text-loss'],
        ].map(([label, value, cls]) => (
          <div key={label} className="rounded-xl bg-cream px-3 py-2.5">
            <p className="text-[11px] uppercase tracking-wider text-stone">{label}</p>
            <p className={`tabular-nums mt-0.5 text-[15px] font-bold ${cls}`}><Money value={value} compact={false} /></p>
          </div>
        ))}
      </div>

      {fin.payments?.length > 0 && (
        <div className="space-y-1">
          {fin.payments.map((p) => (
            <div key={p.id} className="flex justify-between text-[13px]">
              <span className="text-walnut">
                {p.type === 'deposit' ? 'Депозит' : p.type === 'final' ? 'Финальная оплата' : 'Возврат'} · {formatDate(p.date)} · {p.account?.name}
              </span>
              <Money value={p.type === 'refund' ? -p.amount : p.amount} compact={false} signed className="font-medium" />
            </div>
          ))}
        </div>
      )}

      {payForm && (
        <div className="space-y-3 rounded-xl bg-cream p-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Тип">
              <Select value={payForm.type} onChange={(e) => setPayForm((v) => ({ ...v, type: e.target.value }))}>
                <option value="deposit">Депозит</option>
                <option value="final">Финальная оплата</option>
                <option value="refund">Возврат</option>
              </Select>
            </Field>
            <Field label="Сумма, ₸">
              <Input type="number" min="0" value={payForm.amount} onChange={(e) => setPayForm((v) => ({ ...v, amount: e.target.value }))} />
            </Field>
            <Field label="Счет">
              <Select value={payForm.account_id} onChange={(e) => setPayForm((v) => ({ ...v, account_id: e.target.value }))}>
                <option value="">Выберите счет</option>
                {(accounts || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </Select>
            </Field>
            <Field label="Дата">
              <Input type="date" value={payForm.date} onChange={(e) => setPayForm((v) => ({ ...v, date: e.target.value }))} />
            </Field>
          </div>
          <div className="flex justify-end gap-3">
            <Button size="sm" variant="outline" onClick={() => setPayForm(null)}>Отмена</Button>
            <Button size="sm" variant="gold" loading={addPayment.isPending} onClick={() => addPayment.mutate()}>Провести</Button>
          </div>
        </div>
      )}
    </div>
  )
}
