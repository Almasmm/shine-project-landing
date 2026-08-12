import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts'
import { BarChart3, Waves, Receipt, Boxes, Trash2, Wallet, CalendarRange, ArrowRight } from 'lucide-react'
import { api } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { ChartCard, ChartTooltip, Money } from '@/components/dashboard'
import { Card, CardHeader, Table, Th, Td, ErrorState } from '@/components/ui'
import ExportButton from '@/components/ExportButton'
import { money, pct } from '@/lib/format'
import { CHART_COLORS, cn } from '@/lib/utils'

const REPORT_LINKS = [
  { to: '/dashboard/pnl', label: 'P&L', description: 'Прибыли и убытки по статьям', icon: BarChart3 },
  { to: '/dashboard/cash-flow', label: 'Движение денег', description: 'Потоки по видам деятельности', icon: Waves },
  { to: '/dashboard/sales', label: 'Продажи', description: 'Выручка, чеки, топ блюд', icon: Receipt },
  { to: '/dashboard/inventory', label: 'Склад', description: 'Остатки и движения', icon: Boxes },
  { to: '/dashboard/write-offs', label: 'Списания', description: 'Потери по причинам', icon: Trash2 },
  { to: '/dashboard/payroll', label: 'Зарплаты', description: 'ФОТ и выплаты', icon: Wallet },
  { to: '/dashboard/events', label: 'Мероприятия', description: 'Воронка заявок', icon: CalendarRange },
]

