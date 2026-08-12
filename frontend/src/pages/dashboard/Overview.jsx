import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ResponsiveContainer, ComposedChart, Line, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts'
import { Award, AlertTriangle, ArrowUpDown, ArrowUpFromLine, ShoppingCart, Trash2, CalendarRange, HandCoins, ClipboardList, ChevronRight } from 'lucide-react'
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

  const attention = useQuery({
    queryKey: ['attention', params.restaurant_id],
    queryFn: () => api.get('/dashboard/attention', { params: { restaurant_id: params.restaurant_id } }).then((r) => r.data.data),
    staleTime: 120000,
  })

  const cur = overview.data?.current
  const prev = overview.data?.previous

  if (overview.isError) return <ErrorState onRetry={overview.refetch} />

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[20px] font-semibold tracking-[-0.015em] text-espresso">Обзор ресторанной группы</h1>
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

      {/* Needs attention + quick actions */}
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <AttentionCard query={attention} />
        <QuickActions />
      </div>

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

function AttentionCard({ query }) {
  const alerts = query.data || []
  return (
    <Card>
      <CardHeader
        title="Требует внимания"
        subtitle="Живые сигналы: просрочки, отклонения от таргетов, риски по деньгам"
      />
      {query.isLoading ? (
        <div className="space-y-2 p-6">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-11" />)}
        </div>
      ) : !alerts.length ? (
        <p className="px-6 pb-8 pt-2 text-[13.5px] text-profit">Все в порядке — критических сигналов нет.</p>
      ) : (
        <div className="max-h-[340px] divide-y divide-espresso/6 overflow-y-auto pb-2">
          {alerts.map((a, i) => (
            <Link key={i} to={a.link || '#'} className="group flex items-start gap-3 px-6 py-3 transition-colors hover:bg-cream/60">
              <span className={cn(
                'mt-0.5 h-2 w-2 shrink-0 rounded-full',
                a.severity === 'high' ? 'bg-loss' : a.severity === 'medium' ? 'bg-gold' : 'bg-stone'
              )} />
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-medium text-espresso">{a.title}</p>
                <p className="truncate text-[12.5px] text-stone">{a.message}</p>
              </div>
              <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-mist transition-transform group-hover:translate-x-0.5" />
            </Link>
          ))}
        </div>
      )}
    </Card>
  )
}

function QuickActions() {
  const actions = [
    { to: '/dashboard/expenses', label: 'Расход', icon: ArrowUpFromLine },
    { to: '/dashboard/purchases', label: 'Закупка', icon: ShoppingCart },
    { to: '/dashboard/write-offs', label: 'Списание', icon: Trash2 },
    { to: '/dashboard/events', label: 'Мероприятие', icon: CalendarRange },
    { to: '/dashboard/debts', label: 'Платеж', icon: HandCoins },
    { to: '/dashboard/inventory', label: 'Инвентаризация', icon: ClipboardList },
  ]
  return (
    <Card>
      <CardHeader title="Быстрые действия" subtitle="Ctrl+K — глобальный поиск и команды" />
      <div className="grid grid-cols-2 gap-2.5 px-6 pb-6 sm:grid-cols-3">
        {actions.map((a) => (
          <Link
            key={a.to + a.label}
            to={a.to}
            className="group flex flex-col items-center gap-2 rounded-xl border border-espresso/10 py-4 transition-all hover:border-gold/50 hover:bg-warn-soft/40"
          >
            <a.icon className="h-5 w-5 text-gold-dark" />
            <span className="text-[12.5px] font-medium text-espresso">{a.label}</span>
          </Link>
        ))}
      </div>
    </Card>
  )
}
