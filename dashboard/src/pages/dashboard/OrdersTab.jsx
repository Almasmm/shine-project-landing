import { useState } from 'react'
import { tr } from '@/lib/i18n'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Trash2, Receipt } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { Money } from '@/components/dashboard'
import {
  Card, Table, Th, Td, Button, Input, Select, Field, Dialog, Badge,
  Pagination, LoadingState, EmptyState, ErrorState,
} from '@/components/ui'
import { formatDate, formatTime, money } from '@/lib/format'
import { cn } from '@/lib/utils'

export const ORDER_STATUS = {
  OPEN: { label: 'Открыт', tone: 'blue' },
  CLOSED: { label: 'Закрыт', tone: 'green' },
  CANCELLED: { label: 'Отменен', tone: 'neutral' },
  REFUNDED: { label: 'Возврат', tone: 'red' },
  PARTIALLY_REFUNDED: { label: 'Частичный возврат', tone: 'gold' },
}

export const PAY_METHODS = {
  cash: 'Наличные', card: 'Карта', qr: 'QR', kaspi_qr: 'Kaspi QR',
  bank_transfer: 'Банковский перевод', other: 'Другое',
}

export default function OrdersTab() {
  const { params } = useFilters()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [detailId, setDetailId] = useState(null)

  const listParams = { restaurant_id: params.restaurant_id, page, status: status || undefined }

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['orders', listParams],
    queryFn: () => api.get('/orders', { params: listParams }).then((r) => r.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Select className="max-w-[220px] bg-white" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
          <option value="">Все статусы</option>
          {Object.entries(ORDER_STATUS).map(([v, m]) => <option key={v} value={v}>{tr(m.label)}</option>)}
        </Select>
        <Button variant="gold" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" /> Новый чек
        </Button>
      </div>

      <Card>
        {isLoading ? (
          <LoadingState rows={8} />
        ) : !data?.data?.length ? (
          <EmptyState
            icon={Receipt}
            title="Чеков пока нет"
            description="Создайте чек: при закрытии система спишет ингредиенты, зафиксирует себестоимость и создаст выручку на счете."
          />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Чек</Th>
                  <Th>Ресторан</Th>
                  <Th>Открыт</Th>
                  <Th className="text-right">Гостей</Th>
                  <Th className="text-right">Сумма</Th>
                  <Th className="text-right">Себестоимость</Th>
                  <Th>Оплата</Th>
                  <Th>Статус</Th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((o) => {
                  const meta = ORDER_STATUS[o.status] || ORDER_STATUS.CLOSED
                  return (
                    <tr key={o.id} className="cursor-pointer hover:bg-cream/50" onClick={() => setDetailId(o.id)}>
                      <Td>
                        <p className="font-medium">{o.number}</p>
                        <p className="text-[12px] text-mist">{o.items_count} поз. · {o.waiter_name || 'без официанта'}</p>
                      </Td>
                      <Td className="text-stone">{o.restaurant?.name}</Td>
                      <Td className="whitespace-nowrap text-stone">
                        {formatDate(o.date)} {o.opened_at ? formatTime(o.opened_at.slice(11)) : ''}
                      </Td>
                      <Td className="tabular-nums text-right">{o.guests}</Td>
                      <Td className="text-right font-semibold"><Money value={o.total} compact={false} /></Td>
                      <Td className="text-right text-stone"><Money value={o.cogs_total} compact={false} /></Td>
                      <Td className="text-stone">
                        {(o.payments || []).map((p) => PAY_METHODS[p.method]).join(' + ') || '—'}
                      </Td>
                      <Td><Badge tone={meta.tone}>{meta.label}</Badge></Td>
                    </tr>
                  )
                })}
              </tbody>
            </Table>
            <Pagination meta={data} onPage={setPage} />
          </>
        )}
      </Card>

      {createOpen && <CreateOrderModal onClose={() => setCreateOpen(false)} onCreated={setDetailId} />}
      {detailId && <OrderDetail id={detailId} onClose={() => setDetailId(null)} />}
    </div>
  )
}

