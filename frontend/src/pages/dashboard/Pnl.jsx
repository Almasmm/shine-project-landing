import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { Money, PctChange } from '@/components/dashboard'
import { Card, CardHeader, Table, Th, Td, ErrorState, LoadingState } from '@/components/ui'
import { pct, delta, formatDateShort } from '@/lib/format'
import { cn } from '@/lib/utils'

const ROWS = [
  ['revenue', 'Выручка', 'plain'],
  ['cogs', '− Себестоимость (COGS)', 'minus'],
  ['gross_profit', '= Валовая прибыль', 'total'],
  ['payroll', '− Фонд оплаты труда', 'minus'],
  ['rent', '− Аренда', 'minus'],
  ['utilities', '− Коммунальные услуги', 'minus'],
  ['marketing', '− Маркетинг', 'minus'],
  ['other_expenses', '− Прочие операционные расходы', 'minus'],
  ['ebitda', '= EBITDA', 'total'],
  ['taxes', '− Налоги', 'minus'],
  ['net_profit', '= Чистая прибыль', 'grand'],
]

export default function Pnl() {
  const { params } = useFilters()

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['pnl', params],
    queryFn: () => api.get('/reports/pnl', { params }).then((r) => r.data.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  const cur = data?.current
  const prev = data?.previous
  const revenue = cur?.revenue || 0

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold text-espresso">Отчет о прибылях и убытках</h1>
        <p className="mt-1 text-[13.5px] text-stone">
          {data
            ? `Управленческий P&L · ${formatDateShort(data.period.from)} — ${formatDateShort(data.period.to)}`
            : 'Загрузка...'}
        </p>
      </div>

      <Card>
        <CardHeader title="P&L" subtitle="Сумма · % от выручки · сравнение с прошлым периодом" />
        {isLoading ? (
          <LoadingState rows={10} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Статья</Th>
                <Th className="text-right">Сумма</Th>
                <Th className="text-right">% выручки</Th>
                <Th className="text-right">Прошлый период</Th>
                <Th className="text-right">Изменение</Th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map(([key, label, style]) => {
                const value = cur?.[key] ?? 0
                const prevValue = prev?.[key] ?? 0
                const isProfitRow = ['gross_profit', 'ebitda', 'net_profit'].includes(key)
                return (
                  <tr
                    key={key}
                    className={cn(
                      'hover:bg-cream/40',
                      style === 'total' && 'bg-cream/60 font-semibold',
                      style === 'grand' && 'bg-espresso/4 font-bold'
                    )}
                  >
                    <Td className={cn(style === 'minus' && 'pl-8 text-walnut/85')}>{label}</Td>
                    <Td className="text-right">
                      <Money
                        value={value}
                        className={cn(
                          isProfitRow && value >= 0 && 'text-profit',
                          isProfitRow && value < 0 && 'text-loss'
                        )}
                      />
                    </Td>
                    <Td className="tabular-nums text-right text-stone">
                      {revenue > 0 ? pct((value / revenue) * 100) : '—'}
                    </Td>
                    <Td className="text-right text-stone"><Money value={prevValue} /></Td>
                    <Td className="text-right">
                      <PctChange value={delta(value, prevValue)} />
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  )
}
