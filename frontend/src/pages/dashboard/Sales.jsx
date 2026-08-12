import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  PieChart, Pie, Cell, Legend,
} from 'recharts'
import { api } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { KpiCard, ChartCard, ChartTooltip, Money } from '@/components/dashboard'
import { Card, CardHeader, Table, Th, Td, ErrorState, EmptyState } from '@/components/ui'
import { money, formatDateShort, number } from '@/lib/format'
import { SERIES, CHART_COLORS, cn } from '@/lib/utils'
import OrdersTab from './OrdersTab'

const PAYMENT_LABELS = { cash: 'Наличные', card: 'Карта', online: 'Онлайн' }

export default function Sales() {
  const { params } = useFilters()
  const [tab, setTab] = useState('analytics')

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['sales', params],
    queryFn: () => api.get('/dashboard/sales', { params }).then((r) => r.data.data),
    enabled: tab === 'analytics',
  })

  if (tab === 'orders') {
    return (
      <div className="space-y-6">
        <SalesHeader tab={tab} setTab={setTab} />
        <OrdersTab />
      </div>
    )
  }

  if (isError) return <ErrorState onRetry={refetch} />

  const cur = data?.kpis?.current
  const prev = data?.kpis?.previous
  const a = data?.analytics

  return (
    <div className="space-y-6">
      <SalesHeader tab={tab} setTab={setTab} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-7">
        <KpiCard label="Выручка" value={cur?.revenue} previous={prev?.revenue} loading={isLoading} />
        <KpiCard label="Заказы" value={cur?.orders} previous={prev?.orders} format="number" loading={isLoading} />
        <KpiCard label="Средний чек" value={cur?.average_check} previous={prev?.average_check} loading={isLoading} />
        <KpiCard label="Гости" value={cur?.guests} previous={prev?.guests} format="number" loading={isLoading} />
        <KpiCard label="Выручка на гостя" value={cur?.revenue_per_guest} previous={prev?.revenue_per_guest} loading={isLoading} />
        <KpiCard label="Скидки" value={cur?.discounts} previous={prev?.discounts} invert loading={isLoading} />
        <KpiCard label="Возвраты" value={cur?.refunds} previous={prev?.refunds} invert loading={isLoading} />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard title="Выручка по дням" loading={isLoading}>
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={a?.by_day || []} margin={{ top: 10, right: 10, left: 10 }}>
              <defs>
                <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={CHART_COLORS.gold} stopOpacity={0.3} />
                  <stop offset="100%" stopColor={CHART_COLORS.gold} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(43,33,26,0.07)" vertical={false} />
              <XAxis dataKey="date" tickFormatter={formatDateShort} tick={{ fontSize: 11.5, fill: '#8a8377' }} axisLine={false} tickLine={false} minTickGap={40} />
              <YAxis tickFormatter={(v) => money(v, { compact: true }).replace(' ₸', '')} tick={{ fontSize: 11.5, fill: '#8a8377' }} axisLine={false} tickLine={false} width={70} />
              <Tooltip content={<ChartTooltip />} labelFormatter={formatDateShort} />
              <Area dataKey="revenue" name="Выручка" stroke={CHART_COLORS.gold} strokeWidth={2} fill="url(#gold)" />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Заказы по часам" subtitle="Когда гости приходят чаще всего" loading={isLoading}>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={a?.by_hour || []} margin={{ top: 10, right: 10, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(43,33,26,0.07)" vertical={false} />
              <XAxis dataKey="hour" tickFormatter={(h) => `${h}:00`} tick={{ fontSize: 11.5, fill: '#8a8377' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11.5, fill: '#8a8377' }} axisLine={false} tickLine={false} width={45} />
              <Tooltip content={<ChartTooltip formatter={(v) => number(v)} />} labelFormatter={(h) => `${h}:00`} />
              <Bar dataKey="orders" name="Заказы" fill={CHART_COLORS.gold} radius={[4, 4, 0, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Выручка по ресторанам" loading={isLoading}>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={a?.by_restaurant || []} layout="vertical" margin={{ top: 5, right: 20, left: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(43,33,26,0.07)" horizontal={false} />
              <XAxis type="number" tickFormatter={(v) => money(v, { compact: true }).replace(' ₸', '')} tick={{ fontSize: 11.5, fill: '#8a8377' }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 12.5, fill: '#4a3a2d' }} axisLine={false} tickLine={false} width={100} />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="revenue" name="Выручка" fill={CHART_COLORS.gold} radius={[0, 4, 4, 0]} maxBarSize={20} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Способы оплаты" loading={isLoading}>
          <ResponsiveContainer width="100%" height={280}>
            <PieChart>
              <Pie
                data={(a?.by_payment_method || []).map((p) => ({ ...p, name: PAYMENT_LABELS[p.method] || p.method }))}
                dataKey="revenue"
                nameKey="name"
                innerRadius={65}
                outerRadius={100}
                paddingAngle={2}
                strokeWidth={2}
                stroke="#ffffff"
              >
                {(a?.by_payment_method || []).map((_, i) => (
                  <Cell key={i} fill={SERIES[i % SERIES.length]} />
                ))}
              </Pie>
              <Tooltip content={<ChartTooltip />} />
              <Legend iconType="circle" iconSize={9} wrapperStyle={{ fontSize: 12.5 }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Топ блюд" subtitle="За последние 120 дней (по данным чеков)" />
          {a?.top_dishes?.length ? (
            <Table>
              <thead>
                <tr>
                  <Th>Блюдо</Th>
                  <Th className="text-right">Продано</Th>
                  <Th className="text-right">Выручка</Th>
                </tr>
              </thead>
              <tbody>
                {a.top_dishes.map((d, i) => (
                  <tr key={d.name} className="hover:bg-cream/50">
                    <Td>
                      <span className="mr-2.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-cream text-[11.5px] font-semibold text-walnut">
                        {i + 1}
                      </span>
                      {d.name}
                    </Td>
                    <Td className="text-right tabular-nums">{number(d.quantity)}</Td>
                    <Td className="text-right font-medium"><Money value={d.revenue} /></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <EmptyState title="Нет данных о блюдах" />
          )}
        </Card>

        <Card>
          <CardHeader title="Выручка по категориям меню" />
          {a?.by_category?.length ? (
            <div className="px-6 pb-6 pt-2">
              {a.by_category.map((c) => {
                const max = Math.max(...a.by_category.map((x) => x.revenue))
                return (
                  <div key={c.name} className="py-2">
                    <div className="mb-1 flex justify-between text-[13px]">
                      <span className="text-walnut">{c.name}</span>
                      <span className="tabular-nums font-medium text-espresso">{money(c.revenue, { compact: true })}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-cream">
                      <div className="h-full rounded-full bg-gold" style={{ width: `${(c.revenue / max) * 100}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <EmptyState title="Нет данных по категориям" />
          )}
        </Card>
      </div>
    </div>
  )
}

function SalesHeader({ tab, setTab }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[20px] font-semibold tracking-[-0.015em] text-espresso">Продажи</h1>
        <p className="mt-1 text-[13.5px] text-stone">Выручка, аналитика и работа с чеками</p>
      </div>
      <div className="flex rounded-lg border border-espresso/12 bg-white p-0.5">
        {[
          ['analytics', 'Аналитика'],
          ['orders', 'Чеки'],
        ].map(([value, label]) => (
          <button
            key={value}
            onClick={() => setTab(value)}
            className={cn(
              'cursor-pointer rounded-md px-4 py-2 text-[13px] font-medium transition-colors',
              tab === value ? 'bg-espresso text-ivory' : 'text-stone hover:text-espresso'
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}
