import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, HandCoins } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { useAuth } from '@/context/AuthContext'
import { Money } from '@/components/dashboard'
import {
  Card, Table, Th, Td, Button, Input, Select, Field, Dialog, Badge,
  Pagination, LoadingState, EmptyState, ErrorState,
} from '@/components/ui'
import { formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'

const STATUS_META = {
  CURRENT: { label: 'Текущая', tone: 'neutral' },
  DUE_SOON: { label: 'Скоро срок', tone: 'gold' },
  OVERDUE: { label: 'Просрочена', tone: 'red' },
  PAID: { label: 'Оплачена', tone: 'green' },
}

export default function Debts() {
  const { params } = useFilters()
  const { can } = useAuth()
  const [tab, setTab] = useState('payable')
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [modal, setModal] = useState(null)
  const [payModal, setPayModal] = useState(null)

  const listParams = { ...params, type: tab, page, status: status || undefined }

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['debts', listParams],
    queryFn: () => api.get('/debts', { params: listParams }).then((r) => r.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.015em] text-espresso">Задолженности</h1>
          <p className="mt-1 text-[13.5px] text-stone">Кредиторская и дебиторская задолженность</p>
        </div>
        {can('manage_finance') && (
          <Button variant="gold" onClick={() => setModal(true)}>
            <Plus className="h-4 w-4" /> Добавить
          </Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <p className="text-[12.5px] uppercase tracking-wider text-stone">Мы должны (кредиторская)</p>
          <p className="tabular-nums mt-1.5 text-2xl font-bold text-espresso"><Money value={data?.summary?.payable_total} /></p>
        </Card>
        <Card className="p-5">
          <p className="text-[12.5px] uppercase tracking-wider text-stone">Нам должны (дебиторская)</p>
          <p className="tabular-nums mt-1.5 text-2xl font-bold text-espresso"><Money value={data?.summary?.receivable_total} /></p>
        </Card>
        <Card className={cn('p-5', (data?.summary?.overdue_total ?? 0) > 0 && 'border-loss/30 bg-loss-soft/40')}>
          <p className="text-[12.5px] uppercase tracking-wider text-stone">Просрочено</p>
          <p className="tabular-nums mt-1.5 text-2xl font-bold text-loss"><Money value={data?.summary?.overdue_total} /></p>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-3 px-6 pb-2 pt-5">
          <div className="flex rounded-lg border border-espresso/12 p-0.5">
            {[
              ['payable', 'Кредиторская'],
              ['receivable', 'Дебиторская'],
            ].map(([value, label]) => (
              <button
                key={value}
                onClick={() => {
                  setTab(value)
                  setPage(1)
                }}
                className={cn(
                  'cursor-pointer rounded-md px-4 py-1.5 text-[13px] font-medium transition-colors',
                  tab === value ? 'bg-espresso text-ivory' : 'text-stone hover:text-espresso'
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <Select className="max-w-[180px]" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
            <option value="">Все статусы</option>
            {Object.entries(STATUS_META).map(([v, m]) => <option key={v} value={v}>{m.label}</option>)}
          </Select>
        </div>

        {isLoading ? (
          <LoadingState rows={6} />
        ) : !data?.data?.length ? (
          <EmptyState title="Задолженностей нет" />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Контрагент</Th>
                  <Th>Ресторан</Th>
                  <Th className="text-right">Сумма</Th>
                  <Th className="text-right">Оплачено</Th>
                  <Th className="text-right">Остаток</Th>
                  <Th>Срок</Th>
                  <Th>Статус</Th>
                  {can('manage_finance') && <Th />}
                </tr>
              </thead>
              <tbody>
                {data.data.map((debt) => {
                  const remaining = Number(debt.amount) - Number(debt.paid_amount)
                  const meta = STATUS_META[debt.status] || STATUS_META.CURRENT
                  return (
                    <tr key={debt.id} className="hover:bg-cream/50">
                      <Td>
                        <p className="font-medium">{debt.counterparty_name}</p>
                        {debt.description && <p className="max-w-[280px] truncate text-[12px] text-mist">{debt.description}</p>}
                      </Td>
                      <Td className="text-stone">{debt.restaurant?.name || '—'}</Td>
                      <Td className="text-right"><Money value={debt.amount} /></Td>
                      <Td className="text-right text-stone"><Money value={debt.paid_amount} /></Td>
                      <Td className="text-right font-semibold"><Money value={remaining} /></Td>
                      <Td className="whitespace-nowrap">{formatDate(debt.due_date)}</Td>
                      <Td><Badge tone={meta.tone}>{meta.label}</Badge></Td>
                      {can('manage_finance') && (
                        <Td>
                          {debt.status !== 'PAID' && (
                            <Button size="sm" variant="outline" onClick={() => setPayModal(debt)}>
                              <HandCoins className="h-3.5 w-3.5" /> Оплата
                            </Button>
                          )}
                        </Td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </Table>
            <Pagination meta={data} onPage={setPage} />
          </>
        )}
      </Card>

      {modal && <DebtModal onClose={() => setModal(false)} />}
      {payModal && <PayModal debt={payModal} onClose={() => setPayModal(null)} />}
    </div>
  )
}

function DebtModal({ onClose }) {
  const qc = useQueryClient()
  const { data: restaurants } = useQuery({
    queryKey: ['restaurants-list'],
    queryFn: () => api.get('/restaurants').then((r) => r.data.data),
    staleTime: 300000,
  })

  const [form, setForm] = useState({
    type: 'payable',
    counterparty_name: '',
    amount: '',
    due_date: '',
    restaurant_id: '',
    description: '',
  })
  const [errors, setErrors] = useState({})

  const save = useMutation({
    mutationFn: () => api.post('/debts', { ...form, restaurant_id: form.restaurant_id || null, due_date: form.due_date || null }),
    onSuccess: () => {
      toast.success('Задолженность добавлена')
      qc.invalidateQueries({ queryKey: ['debts'] })
      onClose()
    },
    onError: (e) => setErrors(apiError(e).errors),
  })

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))

  return (
    <Dialog open onOpenChange={onClose} title="Новая задолженность">
      <div className="space-y-4">
        <Field label="Тип" required>
          <Select value={form.type} onChange={(e) => set({ type: e.target.value })}>
            <option value="payable">Кредиторская (мы должны)</option>
            <option value="receivable">Дебиторская (нам должны)</option>
          </Select>
        </Field>
        <Field label="Контрагент" error={errors.counterparty_name?.[0]} required>
          <Input value={form.counterparty_name} onChange={(e) => set({ counterparty_name: e.target.value })} error={errors.counterparty_name} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Сумма, ₸" error={errors.amount?.[0]} required>
            <Input type="number" min="0" value={form.amount} onChange={(e) => set({ amount: e.target.value })} error={errors.amount} />
          </Field>
          <Field label="Срок оплаты">
            <Input type="date" value={form.due_date} onChange={(e) => set({ due_date: e.target.value })} />
          </Field>
        </div>
        <Field label="Ресторан">
          <Select value={form.restaurant_id} onChange={(e) => set({ restaurant_id: e.target.value })}>
            <option value="">Вся компания</option>
            {(restaurants || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
        </Field>
        <Field label="Описание">
          <Input value={form.description} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose}>Отмена</Button>
          <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>Добавить</Button>
        </div>
      </div>
    </Dialog>
  )
}

function PayModal({ debt, onClose }) {
  const qc = useQueryClient()
  const remaining = Number(debt.amount) - Number(debt.paid_amount)

  const { data: accounts } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => api.get('/accounts').then((r) => r.data.data),
    staleTime: 300000,
  })

  const [form, setForm] = useState({
    amount: remaining,
    account_id: '',
    date: new Date().toISOString().slice(0, 10),
  })
  const [errors, setErrors] = useState({})

  const save = useMutation({
    mutationFn: () => api.post(`/debts/${debt.id}/pay`, { ...form, account_id: form.account_id || accounts?.[0]?.id }),
    onSuccess: () => {
      toast.success('Оплата зарегистрирована')
      qc.invalidateQueries({ queryKey: ['debts'] })
      qc.invalidateQueries({ queryKey: ['transactions'] })
      onClose()
    },
    onError: (e) => setErrors(apiError(e).errors),
  })

  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Регистрация оплаты"
      description={`${debt.counterparty_name} · остаток ${remaining.toLocaleString('ru-RU')} ₸`}
    >
      <div className="space-y-4">
        <Field label="Сумма оплаты, ₸" error={errors.amount?.[0]} required>
          <Input type="number" min="0" max={remaining} value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} error={errors.amount} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Счет" error={errors.account_id?.[0]} required>
            <Select value={form.account_id} onChange={(e) => setForm((f) => ({ ...f, account_id: e.target.value }))}>
              <option value="">Выберите счет</option>
              {(accounts || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
          </Field>
          <Field label="Дата">
            <Input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
          </Field>
        </div>
        <p className="rounded-xl bg-cream px-4 py-3 text-[13px] text-walnut">
          Оплата создаст финансовую операцию и обновит статус задолженности.
        </p>
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose}>Отмена</Button>
          <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>Зарегистрировать</Button>
        </div>
      </div>
    </Dialog>
  )
}
