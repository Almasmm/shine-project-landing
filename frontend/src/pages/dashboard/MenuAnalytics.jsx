import { useQuery } from '@tanstack/react-query'
import {
  ResponsiveContainer, ScatterChart, Scatter, XAxis, YAxis, ZAxis, Tooltip, ReferenceLine, Cell,
} from 'recharts'
import { Star, TrendingUp, Puzzle, TrendingDown } from 'lucide-react'
import { api } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { Money } from '@/components/dashboard'
import { Card, CardHeader, Table, Th, Td, Badge, LoadingState, EmptyState } from '@/components/ui'
import { pct, number, money } from '@/lib/format'
import { cn } from '@/lib/utils'

const CLASS_META = {
  STAR: { label: 'Звезда', tone: 'green', icon: Star, hint: 'Популярно и прибыльно — берегите и продвигайте' },
  PLOWHORSE: { label: 'Рабочая лошадка', tone: 'gold', icon: TrendingUp, hint: 'Популярно, но маржа низкая — поднимите цену или снизьте себестоимость' },
  PUZZLE: { label: 'Загадка', tone: 'blue', icon: Puzzle, hint: 'Прибыльно, но продается мало — продвигайте активнее' },
  DOG: { label: 'Балласт', tone: 'red', icon: TrendingDown, hint: 'Ни продаж, ни маржи — кандидат на вывод из меню' },
}

