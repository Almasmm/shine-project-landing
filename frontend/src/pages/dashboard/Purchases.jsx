import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Trash2, PackageCheck, Eye } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { Money } from '@/components/dashboard'
import {
  Card, Table, Th, Td, Button, Input, Select, Field, Dialog, ConfirmDialog, Badge,
  Pagination, LoadingState, EmptyState, ErrorState,
} from '@/components/ui'
import { formatDate, number } from '@/lib/format'
import { UNITS, cn } from '@/lib/utils'
import { RequestsTab, ReceiptsTab, ReceiveGoodsModal } from './PurchasesExtra'

export const PO_STATUS = {
  DRAFT: { label: 'Черновик', tone: 'neutral' },
  ORDERED: { label: 'Заказан', tone: 'blue' },
  PARTIALLY_RECEIVED: { label: 'Частично получен', tone: 'gold' },
  RECEIVED: { label: 'Получен', tone: 'green' },
  CANCELLED: { label: 'Отменен', tone: 'red' },
}

export default function Purchases() {
  const { can } = useAuth()
  const [tab, setTab] = useState('orders')
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [detailId, setDetailId] = useState(null)

  const params = { page, status: status || undefined }

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['purchases', params],
    queryFn: () => api.get('/purchases', { params }).then((r) => r.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.015em] text-espresso">Закупки</h1>
          <p className="mt-1 text-[13.5px] text-stone">Заявка → заказ → приемка → задолженность → оплата</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex rounded-lg border border-espresso/12 bg-white p-0.5">
            {[
              ['orders', 'Заказы'],
              ['requests', 'Заявки'],
              ['receipts', 'Приемки'],
            ].map(([value, label]) => (
              <button
                key={value}
                onClick={() => setTab(value)}
                className={cn(
                  'cursor-pointer rounded-md px-3.5 py-2 text-[13px] font-medium transition-colors',
                  tab === value ? 'bg-espresso text-ivory' : 'text-stone hover:text-espresso'
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {can('manage_inventory') && tab === 'orders' && (
            <Button variant="gold" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> Новый заказ
            </Button>
          )}
        </div>
      </div>

      {tab === 'requests' && <RequestsTab canManage={can('manage_inventory')} />}
      {tab === 'receipts' && <ReceiptsTab />}
      {tab !== 'orders' ? null : (
      <>

      <Card>
        <div className="flex flex-wrap gap-3 px-6 pb-2 pt-5">
          <Select className="max-w-[220px]" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
            <option value="">Все статусы</option>
            {Object.entries(PO_STATUS).map(([v, m]) => <option key={v} value={v}>{m.label}</option>)}
          </Select>
        </div>

        {isLoading ? (
          <LoadingState rows={8} />
        ) : !data?.data?.length ? (
          <EmptyState title="Заказов нет" />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Номер</Th>
                  <Th>Поставщик</Th>
                  <Th>Склад</Th>
                  <Th>Дата заказа</Th>
                  <Th>Ожидается</Th>
                  <Th className="text-right">Позиций</Th>
                  <Th className="text-right">Сумма</Th>
                  <Th>Статус</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {data.data.map((po) => {
                  const meta = PO_STATUS[po.status] || PO_STATUS.DRAFT
                  return (
                    <tr key={po.id} className="cursor-pointer hover:bg-cream/50" onClick={() => setDetailId(po.id)}>
                      <Td className="font-medium">{po.number}</Td>
                      <Td>{po.supplier?.name}</Td>
                      <Td className="text-stone">{po.warehouse?.name}</Td>
                      <Td className="whitespace-nowrap">{formatDate(po.order_date)}</Td>
                      <Td className="whitespace-nowrap text-stone">{formatDate(po.expected_date)}</Td>
                      <Td className="tabular-nums text-right">{po.items_count}</Td>
                      <Td className="text-right font-medium"><Money value={po.total} /></Td>
                      <Td><Badge tone={meta.tone}>{meta.label}</Badge></Td>
                      <Td>
                        <Eye className="h-4 w-4 text-stone" />
                      </Td>
                    </tr>
                  )
                })}
              </tbody>
            </Table>
            <Pagination meta={data} onPage={setPage} />
          </>
        )}
      </Card>

      {createOpen && <PurchaseModal onClose={() => setCreateOpen(false)} />}
      {detailId && <PurchaseDetail id={detailId} onClose={() => setDetailId(null)} canManage={can('manage_inventory')} />}
      </>
      )}
    </div>
  )
}

export function PurchaseModal({ onClose }) {
  const qc = useQueryClient()

  const { data: suppliers } = useQuery({
    queryKey: ['suppliers-all'],
    queryFn: () => api.get('/suppliers', { params: { per_page: 100 } }).then((r) => r.data.data),
    staleTime: 300000,
  })
  const { data: warehouses } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => api.get('/warehouses').then((r) => r.data.data),
    staleTime: 300000,
  })
  const { data: products } = useQuery({
    queryKey: ['products-all'],
    queryFn: () => api.get('/inventory/products', { params: { per_page: 100 } }).then((r) => r.data.data),
    staleTime: 300000,
  })

  const [form, setForm] = useState({
    supplier_id: '',
    warehouse_id: '',
    order_date: new Date().toISOString().slice(0, 10),
    expected_date: '',
    status: 'ORDERED',
    note: '',
  })
  const [items, setItems] = useState([{ product_id: '', quantity: '', unit_price: '' }])
  const [errors, setErrors] = useState({})

  const save = useMutation({
    mutationFn: () =>
      api.post('/purchases', {
        ...form,
        expected_date: form.expected_date || null,
        items: items.filter((i) => i.product_id && i.quantity),
      }),
    onSuccess: () => {
      toast.success('Заказ создан')
      qc.invalidateQueries({ queryKey: ['purchases'] })
      onClose()
    },
    onError: (e) => {
      const err = apiError(e)
      setErrors(err.errors)
      toast.error(err.message)
    },
  })

  const setItem = (idx, patch) =>
    setItems((arr) => arr.map((item, i) => {
      if (i !== idx) return item
      const next = { ...item, ...patch }
      if (patch.product_id) {
        const product = (products || []).find((p) => String(p.id) === String(patch.product_id))
        if (product && !item.unit_price) next.unit_price = product.avg_price
      }
      return next
    }))

  const total = items.reduce((sum, i) => sum + (Number(i.quantity) || 0) * (Number(i.unit_price) || 0), 0)

  return (
    <Dialog open onOpenChange={onClose} title="Новый заказ поставщику" wide>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Поставщик" error={errors.supplier_id?.[0]} required>
            <Select value={form.supplier_id} onChange={(e) => setForm((f) => ({ ...f, supplier_id: e.target.value }))}>
              <option value="">Выберите поставщика</option>
              {(suppliers || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label="Склад приемки" error={errors.warehouse_id?.[0]} required>
            <Select value={form.warehouse_id} onChange={(e) => setForm((f) => ({ ...f, warehouse_id: e.target.value }))}>
              <option value="">Выберите склад</option>
              {(warehouses || []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </Select>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Дата заказа" required>
            <Input type="date" value={form.order_date} onChange={(e) => setForm((f) => ({ ...f, order_date: e.target.value }))} />
          </Field>
          <Field label="Ожидаемая поставка">
            <Input type="date" value={form.expected_date} onChange={(e) => setForm((f) => ({ ...f, expected_date: e.target.value }))} />
          </Field>
          <Field label="Статус">
            <Select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
              <option value="DRAFT">Черновик</option>
              <option value="ORDERED">Заказан</option>
            </Select>
          </Field>
        </div>

        <div>
          <p className="mb-2 text-[13px] font-medium text-walnut">Позиции заказа</p>
          {errors.items && <p className="mb-2 text-[12.5px] text-loss">{errors.items[0]}</p>}
          <div className="space-y-2.5">
            {items.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2.5">
                <Select className="flex-1" value={item.product_id} onChange={(e) => setItem(idx, { product_id: e.target.value })}>
                  <option value="">Продукт...</option>
                  {(products || []).map((p) => (
                    <option key={p.id} value={p.id}>{p.name} ({UNITS[p.unit]})</option>
                  ))}
                </Select>
                <Input type="number" min="0" step="0.001" placeholder="Кол-во" className="w-28" value={item.quantity} onChange={(e) => setItem(idx, { quantity: e.target.value })} />
                <Input type="number" min="0" step="0.01" placeholder="Цена, ₸" className="w-32" value={item.unit_price} onChange={(e) => setItem(idx, { unit_price: e.target.value })} />
                <button
                  onClick={() => setItems((arr) => arr.filter((_, i) => i !== idx))}
                  disabled={items.length === 1}
                  className="cursor-pointer rounded-lg p-2 text-stone hover:bg-loss-soft hover:text-loss disabled:opacity-40"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          <Button variant="subtle" size="sm" className="mt-3" onClick={() => setItems((arr) => [...arr, { product_id: '', quantity: '', unit_price: '' }])}>
            <Plus className="h-3.5 w-3.5" /> Добавить позицию
          </Button>
        </div>

        <div className="flex items-center justify-between border-t border-espresso/8 pt-4">
          <p className="text-[14px] text-walnut">
            Итого: <span className="tabular-nums font-semibold text-espresso"><Money value={total} compact={false} /></span>
          </p>
          <div className="flex gap-3">
            <Button variant="outline" onClick={onClose}>Отмена</Button>
            <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>Создать заказ</Button>
          </div>
        </div>
      </div>
    </Dialog>
  )
}

function PurchaseDetail({ id, onClose, canManage }) {
  const qc = useQueryClient()
  const [receiveOpen, setReceiveOpen] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['purchase', id],
    queryFn: () => api.get(`/purchases/${id}`).then((r) => r.data.data),
  })

  const changeStatus = useMutation({
    mutationFn: (status) => api.post(`/purchases/${id}/status`, { status }),
    onSuccess: (_, status) => {
      toast.success(status === 'RECEIVED' ? 'Заказ принят: склад пополнен, создана задолженность поставщику' : 'Статус обновлен')
      setConfirmReceive(false)
      qc.invalidateQueries({ queryKey: ['purchases'] })
      qc.invalidateQueries({ queryKey: ['purchase', id] })
      qc.invalidateQueries({ queryKey: ['inventory-products'] })
      qc.invalidateQueries({ queryKey: ['inventory-movements'] })
      qc.invalidateQueries({ queryKey: ['debts'] })
    },
    onError: (e) => toast.error(apiError(e).message),
  })

  const meta = data ? PO_STATUS[data.status] : null

  return (
    <Dialog open onOpenChange={onClose} title={data ? `Заказ ${data.number}` : 'Загрузка...'} wide>
      {isLoading || !data ? (
        <LoadingState rows={5} />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 rounded-xl bg-cream p-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['Поставщик', data.supplier?.name],
              ['Склад', data.warehouse?.name],
              ['Дата заказа', formatDate(data.order_date)],
              ['Статус', <Badge key="s" tone={meta.tone}>{meta.label}</Badge>],
            ].map(([label, value]) => (
              <div key={label}>
                <p className="text-[11.5px] uppercase tracking-wider text-stone">{label}</p>
                <p className="mt-1 text-[13.5px] font-medium text-espresso">{value}</p>
              </div>
            ))}
          </div>

          <Table>
            <thead>
              <tr>
                <Th>Продукт</Th>
                <Th className="text-right">Заказано</Th>
                <Th className="text-right">Получено</Th>
                <Th className="text-right">Цена</Th>
                <Th className="text-right">Сумма</Th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr key={item.id}>
                  <Td>{item.product?.name} <span className="text-[12px] text-mist">({item.product?.sku})</span></Td>
                  <Td className="tabular-nums text-right">{number(item.quantity)} {UNITS[item.product?.unit]}</Td>
                  <Td className="tabular-nums text-right text-stone">{number(item.received_quantity)}</Td>
                  <Td className="text-right"><Money value={item.unit_price} compact={false} /></Td>
                  <Td className="text-right font-medium"><Money value={item.total} /></Td>
                </tr>
              ))}
              <tr className="bg-cream/60 font-semibold">
                <Td colSpan={4}>Итого</Td>
                <Td className="text-right"><Money value={data.total} /></Td>
              </tr>
            </tbody>
          </Table>

          {canManage && (
            <div className="flex flex-wrap justify-end gap-3">
              {data.status === 'DRAFT' && (
                <Button variant="outline" onClick={() => changeStatus.mutate('ORDERED')} loading={changeStatus.isPending}>
                  Отправить поставщику
                </Button>
              )}
              {['DRAFT', 'ORDERED', 'PARTIALLY_RECEIVED'].includes(data.status) && (
                <Button variant="danger" onClick={() => changeStatus.mutate('CANCELLED')} loading={changeStatus.isPending}>
                  Отменить
                </Button>
              )}
              {['ORDERED', 'PARTIALLY_RECEIVED'].includes(data.status) && (
                <Button variant="gold" onClick={() => setReceiveOpen(true)}>
                  <PackageCheck className="h-4 w-4" /> Принять на склад
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      {receiveOpen && data && <ReceiveGoodsModal order={data} onClose={() => setReceiveOpen(false)} />}
    </Dialog>
  )
}
