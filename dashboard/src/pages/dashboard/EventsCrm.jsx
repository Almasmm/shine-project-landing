import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  ChevronLeft, ChevronRight, List, CalendarDays, Users, Phone, Mail, Hourglass, Plus,
  ArrowLeft, SlidersHorizontal, ChevronDown,
} from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { useAuth } from '@/context/AuthContext'
import { Money } from '@/components/dashboard'
import { Card, Table, Th, Td, Button, Input, Select, Field, Dialog, Badge, Pagination, LoadingState, EmptyState, ErrorState, Textarea, Segmented } from '@/components/ui'
import ExportButton from '@/components/ExportButton'
import ReportBasis from '@/components/ReportBasis'
import { formatDate, formatTime, money } from '@/lib/format'
import { useI18n, tr } from '@/lib/i18n'
import { cn, EVENT_TYPES, EVENT_STATUSES, EVENT_SOURCES, PAYMENT_PHASES, PAYMENT_METHODS, BOOKING_OPTIONS } from '@/lib/utils'

/* Три состояния, которыми оперирует администратор, плюс «все». */
const SCOPES = [
  ['', 'Все'],
  ['upcoming', 'Будущие'],
  ['completed', 'Проведено'],
  ['cancelled', 'Отменено'],
]

const EMPTY_FILTERS = {
  status: '',
  event_space_id: '',
  event_type: '',
  banquet_menu_id: '',
  manager_id: '',
  date_from: '',
  date_to: '',
  has_debt: false,
}