export default function Reports() {
  const { params } = useFilters()
  const [metric, setMetric] = useState('revenue')

  const comparison = useQuery({
    queryKey: ['comparison', params],
    queryFn: () => api.get('/reports/comparison', { params }).then((r) => r.data.data),
  })

  const inventoryValue = useQuery({
    queryKey: ['inventory-value', params.restaurant_id],
    queryFn: () => api.get('/reports/inventory-value', { params }).then((r) => r.data.data),
  })

  if (comparison.isError) return <ErrorState onRetry={comparison.refetch} />

  const METRICS = {
    revenue: ['Выручка', (r) => r.revenue, (v) => money(v, { compact: true })],
    profit: ['Прибыль', (r) => r.profit, (v) => money(v, { compact: true })],
    margin: ['Маржа %', (r) => r.margin, (v) => pct(v)],
    food_cost_percent: ['Food Cost %', (r) => r.food_cost_percent, (v) => pct(v)],
    payroll_percent: ['ФОТ %', (r) => r.payroll_percent, (v) => pct(v)],
    average_check: ['Средний чек', (r) => r.average_check, (v) => money(v, { compact: true })],
    write_offs_percent: ['Списания %', (r) => r.write_offs_percent, (v) => pct(v)],
  }
  const [label, getter, fmt] = METRICS[metric]
  const chartData = (comparison.data || []).map((r) => ({ name: r.name, value: getter(r) }))

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-serif text-[30px] font-medium text-espresso">Отчеты</h1>
            <p className="mt-1 text-[13.5px] text-stone">Сравнение ресторанов и переходы к детальным отчетам</p>
          </div>
          <ExportButton dataset="restaurants" label="Экспорт сравнения" />
        </div>
      </div>

      {/* Comparison */}
      <ChartCard
        title="Сравнение ресторанов"
        subtitle="Выберите метрику, чтобы увидеть сильные и слабые точки группы"
        loading={comparison.isLoading}
        height={340}
        action={
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(METRICS).map(([key, [l]]) => (
              <button
                key={key}
                onClick={() => setMetric(key)}
                className={cn(
                  'cursor-pointer rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors',
                  metric === key ? 'border-gold bg-warn-soft text-gold-dark' : 'border-espresso/12 text-stone hover:text-espresso'
                )}
              >
                {l}
              </button>
            ))}
          </div>
        }
      >
        <ResponsiveContainer width="100%" height={310}>
          <BarChart data={chartData} margin={{ top: 20, right: 10, left: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(43,33,26,0.07)" vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#4a3a2d' }} axisLine={false} tickLine={false} />
            <YAxis tickFormatter={(v) => (metric.includes('percent') || metric === 'margin' ? `${v}%` : money(v, { compact: true }).replace(' ₸', ''))} tick={{ fontSize: 11.5, fill: '#8a8377' }} axisLine={false} tickLine={false} width={70} />
            <Tooltip content={<ChartTooltip formatter={fmt} />} />
            <Bar dataKey="value" name={label} fill={CHART_COLORS.gold} radius={[6, 6, 0, 0]} maxBarSize={56} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <div className="grid gap-6 xl:grid-cols-3">
        {/* Inventory value */}
        <Card>
          <CardHeader title="Стоимость запасов" subtitle="По складам, в текущих средних ценах" />
          <div className="space-y-3 px-6 pb-6">
            {(inventoryValue.data?.by_warehouse || []).map((w) => (
              <div key={w.warehouse} className="flex items-center justify-between text-[13.5px]">
                <span className="text-walnut">{w.warehouse}</span>
                <Money value={w.value} className="font-medium" />
              </div>
            ))}
            <div className="flex items-center justify-between border-t border-espresso/10 pt-3 text-[14px] font-bold">
              <span>Итого</span>
              <Money value={inventoryValue.data?.total} />
            </div>
          </div>
        </Card>

        {/* Report links */}
        <Card className="xl:col-span-2">
          <CardHeader title="Детальные отчеты" subtitle="Все отчеты учитывают выбранный ресторан и период" />
          <div className="grid gap-2 px-4 pb-5 sm:grid-cols-2">
            {REPORT_LINKS.map((r) => (
              <Link
                key={r.to}
                to={r.to}
                className="group flex items-center gap-3.5 rounded-xl px-4 py-3.5 transition-colors hover:bg-cream"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cream group-hover:bg-white">
                  <r.icon className="h-4.5 w-4.5 text-gold-dark" />
                </span>
                <div className="flex-1">
                  <p className="text-[13.5px] font-semibold text-espresso">{r.label}</p>
                  <p className="text-[12px] text-stone">{r.description}</p>
                </div>
                <ArrowRight className="h-4 w-4 text-mist transition-transform group-hover:translate-x-0.5 group-hover:text-gold-dark" />
              </Link>
            ))}
          </div>
          <p className="px-6 pb-5 text-[12px] text-mist">
            Экспорт в Excel и PDF — в планах: архитектура отчетов готова к подключению выгрузки.
          </p>
        </Card>
      </div>

      {/* Comparison table */}
      <Card>
        <CardHeader title="Сводная таблица" />
        <Table>
          <thead>
            <tr>
              <Th>Ресторан</Th>
              <Th className="text-right">Выручка</Th>
              <Th className="text-right">Прибыль</Th>
              <Th className="text-right">Маржа</Th>
              <Th className="text-right">Food Cost %</Th>
              <Th className="text-right">ФОТ %</Th>
              <Th className="text-right">Ср. чек</Th>
              <Th className="text-right">Списания %</Th>
            </tr>
          </thead>
          <tbody>
            {(comparison.data || []).map((r) => (
              <tr key={r.id} className="hover:bg-cream/50">
                <Td className="font-medium">{r.name}</Td>
                <Td className="text-right"><Money value={r.revenue} /></Td>
                <Td className="text-right">
                  <Money value={r.profit} className={r.profit >= 0 ? 'font-semibold text-profit' : 'font-semibold text-loss'} />
                </Td>
                <Td className="tabular-nums text-right">{pct(r.margin)}</Td>
                <Td className={cn('tabular-nums text-right', r.food_cost_percent > 40 && 'font-semibold text-loss')}>{pct(r.food_cost_percent)}</Td>
                <Td className="tabular-nums text-right">{pct(r.payroll_percent)}</Td>
                <Td className="text-right"><Money value={r.average_check} compact={false} /></Td>
                <Td className={cn('tabular-nums text-right', r.write_offs_percent > 2 && 'font-semibold text-loss')}>{pct(r.write_offs_percent)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  )
}
