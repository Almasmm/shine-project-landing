import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ResponsiveContainer, ComposedChart, Line, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts'
import { Award, AlertTriangle, ArrowUpDown } from 'lucide-react'
import { api } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { KpiCard, ChartCard, Money, PctChange, ChartTooltip } from '@/components/dashboard'
import { Card, CardHeader, Table, Th, Td, Badge, ErrorState, Skeleton } from '@/components/ui'
import { money, pct, formatDateShort } from '@/lib/format'
import { CHART_COLORS, cn } from '@/lib/utils'

export default function Overview() {
  const { params } = useFilters()
  const [group, setGroup] = useState('day')

  const overview = useQuery({
    queryKey: ['overview', params],
    queryFn: () => api.get('/dashboard/overview', { params }).then((r) => r.data.data),
  })

  const series = useQuery({
    queryKey: ['revenue-series', params, group],
    queryFn: () => api.get('/dashboard/revenue', { params: { ...params, group } }).then((r) => r.data.data),
  })

  const performance = useQuery({
    queryKey: ['performance', params],
    queryFn: () => api.get('/dashboard/restaurant-performance', { params }).then((r) => r.data.data),
  })

  const cur = overview.data?.current
  const prev = overview.data?.previous

  if (overview.isError) return <ErrorState onRetry={overview.refetch} />

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold text-espresso">Обзор ресторанной группы</h1>
        <p className="mt-1 text-[13.5px] text-stone">
          {overview.data
            ? `Период: ${formatDateShort(overview.data.period.from)} — ${formatDateShort(overview.data.period.to)}`
            : 'Загрузка...'}
        </p>
      </div>

      {/* KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <KpiCard label="Выручка" value={cur?.revenue} previous={prev?.revenue} loading={overview.isLoading} />
        <KpiCard label="Расходы" value={cur?.expenses} previous={prev?.expenses} invert loading={overview.isLoading} />
        <KpiCard label="Валовая прибыль" value={cur?.gross_profit} previous={prev?.gross_profit} loading={overview.isLoading} />
        <KpiCard label="Чистая прибыль" value={cur?.net_profit} previous={prev?.net_profit} loading={overview.isLoading} />
        <KpiCard label="Денежный поток" value={cur?.cash_flow} previous={prev?.cash_flow} loading={overview.isLoading} />
        <KpiCard label="Средний чек" value={cur?.average_check} previous={prev?.average_check} loading={overview.isLoading} />
      </div>

      {/* Main chart */}
      <ChartCard
        title="Выручка и прибыль"
        subtitle="Динамика ключевых показателей за период"
        loading={series.isLoading}
        height={360}
        action={
          <div className="flex rounded-lg border border-espresso/12 p-0.5">
            {[
              ['day', 'Дни'],
              ['week', 'Недели'],
              ['month', 'Месяцы'],
            ].map(([value, label]) => (
              <button
                key={value}
                onClick={() => setGroup(value)}
                className={cn(
                  'cursor-pointer rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors',
                  group === value ? 'bg-espresso text-ivory' : 'text-stone hover:text-espresso'
                )}
              >
                {label}
              </button>
            ))}
          </div>
        }
      >
        <ResponsiveContainer width="100%" height={340}>
          <ComposedChart data={series.data || []} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(43,33,26,0.07)" vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={(d) => formatDateShort(d)}
              tick={{ fontSize: 11.5, fill: '#8a8377' }}
              axisLine={false}
              tickLine={false}
              minTickGap={40}
            />
            <YAxis
              tickFormatter={(v) => money(v, { compact: true }).replace(' ₸', '')}
              tick={{ fontSize: 11.5, fill: '#8a8377' }}
              axisLine={false}
              tickLine={false}
              width={70}
            />
            <Tooltip content={<ChartTooltip label="" />} labelFormatter={formatDateShort} />
            <Legend iconType="circle" iconSize={9} wrapperStyle={{ fontSize: 12.5, paddingTop: 8 }} />
            <Bar dataKey="revenue" name="Выручка" fill={CHART_COLORS.gold} radius={[4, 4, 0, 0]} maxBarSize={26} fillOpacity={0.85} />
            <Line dataKey="expenses" name="Расходы" stroke={CHART_COLORS.red} strokeWidth={2} dot={false} />
            <Line dataKey="profit" name="Прибыль" stroke={CHART_COLORS.green} strokeWidth={2.5} dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* Restaurant performance */}
      <PerformanceTable query={performance} />
    </div>
  )
}

