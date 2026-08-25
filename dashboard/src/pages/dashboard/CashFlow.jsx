import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowDownToLine, ArrowUpFromLine, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { Money } from '@/components/dashboard'
import { Card, CardHeader, Table, Th, Td, ErrorState, LoadingState, Segmented } from '@/components/ui'
import ExportButton from '@/components/ExportButton'
import { formatDateShort } from '@/lib/format'
import { cn } from '@/lib/utils'

function ForecastCard() {
  const [days, setDays] = useState(14)
  const { data, isLoading } = useQuery({
    queryKey: ['cash-forecast', days],
    queryFn: () => api.get('/reports/cash-forecast', { params: { days } }).then((r) => r.data.data),
  })

  const rows = data ? [
    ['Деньги сейчас (все счета)', data.current_cash, false],
    ['+ Прогноз выручки (средняя за 28 дней)', data.projected_sales, false],
    ['+ Дебиторка к получению', data.receivables_due, false],
    ['+ Ожидаемые оплаты мероприятий', data.event_inflow, false],
    ['− Счета поставщиков к оплате', -data.payables_due, true],
    ['− Зарплаты к выплате', -data.pending_payroll, true],
    ['− Одобренные неоплаченные расходы', -data.approved_unpaid_expenses, true],
    ['− Регулярные платежи (аренда, связь...)', -data.recurring_expenses, true],
  ] : []

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3 px-6 pt-5">
        <div>
          <h3 className="font-sans text-[15px] font-semibold text-espresso">Прогноз денежных средств</h3>
          <p className="mt-0.5 text-[13px] text-stone">Из текущих остатков, долгов, зарплат и регулярных платежей</p>
        </div>
        <Segmented
          size="sm"
          value={days}
          onChange={setDays}
          options={[7, 14, 30].map((d) => [d, `${d} дней`])}
        />
      </div>
      <div className="grid gap-6 p-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-1.5">
          {isLoading ? <p className="text-[13px] text-stone">Загрузка...</p> : rows.map(([label, value]) => (
            <div key={label} className="flex justify-between border-b border-espresso/5 py-1.5 text-[13.5px]">
              <span className="text-walnut">{label}</span>
              <Money value={value} className={cn('font-medium', value < 0 && 'text-loss')} />
            </div>
          ))}
        </div>
        <div className={cn(
          'flex flex-col justify-center rounded-2xl p-6 text-center',
          (data?.projected_closing_balance ?? 0) >= 0 ? 'bg-profit-soft' : 'bg-loss-soft'
        )}>
          <p className="text-[12px] uppercase tracking-wider text-stone">Прогнозный остаток через {days} дней</p>
          <p className={cn('tabular-nums mt-2 text-3xl font-bold', (data?.projected_closing_balance ?? 0) >= 0 ? 'text-profit' : 'text-loss')}>
            {isLoading ? '…' : <Money value={data?.projected_closing_balance} />}
          </p>
          {(data?.projected_closing_balance ?? 0) < 0 && (
            <p className="mt-2 text-[12.5px] text-loss">Потребуется финансирование или перенос платежей</p>
          )}
        </div>
      </div>
    </Card>
  )
}

const SECTIONS = {
  operating: 'Операционная деятельность',
  investing: 'Инвестиционная деятельность',
  financing: 'Финансовая деятельность',
}

export default function CashFlow({ embedded = false }) {
  const { params } = useFilters()

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['cash-flow', params],
    queryFn: () => api.get('/reports/cash-flow', { params }).then((r) => r.data.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          {embedded ? (
            <p className="text-[13.5px] text-stone">
              {data ? `${formatDateShort(data.period.from)} — ${formatDateShort(data.period.to)}` : 'Загрузка...'}
            </p>
          ) : (
            <div>
              <h1 className="font-serif text-[30px] font-medium text-espresso">Движение денежных средств</h1>
              <p className="mt-1 text-[13.5px] text-stone">
                {data ? `${formatDateShort(data.period.from)} — ${formatDateShort(data.period.to)}` : 'Загрузка...'}
              </p>
            </div>
          )}
          <ExportButton dataset="cash-flow" />
        </div>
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

      <ForecastCard />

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
