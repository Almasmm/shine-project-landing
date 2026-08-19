import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { HandCoins } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { useAuth } from '@/context/AuthContext'
import { Money } from '@/components/dashboard'
import {
  Card, Table, Th, Td, Button, Input, Select, Field, Dialog, Badge,
  LoadingState, EmptyState, ErrorState,
} from '@/components/ui'
import { formatDate, money } from '@/lib/format'
import { tr } from '@/lib/i18n'
import { EVENT_TYPES } from '@/lib/utils'

/*
 * Ведомость поваров (§11.5 ТЗ): «повара получают сдельно — ставка за
 * одного гостя».
 *
 * До этого сумма считалась только внутри отчета банкета и в расходы сети
 * не попадала: выплатить поваров было нечем, и главная цифра бизнеса
 * тихо завышалась. Выплата за месяц проводится одной операцией по кассе
 * ресторана и закрывает конкретные банкеты — повторно они не начислятся.
 */
export default function CookPayouts() {
  const { params } = useFilters()
  const { can } = useAuth()
  const qc = useQueryClient()
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const [payOpen, setPayOpen] = useState(false)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['cook-payouts', month, params.restaurant_id],
    queryFn: () =>
      api.get('/cook-payouts', { params: { month, restaurant_id: params.restaurant_id } }).then((r) => r.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  const summary = data?.summary

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-4 px-6 pb-2 pt-5">
        <Field label="Месяц" className="w-44">
          <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </Field>
        {summary && (
          <p className="text-[13px] text-stone">
            Банкетов: <b>{summary.events}</b> · гостей: <b>{summary.guests}</b> · начислено:{' '}
            <b>{money(summary.accrued)}</b> · к выплате:{' '}
            <b className={summary.unpaid > 0 ? 'text-gold-dark' : 'text-profit'}>{money(summary.unpaid)}</b>
          </p>
        )}
        {can('manage_payroll') && summary?.unpaid > 0 && (
          <Button variant="gold" className="ml-auto" onClick={() => setPayOpen(true)}>
            <HandCoins className="h-4 w-4" /> Выплатить поварам
          </Button>
        )}
      </div>

      {isLoading ? (
        <LoadingState rows={6} />
      ) : !data?.data?.length ? (
        <EmptyState
          title={tr('Банкетов за месяц нет')}
          description="В ведомость попадают подтвержденные и проведенные мероприятия месяца."
        />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{tr('Мероприятие')}</Th>
              <Th>{tr('Ресторан')}</Th>
              <Th className="text-right">{tr('Мест')}</Th>
              <Th className="text-right">{tr('Ставка за гостя')}</Th>
              <Th className="text-right">{tr('Начислено')}</Th>
              <Th>{tr('Статус')}</Th>
            </tr>
          </thead>
          <tbody>
            {data.data.map((row) => (
              <tr key={row.event_booking_id} className="hover:bg-cream/50">
                <Td>
                  <p className="font-medium text-espresso">{formatDate(row.date)}</p>
                  <p className="text-[12px] text-mist">
                    {row.public_id} · {tr(EVENT_TYPES[row.event_type] || row.event_type)}
                  </p>
                </Td>
                <Td className="text-stone">{row.restaurant}</Td>
                <Td className="tabular-nums text-right">{row.guests}</Td>
                <Td className="tabular-nums text-right"><Money value={row.rate_per_guest} /></Td>
                <Td className="tabular-nums text-right font-medium"><Money value={row.amount} /></Td>
                <Td>
                  <Badge tone={row.paid_at ? 'green' : 'gold'}>
                    {tr(row.paid_at ? 'Выплачено' : 'К выплате')}
                  </Badge>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      {payOpen && (
        <CookPayDialog
          month={month}
          unpaid={summary?.unpaid}
          onClose={() => setPayOpen(false)}
          onDone={() => {
            setPayOpen(false)
            qc.invalidateQueries({ queryKey: ['cook-payouts'] })
            qc.invalidateQueries({ queryKey: ['transactions'] })
            qc.invalidateQueries({ queryKey: ['finance-kpis'] })
          }}
        />
      )}
    </Card>
  )
}

function CookPayDialog({ month, unpaid, onClose, onDone }) {
  const [accountId, setAccountId] = useState('')
  const [restaurantId, setRestaurantId] = useState('')

  const { data: accounts } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => api.get('/accounts').then((r) => r.data.data),
    staleTime: 300000,
  })

  const { data: restaurants } = useQuery({
    queryKey: ['restaurants-list'],
    queryFn: () => api.get('/restaurants').then((r) => r.data.data),
    staleTime: 300000,
  })

  const pay = useMutation({
    mutationFn: () =>
      api.post('/cook-payouts/pay', {
        month,
        restaurant_id: Number(restaurantId),
        account_id: Number(accountId),
      }),
    onSuccess: (res) => {
      toast.success(`Выплачено ${money(res.data.data.amount)} — расход проведен по счету`)
      onDone()
    },
    onError: (e) => {
      const err = apiError(e)
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
  })

  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Выплата поварам"
      description={`Ставка за гостя по всем неоплаченным банкетам ${month}. К выплате по сети — ${money(unpaid)}. Создастся расходная операция по кассе ресторана.`}
    >
      <div className="space-y-4">
        {/* Касса и ведомость ведутся по ресторану — выплата тоже */}
        <Field label="Ресторан" required>
          <Select value={restaurantId} onChange={(e) => setRestaurantId(e.target.value)}>
            <option value="">{tr('Выберите ресторан')}</option>
            {(restaurants || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
        </Field>
        <Field label="Счет выплаты" required>
          <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">{tr('Выберите счет')}</option>
            {(accounts || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>{tr('Отмена')}</Button>
          <Button
            variant="gold"
            disabled={!accountId || !restaurantId}
            loading={pay.isPending}
            onClick={() => pay.mutate()}
          >
            {tr('Выплатить')}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
