import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Wand2, HandCoins, Pencil } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { useFilters } from '@/context/FiltersContext'
import { Money } from '@/components/dashboard'
import {
  Card, Table, Th, Td, Button, Input, Select, Field, Dialog, Badge,
  Pagination, LoadingState, EmptyState, ErrorState,
} from '@/components/ui'
import ExportButton from '@/components/ExportButton'
import { POSITIONS } from '@/lib/utils'

export default function Payroll({ embedded = false }) {
  const { can } = useAuth()
  const { params } = useFilters()
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7))
  const [editModal, setEditModal] = useState(null)
  const [payModal, setPayModal] = useState(null)

  const listParams = { restaurant_id: params.restaurant_id, page, period: `${period}-01` }

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['payroll', listParams],
    queryFn: () => api.get('/payroll', { params: listParams }).then((r) => r.data),
  })

  const generate = useMutation({
    mutationFn: () => api.post('/payroll/generate', { period: `${period}-01` }),
    onSuccess: (res) => {
      toast.success(res.data.message)
      qc.invalidateQueries({ queryKey: ['payroll'] })
    },
    onError: (e) => toast.error(apiError(e).message),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  const canManage = can('manage_payroll')

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        {embedded ? (
          <p className="text-[13.5px] text-stone">Оклады и начисления штата по месяцам</p>
        ) : (
          <div>
            <h1 className="font-serif text-[30px] font-medium text-espresso">Зарплаты</h1>
            <p className="mt-1 text-[13.5px] text-stone">Начисления и выплаты по месяцам</p>
          </div>
        )}
        <div className="flex items-center gap-3">
          <Input type="month" value={period} onChange={(e) => { setPeriod(e.target.value); setPage(1) }} className="w-44 bg-white" />
          <ExportButton dataset="payroll" params={{ period }} />
          {canManage && (
            <Button variant="gold" loading={generate.isPending} onClick={() => generate.mutate()}>
              <Wand2 className="h-4 w-4" /> Сформировать начисления
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <p className="text-[12.5px] uppercase tracking-wider text-stone">Фонд оплаты труда</p>
          <p className="tabular-nums mt-1.5 text-2xl font-bold text-espresso"><Money value={data?.summary?.total} /></p>
        </Card>
        <Card className="p-5">
          <p className="text-[12.5px] uppercase tracking-wider text-stone">Выплачено</p>
          <p className="tabular-nums mt-1.5 text-2xl font-bold text-profit"><Money value={data?.summary?.paid} /></p>
        </Card>
        <Card className="p-5">
          <p className="text-[12.5px] uppercase tracking-wider text-stone">К выплате</p>
          <p className="tabular-nums mt-1.5 text-2xl font-bold text-gold-dark"><Money value={data?.summary?.pending} /></p>
        </Card>
      </div>

      <Card>
        {isLoading ? (
          <LoadingState rows={10} />
        ) : !data?.data?.length ? (
          <EmptyState
            title="Начислений за этот месяц нет"
            description={canManage ? 'Нажмите «Сформировать начисления», чтобы создать ведомость по всем активным сотрудникам.' : undefined}
          />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Сотрудник</Th>
                  <Th>Ресторан</Th>
                  <Th className="text-right">Оклад</Th>
                  <Th className="text-right">Премии</Th>
                  <Th className="text-right">Штрафы</Th>
                  <Th className="text-right">Авансы</Th>
                  <Th className="text-right">Итого</Th>
                  <Th>Статус</Th>
                  {canManage && <Th />}
                </tr>
              </thead>
              <tbody>
                {data.data.map((p) => (
                  <tr key={p.id} className="hover:bg-cream/50">
                    <Td>
                      <p className="font-medium">{p.employee?.name}</p>
                      <p className="text-[12px] text-mist">{POSITIONS[p.employee?.position] || p.employee?.position}</p>
                    </Td>
                    <Td className="text-stone">{p.restaurant?.name || 'Головной офис'}</Td>
                    <Td className="text-right"><Money value={p.base_salary} /></Td>
                    <Td className="text-right text-profit"><Money value={p.bonuses} /></Td>
                    <Td className="text-right text-loss"><Money value={p.penalties} /></Td>
                    <Td className="text-right text-stone"><Money value={p.advances} /></Td>
                    <Td className="text-right font-semibold"><Money value={p.final_salary} /></Td>
                    <Td>
                      <Badge tone={p.status === 'PAID' ? 'green' : 'gold'}>
                        {p.status === 'PAID' ? 'Выплачено' : 'К выплате'}
                      </Badge>
                    </Td>
                    {canManage && (
                      <Td>
                        {p.status !== 'PAID' && (
                          <div className="flex justify-end gap-1.5">
                            <button onClick={() => setEditModal(p)} className="cursor-pointer rounded-lg p-1.5 text-stone hover:bg-cream hover:text-espresso">
                              <Pencil className="h-4 w-4" />
                            </button>
                            <Button size="sm" variant="outline" onClick={() => setPayModal(p)}>
                              <HandCoins className="h-3.5 w-3.5" /> Выплатить
                            </Button>
                          </div>
                        )}
                      </Td>
                    )}
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination meta={data} onPage={setPage} />
          </>
        )}
      </Card>

      {editModal && <EditPayrollModal payroll={editModal} onClose={() => setEditModal(null)} />}
      {payModal && <PayPayrollModal payroll={payModal} onClose={() => setPayModal(null)} />}
    </div>
  )
}

function EditPayrollModal({ payroll, onClose }) {
  const qc = useQueryClient()
  const [form, setForm] = useState({
    base_salary: payroll.base_salary,
    bonuses: payroll.bonuses,
    penalties: payroll.penalties,
    advances: payroll.advances,
    adjustments: payroll.adjustments,
    note: payroll.note || '',
  })
  const [errors, setErrors] = useState({})

  const save = useMutation({
    mutationFn: () => api.put(`/payroll/${payroll.id}`, form),
    onSuccess: () => {
      toast.success('Начисление обновлено')
      qc.invalidateQueries({ queryKey: ['payroll'] })
      onClose()
    },
    onError: (e) => setErrors(apiError(e).errors),
  })

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const final =
    Number(form.base_salary || 0) + Number(form.bonuses || 0) - Number(form.penalties || 0)
    - Number(form.advances || 0) + Number(form.adjustments || 0)

  return (
    <Dialog open onOpenChange={onClose} title={`Начисление · ${payroll.employee?.name}`}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Оклад, ₸" error={errors.base_salary?.[0]}>
            <Input type="number" min="0" value={form.base_salary} onChange={(e) => set({ base_salary: e.target.value })} />
          </Field>
          <Field label="Премии, ₸">
            <Input type="number" min="0" value={form.bonuses} onChange={(e) => set({ bonuses: e.target.value })} />
          </Field>
          <Field label="Штрафы, ₸">
            <Input type="number" min="0" value={form.penalties} onChange={(e) => set({ penalties: e.target.value })} />
          </Field>
          <Field label="Авансы, ₸">
            <Input type="number" min="0" value={form.advances} onChange={(e) => set({ advances: e.target.value })} />
          </Field>
          <Field label="Прочие корректировки, ₸">
            <Input type="number" value={form.adjustments} onChange={(e) => set({ adjustments: e.target.value })} />
          </Field>
          <Field label="Комментарий">
            <Input value={form.note} onChange={(e) => set({ note: e.target.value })} />
          </Field>
        </div>
        <p className="rounded-xl bg-cream px-4 py-3 text-[14px] text-walnut">
          К выплате: <span className="tabular-nums font-semibold text-espresso"><Money value={final} compact={false} /></span>
        </p>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>Отмена</Button>
          <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>Сохранить</Button>
        </div>
      </div>
    </Dialog>
  )
}

function PayPayrollModal({ payroll, onClose }) {
  const qc = useQueryClient()
  const { data: accounts } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => api.get('/accounts').then((r) => r.data.data),
    staleTime: 300000,
  })

  const [form, setForm] = useState({ account_id: '', payment_date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) })
  const [errors, setErrors] = useState({})

  const save = useMutation({
    mutationFn: () => api.post(`/payroll/${payroll.id}/pay`, form),
    onSuccess: () => {
      toast.success('Зарплата выплачена: создана финансовая операция')
      qc.invalidateQueries({ queryKey: ['payroll'] })
      qc.invalidateQueries({ queryKey: ['transactions'] })
      onClose()
    },
    onError: (e) => {
      const err = apiError(e)
      setErrors(err.errors)
      toast.error(err.errors.status?.[0] || err.message)
    },
  })

  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Выплата зарплаты"
      description={`${payroll.employee?.name} · ${Number(payroll.final_salary).toLocaleString('ru-RU')} ₸`}
    >
      <div className="space-y-4">
        <Field label="Счет списания" error={errors.account_id?.[0]} required>
          <Select value={form.account_id} onChange={(e) => setForm((f) => ({ ...f, account_id: e.target.value }))}>
            <option value="">Выберите счет</option>
            {(accounts || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
        <Field label="Дата выплаты">
          <Input type="date" value={form.payment_date} onChange={(e) => setForm((f) => ({ ...f, payment_date: e.target.value }))} />
        </Field>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>Отмена</Button>
          <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>Выплатить</Button>
        </div>
      </div>
    </Dialog>
  )
}
