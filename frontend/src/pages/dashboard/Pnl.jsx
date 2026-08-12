import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { Money, PctChange } from '@/components/dashboard'
import { Card, CardHeader, Table, Th, Td, ErrorState, LoadingState, Dialog, EmptyState } from '@/components/ui'
import ExportButton from '@/components/ExportButton'
import { formatDate } from '@/lib/format'
import { pct, delta, formatDateShort } from '@/lib/format'
import { cn } from '@/lib/utils'

const ROWS = [
  ['gross_revenue', 'Валовая выручка', 'plain'],
  ['discounts', '− Скидки', 'minus'],
  ['refunds', '− Возвраты', 'minus'],
  ['revenue', '= Чистая выручка', 'total'],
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

const DRILLABLE = ['revenue', 'cogs', 'payroll', 'rent', 'utilities', 'marketing', 'other_expenses', 'taxes']

export default function Pnl() {
  const { params } = useFilters()
  const [drill, setDrill] = useState(null)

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
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-serif text-[30px] font-medium text-espresso">Отчет о прибылях и убытках</h1>
            <p className="mt-1 text-[13.5px] text-stone">
              {data
                ? `Управленческий P&L · ${formatDateShort(data.period.from)} — ${formatDateShort(data.period.to)}`
                : 'Загрузка...'}
            </p>
          </div>
          <ExportButton dataset="pnl" />
        </div>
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
                    onClick={() => DRILLABLE.includes(key) && setDrill({ line: key, label })}
                    className={cn(
                      'hover:bg-cream/40',
                      DRILLABLE.includes(key) && 'cursor-pointer',
                      style === 'total' && 'bg-cream/60 font-semibold',
                      style === 'grand' && 'bg-espresso/4 font-bold'
                    )}
                  >
                    <Td className={cn(style === 'minus' && 'pl-8 text-walnut/85')}>
                      {label}
                      {DRILLABLE.includes(key) && <span className="ml-2 text-[11px] text-gold-dark">развернуть</span>}
                    </Td>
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

      {drill && <DrillDownDialog drill={drill} params={params} onClose={() => setDrill(null)} />}
    </div>
  )
}

function DrillDownDialog({ drill, params, onClose }) {
  const { data, isLoading } = useQuery({
    queryKey: ['pnl-details', drill.line, params],
    queryFn: () => api.get('/reports/pnl-details', { params: { ...params, line: drill.line } }).then((r) => r.data.data),
  })

  return (
    <Dialog open onOpenChange={onClose} title={`Расшифровка: ${drill.label.replace(/^[−=] /, '')}`} description="Первичные операции, из которых сложилась сумма" wide>
      {isLoading ? (
        <LoadingState rows={6} />
      ) : !data?.length ? (
        <EmptyState title="Операций за период нет" />
      ) : (
        <div className="max-h-[55vh] overflow-y-auto rounded-xl border border-espresso/8">
          <Table>
            <thead>
              <tr><Th>Дата</Th><Th>Описание</Th><Th>Контрагент / ресторан</Th><Th className="text-right">Сумма</Th></tr>
            </thead>
            <tbody>
              {data.map((row, i) => (
                <tr key={i} className="hover:bg-cream/40">
                  <Td className="whitespace-nowrap">{formatDate(row.date)}</Td>
                  <Td className="max-w-[300px] truncate">{row.description}</Td>
                  <Td className="text-stone">{row.counterparty}</Td>
                  <Td className="text-right font-medium"><Money value={row.amount} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </Dialog>
  )
}
