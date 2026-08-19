import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Trash2, Eye } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import {
  Card, Table, Th, Td, Button, Input, Select, Field, Dialog, Badge,
  Pagination, LoadingState, EmptyState, ErrorState,
} from '@/components/ui'
import { formatDate, number } from '@/lib/format'
import { UNITS } from '@/lib/utils'

const STATUS = {
  DRAFT: { label: 'Черновик', tone: 'neutral', next: [['REQUESTED', 'Запросить']] },
  REQUESTED: { label: 'Запрошено', tone: 'blue', next: [['APPROVED', 'Утвердить']] },
  APPROVED: { label: 'Утверждено', tone: 'gold', next: [['IN_TRANSIT', 'В пути']] },
  IN_TRANSIT: { label: 'В пути', tone: 'gold', next: [['RECEIVED', 'Принять']] },
  RECEIVED: { label: 'Получено', tone: 'green', next: [] },
  CANCELLED: { label: 'Отменено', tone: 'red', next: [] },
}

export default function Transfers({ embedded = false }) {
  const { can } = useAuth()
  const [page, setPage] = useState(1)
  const [createOpen, setCreateOpen] = useState(false)
  const [detailId, setDetailId] = useState(null)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['transfers', page],
    queryFn: () => api.get('/transfers', { params: { page } }).then((r) => r.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        {embedded ? (
          <p className="text-[13.5px] text-stone">
            Передача продуктов между складами ресторанов сети и центральным складом
          </p>
        ) : (
          <div>
            <h1 className="font-serif text-[30px] font-medium text-espresso">Перемещения</h1>
            <p className="mt-1 text-[13.5px] text-stone">Движение запасов между центральным складом и ресторанами</p>
          </div>
        )}
        {can('manage_inventory') && (
          <Button variant="gold" className="ml-auto" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Новое перемещение
          </Button>
        )}
      </div>

      <Card>
        {isLoading ? (
          <LoadingState rows={8} />
        ) : !data?.data?.length ? (
          <EmptyState title="Перемещений нет" description="Создайте перемещение, чтобы передать продукты между складами." />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Номер</Th>
                  <Th>Откуда</Th>
                  <Th>Куда</Th>
                  <Th>Создано</Th>
                  <Th className="text-right">Позиций</Th>
                  <Th>Статус</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {data.data.map((t) => {
                  const meta = STATUS[t.status] || STATUS.DRAFT
                  return (
                    <tr key={t.id} className="cursor-pointer hover:bg-cream/50" onClick={() => setDetailId(t.id)}>
                      <Td className="font-medium">{t.number}</Td>
                      <Td>{t.from_warehouse?.name}</Td>
                      <Td>{t.to_warehouse?.name}</Td>
                      <Td className="whitespace-nowrap text-stone">{formatDate(t.created_at)}</Td>
                      <Td className="tabular-nums text-right">{t.items_count}</Td>
                      <Td><Badge tone={meta.tone}>{meta.label}</Badge></Td>
                      <Td><Eye className="h-4 w-4 text-stone" /></Td>
                    </tr>
                  )
                })}
              </tbody>
            </Table>
            <Pagination meta={data} onPage={setPage} />
          </>
        )}
      </Card>

      {createOpen && <TransferModal onClose={() => setCreateOpen(false)} />}
      {detailId && <TransferDetail id={detailId} onClose={() => setDetailId(null)} canManage={can('manage_inventory')} />}
    </div>
  )
}

