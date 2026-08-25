import { Link, useParams, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, CalendarRange } from 'lucide-react'
import { api } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { KpiCard, Money } from '@/components/dashboard'
import { Card, CardHeader, Badge, Table, Th, Td, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import { formatDate, formatTime, pct } from '@/lib/format'
import { EVENT_STATUSES, EVENT_TYPES, hallLimits } from '@/lib/utils'
import { tr } from '@/lib/i18n'

/*
 * Страница зала (§3 ТЗ: сеть → ресторан → зал → мероприятие).
 *
 * По каждому залу ведется отдельный календарь и отдельный журнал
 * банкетов, поэтому у зала своя страница: из карточки ресторана в два
 * клика видно конкретный банкет в конкретном зале. Сюда же переехал
 * блок «Ближайшие мероприятия» — он всегда был про зал, а не про
 * ресторан целиком.
 */
export default function HallDashboard() {
  const { id, hallId } = useParams()
  const { params } = useFilters()
  const navigate = useNavigate()

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['hall', hallId, params],
    queryFn: () => api.get(`/halls/${hallId}`, { params }).then((r) => r.data.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  const hall = data?.hall
  const m = data?.metrics

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <Link
          to={`/dashboard/restaurants/${id}`}
          className="rounded-lg border border-espresso/15 bg-white p-2 text-stone transition-colors hover:text-espresso"
        >
          <ArrowLeft className="h-4.5 w-4.5" />
        </Link>
        {hall ? (
          <div>
            <p className="text-[12.5px] uppercase tracking-wider text-stone">{hall.restaurant?.name}</p>
            <h1 className="font-serif text-[30px] font-medium text-espresso">{hall.name}</h1>
          </div>
        ) : (
          <Skeleton className="h-14 w-64" />
        )}
      </div>

      {/* Карточка зала: границы по типам, столы, описание */}
      <Card className="p-6">
        <div className="grid gap-6 lg:grid-cols-[1fr_auto]">
          <div>
            <div className="flex flex-wrap gap-x-10 gap-y-4">
              {(hall ? hallLimits(hall) : []).map((l) => (
                <div key={l.key}>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gold-dark">
                    {l.key === 'banquet' ? tr('Банкет') : tr('Ас (поминки)')}
                  </p>
                  <p className={`tabular-nums mt-1 text-[22px] font-semibold ${l.closed ? 'text-mist' : 'text-espresso'}`}>
                    {l.closed ? tr('не проводятся') : `${l.text} ${tr('гостей')}`}
                  </p>
                </div>
              ))}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gold-dark">{tr('Столов')}</p>
                <p className="tabular-nums mt-1 text-[22px] font-semibold text-espresso">
                  {hall?.tables_count || '—'}
                  {hall?.seats_per_table && (
                    <span className="ml-1.5 text-[13px] font-normal text-stone">
                      {tr('по {n} мест', { n: hall.seats_per_table })}
                    </span>
                  )}
                </p>
              </div>
            </div>
            {hall?.description && (
              <p className="mt-5 max-w-2xl text-[13.5px] leading-relaxed text-stone">{hall.description}</p>
            )}
          </div>
          {hall?.image && (
            <img src={hall.image} alt="" className="h-32 w-48 rounded-xl object-cover" />
          )}
        </div>
      </Card>

      {/* Загрузка и деньги зала за период */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard label="Выручка" value={m?.revenue} loading={isLoading} />
        <KpiCard label="Валовая маржа" value={m?.gross_margin} loading={isLoading} />
        <KpiCard label="Чистая прибыль" value={m?.net_profit} loading={isLoading} />
        <Card className="p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-gold-dark">{tr('Загрузка')}</p>
          <p className="tabular-nums mt-1.5 text-[24px] font-semibold leading-none text-espresso">
            {m ? pct(m.day_utilization) : '—'}
          </p>
          <p className="mt-2 text-[12px] text-mist">
            {tr('дней занято · по слотам')} {m ? pct(m.slot_utilization) : '—'}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-gold-dark">{tr('Банкетов')}</p>
          <p className="tabular-nums mt-1.5 text-[24px] font-semibold leading-none text-espresso">{m?.banquets ?? '—'}</p>
          <p className="mt-2 text-[12px] text-mist">{tr('мест обслужено:')} {m?.seats_served ?? '—'}</p>
        </Card>
      </div>

      <BookingList
        title="Ближайшие мероприятия"
        subtitle="Заявки и подтвержденные брони этого зала"
        rows={data?.upcoming}
        loading={isLoading}
        emptyText="Ближайших мероприятий в этом зале нет"
        onOpen={(row) => navigate(`/dashboard/events/${row.id}`)}
      />

      <BookingList
        title="Журнал банкетов"
        subtitle="Все мероприятия зала за выбранный период"
        rows={data?.journal}
        loading={isLoading}
        emptyText="За выбранный период в этом зале мероприятий не было"
        showMoney
        onOpen={(row) => navigate(`/dashboard/events/${row.id}`)}
      />
    </div>
  )
}

function BookingList({ title, subtitle, rows, loading, emptyText, showMoney = false, onOpen }) {
  if (loading) {
    return (
      <Card>
        <CardHeader title={title} subtitle={subtitle} />
        <div className="space-y-3 px-6 pb-6">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
        </div>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader title={title} subtitle={subtitle} />
      {!rows?.length ? (
        <EmptyState icon={CalendarRange} title={tr(emptyText)} />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{tr('Дата и время')}</Th>
              <Th>{tr('Клиент')}</Th>
              <Th>{tr('Тип')}</Th>
              <Th className="text-right">{tr('Мест')}</Th>
              {showMoney && <Th className="text-right">{tr('Сумма')}</Th>}
              {showMoney && <Th className="text-right">{tr('Остаток долга')}</Th>}
              <Th>{tr('Статус')}</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const meta = EVENT_STATUSES[row.status] || EVENT_STATUSES.NEW
              return (
                <tr key={row.id} className="cursor-pointer hover:bg-cream/50" onClick={() => onOpen(row)}>
                  <Td className="whitespace-nowrap">
                    <p className="font-medium text-espresso">{formatDate(row.date)}</p>
                    <p className="text-[12px] text-mist">
                      {formatTime(row.start_time)}–{formatTime(row.end_time)} · {row.public_id}
                    </p>
                  </Td>
                  <Td>
                    <p>{row.customer}</p>
                    <p className="whitespace-nowrap text-[12px] text-mist">{row.customer_phone}</p>
                  </Td>
                  <Td className="text-stone">{tr(EVENT_TYPES[row.event_type] || row.event_type)}</Td>
                  <Td className="tabular-nums text-right">{row.seats}</Td>
                  {showMoney && <Td className="tabular-nums text-right"><Money value={row.invoice_total} /></Td>}
                  {showMoney && (
                    <Td className="tabular-nums text-right">
                      <Money value={row.balance} className={row.balance > 0 ? 'text-loss' : 'text-profit'} />
                    </Td>
                  )}
                  <Td><Badge tone={meta.tone}>{meta.label}</Badge></Td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      )}
    </Card>
  )
}