export function MenuEngineeringTab() {
  const { params } = useFilters()

  const { data, isLoading } = useQuery({
    queryKey: ['menu-engineering', params],
    queryFn: () => api.get('/reports/menu-engineering', { params }).then((r) => r.data.data),
  })

  if (isLoading) return <Card><LoadingState rows={8} /></Card>
  if (!data?.items?.length) return <Card><EmptyState title="Недостаточно данных о продажах" /></Card>

  const byClass = (cls) => data.items.filter((i) => i.class === cls).length

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Object.entries(CLASS_META).map(([cls, meta]) => (
          <Card key={cls} className="p-4">
            <div className="flex items-center gap-2.5">
              <span className={cn('flex h-9 w-9 items-center justify-center rounded-xl',
                meta.tone === 'green' && 'bg-profit-soft text-profit',
                meta.tone === 'gold' && 'bg-warn-soft text-gold-dark',
                meta.tone === 'blue' && 'bg-[#e8eef7] text-[#3a5f9f]',
                meta.tone === 'red' && 'bg-loss-soft text-loss')}>
                <meta.icon className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="text-[14px] font-semibold text-espresso">{meta.label} · {byClass(cls)}</p>
                <p className="text-[11.5px] leading-tight text-stone">{meta.hint}</p>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <MatrixChart data={data} />

      <Card>
        <CardHeader title="Menu Engineering" subtitle="Классификация по популярности (кол-во) и прибыли с порции" />
        <Table>
          <thead>
            <tr>
              <Th>Блюдо</Th>
              <Th>Класс</Th>
              <Th className="text-right">Продано</Th>
              <Th className="text-right">Выручка</Th>
              <Th className="text-right">Food Cost</Th>
              <Th className="text-right">Валовая прибыль</Th>
              <Th className="text-right">Прибыль/порция</Th>
              <Th className="text-right">Маржа</Th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((i) => {
              const meta = CLASS_META[i.class]
              return (
                <tr key={i.id} className="hover:bg-cream/50">
                  <Td className="font-medium">{i.name}</Td>
                  <Td><Badge tone={meta.tone}>{meta.label}</Badge></Td>
                  <Td className="tabular-nums text-right">{number(i.quantity)}</Td>
                  <Td className="text-right"><Money value={i.revenue} /></Td>
                  <Td className="text-right text-stone"><Money value={i.food_cost} /></Td>
                  <Td className="text-right text-profit"><Money value={i.gross_profit} /></Td>
                  <Td className="text-right"><Money value={i.unit_profit} compact={false} /></Td>
                  <Td className="tabular-nums text-right">{pct(i.margin_percent)}</Td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      </Card>
    </div>
  )
}

export function VarianceTab() {
  const { params } = useFilters()

  const { data, isLoading } = useQuery({
    queryKey: ['food-cost-variance', params],
    queryFn: () => api.get('/reports/food-cost-variance', { params }).then((r) => r.data.data),
  })

  if (isLoading) return <Card><LoadingState rows={8} /></Card>

  const t = data?.totals

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <p className="text-[12.5px] uppercase tracking-wider text-stone">Теоретический расход</p>
          <p className="tabular-nums mt-1.5 text-2xl font-bold text-espresso"><Money value={t?.theoretical_value} /></p>
          <p className="mt-1 text-[12px] text-mist">по рецептурам проданных блюд</p>
        </Card>
        <Card className="p-5">
          <p className="text-[12.5px] uppercase tracking-wider text-stone">Фактический расход</p>
          <p className="tabular-nums mt-1.5 text-2xl font-bold text-espresso"><Money value={t?.actual_value} /></p>
          <p className="mt-1 text-[12px] text-mist">по складскому журналу (продажи + списания)</p>
        </Card>
        <Card className={cn('p-5', (t?.variance_value ?? 0) > 0 && 'border-loss/30 bg-loss-soft/40')}>
          <p className="text-[12.5px] uppercase tracking-wider text-stone">Variance</p>
          <p className={cn('tabular-nums mt-1.5 text-2xl font-bold', (t?.variance_value ?? 0) > 0 ? 'text-loss' : 'text-profit')}>
            <Money value={t?.variance_value} signed />
          </p>
          <p className="mt-1 text-[12px] text-mist">перерасход = потери, ошибки порций, недоучет</p>
        </Card>
      </div>

      <Card>
        <CardHeader title="Расхождения по продуктам" subtitle="Отсортировано по стоимости расхождения" />
        {!data?.rows?.length ? (
          <EmptyState title="Расхождений не найдено" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Продукт</Th>
                <Th className="text-right">Теоретически</Th>
                <Th className="text-right">Фактически</Th>
                <Th className="text-right">Расхождение</Th>
                <Th className="text-right">Сумма</Th>
                <Th className="text-right">%</Th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.product_id} className="hover:bg-cream/50">
                  <Td className="font-medium">{r.name}</Td>
                  <Td className="tabular-nums text-right text-stone">{number(r.theoretical_qty)} {r.unit}</Td>
                  <Td className="tabular-nums text-right">{number(r.actual_qty)} {r.unit}</Td>
                  <Td className={cn('tabular-nums text-right font-medium', r.variance_qty > 0 ? 'text-loss' : 'text-profit')}>
                    {r.variance_qty > 0 ? '+' : ''}{number(r.variance_qty)} {r.unit}
                  </Td>
                  <Td className="text-right">
                    <Money value={r.variance_value} signed className={r.variance_value > 0 ? 'font-semibold text-loss' : 'font-semibold text-profit'} />
                  </Td>
                  <Td className="tabular-nums text-right text-stone">{r.variance_percent !== null ? pct(r.variance_percent) : '—'}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  )
}

const CLASS_COLORS = { STAR: '#1f7a4d', PLOWHORSE: '#996a1f', PUZZLE: '#3d5e8c', DOG: '#b3382e' }

function MatrixTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div className="rounded-lg bg-white px-3 py-2.5 shadow-pop">
      <p className="text-[12.5px] font-semibold text-espresso">{d.name}</p>
      <div className="mt-1 space-y-0.5 text-[12px] text-walnut">
        <p>Продано: <span className="tabular-nums font-medium">{number(d.quantity)}</span></p>
        <p>Выручка: <span className="tabular-nums font-medium">{money(d.revenue, { compact: true })}</span></p>
        <p>Food Cost: <span className="tabular-nums font-medium">{money(d.food_cost, { compact: true })}</span></p>
        <p>Маржа: <span className="tabular-nums font-medium">{pct(d.margin_percent)}</span></p>
      </div>
    </div>
  )
}

function MatrixChart({ data }) {
  if (!data?.items?.length || !data.medians) return null
  const m = data.medians

  return (
    <Card>
      <CardHeader
        title="Матрица меню"
        subtitle="Горизонталь — популярность (продано порций), вертикаль — прибыль с порции. Линии — медианы."
      />
      <div className="px-3 pb-4">
        <ResponsiveContainer width="100%" height={320}>
          <ScatterChart margin={{ top: 16, right: 24, bottom: 8, left: 8 }}>
            <XAxis
              type="number" dataKey="quantity" name="Продано"
              tick={{ fontSize: 11, fill: '#6f6d66' }} axisLine={false} tickLine={false}
            />
            <YAxis
              type="number" dataKey="unit_profit" name="Прибыль/порция"
              tickFormatter={(v) => money(v, { compact: true }).replace(' ₸', '')}
              tick={{ fontSize: 11, fill: '#6f6d66' }} axisLine={false} tickLine={false} width={64}
            />
            <ZAxis type="number" dataKey="revenue" range={[40, 320]} />
            <ReferenceLine x={m.quantity} stroke="#d8d6d0" strokeDasharray="4 4" />
            <ReferenceLine y={m.unit_profit} stroke="#d8d6d0" strokeDasharray="4 4" />
            <Tooltip content={<MatrixTooltip />} cursor={{ strokeDasharray: '3 3', stroke: '#d8d6d0' }} />
            <Scatter data={data.items} fillOpacity={0.75}>
              {data.items.map((d) => (
                <Cell key={d.id} fill={CLASS_COLORS[d.class] || '#6f6d66'} />
              ))}
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
        <div className="flex flex-wrap justify-center gap-4 pt-1 text-[11.5px] text-stone">
          {Object.entries(CLASS_META).map(([cls, meta]) => (
            <span key={cls} className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: CLASS_COLORS[cls] }} />
              {meta.label}
            </span>
          ))}
        </div>
      </div>
    </Card>
  )
}