function TransferModal({ onClose }) {
  const qc = useQueryClient()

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

  const [form, setForm] = useState({ from_warehouse_id: '', to_warehouse_id: '', note: '' })
  const [items, setItems] = useState([{ product_id: '', quantity: '' }])
  const [errors, setErrors] = useState({})

  const save = useMutation({
    mutationFn: () =>
      api.post('/transfers', { ...form, items: items.filter((i) => i.product_id && i.quantity) }),
    onSuccess: () => {
      toast.success('Перемещение создано')
      qc.invalidateQueries({ queryKey: ['transfers'] })
      onClose()
    },
    onError: (e) => {
      const err = apiError(e)
      setErrors(err.errors)
      toast.error(err.message)
    },
  })

  return (
    <Dialog open onOpenChange={onClose} title="Новое перемещение" wide>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Со склада" error={errors.from_warehouse_id?.[0]} required>
            <Select value={form.from_warehouse_id} onChange={(e) => setForm((f) => ({ ...f, from_warehouse_id: e.target.value }))}>
              <option value="">Выберите склад</option>
              {(warehouses || []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </Select>
          </Field>
          <Field label="На склад" error={errors.to_warehouse_id?.[0]} required>
            <Select value={form.to_warehouse_id} onChange={(e) => setForm((f) => ({ ...f, to_warehouse_id: e.target.value }))}>
              <option value="">Выберите склад</option>
              {(warehouses || []).filter((w) => String(w.id) !== String(form.from_warehouse_id)).map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </Select>
          </Field>
        </div>

        <div>
          <p className="mb-2 text-[13px] font-medium text-walnut">Позиции</p>
          <div className="space-y-2.5">
            {items.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2.5">
                <Select className="flex-1" value={item.product_id} onChange={(e) => setItems((arr) => arr.map((x, i) => (i === idx ? { ...x, product_id: e.target.value } : x)))}>
                  <option value="">Продукт...</option>
                  {(products || []).map((p) => <option key={p.id} value={p.id}>{p.name} ({UNITS[p.unit]})</option>)}
                </Select>
                <Input
                  type="number" min="0" step="0.001" placeholder="Кол-во" className="w-32"
                  value={item.quantity}
                  onChange={(e) => setItems((arr) => arr.map((x, i) => (i === idx ? { ...x, quantity: e.target.value } : x)))}
                />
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
          <Button variant="subtle" size="sm" className="mt-3" onClick={() => setItems((arr) => [...arr, { product_id: '', quantity: '' }])}>
            <Plus className="h-3.5 w-3.5" /> Добавить позицию
          </Button>
        </div>

        <Field label="Комментарий">
          <Input value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
        </Field>

        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose}>Отмена</Button>
          <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>Создать</Button>
        </div>
      </div>
    </Dialog>
  )
}

function TransferDetail({ id, onClose, canManage }) {
  const qc = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['transfer', id],
    queryFn: () => api.get(`/transfers/${id}`).then((r) => r.data.data),
  })

  const changeStatus = useMutation({
    mutationFn: (status) => api.post(`/transfers/${id}/status`, { status }),
    onSuccess: (_, status) => {
      toast.success(status === 'RECEIVED' ? 'Перемещение завершено: остатки обновлены' : 'Статус обновлен')
      qc.invalidateQueries({ queryKey: ['transfers'] })
      qc.invalidateQueries({ queryKey: ['transfer', id] })
      qc.invalidateQueries({ queryKey: ['inventory-products'] })
      qc.invalidateQueries({ queryKey: ['inventory-movements'] })
    },
    onError: (e) => toast.error(apiError(e).message),
  })

  const meta = data ? STATUS[data.status] : null

  return (
    <Dialog open onOpenChange={onClose} title={data ? `Перемещение ${data.number}` : 'Загрузка...'} wide>
      {isLoading || !data ? (
        <LoadingState rows={4} />
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-cream p-5">
            <p className="text-[14px] text-walnut">
              <span className="font-semibold text-espresso">{data.from_warehouse?.name}</span>
              {' → '}
              <span className="font-semibold text-espresso">{data.to_warehouse?.name}</span>
            </p>
            <Badge tone={meta.tone}>{meta.label}</Badge>
          </div>

          <Table>
            <thead>
              <tr>
                <Th>Продукт</Th>
                <Th className="text-right">Количество</Th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr key={item.id}>
                  <Td>{item.product?.name}</Td>
                  <Td className="tabular-nums text-right">{number(item.quantity)} {UNITS[item.product?.unit]}</Td>
                </tr>
              ))}
            </tbody>
          </Table>

          {canManage && (meta.next.length > 0 || !['RECEIVED', 'CANCELLED'].includes(data.status)) && (
            <div className="flex justify-end gap-3">
              {!['RECEIVED', 'CANCELLED'].includes(data.status) && (
                <Button variant="danger" onClick={() => changeStatus.mutate('CANCELLED')} loading={changeStatus.isPending}>
                  Отменить
                </Button>
              )}
              {meta.next.map(([status, label]) => (
                <Button key={status} variant="gold" onClick={() => changeStatus.mutate(status)} loading={changeStatus.isPending}>
                  {label}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
    </Dialog>
  )
}
