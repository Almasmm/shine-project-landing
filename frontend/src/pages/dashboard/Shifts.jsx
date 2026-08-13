import { useState } from 'react'
import { tr } from '@/lib/i18n'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Banknote } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { Money } from '@/components/dashboard'
import {
  Card, Table, Th, Td, Button, Input, Select, Field, Dialog, Badge,
  Pagination, LoadingState, EmptyState, ErrorState,
} from '@/components/ui'
import { formatDate, formatTime, money } from '@/lib/format'
import { cn } from '@/lib/utils'

const MOVE_REASONS = {
  change: 'Размен', collection: 'Инкассация', advance: 'Выдача под отчет',
  refund: 'Возврат гостю', other: 'Прочее',
}

export default function Shifts() {
  const [page, setPage] = useState(1)
  const [openModal, setOpenModal] = useState(false)
  const [detailId, setDetailId] = useState(null)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['shifts', page],
    queryFn: () => api.get('/shifts', { params: { page } }).then((r) => r.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[30px] font-medium text-espresso">Кассовые смены</h1>
          <p className="mt-1 text-[13.5px] text-stone">Открытие, движение наличных и закрытие с пересчетом</p>
        </div>
        <Button variant="gold" onClick={() => setOpenModal(true)}>
          <Plus className="h-4 w-4" /> Открыть смену
        </Button>
      </div>

      <Card>
        {isLoading ? (
          <LoadingState rows={8} />
        ) : !data?.data?.length ? (
          <EmptyState icon={Banknote} title="Смен пока нет" description="Откройте первую кассовую смену." />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Касса</Th>
                  <Th>Кассир</Th>
                  <Th>Открыта</Th>
                  <Th className="text-right">Нач. остаток</Th>
                  <Th className="text-right">Ожидалось</Th>
                  <Th className="text-right">Фактически</Th>
                  <Th className="text-right">Расхождение</Th>
                  <Th>Статус</Th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((s) => (
                  <tr key={s.id} className="cursor-pointer hover:bg-cream/50" onClick={() => setDetailId(s.id)}>
                    <Td>
                      <p className="font-medium">{s.account?.name}</p>
                      <p className="text-[12px] text-mist">{s.restaurant?.name || '—'}</p>
                    </Td>
                    <Td>{s.opener?.name}</Td>
                    <Td className="whitespace-nowrap text-stone">
                      {formatDate(s.opened_at)} {formatTime(s.opened_at?.slice(11))}
                    </Td>
                    <Td className="text-right"><Money value={s.opening_cash} compact={false} /></Td>
                    <Td className="text-right text-stone">{s.expected_cash !== null ? <Money value={s.expected_cash} compact={false} /> : '—'}</Td>
                    <Td className="text-right">{s.actual_cash !== null ? <Money value={s.actual_cash} compact={false} /> : '—'}</Td>
                    <Td className="text-right">
                      {s.difference !== null ? (
                        <Money value={s.difference} compact={false} className={cn('font-semibold', Number(s.difference) < 0 ? 'text-loss' : Number(s.difference) > 0 ? 'text-gold-dark' : 'text-profit')} />
                      ) : '—'}
                    </Td>
                    <Td><Badge tone={s.status === 'OPEN' ? 'blue' : 'neutral'}>{s.status === 'OPEN' ? 'Открыта' : 'Закрыта'}</Badge></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination meta={data} onPage={setPage} />
          </>
        )}
      </Card>

      {openModal && <OpenShiftModal onClose={() => setOpenModal(false)} />}
      {detailId && <ShiftDetail id={detailId} onClose={() => setDetailId(null)} />}
    </div>
  )
}

function OpenShiftModal({ onClose }) {
  const qc = useQueryClient()
  const { data: accounts } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => api.get('/accounts').then((r) => r.data.data),
    staleTime: 300000,
  })

  const [form, setForm] = useState({ account_id: '', opening_cash: '' })
  const [errors, setErrors] = useState({})

  const save = useMutation({
    mutationFn: () => api.post('/shifts', form),
    onSuccess: () => {
      toast.success('Смена открыта')
      qc.invalidateQueries({ queryKey: ['shifts'] })
      onClose()
    },
    onError: (e) => {
      const err = apiError(e)
      setErrors(err.errors)
      toast.error(err.errors.account_id?.[0] || err.message)
    },
  })

  const registers = (accounts || []).filter((a) => a.type === 'cash_register')

  return (
    <Dialog open onOpenChange={onClose} title="Открытие смены">
      <div className="space-y-4">
        <Field label="Касса" error={errors.account_id?.[0]} required>
          <Select value={form.account_id} onChange={(e) => setForm((f) => ({ ...f, account_id: e.target.value }))}>
            <option value="">Выберите кассу</option>
            {registers.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
        <Field label="Наличные на начало смены, ₸" error={errors.opening_cash?.[0]} required>
          <Input type="number" min="0" value={form.opening_cash} onChange={(e) => setForm((f) => ({ ...f, opening_cash: e.target.value }))} />
        </Field>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>Отмена</Button>
          <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>Открыть смену</Button>
        </div>
      </div>
    </Dialog>
  )
}

function ShiftDetail({ id, onClose }) {
  const qc = useQueryClient()
  const [closeForm, setCloseForm] = useState(null)
  const [moveForm, setMoveForm] = useState(null)

  const { data: shift, isLoading } = useQuery({
    queryKey: ['shift', id],
    queryFn: () => api.get(`/shifts/${id}`).then((r) => r.data.data),
  })

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['shifts'] })
    qc.invalidateQueries({ queryKey: ['shift', id] })
  }

  const close = useMutation({
    mutationFn: () => api.post(`/shifts/${id}/close`, closeForm),
    onSuccess: () => {
      toast.success('Смена закрыта')
      setCloseForm(null)
      invalidate()
    },
    onError: (e) => toast.error(apiError(e).errors?.comment?.[0] || apiError(e).message),
  })

  const addMove = useMutation({
    mutationFn: () => api.post(`/shifts/${id}/movements`, moveForm),
    onSuccess: () => {
      toast.success('Операция добавлена')
      setMoveForm(null)
      invalidate()
    },
    onError: (e) => toast.error(apiError(e).message),
  })

  if (isLoading || !shift) {
    return <Dialog open onOpenChange={onClose} title="Загрузка..." wide><LoadingState rows={4} /></Dialog>
  }

  const isOpen = shift.status === 'OPEN'

  return (
    <Dialog open onOpenChange={onClose} title={`Смена · ${shift.account?.name}`} wide>
      <div className="space-y-5">
        <div className="grid gap-4 rounded-xl bg-cream p-5 sm:grid-cols-4">
          {[
            ['Кассир', shift.opener?.name],
            ['Открыта', `${formatDate(shift.opened_at)} ${formatTime(shift.opened_at?.slice(11))}`],
            ['Начальный остаток', money(shift.opening_cash, { compact: false })],
            ['Ожидаемая наличность', shift.status === 'OPEN'
              ? money(shift.live_expected_cash ?? 0, { compact: false })
              : money(shift.expected_cash ?? 0, { compact: false })],
          ].map(([label, value]) => (
            <div key={label}>
              <p className="text-[11.5px] uppercase tracking-wider text-stone">{label}</p>
              <p className="mt-1 text-[13.5px] font-semibold text-espresso">{value}</p>
            </div>
          ))}
        </div>

        {shift.status === 'CLOSED' && (
          <div className={cn('rounded-xl p-4 text-[14px]',
            Number(shift.difference) === 0 ? 'bg-profit-soft text-profit' : 'bg-loss-soft text-loss')}>
            Фактически: {money(shift.actual_cash, { compact: false })} · Расхождение: {money(shift.difference, { compact: false })}
            {shift.comment && <span className="text-espresso/70"> — {shift.comment}</span>}
          </div>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[13px] font-semibold uppercase tracking-wider text-walnut">Движения наличных</p>
            {isOpen && (
              <Button size="sm" variant="subtle" onClick={() => setMoveForm({ type: 'OUT', amount: '', reason: 'collection', comment: '' })}>
                <Plus className="h-3.5 w-3.5" /> Внести / изъять
              </Button>
            )}
          </div>
          {shift.movements?.length ? (
            <Table>
              <thead><tr><Th>Тип</Th><Th>Причина</Th><Th className="text-right">Сумма</Th><Th>Сотрудник</Th><Th>Комментарий</Th></tr></thead>
              <tbody>
                {shift.movements.map((m) => (
                  <tr key={m.id}>
                    <Td><Badge tone={m.type === 'IN' ? 'green' : 'gold'}>{m.type === 'IN' ? 'Внесение' : 'Изъятие'}</Badge></Td>
                    <Td>{MOVE_REASONS[m.reason] || m.reason}</Td>
                    <Td className="text-right font-medium"><Money value={m.amount} compact={false} /></Td>
                    <Td className="text-stone">{m.user?.name}</Td>
                    <Td className="text-stone">{m.comment || '—'}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <p className="rounded-xl bg-cream px-4 py-4 text-center text-[13px] text-stone">Движений нет</p>
          )}
        </div>

        {moveForm && (
          <div className="space-y-3 rounded-xl bg-cream p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Тип">
                <Select value={moveForm.type} onChange={(e) => setMoveForm((f) => ({ ...f, type: e.target.value }))}>
                  <option value="IN">Внесение</option>
                  <option value="OUT">Изъятие</option>
                </Select>
              </Field>
              <Field label="Причина">
                <Select value={moveForm.reason} onChange={(e) => setMoveForm((f) => ({ ...f, reason: e.target.value }))}>
                  {Object.entries(MOVE_REASONS).map(([v, l]) => <option key={v} value={v}>{tr(l)}</option>)}
                </Select>
              </Field>
              <Field label="Сумма, ₸">
                <Input type="number" min="0" value={moveForm.amount} onChange={(e) => setMoveForm((f) => ({ ...f, amount: e.target.value }))} />
              </Field>
            </div>
            <Field label="Комментарий">
              <Input value={moveForm.comment} onChange={(e) => setMoveForm((f) => ({ ...f, comment: e.target.value }))} />
            </Field>
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => setMoveForm(null)}>Отмена</Button>
              <Button variant="gold" loading={addMove.isPending} onClick={() => addMove.mutate()}>Провести</Button>
            </div>
          </div>
        )}

        {isOpen && (
          closeForm ? (
            <div className="space-y-3 rounded-xl bg-warn-soft p-4">
              <p className="text-[13px] font-semibold uppercase tracking-wider text-gold-dark">Закрытие смены</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Фактическая наличность, ₸" required>
                  <Input type="number" min="0" value={closeForm.actual_cash} onChange={(e) => setCloseForm((f) => ({ ...f, actual_cash: e.target.value }))} />
                </Field>
                <Field label="Комментарий (обязателен при расхождении)">
                  <Input value={closeForm.comment} onChange={(e) => setCloseForm((f) => ({ ...f, comment: e.target.value }))} />
                </Field>
              </div>
              <div className="flex justify-end gap-3">
                <Button variant="outline" onClick={() => setCloseForm(null)}>Отмена</Button>
                <Button variant="gold" loading={close.isPending} onClick={() => close.mutate()}>Закрыть смену</Button>
              </div>
            </div>
          ) : (
            <div className="flex justify-end">
              <Button variant="primary" onClick={() => setCloseForm({ actual_cash: shift.live_expected_cash ?? '', comment: '' })}>
                Закрыть смену
              </Button>
            </div>
          )
        )}
      </div>
    </Dialog>
  )
}