export default function EventsCrm() {
  const { t } = useI18n()
  const { params } = useFilters()
  const navigate = useNavigate()
  const [view, setView] = useState('list')
  const [page, setPage] = useState(1)
  const [scope, setScope] = useState('')
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [filtersOpen, setFiltersOpen] = useState(false)

  // Карточка мероприятия — отдельная страница, а не модалка: в модалку
  // полный отчет банкета не помещался.
  const openEvent = (id) => navigate(`/dashboard/events/${id}`)

  // Переход между связанными бронями (§5.1): открытая карточка просит
  // открыть соседнюю по группе.
  useEffect(() => {
    const handler = (e) => navigate(`/dashboard/events/${e.detail}`)
    window.addEventListener('open-booking', handler)
    return () => window.removeEventListener('open-booking', handler)
  }, [navigate])

  const activeFilters = Object.entries(filters).filter(([, v]) => v !== '' && v !== false).length

  const listParams = {
    restaurant_id: params.restaurant_id,
    page,
    scope: scope || undefined,
    search: search || undefined,
    ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== '' && v !== false)),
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
          <h1 className="font-serif text-[30px] font-medium text-espresso">{t('Мероприятия')}</h1>
          <p className="mt-1 text-[13.5px] text-stone">{t('Заявки с сайта и воронка мероприятий')}</p>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2.5">
          <ExportButton dataset="events" params={{ scope: scope || undefined }} />
          <div className="flex max-w-full overflow-x-auto border border-gold/30 bg-white">
          {[
            ['list', 'Список', List],
            ['calendar', 'Календарь', CalendarDays],
            ['waitlist', 'Лист ожидания', Hourglass],
          ].map(([value, label, Icon]) => (
            <button
              key={value}
              onClick={() => setView(value)}
              className={cn(
                'flex cursor-pointer items-center gap-1.5 whitespace-nowrap border-r border-gold/20 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.1em] transition-colors last:border-r-0 sm:px-4',
                view === value ? 'bg-gold text-[#0F0F0F]' : 'text-stone hover:bg-cream hover:text-espresso'
              )}
            >
              <Icon className="h-4 w-4" /> {t(label)}
            </button>
          ))}
          </div>
        </div>
      </div>

      {view === 'list' ? (
        <Card>
          {/* Три состояния наверх кнопками, остальное — в выпадающий блок:
              администратор 90% времени работает именно этими тремя. */}
          <div className="flex flex-wrap items-center gap-3 px-6 pb-3 pt-5">
            <Segmented
              value={scope}
              onChange={(v) => { setScope(v); setPage(1) }}
              options={SCOPES.map(([v, l]) => [v, tr(l)])}
            />
            <Input
              placeholder="Поиск по номеру, имени, телефону..."
              className="max-w-xs"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1) }}
            />
            <Button
              variant={activeFilters ? 'gold' : 'outline'}
              className="ml-auto"
              onClick={() => setFiltersOpen((v) => !v)}
            >
              <SlidersHorizontal className="h-4 w-4" />
              {tr('Фильтры')}
              {activeFilters > 0 && ` (${activeFilters})`}
              <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', filtersOpen && 'rotate-180')} />
            </Button>
          </div>

          {filtersOpen && (
            <ListFilters
              value={filters}
              restaurantId={params.restaurant_id}
              onChange={(next) => { setFilters(next); setPage(1) }}
              onReset={() => { setFilters(EMPTY_FILTERS); setPage(1) }}
            />
          )}

          {isLoading ? (
            <LoadingState rows={8} />
          ) : !data?.data?.length ? (
            <EmptyState title={tr('Заявок нет')} description="Новые заявки с лендинга появятся здесь автоматически." />
          ) : (
            <>
              <Table>
                <thead>
                  <tr>
                    <Th>{tr('Заявка')}</Th>
                    <Th>{tr('Клиент')}</Th>
                    <Th>{tr('Ресторан / зал')}</Th>
                    <Th>{tr('Дата и время')}</Th>
                    <Th className="text-right">{tr('Гостей')}</Th>
                    <Th>{tr('Тип')}</Th>
                    <Th className="text-right">{tr('Бюджет')}</Th>
                    <Th>{tr('Статус')}</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((ev) => {
                    const meta = EVENT_STATUSES[ev.status] || EVENT_STATUSES.NEW
                    return (
                      <tr key={ev.id} className="cursor-pointer hover:bg-cream/50" onClick={() => openEvent(ev.id)}>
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
                        <Td className="text-stone">{tr(EVENT_TYPES[ev.event_type] || ev.event_type)}</Td>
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
      ) : view === 'calendar' ? (
        <EventCalendar restaurantParams={params} onSelect={openEvent} />
      ) : (
        <WaitlistView restaurantParams={params} />
      )}

    </div>
  )
}

/* --------------------------------------------------------- List filters ---- */

/*
 * Редкие фильтры живут в выпадающем блоке: над списком остаются только
 * три состояния, которыми администратор пользуется постоянно.
 */
function ListFilters({ value, restaurantId, onChange, onReset }) {
  const set = (key) => (e) =>
    onChange({ ...value, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  const { data: spaces } = useQuery({
    queryKey: ['filter-spaces', restaurantId],
    queryFn: () => api.get('/restaurants', { params: { with_spaces: 1 } }).then((r) => r.data.data),
    staleTime: 300000,
  })

  const { data: menus } = useQuery({
    queryKey: ['filter-menus', restaurantId],
    queryFn: () => api.get('/banquet-menus', { params: { restaurant_id: restaurantId } }).then((r) => r.data.data),
    staleTime: 300000,
  })

  const { data: managers } = useQuery({
    queryKey: ['filter-managers'],
    queryFn: () => api.get('/admin-tasks/assignees').then((r) => r.data.data),
    staleTime: 300000,
  })

  const hallOptions = (spaces || [])
    .flatMap((r) => (r.event_spaces || []).map((sp) => ({ ...sp, restaurant: r.name })))

  return (
    <div className="border-t border-espresso/8 bg-cream/40 px-6 py-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Статус">
          <Select value={value.status} onChange={set('status')}>
            <option value="">{tr('Любой')}</option>
            {Object.entries(EVENT_STATUSES).map(([v, m]) => <option key={v} value={v}>{tr(m.label)}</option>)}
          </Select>
        </Field>
        <Field label="Зал">
          <Select value={value.event_space_id} onChange={set('event_space_id')}>
            <option value="">{tr('Любой')}</option>
            {hallOptions.map((sp) => (
              <option key={sp.id} value={sp.id}>{sp.restaurant} — {sp.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Тип мероприятия">
          <Select value={value.event_type} onChange={set('event_type')}>
            <option value="">{tr('Любой')}</option>
            {Object.entries(EVENT_TYPES).map(([v, l]) => <option key={v} value={v}>{tr(l)}</option>)}
          </Select>
        </Field>
        <Field label="Меню">
          <Select value={value.banquet_menu_id} onChange={set('banquet_menu_id')}>
            <option value="">{tr('Любое')}</option>
            {(menus || []).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
        </Field>
        <Field label="Менеджер">
          <Select value={value.manager_id} onChange={set('manager_id')}>
            <option value="">{tr('Любой')}</option>
            {(managers || []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </Select>
        </Field>
        <Field label="Дата с">
          <Input type="date" value={value.date_from} onChange={set('date_from')} />
        </Field>
        <Field label="Дата по">
          <Input type="date" value={value.date_to} onChange={set('date_to')} />
        </Field>
        <div className="flex items-end justify-between gap-3">
          <label className="flex cursor-pointer items-center gap-2 pb-2 text-[13px] text-walnut">
            <input
              type="checkbox"
              className="h-4 w-4 cursor-pointer accent-[#C9A84C]"
              checked={value.has_debt}
              onChange={set('has_debt')}
            />
            {tr('Только с долгом')}
          </label>
          <Button variant="ghost" size="sm" onClick={onReset}>{tr('Сбросить')}</Button>
        </div>
      </div>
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
    if (mode === 'day') {
      return { from: new Date(anchor), to: new Date(anchor) }
    }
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

  // Локальная дата, не UTC: toISOString() сдвигал день назад для UTC+
  // (Астана +5/+6) — месяц запрашивался как «31 июля — 30 августа».
  const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)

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
    if (mode === 'day') next.setDate(next.getDate() + dir)
    else if (mode === 'week') next.setDate(next.getDate() + dir * 7)
    else next.setMonth(next.getMonth() + dir)
    setAnchor(next)
  }

  const today = iso(new Date())
  const title = mode === 'day'
    ? anchor.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
    : anchor.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => shift(-1)}><ChevronLeft className="h-4 w-4" /></Button>
          <p className="min-w-40 text-center font-sans text-[15px] font-semibold capitalize text-espresso">{title}</p>
          <Button variant="outline" size="icon" onClick={() => shift(1)}><ChevronRight className="h-4 w-4" /></Button>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          {mode === 'day' && (
            <Button size="sm" variant="outline"
              onClick={async () => {
                try {
                  const res = await api.get('/events/day-sheet', {
                    params: { date: iso(anchor), restaurant_id: restaurantParams.restaurant_id === 'all' ? undefined : restaurantParams.restaurant_id },
                    responseType: 'blob',
                  })
                  const href = URL.createObjectURL(res.data)
                  const a = document.createElement('a')
                  a.href = href
                  a.download = `list-dnya-${iso(anchor)}.pdf`
                  a.click()
                  URL.revokeObjectURL(href)
                } catch {
                  toast.error('Не удалось сформировать лист дня')
                }
              }}>
              Лист дня (PDF)
            </Button>
          )}
          <Segmented
            size="sm"
            value={mode}
            onChange={setMode}
            options={[['month', 'Месяц'], ['week', 'Неделя'], ['day', 'День']]}
          />
        </div>
      </div>

      {mode === 'day' ? (
        <DayTimeline bookings={data || []} onSelect={onSelect} />
      ) : (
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
              <button
                onClick={() => { setAnchor(new Date(day)); setMode('day') }}
                title={tr('Открыть день')}
                className={cn(
                  'mb-1 inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[12px] transition-colors hover:bg-champagne',
                  key === today ? 'bg-gold font-bold text-[#0F0F0F]' : 'text-stone'
                )}
              >
                {day.getDate()}
              </button>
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
      )}
      {isLoading && <p className="mt-3 text-center text-[12.5px] text-mist">{tr('Загрузка событий…')}</p>}
    </Card>
  )
}

/* Дневной вид (§6.2): таймлайн залов 10:00–24:00, блоки событий и часовой
 * технический перерыв после каждого — видно, почему соседний слот занят. */
function DayTimeline({ bookings, onSelect }) {
  const OPEN = 10 * 60
  const CLOSE = 24 * 60
  const SPAN = CLOSE - OPEN
  const BUFFER = 60

  const toMin = (t) => {
    const [h, m] = String(t).split(':').map(Number)
    return h === 23 && m === 59 ? CLOSE : h * 60 + m
  }
  const pct = (min) => `${((min - OPEN) / SPAN) * 100}%`

  const rows = useMemo(() => {
    const map = {}
    for (const ev of bookings) {
      const key = `${ev.restaurant?.name || ''} · ${ev.event_space?.name || 'Без зала'}`
      ;(map[key] ||= []).push(ev)
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b))
  }, [bookings])

  const hours = []
  for (let h = 10; h <= 24; h += 2) hours.push(h)

  if (!rows.length) {
    return <EmptyState title={tr('На этот день событий нет')} description="Все залы свободны — хорошее время предложить дату из листа ожидания." />
  }

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[720px]">
        {/* Шкала часов */}
        <div className="relative ml-44 h-6">
          {hours.map((h) => (
            <span key={h} className="absolute -translate-x-1/2 text-[10.5px] tabular-nums text-mist" style={{ left: pct(h * 60) }}>
              {h === 24 ? '24:00' : `${String(h).padStart(2, '0')}:00`}
            </span>
          ))}
        </div>

        <div className="space-y-2">
          {rows.map(([label, events]) => (
            <div key={label} className="flex items-center gap-3">
              <p className="w-40 shrink-0 truncate text-right text-[12px] font-medium text-walnut" title={label}>{label}</p>
              <div className="relative h-11 flex-1 overflow-hidden rounded-lg bg-cream">
                {hours.map((h) => (
                  <span key={h} className="absolute inset-y-0 w-px bg-espresso/8" style={{ left: pct(h * 60) }} />
                ))}
                {events.map((ev) => {
                  const start = toMin(ev.start_time)
                  const end = toMin(ev.end_time)
                  const meta = EVENT_STATUSES[ev.status] || EVENT_STATUSES.NEW
                  return (
                    <div key={ev.id}>
                      {/* Технический перерыв после события */}
                      {end < CLOSE && (
                        <div
                          className="absolute inset-y-1 rounded-r-md bg-gold/15"
                          style={{ left: pct(end), width: `${(Math.min(BUFFER, CLOSE - end) / SPAN) * 100}%` }}
                          title={tr('Технический перерыв 60 минут')}
                        />
                      )}
                      <button
                        onClick={() => onSelect(ev.id)}
                        title={`${ev.public_id} · ${ev.customer?.name || ''}`}
                        className={cn(
                          'absolute inset-y-1 cursor-pointer overflow-hidden rounded-md px-2 text-left transition-opacity hover:opacity-85',
                          meta.tone === 'green' && 'bg-profit text-white',
                          meta.tone === 'gold' && 'bg-gold text-[#0F0F0F]',
                          meta.tone === 'blue' && 'bg-[#3a6fbf] text-white',
                          meta.tone === 'red' && 'bg-loss text-white',
                          meta.tone === 'neutral' && 'bg-stone/70 text-white'
                        )}
                        style={{ left: pct(start), width: `${((end - start) / SPAN) * 100}%` }}
                      >
                        <span className="block truncate text-[11px] font-semibold leading-[38px]">
                          {formatTime(ev.start_time)} · {tr(EVENT_TYPES[ev.event_type] || ev.event_type)} · {(ev.seats ?? ev.guests)} {tr('мест')}
                        </span>
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>

        <p className="ml-44 mt-3 text-[11.5px] text-mist">
          Светло-золотая зона — технический перерыв 60 минут после события: новый банкет в ней начать нельзя.
        </p>
      </div>
    </div>
  )
}

/* --------------------------------------------- Лист ожидания (§5.2) -------- */
function WaitlistView({ restaurantParams }) {
  const qc = useQueryClient()
  const [addOpen, setAddOpen] = useState(false)
  const [status, setStatus] = useState('WAITING')

  const { data, isLoading } = useQuery({
    queryKey: ['waitlist', restaurantParams.restaurant_id, status],
    queryFn: () => api.get('/waitlist', { params: { restaurant_id: restaurantParams.restaurant_id, status } }).then((r) => r.data),
  })

  const WL_STATUS = {
    WAITING: ['Ожидает', 'gold'],
    NOTIFIED: ['Уведомлен', 'blue'],
    CONVERTED: ['Стал бронью', 'green'],
    CANCELLED: ['Снят', 'neutral'],
  }

  const patch = useMutation({
    mutationFn: ({ id, status }) => api.post(`/waitlist/${id}/status`, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['waitlist'] }),
    onError: (e) => toast.error(apiError(e).message),
  })

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 px-6 pb-2 pt-5">
        <Select className="max-w-[200px]" value={status} onChange={(e) => setStatus(e.target.value)}>
          {Object.entries(WL_STATUS).map(([v, [l]]) => <option key={v} value={v}>{tr(l)}</option>)}
        </Select>
        <p className="text-[12.5px] text-mist">{tr('Очередь на занятые даты: при отмене основной брони придет уведомление.')}</p>
        <Button variant="gold" className="ml-auto" onClick={() => setAddOpen(true)}>
          <Plus className="h-4 w-4" /> В очередь
        </Button>
      </div>

      {isLoading ? (
        <LoadingState rows={5} />
      ) : !data?.data?.length ? (
        <EmptyState title={tr('Очередь пуста')} description="Клиент хочет занятую дату? Поставьте его в лист ожидания." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{tr('Дата')}</Th>
              <Th>{tr('Ресторан / зал')}</Th>
              <Th>{tr('Клиент')}</Th>
              <Th className="text-right">{tr('Гостей')}</Th>
              <Th>{tr('Пожелание')}</Th>
              <Th>{tr('Статус')}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {data.data.map((w) => {
              const meta = WL_STATUS[w.status] || WL_STATUS.WAITING
              return (
                <tr key={w.id}>
                  <Td className="whitespace-nowrap font-medium">{formatDate(w.date)}</Td>
                  <Td>
                    <p>{w.restaurant?.name}</p>
                    <p className="text-[11.5px] text-mist">{w.event_space?.name || 'Любой зал'}</p>
                  </Td>
                  <Td>
                    <p className="font-medium">{w.customer?.name}</p>
                    <p className="text-[11.5px] text-mist">{w.customer?.phone}</p>
                  </Td>
                  <Td className="text-right tabular-nums">{w.guests}</Td>
                  <Td className="max-w-[220px] truncate text-stone">
                    {w.desired_start ? `${formatTime(w.desired_start)}–${formatTime(w.desired_end)}` : ''} {w.note || ''}
                  </Td>
                  <Td><Badge tone={meta[1]}>{meta[0]}</Badge></Td>
                  <Td className="text-right">
                    {['WAITING', 'NOTIFIED'].includes(w.status) && (
                      <div className="flex justify-end gap-1.5">
                        <Button size="sm" variant="outline" loading={patch.isPending}
                          onClick={() => patch.mutate({ id: w.id, status: 'CONVERTED' })}>
                          Стал бронью
                        </Button>
                        <Button size="sm" variant="outline" loading={patch.isPending}
                          onClick={() => patch.mutate({ id: w.id, status: 'CANCELLED' })}>
                          Снять
                        </Button>
                      </div>
                    )}
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      )}

      {addOpen && <WaitlistAddDialog onClose={() => setAddOpen(false)}
        onDone={() => { setAddOpen(false); qc.invalidateQueries({ queryKey: ['waitlist'] }) }} />}
    </Card>
  )
}

function WaitlistAddDialog({ onClose, onDone }) {
  const [form, setForm] = useState({
    restaurant_id: '', event_space_id: '', date: '', guests: 50, name: '', phone: '', note: '',
  })

  const { data: restaurants } = useQuery({
    queryKey: ['restaurants-list'],
    queryFn: () => api.get('/restaurants').then((r) => r.data.data),
    staleTime: 300000,
  })

  const spaces = (restaurants || []).find((r) => String(r.id) === String(form.restaurant_id))?.event_spaces || []

  const save = useMutation({
    mutationFn: () => api.post('/waitlist', {
      restaurant_id: Number(form.restaurant_id),
      event_space_id: form.event_space_id ? Number(form.event_space_id) : null,
      date: form.date,
      guests: Number(form.guests) || 1,
      name: form.name,
      phone: form.phone,
      note: form.note || null,
    }),
    onSuccess: () => { toast.success('Клиент в очереди — при отмене брони придет уведомление'); onDone() },
    onError: (e) => {
      const err = apiError(e)
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
  })

  return (
    <Dialog open onOpenChange={onClose} title={tr('В лист ожидания')}
      description="Дата занята, но клиент готов ждать. Если основная бронь отменится — администратор получит уведомление со списком ждущих.">
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Ресторан" required>
            <Select value={form.restaurant_id} onChange={(e) => setForm({ ...form, restaurant_id: e.target.value, event_space_id: '' })}>
              <option value="">{tr('Выберите')}</option>
              {(restaurants || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
          <Field label="Зал">
            <Select value={form.event_space_id} onChange={(e) => setForm({ ...form, event_space_id: e.target.value })}>
              <option value="">{tr('Любой зал')}</option>
              {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label="Желаемая дата" required>
            <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </Field>
          <Field label="Гостей">
            <Input type="number" min="1" value={form.guests} onChange={(e) => setForm({ ...form, guests: e.target.value })} />
          </Field>
          <Field label="Имя клиента" required>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Телефон" required>
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
        </div>
        <Field label="Заметка">
          <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Вечер, свадьба ~150 гостей" />
        </Field>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>{tr('Отмена')}</Button>
          <Button variant="gold" disabled={!form.restaurant_id || !form.date || !form.name || !form.phone}
            loading={save.isPending} onClick={() => save.mutate()}>
            Поставить в очередь
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

/* ------------------------------------------ Карточка клиента (§4 Client) ---- */
function CustomerCardDialog({ customerId, onClose }) {
  const { data, isLoading } = useQuery({
    queryKey: ['customer-card', customerId],
    queryFn: () => api.get(`/customers/${customerId}`).then((r) => r.data.data),
  })

  return (
    <Dialog open onOpenChange={onClose} wide title={data ? `Клиент: ${data.customer.name}` : 'Загрузка...'}>
      {isLoading || !data ? (
        <LoadingState rows={5} />
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-2 text-[13.5px] text-walnut">
            <span className="flex items-center gap-2"><Phone className="h-4 w-4 text-gold" />{data.customer.phone}</span>
            {data.customer.email && <span className="flex items-center gap-2"><Mail className="h-4 w-4 text-gold" />{data.customer.email}</span>}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              ['Событий всего', data.stats.total_bookings, ''],
              ['Проведено', data.stats.completed, 'text-profit'],
              ['Отменено', data.stats.cancelled, data.stats.cancelled > 0 ? 'text-loss' : ''],
              ['Оплачено за все время', money(data.stats.lifetime_value), 'text-profit'],
              ['Открытый долг', money(data.stats.outstanding_debt), data.stats.outstanding_debt > 0 ? 'text-loss' : 'text-profit'],
            ].map(([label, value, cls]) => (
              <div key={label} className="rounded-xl bg-cream px-3 py-2.5">
                <p className="text-[10.5px] uppercase tracking-wider text-stone">{label}</p>
                <p className={cn('mt-0.5 text-[15px] font-bold tabular-nums', cls)}>{value}</p>
              </div>
            ))}
          </div>

          {data.stats.outstanding_debt > 0 && (
            <div className="rounded-xl bg-loss-soft px-4 py-3 text-[13px] text-loss">
              Клиент не закрыл счет: {data.debts.map((d) => `${d.description} — ${money(d.outstanding)}`).join('; ')}.
              Долг виден владельцу в панели и в задолженностях.
            </div>
          )}

          <Table>
            <thead>
              <tr>
                <Th>{tr('Бронь')}</Th>
                <Th>{tr('Дата')}</Th>
                <Th>{tr('Ресторан / зал')}</Th>
                <Th className="text-right">{tr('Мест')}</Th>
                <Th className="text-right">{tr('Счет')}</Th>
                <Th className="text-right">{tr('Остаток')}</Th>
                <Th>{tr('Статус')}</Th>
              </tr>
            </thead>
            <tbody>
              {data.bookings.map((b) => {
                const meta = EVENT_STATUSES[b.status] || EVENT_STATUSES.NEW
                return (
                  <tr key={b.id}>
                    <Td className="font-medium">{b.public_id}</Td>
                    <Td className="whitespace-nowrap">{formatDate(b.date)}</Td>
                    <Td>{b.restaurant}{b.hall ? ` · ${b.hall}` : ''}</Td>
                    <Td className="text-right tabular-nums">{b.seats_total}</Td>
                    <Td className="text-right"><Money value={b.invoice_total} /></Td>
                    <Td className={cn('text-right font-medium', b.balance > 0 ? 'text-loss' : 'text-profit')}>
                      {b.balance > 0 ? <Money value={b.balance} /> : '—'}
                    </Td>
                    <Td><Badge tone={meta.tone}>{meta.label}</Badge></Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        </div>
      )}
    </Dialog>
  )
}

/* --------------------------------------------------------------- Detail ---- */

/*
 * Карточка мероприятия. Раньше жила только модальным окном, из-за чего
 * половина отчета в него не помещалась. Теперь по умолчанию это страница
 * /dashboard/events/:id, а модалка осталась для быстрого просмотра из
 * календаря.
 */
function DetailShell({ ev, onClose, standalone, children }) {
  if (!standalone) {
    return (
      <Dialog open onOpenChange={onClose} title={ev ? `Заявка ${ev.public_id}` : 'Загрузка...'} wide>
        {children}
      </Dialog>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <Link
          to="/dashboard/events"
          className="rounded-lg border border-espresso/15 bg-white p-2 text-stone transition-colors hover:text-espresso"
        >
          <ArrowLeft className="h-4.5 w-4.5" />
        </Link>
        <div>
          <p className="text-[12.5px] uppercase tracking-wider text-stone">
            {ev ? `${ev.restaurant?.name ?? ''}${ev.event_space?.name ? ' · '+ev.event_space.name : ''}` : ''}
          </p>
          <h1 className="font-serif text-[30px] font-medium text-espresso">
            {ev ? `Мероприятие ${ev.public_id}` : tr('Загрузка...')}
          </h1>
        </div>
      </div>
      {children}
    </div>
  )
}

export function EventDetail({ id, onClose, standalone = false }) {
  const qc = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['event', id],
    queryFn: () => api.get(`/events/${id}`).then((r) => r.data.data),
  })

  const [form, setForm] = useState(null)
  const [customerOpen, setCustomerOpen] = useState(false)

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
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
  })

  const { data: banquetMenus } = useQuery({
    queryKey: ['banquet-menus-for', data?.restaurant_id],
    queryFn: () => api.get('/banquet-menus', { params: { restaurant_id: data.restaurant_id, active: 1 } }).then((r) => r.data.data),
    enabled: Boolean(data?.restaurant_id),
    staleTime: 60000,
  })

  const ev = data
  const f = form || {
    status: ev?.status || 'NEW',
    source: ev?.source || 'website',
    banquet_menu_version_id: ev?.banquet_menu_version_id || '',
    seats: ev?.seats ?? ev?.guests ?? '',
    podium_seats: ev?.podium_seats ?? 0,
    price_per_seat: ev?.price_per_seat || '',
    discount_percent: ev?.discount_percent || '',
    discount_amount: ev?.discount_amount > 0 ? ev.discount_amount : '',
    discount_reason: ev?.discount_reason || '',
    cancelled_reason: ev?.cancelled_reason || '',
    estimated_budget: ev?.estimated_budget || '',
    agreed_amount: ev?.agreed_amount || '',
    comment: ev?.comment || '',
  }

  // Дату держит только депозит: CONFIRMED вручную выбрать нельзя.
  const statusOptions = Object.entries(EVENT_STATUSES)
    .filter(([v]) => v === ev?.status || v !== 'CONFIRMED')

  return (
    <DetailShell ev={ev} onClose={onClose} standalone={standalone}>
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
              ['Тип', tr(EVENT_TYPES[ev.event_type] || ev.event_type)],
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

          {/* Customer — имя открывает карточку с историей и долгом */}
          <div className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-xl border border-espresso/10 px-5 py-4">
            <button
              onClick={() => setCustomerOpen(true)}
              className="flex cursor-pointer items-center gap-2 text-[14px] font-semibold text-espresso hover:text-gold-dark"
              title={tr('Карточка клиента: история событий и долг')}
            >
              <Users className="h-4 w-4 text-gold" /> {ev.customer?.name}
            </button>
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
                {statusOptions.map(([v, m]) => <option key={v} value={v}>{tr(m.label)}</option>)}
              </Select>
            </Field>
            <Field label="Источник">
              <Select value={f.source} onChange={(e) => setForm({ ...f, source: e.target.value })}>
                {Object.entries(EVENT_SOURCES).map(([v, l]) => <option key={v} value={v}>{tr(l)}</option>)}
              </Select>
            </Field>
            <Field label="Оценка бюджета, ₸">
              <Input type="number" min="0" value={f.estimated_budget} onChange={(e) => setForm({ ...f, estimated_budget: e.target.value })} />
            </Field>
            <Field label="Согласованная сумма, ₸" hint="Если цена за место не задана">
              <Input type="number" min="0" value={f.agreed_amount} onChange={(e) => setForm({ ...f, agreed_amount: e.target.value })} />
            </Field>
          </div>

          {/* Банкетное меню: цена за место снапшотится из выбранной версии */}
          <Field label="Банкетное меню" hint="Привязка меню фиксирует цену за место. Позднейшие изменения цен меню эту бронь не тронут.">
            <Select
              value={f.banquet_menu_version_id}
              onChange={(e) => {
                const versionId = e.target.value
                const menu = (banquetMenus || []).find((m) => String(m.current_version?.id) === versionId)
                setForm({
                  ...f,
                  banquet_menu_version_id: versionId,
                  price_per_seat: menu ? menu.current_version.price_per_seat : f.price_per_seat,
                })
              }}
            >
              <option value="">{tr('Без меню (ручная цена)')}</option>
              {ev.menu_version && !(banquetMenus || []).some((m) => m.current_version?.id === ev.banquet_menu_version_id) && (
                <option value={ev.banquet_menu_version_id}>
                  {ev.menu_version.menu?.name} · v{ev.menu_version.version} (архивная) · {money(ev.menu_version.price_per_seat)}
                </option>
              )}
              {(banquetMenus || []).filter((m) => m.current_version).map((m) => (
                <option key={m.id} value={m.current_version.id}>
                  {m.name} · v{m.current_version.version} · {money(m.current_version.price_per_seat)}/место
                </option>
              ))}
            </Select>
          </Field>

          {/* Места и цена: клиент платит за заявленные места, не за явку */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Гостевые места">
              <Input type="number" min="1" value={f.seats} onChange={(e) => setForm({ ...f, seats: e.target.value })} />
            </Field>
            <Field label="Места подиума">
              <Input type="number" min="0" max="20" value={f.podium_seats} onChange={(e) => setForm({ ...f, podium_seats: e.target.value })} />
            </Field>
            <Field label="Цена за место, ₸">
              <Input type="number" min="0" value={f.price_per_seat} onChange={(e) => setForm({ ...f, price_per_seat: e.target.value })} />
            </Field>
            <Field label="Итог по местам">
              <div className="flex h-10 items-center rounded-lg bg-cream px-3 text-[14px] font-semibold tabular-nums text-espresso">
                {(Number(f.seats) || 0) + (Number(f.podium_seats) || 0)} {tr('мест')}
                {f.price_per_seat ? ` · ${money(((Number(f.seats) || 0) + (Number(f.podium_seats) || 0)) * Number(f.price_per_seat))}` : ''}
              </div>
            </Field>
          </div>

          {/* Скидка — отдельная строка с причиной; сверх порога — только владелец */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Скидка, %">
              <Input type="number" min="0" max="100" value={f.discount_percent} onChange={(e) => setForm({ ...f, discount_percent: e.target.value, discount_amount: '' })} />
            </Field>
            <Field label="или скидка суммой, ₸">
              <Input type="number" min="0" value={f.discount_amount} onChange={(e) => setForm({ ...f, discount_amount: e.target.value, discount_percent: '' })} />
            </Field>
            <Field label="Причина скидки" className="lg:col-span-2">
              <Input value={f.discount_reason} onChange={(e) => setForm({ ...f, discount_reason: e.target.value })} placeholder="Обязательна при скидке" />
            </Field>
          </div>

          {f.status === 'CANCELLED' && (
            <Field label="Причина отмены" hint="Депозит удерживается (ст. 338 ГК РК)">
              <Input value={f.cancelled_reason} onChange={(e) => setForm({ ...f, cancelled_reason: e.target.value })} />
            </Field>
          )}

          <Field label="Комментарий">
            <Textarea rows={3} value={f.comment || ''} onChange={(e) => setForm({ ...f, comment: e.target.value })} />
          </Field>

          {['NEW', 'CONTACTED', 'VISITED', 'AGREED'].includes(ev.status) && (
            <p className="rounded-xl bg-warn-soft px-4 py-3 text-[13px] text-gold-dark">
              Дата будет занята только после регистрации депозита — проведите платеж «Депозит» ниже,
              и бронь подтвердится автоматически с проверкой пересечений.
            </p>
          )}

          <RelatedBookings ev={ev} onOpen={(rid) => { onClose(); setTimeout(() => window.dispatchEvent(new CustomEvent('open-booking', { detail: rid })), 50) }} />
          <ServicesBlock ev={ev} />
          <InvoiceSummary ev={ev} />
          <RiskBlock ev={ev} />
          <PlanCost ev={ev} />
          <WaitersBlock ev={ev} />
          <ClientGoodsBlock ev={ev} />
          <BanquetStock ev={ev} />
          <ReportBlock ev={ev} />
          <EventFinance event={ev} />

          <div className="flex items-center justify-end gap-3">
            <ContractButton ev={ev} />
            <Button variant="outline" onClick={onClose}>{tr('Закрыть')}</Button>
            <Button
              variant="gold"
              loading={update.isPending}
              onClick={() =>
                update.mutate({
                  status: f.status,
                  source: f.source,
                  banquet_menu_version_id: f.banquet_menu_version_id ? Number(f.banquet_menu_version_id) : null,
                  seats: f.seats ? Number(f.seats) : undefined,
                  podium_seats: f.podium_seats !== '' ? Number(f.podium_seats) : undefined,
                  price_per_seat: f.price_per_seat === '' ? null : Number(f.price_per_seat),
                  discount_percent: f.discount_percent === '' ? null : Number(f.discount_percent),
                  discount_amount: f.discount_amount === '' ? null : Number(f.discount_amount),
                  discount_reason: f.discount_reason || null,
                  cancelled_reason: f.cancelled_reason || null,
                  estimated_budget: f.estimated_budget || null,
                  agreed_amount: f.agreed_amount || null,
                  comment: f.comment || null,
                })
              }
            >
              {tr('Сохранить изменения')}
            </Button>
          </div>

          {customerOpen && ev.customer_id && (
            <CustomerCardDialog customerId={ev.customer_id} onClose={() => setCustomerOpen(false)} />
          )}
        </div>
      )}
    </DetailShell>
  )
}

/* -------------------------------------------------------- Invoice summary --- */
function InvoiceSummary({ ev }) {
  if (!ev.price_per_seat && !ev.agreed_amount) return null

  return (
    <div className="rounded-xl border border-gold/25 bg-champagne/40 p-5">
      <p className="mb-3 text-[13px] font-semibold uppercase tracking-wider text-walnut">{tr('Счет мероприятия')}</p>
      <div className="space-y-1.5 text-[13.5px]">
        <div className="flex justify-between">
          <span className="text-walnut">
            {ev.price_per_seat
              ? `${ev.seats_total} ${tr('мест')} × ${money(ev.price_per_seat)}`
              : 'Согласованная сумма'}
          </span>
          <Money value={ev.base_amount} compact={false} className="font-medium" />
        </div>
        {ev.discount_value > 0 && (
          <div className="flex justify-between text-loss">
            <span>Скидка{ev.discount_reason ? ` — ${ev.discount_reason}` : ''}</span>
            <Money value={-ev.discount_value} compact={false} signed className="font-medium" />
          </div>
        )}
        {(ev.service_lines || []).map((s) => (
          <div key={s.id} className="flex justify-between text-walnut">
            <span>
              {s.name}
              {s.type === 'per_person' ? ` · ${money(s.price)} × ${ev.seats_total}` : s.type === 'percent' ? ` · ${Number(s.price)}% ${tr('от счета')}` : s.quantity > 1 ? ` × ${s.quantity}` : ''}
            </span>
            <Money value={s.total} compact={false} className="font-medium" />
          </div>
        ))}
        <div className="flex justify-between border-t border-gold/25 pt-1.5 text-[14.5px] font-bold text-espresso">
          <span>{tr('Итого')}</span>
          <Money value={ev.invoice_total} compact={false} />
        </div>
        <div className="flex justify-between text-profit">
          <span>{tr('Оплачено')}</span>
          <Money value={ev.paid_total} compact={false} className="font-medium" />
        </div>
        <div className={cn('flex justify-between font-semibold', ev.balance > 0 ? 'text-gold-dark' : 'text-profit')}>
          <span>{tr(ev.balance > 0 ? 'Остаток долга' : 'Закрыто полностью')}</span>
          {ev.balance > 0 && <Money value={ev.balance} compact={false} />}
        </div>
      </div>
    </div>
  )
}

/* --------------------------------------------- Плановая себестоимость (§5.5) */
function PlanCost({ ev }) {
  const [open, setOpen] = useState(false)
  const { data } = useQuery({
    queryKey: ['event-plan-cost', ev.id, ev.banquet_menu_version_id, ev.seats, ev.podium_seats],
    queryFn: () => api.get(`/events/${ev.id}/plan-cost`).then((r) => r.data.data),
    enabled: Boolean(ev.banquet_menu_version_id),
  })

  if (!ev.banquet_menu_version_id || !data) return null

  return (
    <div className="rounded-xl border border-espresso/10 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-walnut">
          Плановая себестоимость
          <span className="ml-2 font-normal normal-case text-mist">
            {data.tables} стол(а) × 2 тарелки{ev.podium_seats > 0 ? ' + подиум × 1' : ''}
          </span>
        </p>
        <div className="flex items-center gap-3">
          <p className="text-[15px] font-bold tabular-nums text-espresso">{money(data.total)}</p>
          <button className="cursor-pointer text-[12px] font-medium text-gold-dark hover:underline" onClick={() => setOpen(!open)}>
            {open ? 'Свернуть' : 'Детали'}
          </button>
        </div>
      </div>
      {open && (
        <div className="mt-3 space-y-1">
          {data.lines.map((l) => (
            <div key={l.menu_item_id} className="flex justify-between text-[13px]">
              <span className="text-walnut">{l.name} · {l.servings} порций × {money(l.unit_cost)}</span>
              <span className="font-medium tabular-nums"><Money value={l.total_cost} compact={false} /></span>
            </div>
          ))}
          <p className="pt-1 text-[11.5px] text-mist">
            По нормам техкарт и текущим средним ценам склада. Блюда, которые приносит клиент, в себестоимость не входят.
          </p>
        </div>
      )}
    </div>
  )
}

/* --------------------------------------- Связанные брони клиента (§5.1) ----- */
function RelatedBookings({ ev, onOpen }) {
  const qc = useQueryClient()
  const [linkId, setLinkId] = useState('')

  // Кандидаты: другие брони этого же клиента, еще не в группе.
  const { data: candidates } = useQuery({
    queryKey: ['customer-bookings', ev.customer_id],
    queryFn: () => api.get(`/customers/${ev.customer_id}`).then((r) =>
      r.data.data.bookings.filter((b) => b.id !== ev.id && !['CANCELLED', 'LOST'].includes(b.status))
    ),
    enabled: Boolean(ev.customer_id),
    staleTime: 60000,
  })

  const link = useMutation({
    mutationFn: () => api.put(`/events/${ev.id}`, { related_booking_id: Number(linkId) }),
    onSuccess: () => {
      toast.success('Брони связаны: кудалык и той одного клиента теперь вместе')
      setLinkId('')
      qc.invalidateQueries({ queryKey: ['event', ev.id] })
    },
    onError: (e) => {
      const err = apiError(e)
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
  })

  const related = ev.related_bookings || []
  if (!related.length && !(candidates || []).length) return null

  return (
    <div className="rounded-xl border border-espresso/10 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-walnut">
          Связанные события клиента
          <span className="ml-2 font-normal normal-case text-mist">{tr('кудалык днем + той вечером — одна история')}</span>
        </p>
        {(candidates || []).length > 0 && (
          <div className="flex items-center gap-2">
            <Select className="h-8 w-64 text-[12.5px]" value={linkId} onChange={(e) => setLinkId(e.target.value)}>
              <option value="">{tr('Связать с бронью…')}</option>
              {(candidates || []).filter((c) => !related.some((r) => r.id === c.id)).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.public_id} · {formatDate(c.date)} · {tr(EVENT_TYPES[c.event_type] || c.event_type)}
                </option>
              ))}
            </Select>
            <Button size="sm" variant="outline" disabled={!linkId} loading={link.isPending} onClick={() => link.mutate()}>
              Связать
            </Button>
          </div>
        )}
      </div>

      {related.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {related.map((r) => {
            const meta = EVENT_STATUSES[r.status] || EVENT_STATUSES.NEW
            return (
              <button
                key={r.id}
                onClick={() => onOpen(r.id)}
                className="cursor-pointer rounded-lg border border-gold/30 bg-champagne/40 px-3 py-2 text-left transition-colors hover:bg-champagne/70"
              >
                <p className="text-[12.5px] font-semibold text-espresso">
                  {r.public_id} · {tr(EVENT_TYPES[r.event_type] || r.event_type)}
                </p>
                <p className="text-[11px] text-mist">
                  {formatDate(r.date)} {formatTime(r.start_time)}{r.hall ? ` · ${r.hall}` : ''} · <Badge tone={meta.tone}>{meta.label}</Badge>
                </p>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

/* -------------------------------------------------- Услуги (§4 Service) ----- */
function ServicesBlock({ ev }) {
  const qc = useQueryClient()
  const [serviceId, setServiceId] = useState('')
  // «Фуршет иногда может идти как подарок для клиента. Продукты идут от
  // ресторана, и тому, кто готовит, тоже платит ресторан» (§5.3 ТЗ).
  const [isGift, setIsGift] = useState(false)
  const [giftCost, setGiftCost] = useState('')

  const { data: catalog } = useQuery({
    queryKey: ['services', ev.restaurant_id],
    queryFn: () => api.get('/services', { params: { restaurant_id: ev.restaurant_id, active: 1 } }).then((r) => r.data.data),
    staleTime: 60000,
  })

  const invalidate = () => qc.invalidateQueries({ queryKey: ['event', ev.id] })

  const attach = useMutation({
    mutationFn: () => api.post(`/events/${ev.id}/services`, {
      service_id: Number(serviceId),
      is_gift: isGift,
      gift_cost: isGift ? Number(giftCost) || 0 : undefined,
    }),
    onSuccess: () => {
      toast.success(isGift ? 'Услуга добавлена подарком — расход учтен в отчете' : 'Услуга добавлена, цена зафиксирована')
      setServiceId('')
      setIsGift(false)
      setGiftCost('')
      invalidate()
    },
    onError: (e) => {
      const err = apiError(e)
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
  })

  const detach = useMutation({
    mutationFn: (id) => api.delete(`/event-services/${id}`),
    onSuccess: invalidate,
    onError: (e) => toast.error(apiError(e).message),
  })

  const attached = new Set((ev.service_lines || []).map((s) => s.name))
  const options = (catalog || []).filter((s) => !attached.has(s.name))
  const TYPE_HINT = { fixed: '', per_person: tr('/чел'), percent: `% ${tr('от счета')}` }

  return (
    <div className="rounded-xl border border-espresso/10 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-walnut">
          {tr('Услуги')}
          <span className="ml-2 font-normal normal-case text-mist">
            {ev.services_total > 0 ? money(ev.services_total) : 'оборудование, оформление, сервисный сбор'}
          </span>
        </p>
        <div className="flex items-center gap-2">
          <Select className="h-8 w-64 text-[12.5px]" value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
            <option value="">{tr('Добавить услугу…')}</option>
            {options.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.type === 'percent' ? `${Number(s.price)}${TYPE_HINT.percent}` : money(s.price) + (TYPE_HINT[s.type] || '')}
              </option>
            ))}
          </Select>
          <Button size="sm" variant="outline" disabled={!serviceId} loading={attach.isPending} onClick={() => attach.mutate()}>
            Добавить
          </Button>
        </div>
      </div>

      {serviceId && (
        <div className="mt-2.5 flex flex-wrap items-center gap-3 rounded-lg bg-cream/60 px-3 py-2 text-[12.5px]">
          <label className="flex cursor-pointer items-center gap-2 text-walnut">
            <input type="checkbox" className="h-4 w-4 cursor-pointer accent-[#C9A84C]"
              checked={isGift} onChange={(e) => setIsGift(e.target.checked)} />
            {tr('В подарок — клиент не платит')}
          </label>
          {isGift && (
            <label className="flex items-center gap-2 text-walnut">
              {tr('Расход ресторана, ₸')}
              <Input type="number" min="0" step="1000" className="h-8 w-32 text-[12.5px]"
                value={giftCost} onChange={(e) => setGiftCost(e.target.value)} placeholder="25000" />
            </label>
          )}
        </div>
      )}

      {(ev.service_lines || []).length > 0 && (
        <div className="mt-3 space-y-1.5">
          {ev.service_lines.map((s) => (
            <div key={s.id} className="flex items-center gap-3 rounded-lg bg-cream/70 px-3 py-2 text-[13px]">
              <span className="min-w-0 flex-1 truncate text-walnut">
                {s.name}
                <span className="ml-1.5 text-[11.5px] text-mist">
                  {s.type === 'per_person' ? `${money(s.price)} × ${ev.seats_total} ${tr('мест')}` : s.type === 'percent' ? `${Number(s.price)}% ${tr('от счета')}` : ''}
                </span>
                {s.is_gift && (
                  <Badge tone="gold" className="ml-2">
                    {tr('подарок')} · {tr('расход')} {money(s.gift_cost)}
                  </Badge>
                )}
                {s.covers_damage && <Badge tone="blue" className="ml-2">{tr('покрывает бой')}</Badge>}
              </span>
              <span className="font-medium tabular-nums"><Money value={s.total} compact={false} /></span>
              <button className="cursor-pointer rounded-md p-1 text-stone hover:bg-white hover:text-loss" title={tr('Снять услугу')}
                onClick={() => detach.mutate(s.id)}>
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------ Договор PDF (§5.14) ------- */
function ContractButton({ ev }) {
  const [loading, setLoading] = useState(false)

  const download = async () => {
    setLoading(true)
    try {
      const res = await api.get(`/events/${ev.id}/contract`, { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = `dogovor-${ev.public_id}.pdf`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      toast.error('Не удалось сформировать договор')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Button variant="outline" className="mr-auto" loading={loading} onClick={download}>
      Договор (PDF)
    </Button>
  )
}

/* -------------------------------------- Товары клиента (§5.7) --------------- */
function ClientGoodsBlock({ ev }) {
  const qc = useQueryClient()
  const [addOpen, setAddOpen] = useState(false)
  const enabled = ['CONFIRMED', 'COMPLETED'].includes(ev.status)

  const { data: goods } = useQuery({
    queryKey: ['client-goods', ev.id],
    queryFn: () => api.get(`/events/${ev.id}/client-goods`).then((r) => r.data.data),
    enabled,
  })

  const invalidate = () => qc.invalidateQueries({ queryKey: ['client-goods', ev.id] })

  const act = useMutation({
    mutationFn: ({ id, action, body }) => api.post(`/client-goods/${id}/${action}`, body || {}),
    onSuccess: invalidate,
    onError: (e) => {
      const err = apiError(e)
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
  })

  if (!enabled || !goods) return null

  const CAT = { meat: 'Мясо', alcohol: 'Алкоголь', drinks: 'Напитки', supplies: 'Расходники', other: 'Другое' }

  return (
    <div className="rounded-xl border border-espresso/10 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-walnut">
          Товары клиента
          <span className="ml-2 font-normal normal-case text-mist">{tr('не входят в себестоимость; мясо и алкоголь — под счет')}</span>
        </p>
        <Button size="sm" variant="outline" onClick={() => setAddOpen(true)}>{tr('Добавить')}</Button>
      </div>

      {goods.length > 0 && (
        <div className="mt-3 space-y-2">
          {goods.map((g) => {
            const leftover = Number(g.quantity) - Number(g.returned_quantity)
            return (
              <div key={g.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-cream/70 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-medium text-espresso">
                    {g.name}
                    {g.is_counted && <span className="ml-1.5 rounded-full bg-champagne px-2 py-0.5 text-[10.5px] font-semibold text-gold-dark">{tr('под счет')}</span>}
                  </p>
                  <p className="text-[11.5px] text-mist">
                    {CAT[g.category]} · {g.quantity} {g.unit}
                    {g.handed_over_by ? ` · передал: ${g.handed_over_by}` : ''}
                    {g.received_at
                      ? ` · принято${g.accepted_by ? ` (${g.accepted_by.name})` : ''}`
                      : g.planned_for ? ` · ожидается ${formatDate(g.planned_for)}` : ' · не принято'}
                    {g.returned_at ? ` · возвращено ${g.returned_quantity} ${g.unit}` : ''}
                    {g.empty_bottles !== null && g.empty_bottles !== undefined ? ` · пустых бутылок: ${g.empty_bottles}` : ''}
                    {g.moved_to_stock ? ' · остаток оприходован' : ''}
                  </p>
                </div>
                {!g.received_at && (
                  <Button size="sm" variant="outline" loading={act.isPending}
                    onClick={() => act.mutate({ id: g.id, action: 'receive' })}>
                    Принять
                  </Button>
                )}
                {g.received_at && !g.returned_at && (
                  <Button size="sm" variant="outline" loading={act.isPending}
                    onClick={() => {
                      const qty = prompt(`Сколько ${g.unit} вернуть клиенту? (принято ${g.quantity})`, leftover)
                      if (qty === null) return
                      const bottles = g.category === 'alcohol' ? prompt('Пустых бутылок?', '0') : null
                      act.mutate({ id: g.id, action: 'return', body: { returned_quantity: Number(qty) || 0, ...(bottles !== null ? { empty_bottles: Number(bottles) || 0 } : {}) } })
                    }}>
                    Вернуть
                  </Button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {addOpen && (
        <ClientGoodDialog ev={ev} onClose={() => setAddOpen(false)}
          onDone={() => { setAddOpen(false); invalidate() }} />
      )}
    </div>
  )
}

function ClientGoodDialog({ ev, onClose, onDone }) {
  const [form, setForm] = useState({
    name: '', category: 'meat', quantity: '', unit: 'кг',
    handed_over_by: '', planned_for: '', received: false,
  })

  const save = useMutation({
    mutationFn: () => api.post(`/events/${ev.id}/client-goods`, {
      ...form,
      quantity: Number(form.quantity),
      planned_for: form.planned_for || null,
      handed_over_by: form.handed_over_by || null,
    }),
    onSuccess: () => { toast.success('Запись в книге товаров клиента создана'); onDone() },
    onError: (e) => {
      const err = apiError(e)
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
  })

  return (
    <Dialog open onOpenChange={onClose} title={`Товар клиента — ${ev.public_id}`}
      description="Собственность клиента: в себестоимость ресторана не попадает. Мясо и алкоголь принимаются под счет одним назначенным человеком.">
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Что привезут" required>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Конина на бешбармак" />
          </Field>
          <Field label="Категория">
            <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="meat">{tr('Мясо (под счет)')}</option>
              <option value="alcohol">{tr('Алкоголь (под счет)')}</option>
              <option value="drinks">{tr('Напитки')}</option>
              <option value="supplies">{tr('Расходники')}</option>
              <option value="other">{tr('Другое')}</option>
            </Select>
          </Field>
          <Field label="Количество" required>
            <Input type="number" min="0" step="0.1" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
          </Field>
          <Field label="Единица">
            <Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
          </Field>
          <Field label="Кто передает">
            <Input value={form.handed_over_by} onChange={(e) => setForm({ ...form, handed_over_by: e.target.value })} />
          </Field>
          <Field label="Когда привезут" hint="Накануне придет напоминание о приемке">
            <Input type="date" value={form.planned_for} onChange={(e) => setForm({ ...form, planned_for: e.target.value })} />
          </Field>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-[13.5px] text-walnut">
          <input type="checkbox" className="accent-[#C9A84C]" checked={form.received}
            onChange={(e) => setForm({ ...form, received: e.target.checked })} />
          Уже принято сейчас
        </label>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>{tr('Отмена')}</Button>
          <Button variant="gold" disabled={!form.name || !form.quantity} loading={save.isPending} onClick={() => save.mutate()}>
            Записать
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

/* --------------------------------------- Официанты на банкете (§5.8) -------- */
function WaitersBlock({ ev }) {
  const qc = useQueryClient()
  const [addOpen, setAddOpen] = useState(false)
  const enabled = ['CONFIRMED', 'COMPLETED'].includes(ev.status)

  const { data } = useQuery({
    queryKey: ['event-shifts', ev.id],
    queryFn: () => api.get(`/events/${ev.id}/shifts`).then((r) => r.data.data),
    enabled,
  })

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['event-shifts', ev.id] })
    qc.invalidateQueries({ queryKey: ['waiters'] })
  }

  const patchShift = useMutation({
    mutationFn: ({ id, body }) => api.put(`/waiter-shifts/${id}`, body),
    onSuccess: invalidate,
    onError: (e) => {
      const err = apiError(e)
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
  })

  const removeShift = useMutation({
    mutationFn: (id) => api.delete(`/waiter-shifts/${id}`),
    onSuccess: invalidate,
    onError: (e) => toast.error(apiError(e).message),
  })

  if (!enabled || !data) return null

  const uncovered = data.tables_total - data.tables_assigned
  const ATT = { PLANNED: 'Назначен', SHOWED: 'Пришел', NO_SHOW: 'Неявка' }

  return (
    <div className="rounded-xl border border-espresso/10 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-walnut">
          Официанты
          <span className={cn('ml-2 font-normal normal-case', uncovered > 0 ? 'text-loss' : 'text-mist')}>
            {data.tables_assigned} из {data.tables_total} столов
            {ev.podium_seats > 0 && !data.podium_covered ? ' · подиум не закрыт' : ''}
            {data.staff_total > 0 ? ` · ${money(data.staff_total)}` : ''}
          </span>
        </p>
        <Button size="sm" variant="outline" onClick={() => setAddOpen(true)}>{tr('Назначить')}</Button>
      </div>

      {data.shifts.length > 0 && (
        <div className="mt-3 space-y-2">
          {data.shifts.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-cream/70 px-3 py-2">
              <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                <p className="truncate text-[13.5px] font-medium text-espresso">
                  {s.waiter?.name}
                  {s.serves_podium && <span className="ml-1.5 rounded-full bg-champagne px-2 py-0.5 text-[10.5px] font-semibold text-gold-dark">{tr('подиум')}</span>}
                </p>
                <p className="text-[11.5px] text-mist">
                  {s.tables_assigned} стол · {money(s.rate_per_table)}/стол
                  {Number(s.bonus) > 0 ? ` · премия ${money(s.bonus)}` : ''}
                  {Number(s.penalty) > 0 ? ` · штраф ${money(s.penalty)}` : ''}
                  {' · '}<b>{money(s.payment)}</b>
                  {s.paid_at ? ' · выплачено' : ''}
                </p>
              </div>
              <Select
                className="h-8 w-32 text-[12px]"
                value={s.attendance}
                disabled={Boolean(s.paid_at)}
                onChange={(e) => patchShift.mutate({ id: s.id, body: { attendance: e.target.value } })}
              >
                {Object.entries(ATT).map(([v, l]) => <option key={v} value={v}>{tr(l)}</option>)}
              </Select>
              {!s.paid_at && (
                <>
                  <Input type="number" min="0" placeholder="Премия" title={tr('Премия')} className="h-8 w-20 text-[12px]"
                    defaultValue={Number(s.bonus) > 0 ? s.bonus : ''}
                    onBlur={(e) => Number(e.target.value) !== Number(s.bonus) && patchShift.mutate({ id: s.id, body: { bonus: Number(e.target.value) || 0 } })} />
                  <Input type="number" min="0" placeholder="Штраф" title={tr('Штраф')} className="h-8 w-20 text-[12px]"
                    defaultValue={Number(s.penalty) > 0 ? s.penalty : ''}
                    onBlur={(e) => Number(e.target.value) !== Number(s.penalty) && patchShift.mutate({ id: s.id, body: { penalty: Number(e.target.value) || 0 } })} />
                  <button className="cursor-pointer rounded-md p-1.5 text-stone hover:bg-white hover:text-loss"
                    title={tr('Снять назначение')} onClick={() => removeShift.mutate(s.id)}>
                    ✕
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {addOpen && (
        <AssignWaiterDialog ev={ev} shifts={data} onClose={() => setAddOpen(false)}
          onDone={() => { setAddOpen(false); invalidate() }} />
      )}
    </div>
  )
}

function AssignWaiterDialog({ ev, shifts, onClose, onDone }) {
  const [form, setForm] = useState({ waiter_id: '', tables_assigned: 1, serves_podium: false })

  const { data: waiters } = useQuery({
    queryKey: ['waiters', ev.restaurant_id],
    queryFn: () => api.get('/waiters', { params: { restaurant_id: ev.restaurant_id } }).then((r) => r.data.data),
  })

  const busy = new Set(shifts.shifts.map((s) => s.waiter_id))
  const options = (waiters || []).filter((w) => w.status !== 'BLACKLISTED' && !busy.has(w.id))

  const assign = useMutation({
    mutationFn: () => api.post(`/events/${ev.id}/shifts`, {
      waiter_id: Number(form.waiter_id),
      tables_assigned: Number(form.tables_assigned) || 1,
      serves_podium: form.serves_podium,
    }),
    onSuccess: () => { toast.success('Официант назначен, ставка зафиксирована'); onDone() },
    onError: (e) => {
      const err = apiError(e)
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
  })

  return (
    <Dialog open onOpenChange={onClose} title={`Назначение на ${ev.public_id}`}
      description="Один официант ведет один стол весь банкет. Ставка снапшотится при назначении.">
      <div className="space-y-4">
        <Field label="Официант" required>
          <Select value={form.waiter_id} onChange={(e) => setForm({ ...form, waiter_id: e.target.value })}>
            <option value="">{tr('Выберите из ростера')}</option>
            {options.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} · {money(w.rate_per_table)}/стол · явка {w.kpi.attendance_rate === null ? '—' : `${w.kpi.attendance_rate}%`}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Столов">
            <Input type="number" min="1" max="10" value={form.tables_assigned}
              onChange={(e) => setForm({ ...form, tables_assigned: e.target.value })} />
          </Field>
          {ev.podium_seats > 0 && (
            <Field label="Подиум">
              <label className="flex h-10 cursor-pointer items-center gap-2 text-[13.5px] text-walnut">
                <input type="checkbox" className="accent-[#C9A84C]" checked={form.serves_podium}
                  disabled={shifts.podium_covered}
                  onChange={(e) => setForm({ ...form, serves_podium: e.target.checked })} />
                {shifts.podium_covered ? 'Уже закреплен' : 'Обслуживает подиум (доплата)'}
              </label>
            </Field>
          )}
        </div>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>{tr('Отмена')}</Button>
          <Button variant="gold" disabled={!form.waiter_id} loading={assign.isPending} onClick={() => assign.mutate()}>
            Назначить
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

/* ------------------------------------- Выдачи на банкет и возвраты (§5.6) --- */
function BanquetStock({ ev }) {
  const qc = useQueryClient()
  const [dialog, setDialog] = useState(null) // 'issue' | 'return'

  const enabled = ['CONFIRMED', 'COMPLETED'].includes(ev.status)

  const { data } = useQuery({
    queryKey: ['event-stock', ev.id],
    queryFn: () => api.get(`/events/${ev.id}/stock`).then((r) => r.data.data),
    enabled,
  })

  const { data: plan } = useQuery({
    queryKey: ['event-plan-cost', ev.id, ev.banquet_menu_version_id, ev.seats, ev.podium_seats],
    queryFn: () => api.get(`/events/${ev.id}/plan-cost`).then((r) => r.data.data),
    enabled: enabled && Boolean(ev.banquet_menu_version_id),
  })

  if (!enabled || !data) return null

  return (
    <div className="rounded-xl border border-espresso/10 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-walnut">
          Склад банкета
          <span className="ml-2 font-normal normal-case text-mist">факт. себестоимость: {money(data.cogs_actual)}</span>
        </p>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setDialog('issue')}>{tr('Выдать продукты')}</Button>
          {data.lines.length > 0 && (
            <Button size="sm" variant="outline" onClick={() => setDialog('return')}>{tr('Вернуть остатки')}</Button>
          )}
        </div>
      </div>

      {data.lines.length > 0 && (
        <div className="mt-3 space-y-1">
          {data.lines.map((l) => (
            <div key={l.product_id} className="flex justify-between text-[13px]">
              <span className="text-walnut">{l.name}</span>
              <span className="tabular-nums text-stone">
                выдано {l.issued} {l.unit}{l.returned > 0 ? ` · возврат ${l.returned} ${l.unit}` : ''} · {money(l.unit_cost)}/{l.unit}
              </span>
            </div>
          ))}
        </div>
      )}

      {dialog && (
        <StockDialog
          mode={dialog}
          ev={ev}
          warehouseId={data.warehouse_id}
          plan={plan}
          issued={data.lines}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null)
            qc.invalidateQueries({ queryKey: ['event-stock', ev.id] })
            qc.invalidateQueries({ queryKey: ['event', ev.id] })
          }}
        />
      )}
    </div>
  )
}

function StockDialog({ mode, ev, warehouseId, plan, issued, onClose, onDone }) {
  const isIssue = mode === 'issue'

  // Выдача предзаполняется планом по нормам; возврат — выданными позициями.
  const [rows, setRows] = useState(() => {
    if (isIssue) {
      const demand = {}
      for (const line of plan?.lines || []) {
        for (const ing of line.ingredients) {
          demand[ing.product_id] = {
            product_id: ing.product_id,
            name: ing.name,
            unit: ing.unit,
            quantity: Math.round(((demand[ing.product_id]?.quantity || 0) + ing.qty_total) * 1000) / 1000,
          }
        }
      }
      return Object.values(demand)
    }
    return (issued || [])
      .filter((l) => l.issued - l.returned > 0)
      .map((l) => ({ product_id: l.product_id, name: l.name, unit: l.unit, quantity: Math.round((l.issued - l.returned) * 1000) / 1000 }))
  })

  const save = useMutation({
    mutationFn: () =>
      api.post(`/events/${ev.id}/stock/${isIssue ? 'issue' : 'return'}`, {
        warehouse_id: warehouseId,
        items: rows.filter((r) => Number(r.quantity) > 0).map((r) => ({ product_id: r.product_id, quantity: Number(r.quantity) })),
      }),
    onSuccess: () => {
      toast.success(isIssue ? 'Продукты выданы на банкет по средневзвешенной цене' : 'Остатки возвращены на склад — их съест следующий банкет')
      onDone()
    },
    onError: (e) => {
      const err = apiError(e)
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
  })

  return (
    <Dialog open onOpenChange={onClose}
      title={isIssue ? `Выдача на банкет ${ev.public_id}` : `Возврат остатков — ${ev.public_id}`}
      description={isIssue
        ? 'Предзаполнено по нормам меню. Каждая позиция уходит по средневзвешенной цене на момент выдачи.'
        : 'Возврат уменьшает себестоимость этого банкета и возвращает продукты на склад.'}
    >
      <div className="space-y-3">
        <div className="max-h-[45vh] space-y-1.5 overflow-y-auto">
          {rows.map((r, i) => (
            <div key={r.product_id} className="flex items-center gap-3">
              <span className="min-w-0 flex-1 truncate text-[13.5px] text-walnut">{r.name}</span>
              <Input type="number" min="0" step="0.001" className="h-8 w-28 text-right text-[13px]"
                value={r.quantity}
                onChange={(e) => setRows((rs) => rs.map((x, xi) => (xi === i ? { ...x, quantity: e.target.value } : x)))} />
              <span className="w-8 text-[12px] text-mist">{r.unit}</span>
            </div>
          ))}
          {!rows.length && (
            <p className="py-6 text-center text-[13px] text-stone">
              {isIssue ? 'Привяжите банкетное меню — план выдачи заполнится по нормам.' : 'Нечего возвращать.'}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>{tr('Отмена')}</Button>
          <Button variant="gold" disabled={!rows.some((r) => Number(r.quantity) > 0)} loading={save.isPending} onClick={() => save.mutate()}>
            {isIssue ? 'Выдать' : 'Вернуть'}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

/* -------------------------------------------------- Отчет банкета (§5.12) --- */
function ReportBlock({ ev }) {
  const qc = useQueryClient()
  const [staff, setStaff] = useState(null)
  const report = ev.report

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['event', ev.id] })
    qc.invalidateQueries({ queryKey: ['banquet-reports'] })
  }

  const generate = useMutation({
    mutationFn: () => api.post(`/events/${ev.id}/report/generate`),
    onSuccess: () => { toast.success('Отчет пересобран из текущих данных'); invalidate() },
    onError: (e) => toast.error(apiError(e).message),
  })

  const saveStaff = useMutation({
    mutationFn: () => api.put(`/banquet-reports/${report.id}`, { staff_cost: Number(staff) || 0 }),
    onSuccess: () => { toast.success('Сохранено'); setStaff(null); invalidate() },
    onError: (e) => toast.error(apiError(e).message),
  })

  const submit = useMutation({
    mutationFn: () => api.post(`/banquet-reports/${report.id}/submit`),
    onSuccess: () => { toast.success('Отчет отправлен владельцу на утверждение'); invalidate() },
    onError: (e) => toast.error(apiError(e).message),
  })

  if (!['CONFIRMED', 'COMPLETED'].includes(ev.status)) return null

  const REPORT_BADGE = {
    DRAFT: ['Черновик', 'blue'],
    SUBMITTED: ['На утверждении', 'gold'],
    APPROVED: ['Утвержден · заблокирован', 'green'],
  }

  return (
    <div className="rounded-xl border border-espresso/10 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-walnut">{tr('Отчет банкета')}</p>
        <div className="flex items-center gap-2">
          {report && <Badge tone={REPORT_BADGE[report.status]?.[1]}>{REPORT_BADGE[report.status]?.[0]}</Badge>}
          {(!report || report.status !== 'APPROVED') && (
            <Button size="sm" variant="outline" loading={generate.isPending} onClick={() => generate.mutate()}>
              {tr(report ? 'Пересобрать' : 'Собрать отчет')}
            </Button>
          )}
          {report?.status === 'DRAFT' && (
            <Button size="sm" variant="gold" loading={submit.isPending} onClick={() => submit.mutate()}>
              Отправить владельцу
            </Button>
          )}
        </div>
      </div>

      {report && (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Выручка', report.revenue_total, 'text-espresso'],
              ['Себестоимость', Number(report.cogs_actual) > 0 ? report.cogs_actual : report.cogs_plan, 'text-loss'],
              ['Gross margin', report.gross_margin, Number(report.gross_margin) >= 0 ? 'text-profit' : 'text-loss'],
              ['Net profit', report.net_profit, Number(report.net_profit) >= 0 ? 'text-profit' : 'text-loss'],
            ].map(([label, value, cls]) => (
              <div key={label} className="rounded-xl bg-cream px-3 py-2.5">
                <p className="text-[11px] uppercase tracking-wider text-stone">{label}</p>
                <p className={`tabular-nums mt-0.5 text-[15px] font-bold ${cls}`}><Money value={value} compact={false} /></p>
              </div>
            ))}
          </div>
          <p className="text-[11.5px] text-mist">
            Gross — выручка минус прямые затраты; Net — после доли фиксированных затрат месяца ({money(report.allocated_fixed)}).
            {Number(report.cogs_actual) <= 0 && ' Себестоимость пока плановая — до выдач со склада.'}
          </p>
          <ReportBasis basis={report.basis} />
          {report.status !== 'APPROVED' && (
            <div className="flex items-end gap-3">
              <Field label="Затраты на персонал (официанты, повара), ₸" className="max-w-xs">
                <Input type="number" min="0" value={staff ?? report.staff_cost ?? 0}
                  onChange={(e) => setStaff(e.target.value)} />
              </Field>
              {staff !== null && (
                <Button size="sm" variant="outline" loading={saveStaff.isPending} onClick={() => saveStaff.mutate()}>
                  Сохранить
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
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
    onError: (e) => {
      const err = apiError(e)
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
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
        <p className="text-[13px] font-semibold uppercase tracking-wider text-walnut">{tr('Финансы мероприятия')}</p>
        <div className="flex items-center gap-2">
          <Badge tone={ps.tone}>{ps.label}</Badge>
          <Button size="sm" variant="gold" onClick={() => setPayForm({ type: 'deposit', amount: '', method: 'cash', account_id: '', date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10), reason: '' })}>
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
                {PAYMENT_PHASES[p.type] || p.type} · {PAYMENT_METHODS[p.method] || '—'} · {formatDate(p.date)} · {p.account?.name}
              </span>
              <Money value={p.type === 'refund' ? -p.amount : p.amount} compact={false} signed className="font-medium" />
            </div>
          ))}
        </div>
      )}

      {payForm && (
        <div className="space-y-3 rounded-xl bg-cream p-4">
          <div className="grid gap-3 sm:grid-cols-5">
            <Field label="Фаза">
              <Select value={payForm.type} onChange={(e) => setPayForm((v) => ({ ...v, type: e.target.value }))}>
                <option value="deposit">{tr('Депозит — занимает дату')}</option>
                <option value="purchasing">{tr('Закупочный платеж')}</option>
                <option value="final">{tr('Финальный платеж')}</option>
                <option value="refund">{tr('Возврат (только владелец)')}</option>
              </Select>
            </Field>
            <Field label="Сумма, ₸">
              <Input type="number" min="0" value={payForm.amount} onChange={(e) => setPayForm((v) => ({ ...v, amount: e.target.value }))} />
            </Field>
            {/* Оплата строго наличными (раздел 17 ТЗ) — выбора нет */}
            <Field label="Метод">
              <Input value={tr('Наличные')} readOnly disabled />
            </Field>
            <Field label="Счет">
              <Select value={payForm.account_id} onChange={(e) => setPayForm((v) => ({ ...v, account_id: e.target.value }))}>
                <option value="">{tr('Выберите счет')}</option>
                {(accounts || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </Select>
            </Field>
            <Field label="Дата">
              <Input type="date" value={payForm.date} onChange={(e) => setPayForm((v) => ({ ...v, date: e.target.value }))} />
            </Field>
          </div>
          {payForm.type === 'refund' && (
            <Field label="Причина возврата" hint="Депозит невозвратный (ст. 338 ГК РК) — возврат проводит владелец, действие попадает в аудит-лог">
              <Input value={payForm.reason} onChange={(e) => setPayForm((v) => ({ ...v, reason: e.target.value }))} />
            </Field>
          )}
          <div className="flex justify-end gap-3">
            <Button size="sm" variant="outline" onClick={() => setPayForm(null)}>{tr('Отмена')}</Button>
            <Button size="sm" variant="gold" loading={addPayment.isPending} onClick={() => addPayment.mutate()}>{tr('Провести')}</Button>
          </div>
        </div>
      )}
    </div>
  )
}


/* --------------------------- Закуп и риск убытка (новое ТЗ, Этап 3) --------
 * «Клиент дав только задаток просто исчез. Это уже косяк админа, так как он
 * не взял сперва 50% от суммы банкета и сделал поспешный закуп. Это все
 * детально должно отображаться в панеле.»
 *
 * Здесь администратор отмечает, что закуп сделан (с этого дня расходы
 * невозвратны), а владелец — что убыток случился по вине администратора.
 */
function RiskBlock({ ev }) {
  const qc = useQueryClient()
  const { user } = useAuth()
  const isOwner = user?.role === 'OWNER'
  const [faultOpen, setFaultOpen] = useState(false)
  const [note, setNote] = useState(ev.admin_fault_note || '')
  const [loss, setLoss] = useState(ev.admin_fault_loss || '')

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['event', ev.id] })
    qc.invalidateQueries({ queryKey: ['payment-control'] })
  }

  const markPurchase = useMutation({
    mutationFn: () => api.post(`/events/${ev.id}/purchase-done`),
    onSuccess: () => { toast.success('Закуп отмечен — расходы по банкету стали невозвратными'); invalidate() },
    onError: (e) => toast.error(apiError(e).message),
  })

  const markFault = useMutation({
    mutationFn: (payload) => api.post(`/events/${ev.id}/admin-fault`, payload),
    onSuccess: () => { toast.success('Записано в журнал изменений'); setFaultOpen(false); invalidate() },
    onError: (e) => toast.error(apiError(e).message),
  })

  // 50% суммы банкета — та планка, ниже которой закуп делать нельзя.
  const target = Math.round((ev.invoice_total || 0) * 0.5)
  const gap = Math.max(target - (ev.paid_total || 0), 0)
  const atRisk = ev.purchase_done_at && gap > 0

  return (
    <div className={cn('rounded-xl border p-5', atRisk ? 'border-loss/40 bg-loss-soft/40' : 'border-espresso/10')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-wider text-walnut">{tr('Закуп и риск')}</p>
          <p className="mt-0.5 text-[12px] text-mist">
            {ev.purchase_done_at
              ? `${tr('Закуп сделан')}: ${formatDate(ev.purchase_done_at)}`
              : tr('Закуп по этому банкету еще не отмечен')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!ev.purchase_done_at && (
            <Button size="sm" variant="outline" loading={markPurchase.isPending} onClick={() => markPurchase.mutate()}>
              {tr('Отметить закуп')}
            </Button>
          )}
          {isOwner && (
            <Button size="sm" variant={ev.admin_fault ? 'danger' : 'outline'} onClick={() => setFaultOpen(true)}>
              {ev.admin_fault ? tr('Убыток зафиксирован') : tr('Убыток по вине админа')}
            </Button>
          )}
        </div>
      </div>

      {gap > 0 && (
        <p className={cn('mt-3 text-[12.5px] leading-snug', atRisk ? 'font-semibold text-loss' : 'text-stone')}>
          {atRisk
            ? `Закуп сделан, а от клиента не хватает ${money(gap)} до 50% суммы. Именно так ресторан и получает убыток.`
            : `До 50% суммы банкета не хватает ${money(gap)} — закуп делать рано.`}
        </p>
      )}

      {ev.admin_fault && (
        <div className="mt-3 rounded-lg bg-white/70 px-3 py-2 text-[12.5px]">
          <p className="font-semibold text-loss">{tr('Убыток')}: {money(ev.admin_fault_loss)}</p>
          <p className="mt-0.5 text-stone">{ev.admin_fault_note}</p>
        </div>
      )}

      <Dialog
        open={faultOpen}
        onOpenChange={setFaultOpen}
        title="Убыток по вине администратора"
        description="Закуп и подготовка сделаны без 50% предоплаты, клиент пропал. Запись попадет в отчет владельца и в журнал изменений."
      >
        <div className="space-y-4">
          <Field label="Сумма убытка, ₸" hint="Невозвратные расходы: испорченные продукты, оформление, подготовка">
            <Input type="number" min="0" step="1000" value={loss} onChange={(e) => setLoss(e.target.value)} />
          </Field>
          <Field label="Что произошло" required>
            <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex justify-between gap-2.5">
            {ev.admin_fault && (
              <Button
                variant="ghost"
                loading={markFault.isPending}
                onClick={() => markFault.mutate({ admin_fault: false })}
              >
                Снять отметку
              </Button>
            )}
            <div className="ml-auto flex gap-2.5">
              <Button variant="outline" onClick={() => setFaultOpen(false)}>Отмена</Button>
              <Button
                variant="danger"
                loading={markFault.isPending}
                disabled={!note.trim()}
                onClick={() => markFault.mutate({ admin_fault: true, note, loss: Number(loss) || 0 })}
              >
                Зафиксировать убыток
              </Button>
            </div>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