function CreateOrderModal({ onClose, onCreated }) {
  const qc = useQueryClient()

  const { data: restaurants } = useQuery({
    queryKey: ['restaurants-list'],
    queryFn: () => api.get('/restaurants').then((r) => r.data.data),
    staleTime: 300000,
  })

  const [form, setForm] = useState({ restaurant_id: '', guests: 2, waiter_name: '', table_number: '' })
  const [items, setItems] = useState([{ menu_item_id: '', quantity: 1 }])
  const [errors, setErrors] = useState({})

  const { data: menu } = useQuery({
    queryKey: ['menu-for-order', form.restaurant_id],
    queryFn: () => api.get('/menu/items', { params: { restaurant_id: form.restaurant_id, per_page: 100 } }).then((r) => r.data.data),
    enabled: Boolean(form.restaurant_id),
  })

  const save = useMutation({
    mutationFn: () => api.post('/orders', { ...form, items: items.filter((i) => i.menu_item_id) }),
    onSuccess: (res) => {
      toast.success(`Чек ${res.data.data.number} открыт`)
      qc.invalidateQueries({ queryKey: ['orders'] })
      onClose()
      onCreated(res.data.data.id)
    },
    onError: (e) => {
      const err = apiError(e)
      setErrors(err.errors)
      toast.error(err.message)
    },
  })

  const menuById = (id) => (menu || []).find((m) => String(m.id) === String(id))
  const total = items.reduce((s, i) => s + (Number(menuById(i.menu_item_id)?.price) || 0) * (Number(i.quantity) || 1), 0)

  return (
    <Dialog open onOpenChange={onClose} title="Новый чек" wide>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Ресторан" error={errors.restaurant_id?.[0]} required className="sm:col-span-2">
            <Select value={form.restaurant_id} onChange={(e) => setForm((f) => ({ ...f, restaurant_id: e.target.value }))}>
              <option value="">Выберите ресторан</option>
              {(restaurants || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
          <Field label="Гостей" required>
            <Input type="number" min="1" value={form.guests} onChange={(e) => setForm((f) => ({ ...f, guests: e.target.value }))} />
          </Field>
          <Field label="Стол">
            <Input value={form.table_number} onChange={(e) => setForm((f) => ({ ...f, table_number: e.target.value }))} placeholder="№" />
          </Field>
        </div>
        <Field label="Официант">
          <Input value={form.waiter_name} onChange={(e) => setForm((f) => ({ ...f, waiter_name: e.target.value }))} placeholder="Имя официанта" />
        </Field>

        <div>
          <p className="mb-2 text-[13px] font-medium text-walnut">Позиции</p>
          <div className="space-y-2.5">
            {items.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2.5">
                <Select className="flex-1" value={item.menu_item_id} onChange={(e) => setItems((arr) => arr.map((x, i) => (i === idx ? { ...x, menu_item_id: e.target.value } : x)))}>
                  <option value="">Блюдо...</option>
                  {(menu || []).map((m) => <option key={m.id} value={m.id}>{m.name} — {money(m.price, { compact: false })}</option>)}
                </Select>
                <Input type="number" min="1" className="w-24" value={item.quantity} onChange={(e) => setItems((arr) => arr.map((x, i) => (i === idx ? { ...x, quantity: e.target.value } : x)))} />
                <button onClick={() => setItems((arr) => arr.filter((_, i) => i !== idx))} disabled={items.length === 1} className="cursor-pointer rounded-lg p-2 text-stone hover:bg-loss-soft hover:text-loss disabled:opacity-40">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          <Button variant="subtle" size="sm" className="mt-3" onClick={() => setItems((arr) => [...arr, { menu_item_id: '', quantity: 1 }])}>
            <Plus className="h-3.5 w-3.5" /> Добавить блюдо
          </Button>
        </div>

        <div className="flex items-center justify-between border-t border-espresso/8 pt-4">
          <p className="text-[14px] text-walnut">Итого: <span className="tabular-nums font-semibold text-espresso">{money(total, { compact: false })}</span></p>
          <div className="flex gap-3">
            <Button variant="outline" onClick={onClose}>Отмена</Button>
            <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>Открыть чек</Button>
          </div>
        </div>
      </div>
    </Dialog>
  )
}

function OrderDetail({ id, onClose }) {
  const qc = useQueryClient()
  const [payments, setPayments] = useState([{ method: 'card', amount: '' }])
  const [refundForm, setRefundForm] = useState(null)

  const { data: order, isLoading } = useQuery({
    queryKey: ['order', id],
    queryFn: () => api.get(`/orders/${id}`).then((r) => r.data.data),
  })

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['orders'] })
    qc.invalidateQueries({ queryKey: ['order', id] })
    qc.invalidateQueries({ queryKey: ['overview'] })
    qc.invalidateQueries({ queryKey: ['inventory-products'] })
    qc.invalidateQueries({ queryKey: ['accounts'] })
  }

  const close = useMutation({
    mutationFn: () => api.post(`/orders/${id}/close`, { payments: payments.filter((p) => p.amount) }),
    onSuccess: () => {
      toast.success('Чек закрыт: выручка создана, ингредиенты списаны')
      invalidate()
    },
    onError: (e) => toast.error(apiError(e).errors?.payments?.[0] || apiError(e).errors?.quantity?.[0] || apiError(e).message),
  })

  const cancel = useMutation({
    mutationFn: () => api.post(`/orders/${id}/cancel`),
    onSuccess: () => { toast.success('Чек отменен'); invalidate() },
    onError: (e) => toast.error(apiError(e).message),
  })

  const refund = useMutation({
    mutationFn: () => api.post(`/orders/${id}/refund`, refundForm),
    onSuccess: () => {
      toast.success('Возврат оформлен')
      setRefundForm(null)
      invalidate()
    },
    onError: (e) => toast.error(apiError(e).errors?.amount?.[0] || apiError(e).message),
  })

  if (isLoading || !order) {
    return <Dialog open onOpenChange={onClose} title="Загрузка..." wide><LoadingState rows={4} /></Dialog>
  }

  const meta = ORDER_STATUS[order.status] || ORDER_STATUS.CLOSED
  const paid = payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
  const remaining = Number(order.total) - paid

  return (
    <Dialog open onOpenChange={onClose} title={`Чек ${order.number}`} wide>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-cream p-4">
          <div className="text-[13.5px] text-walnut">
            {order.restaurant?.name} · {formatDate(order.date)} · {order.guests} гостей
            {order.table_number && ` · стол ${order.table_number}`}
          </div>
          <Badge tone={meta.tone}>{meta.label}</Badge>
        </div>

        <Table>
          <thead>
            <tr><Th>Блюдо</Th><Th className="text-right">Кол-во</Th><Th className="text-right">Цена</Th><Th className="text-right">Сумма</Th><Th className="text-right">Себестоимость</Th></tr>
          </thead>
          <tbody>
            {order.items.map((i) => (
              <tr key={i.id}>
                <Td>{i.menu_item?.name}</Td>
                <Td className="tabular-nums text-right">{i.quantity}</Td>
                <Td className="text-right"><Money value={i.price} compact={false} /></Td>
                <Td className="text-right font-medium"><Money value={i.total} compact={false} /></Td>
                <Td className="text-right text-stone"><Money value={i.cost_total} compact={false} /></Td>
              </tr>
            ))}
            <tr className="bg-cream/60 font-semibold">
              <Td colSpan={3}>Итого</Td>
              <Td className="text-right"><Money value={order.total} compact={false} /></Td>
              <Td className="text-right text-stone"><Money value={order.cogs_total} compact={false} /></Td>
            </tr>
          </tbody>
        </Table>

        {order.payments?.length > 0 && (
          <div className="rounded-xl border border-espresso/10 p-4">
            <p className="mb-2 text-[12.5px] font-semibold uppercase tracking-wider text-stone">Оплаты</p>
            {order.payments.map((p) => (
              <div key={p.id} className="flex justify-between py-1 text-[13.5px]">
                <span className="text-walnut">{PAY_METHODS[p.method]} → {p.account?.name}</span>
                <Money value={p.amount} compact={false} className="font-medium" />
              </div>
            ))}
            {Number(order.refund) > 0 && (
              <div className="flex justify-between border-t border-espresso/8 pt-2 text-[13.5px] text-loss">
                <span>Возврат ({order.refund_reason})</span>
                <Money value={-order.refund} compact={false} signed />
              </div>
            )}
          </div>
        )}

        {order.status === 'OPEN' && (
          <div className="space-y-3 rounded-xl bg-cream p-4">
            <p className="text-[13px] font-semibold uppercase tracking-wider text-walnut">Закрытие чека — оплата</p>
            {payments.map((p, idx) => (
              <div key={idx} className="flex items-center gap-2.5">
                <Select className="w-48" value={p.method} onChange={(e) => setPayments((arr) => arr.map((x, i) => (i === idx ? { ...x, method: e.target.value } : x)))}>
                  {Object.entries(PAY_METHODS).map(([v, l]) => <option key={v} value={v}>{tr(l)}</option>)}
                </Select>
                <Input type="number" min="0" step="0.01" placeholder="Сумма, ₸" value={p.amount} onChange={(e) => setPayments((arr) => arr.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))} />
                <button onClick={() => setPayments((arr) => arr.filter((_, i) => i !== idx))} disabled={payments.length === 1} className="cursor-pointer rounded-lg p-2 text-stone hover:text-loss disabled:opacity-40">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            <div className="flex items-center justify-between">
              <Button variant="subtle" size="sm" onClick={() => setPayments((arr) => [...arr, { method: 'cash', amount: remaining > 0 ? remaining : '' }])}>
                <Plus className="h-3.5 w-3.5" /> Разделить оплату
              </Button>
              <p className={cn('text-[13px]', Math.abs(remaining) < 0.01 ? 'text-profit' : 'text-loss')}>
                {Math.abs(remaining) < 0.01 ? 'Сумма сходится' : `Осталось распределить: ${money(remaining, { compact: false })}`}
              </p>
            </div>
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => cancel.mutate()} loading={cancel.isPending}>Отменить чек</Button>
              <Button variant="gold" onClick={() => close.mutate()} loading={close.isPending}>Закрыть чек</Button>
            </div>
          </div>
        )}

        {['CLOSED', 'PARTIALLY_REFUNDED'].includes(order.status) && (
          refundForm ? (
            <div className="space-y-3 rounded-xl bg-loss-soft/50 p-4">
              <p className="text-[13px] font-semibold uppercase tracking-wider text-loss">Возврат</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Сумма возврата, ₸">
                  <Input type="number" min="0" value={refundForm.amount} onChange={(e) => setRefundForm((f) => ({ ...f, amount: e.target.value }))} />
                </Field>
                <Field label="Причина">
                  <Input value={refundForm.reason} onChange={(e) => setRefundForm((f) => ({ ...f, reason: e.target.value }))} />
                </Field>
              </div>
              <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px] text-walnut">
                <input type="checkbox" checked={refundForm.return_to_inventory} onChange={(e) => setRefundForm((f) => ({ ...f, return_to_inventory: e.target.checked }))} className="h-4 w-4 accent-gold" />
                Вернуть продукты на склад (только при полном возврате)
              </label>
              <div className="flex justify-end gap-3">
                <Button variant="outline" onClick={() => setRefundForm(null)}>Отмена</Button>
                <Button variant="danger" loading={refund.isPending} onClick={() => refund.mutate()}>Оформить возврат</Button>
              </div>
            </div>
          ) : (
            <div className="flex justify-end">
              <Button variant="outline" onClick={() => setRefundForm({ amount: Number(order.total) - Number(order.refund), reason: '', return_to_inventory: false })}>
                Оформить возврат
              </Button>
            </div>
          )
        )}
      </div>
    </Dialog>
  )
}
