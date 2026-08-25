import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ResponsiveContainer, ComposedChart, Line, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts'
import { ArrowLeft, Boxes, Scale } from 'lucide-react'
import { api } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { KpiCard, ChartCard, Money, ChartTooltip } from '@/components/dashboard'
import { Card, ErrorState, Skeleton } from '@/components/ui'
import { money, pct, formatDateShort } from '@/lib/format'
import { CHART_COLORS } from '@/lib/utils'
import EventSpacesCard from './EventSpacesCard'

export default function RestaurantDashboard() {
  const { id } = useParams()
  const { params } = useFilters()

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['restaurant-detail-dash', id, params.preset, params.date_from, params.date_to],
    queryFn: () =>
      api.get(`/dashboard/restaurants/${id}`, {
        params: { preset: params.preset, date_from: params.date_from, date_to: params.date_to },
      }).then((r) => r.data.data),
  })

  const { data: info } = useQuery({
    queryKey: ['restaurant-info', id],
    queryFn: () => api.get(`/restaurants/${id}`).then((r) => r.data.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  const cur = data?.kpis?.current
  const prev = data?.kpis?.previous
  const perf = data?.performance

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <Link to="/dashboard/restaurants" className="rounded-lg border border-espresso/15 bg-white p-2 text-stone transition-colors hover:text-espresso">
          <ArrowLeft className="h-4.5 w-4.5" />
        </Link>
        {info ? (
          <div className="flex items-center gap-4">
            <img src={info.cover_image} alt="" className="h-14 w-14 rounded-xl object-cover" />
            <div>
              <h1 className="font-serif text-[30px] font-medium text-espresso">{info.name}</h1>
              <p className="text-[13.5px] text-stone">{info.concept} · {info.district}</p>
            </div>
          </div>
        ) : (
          <Skeleton className="h-14 w-64" />
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Выручка" value={cur?.revenue} previous={prev?.revenue} loading={isLoading} />
        <KpiCard label="Расходы" value={cur?.expenses} previous={prev?.expenses} invert loading={isLoading} />
        <KpiCard label="Чистая прибыль" value={cur?.net_profit} previous={prev?.net_profit} loading={isLoading} />
        <KpiCard label="Средний чек" value={cur?.average_check} previous={prev?.average_check} loading={isLoading} />
      </div>

      {/* Операционные показатели */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        {[
          ['Маржа', perf ? pct(perf.margin) : '—', (perf?.margin ?? 0) < 10, null],
          ['Food Cost %', perf ? pct(perf.food_cost_percent) : '—', (perf?.food_cost_percent ?? 0) > 40, null],
          /*
           * ФОТ — вся стоимость людей: оклады штата плюс сдельные официанты
           * и повара. На банкетной площадке сдельные и есть основная часть,
           * поэтому разбивка стоит рядом с цифрой, а не вместо неё.
           */
          [
            'ФОТ %',
            perf ? pct(perf.payroll_percent) : '—',
            (perf?.payroll_percent ?? 0) > 32,
            perf && (
              <>
                <span className="block">оклады {money(perf.payroll_salary, { compact: true })}</span>
                <span className="block">сдельные {money(perf.payroll_piece_rate, { compact: true })}</span>
              </>
            ),
          ],
          ['Списания %', perf ? pct(perf.write_offs_percent) : '—', (perf?.write_offs_percent ?? 0) > 2, null],
          ['Мероприятий', perf?.events?.toLocaleString('ru-RU') ?? '—', false, null],
          ['Гости', perf?.guests?.toLocaleString('ru-RU') ?? '—', false, null],
        ].map(([label, value, warn, breakdown]) => (
          <Card key={label} className={warn ? 'border-loss/30 bg-loss-soft/30 p-4' : 'p-4'}>
            <p className="text-[11.5px] uppercase tracking-wider text-stone">{label}</p>
            <p className={`tabular-nums mt-1 text-xl font-bold ${warn ? 'text-loss' : 'text-espresso'}`}>{value}</p>
            {warn && <p className="mt-0.5 text-[11px] text-loss">выше нормы</p>}
            {breakdown && <p className="tabular-nums mt-1 text-[11px] leading-snug text-mist">{breakdown}</p>}
          </Card>
        ))}
      </div>

      {/* Залы и их потолки по типам мероприятий (§3 ТЗ) */}
      <EventSpacesCard restaurantId={id} />

      <ChartCard title="Динамика выручки и прибыли" loading={isLoading} height={320}>
        <ResponsiveContainer width="100%" height={300}>
          <ComposedChart data={data?.series || []} margin={{ top: 10, right: 10, left: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(43,33,26,0.07)" vertical={false} />
            <XAxis dataKey="date" tickFormatter={formatDateShort} tick={{ fontSize: 11.5, fill: '#8a8377' }} axisLine={false} tickLine={false} minTickGap={40} />
            <YAxis tickFormatter={(v) => money(v, { compact: true }).replace(' ₸', '')} tick={{ fontSize: 11.5, fill: '#8a8377' }} axisLine={false} tickLine={false} width={70} />
            <Tooltip content={<ChartTooltip />} labelFormatter={formatDateShort} />
            <Legend iconType="circle" iconSize={9} wrapperStyle={{ fontSize: 12.5 }} />
            <Bar dataKey="revenue" name="Выручка" fill={CHART_COLORS.gold} radius={[4, 4, 0, 0]} maxBarSize={24} fillOpacity={0.85} />
            <Line dataKey="profit" name="Прибыль" stroke={CHART_COLORS.green} strokeWidth={2.5} dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* Балансовые виджеты. «Ближайшие мероприятия» переехали на страницу
          зала: они всегда были про зал, а не про ресторан целиком (§3 ТЗ). */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Card className="p-5">
          <div className="flex items-center gap-2 text-[12.5px] uppercase tracking-wider text-stone">
            <Boxes className="h-4 w-4 text-gold" /> Стоимость запасов
          </div>
          <p className="tabular-nums mt-2 text-2xl font-bold text-espresso"><Money value={data?.inventory_value} /></p>
        </Card>
        <Card className="p-5">
          <div className="flex items-center gap-2 text-[12.5px] uppercase tracking-wider text-stone">
            <Scale className="h-4 w-4 text-gold" /> Мы должны
          </div>
          <p className="tabular-nums mt-2 text-2xl font-bold text-loss"><Money value={data?.payables} /></p>
        </Card>
        <Card className="p-5">
          <div className="flex items-center gap-2 text-[12.5px] uppercase tracking-wider text-stone">
            <Scale className="h-4 w-4 text-gold" /> Нам должны
          </div>
          <p className="tabular-nums mt-2 text-2xl font-bold text-profit"><Money value={data?.receivables} /></p>
        </Card>
      </div>
    </div>
  )
}