function PerformanceTable({ query }) {
  const [sort, setSort] = useState({ key: 'revenue', dir: 'desc' })
  const rows = [...(query.data || [])].sort((a, b) => {
    const va = a[sort.key] ?? 0
    const vb = b[sort.key] ?? 0
    return sort.dir === 'desc' ? vb - va : va - vb
  })

  const best = rows.length ? rows.reduce((m, r) => (r.profit > m.profit ? r : m), rows[0]) : null
  const worst = rows.length ? rows.reduce((m, r) => (r.margin < m.margin ? r : m), rows[0]) : null

  const SortTh = ({ k, children, className }) => (
    <Th
      className={cn('cursor-pointer select-none hover:text-espresso', className)}
      onClick={() => setSort((s) => ({ key: k, dir: s.key === k && s.dir === 'desc' ? 'asc' : 'desc' }))}
    >
      <span className="inline-flex items-center gap-1">
        {children}
        <ArrowUpDown className={cn('h-3 w-3', sort.key === k ? 'text-gold-dark' : 'text-mist/60')} />
      </span>
    </Th>
  )

  return (
    <Card>
      <CardHeader
        title="Показатели ресторанов"
        subtitle="Нажмите на ресторан, чтобы открыть его детальную аналитику"
      />
      {query.isLoading ? (
        <div className="space-y-2 p-6">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12" />)}
        </div>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Ресторан</Th>
              <SortTh k="revenue" className="text-right">Выручка</SortTh>
              <SortTh k="expenses" className="text-right">Расходы</SortTh>
              <SortTh k="profit" className="text-right">Прибыль</SortTh>
              <SortTh k="margin" className="text-right">Маржа</SortTh>
              <SortTh k="average_check" className="text-right">Ср. чек</SortTh>
              <SortTh k="orders" className="text-right">Заказы</SortTh>
              <SortTh k="guests" className="text-right">Гости</SortTh>
              <SortTh k="trend" className="text-right">Тренд</SortTh>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="group transition-colors hover:bg-cream/50">
                <Td>
                  <Link to={`/dashboard/restaurants/${r.id}`} className="flex items-center gap-3">
                    <img src={r.cover_image} alt="" className="h-9 w-9 rounded-lg object-cover" />
                    <div>
                      <p className="font-medium text-espresso group-hover:text-gold-dark">{r.name}</p>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        {best?.id === r.id && (
                          <Badge tone="green" className="px-1.5 py-0"><Award className="h-3 w-3" /> Лучший результат</Badge>
                        )}
                        {worst?.id === r.id && worst.id !== best?.id && (
                          <Badge tone="red" className="px-1.5 py-0"><AlertTriangle className="h-3 w-3" /> Требует внимания</Badge>
                        )}
                      </div>
                    </div>
                  </Link>
                </Td>
                <Td className="text-right font-medium"><Money value={r.revenue} /></Td>
                <Td className="text-right text-stone"><Money value={r.expenses} /></Td>
                <Td className="text-right">
                  <Money value={r.profit} className={r.profit >= 0 ? 'text-profit font-semibold' : 'text-loss font-semibold'} />
                </Td>
                <Td className="text-right tabular-nums">{pct(r.margin)}</Td>
                <Td className="text-right"><Money value={r.average_check} compact={false} /></Td>
                <Td className="text-right tabular-nums">{r.orders.toLocaleString('ru-RU')}</Td>
                <Td className="text-right tabular-nums">{r.guests.toLocaleString('ru-RU')}</Td>
                <Td className="text-right"><PctChange value={r.trend} /></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  )
}
