import { useQuery } from '@tanstack/react-query'
import { ArrowDownToLine, ArrowUpFromLine, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { Money } from '@/components/dashboard'
import { Card, CardHeader, Table, Th, Td, ErrorState, LoadingState } from '@/components/ui'
import { formatDateShort } from '@/lib/format'
import { cn } from '@/lib/utils'

const SECTIONS = {
  operating: 'Операционная деятельность',
  investing: 'Инвестиционная деятельность',
  financing: 'Финансовая деятельность',
}

export default function CashFlow() {
  const { params } = useFilters()

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['cash-flow', params],
    queryFn: () => api.get('/reports/cash-flow', { params }).then((r) => r.data.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold text-espresso">Движение денежных средств</h1>
        <p className="mt-1 text-[13.5px] text-stone">
          {data ? `${formatDateShort(data.period.from)} — ${formatDateShort(data.period.to)}` : 'Загрузка...'}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['Остаток на начало', data?.opening_balance, Wallet, false],
          ['Поступления', data?.total_inflows, ArrowDownToLine, false],
          ['Выплаты', data?.total_outflows, ArrowUpFromLine, false],
          ['Остаток на конец', data?.closing_balance, Wallet, true],
        ].map(([label, value, Icon, highlight]) => (
          <Card key={label} className={cn('p-5', highlight && 'border-gold/40 bg-warn-soft/40')}>
            <div className="flex items-center gap-2 text-[12.5px] uppercase tracking-wider text-stone">
              <Icon className="h-4 w-4 text-gold" /> {label}
            </div>
            <p className="tabular-nums mt-2 font-sans text-[24px] font-bold text-espresso">
              {isLoading ? '…' : <Money value={value} />}
            </p>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader title="Потоки по видам деятельности" />
        {isLoading ? (
          <LoadingState rows={5} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Раздел</Th>
                <Th className="text-right">Поступления</Th>
                <Th className="text-right">Выплаты</Th>
                <Th className="text-right">Чистый поток</Th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(SECTIONS).map(([key, label]) => {
                const s = data?.sections?.[key]
                return (
                  <tr key={key} className="hover:bg-cream/40">
                    <Td className="font-medium">{label}</Td>
                    <Td className="text-right text-profit"><Money value={s?.inflows} /></Td>
                    <Td className="text-right text-loss"><Money value={s?.outflows} /></Td>
                    <Td className="text-right">
                      <Money value={s?.net} className={cn('font-semibold', (s?.net ?? 0) >= 0 ? 'text-profit' : 'text-loss')} />
                    </Td>
                  </tr>
                )
              })}
              <tr className="bg-espresso/4 font-bold">
                <Td>Чистый денежный поток</Td>
                <Td className="text-right text-profit"><Money value={data?.total_inflows} /></Td>
                <Td className="text-right text-loss"><Money value={data?.total_outflows} /></Td>
                <Td className="text-right">
                  <Money
                    value={data?.net_cash_flow}
                    className={cn('font-bold', (data?.net_cash_flow ?? 0) >= 0 ? 'text-profit' : 'text-loss')}
                  />
                </Td>
              </tr>
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  )
}
