import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Trash2, Eye, PackageCheck } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { Money } from '@/components/dashboard'
import {
  Card, Table, Th, Td, Button, Input, Select, Field, Dialog, Badge,
  Pagination, LoadingState, EmptyState,
} from '@/components/ui'
import { formatDate, formatTime, number } from '@/lib/format'
import { UNITS } from '@/lib/utils'

const PR_STATUS = {
  DRAFT: { label: 'Черновик', tone: 'neutral' },
  SUBMITTED: { label: 'На рассмотрении', tone: 'blue' },
  APPROVED: { label: 'Одобрена', tone: 'green' },
  REJECTED: { label: 'Отклонена', tone: 'red' },
  CONVERTED_TO_PO: { label: 'Создан заказ', tone: 'gold' },
}

/* ------------------------------------------------------ Purchase requests --- */
export function RequestsTab({ canManage }) {
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const [createOpen, setCreateOpen] = useState(false)
  const [detail, setDetail] = useState(null)

  const { data, isLoading } = useQuery({
    queryKey: ['purchase-requests', page],
    queryFn: () => api.get('/purchase-requests', { params: { page } }).then((r) => r.data),
  })

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button variant="gold" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" /> Новая заявка
        </Button>
      </div>
      <Card>
        {isLoading ? (
          <LoadingState rows={6} />
        ) : !data?.data?.length ? (
          <EmptyState title="Заявок нет" description="Кухня или склад создают заявку, менеджер закупок одобряет и превращает ее в заказ поставщику." />
        ) : (
          <>
            <Table>
              <thead>
                <tr><Th>Номер</Th><Th>Склад</Th><Th>Автор</Th><Th>Нужно к</Th><Th className="text-right">Позиций</Th><Th>Статус</Th><Th /></tr>
              </thead>
              <tbody>
                {data.data.map((pr) => {
                  const meta = PR_STATUS[pr.status] || PR_STATUS.SUBMITTED
                  return (
                    <tr key={pr.id} className="cursor-pointer hover:bg-cream/50" onClick={() => setDetail(pr.id)}>
                      <Td className="font-medium">{pr.number}</Td>
                      <Td>{pr.warehouse?.name}</Td>
                      <Td className="text-stone">{pr.creator?.name}</Td>
                      <Td className="whitespace-nowrap text-stone">{formatDate(pr.required_date)}</Td>
                      <Td className="tabular-nums text-right">{pr.items_count}</Td>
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

      {createOpen && <RequestModal onClose={() => setCreateOpen(false)} />}
      {detail && <RequestDetail id={detail} onClose={() => setDetail(null)} canManage={canManage} />}
    </div>
  )
}

function RequestModal({ onClose }) {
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

  const [form, setForm] = useState({ warehouse_id: '', reason: '', required_date: '' })
  const [items, setItems] = useState([{ product_id: '', quantity: '' }])

  const save = useMutation({
    mutationFn: () => api.post('/purchase-requests', { ...form, required_date: form.required_date || null, items: items.filter((i) => i.product_id && i.quantity) }),
    onSuccess: () => {
      toast.success('Заявка отправлена')
      qc.invalidateQueries({ queryKey: ['purchase-requests'] })
      onClose()
    },
    onError: (e) => toast.error(apiError(e).message),
  })

  return (
    <Dialog open onOpenChange={onClose} title="Заявка на закупку" wide>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Склад" required>
            <Select value={form.warehouse_id} onChange={(e) => setForm((f) => ({ ...f, warehouse_id: e.target.value }))}>
              <option value="">Выберите склад</option>
              {(warehouses || []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </Select>
          </Field>
          <Field label="Нужно к дате">
            <Input type="date" value={form.required_date} onChange={(e) => setForm((f) => ({ ...f, required_date: e.target.value }))} />
          </Field>
          <Field label="Причина">
            <Input value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} placeholder="Остатки на минимуме..." />
          </Field>
        </div>
        <div className="space-y-2.5">
          {items.map((item, idx) => (
            <div key={idx} className="flex items-center gap-2.5">
              <Select className="flex-1" value={item.product_id} onChange={(e) => setItems((arr) => arr.map((x, i) => (i === idx ? { ...x, product_id: e.target.value } : x)))}>
                <option value="">Продукт...</option>
                {(products || []).map((p) => <option key={p.id} value={p.id}>{p.name} ({UNITS[p.unit]})</option>)}
              </Select>
              <Input type="number" min="0" step="0.001" placeholder="Кол-во" className="w-28" value={item.quantity} onChange={(e) => setItems((arr) => arr.map((x, i) => (i === idx ? { ...x, quantity: e.target.value } : x)))} />
              <button onClick={() => setItems((arr) => arr.filter((_, i) => i !== idx))} disabled={items.length === 1} className="cursor-pointer rounded-lg p-2 text-stone hover:text-loss disabled:opacity-40">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          <Button variant="subtle" size="sm" onClick={() => setItems((arr) => [...arr, { product_id: '', quantity: '' }])}>
            <Plus className="h-3.5 w-3.5" /> Добавить позицию
          </Button>
        </div>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>Отмена</Button>
          <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>Отправить заявку</Button>
        </div>
      </div>
    </Dialog>
  )
}

function RequestDetail({ id, onClose, canManage }) {
  const qc = useQueryClient()
  const [supplierId, setSupplierId] = useState('')

  const { data: pr, isLoading } = useQuery({
    queryKey: ['purchase-request', id],
    queryFn: () => api.get(`/purchase-requests/${id}`).then((r) => r.data.data),
  })
  const { data: suppliers } = useQuery({
    queryKey: ['suppliers-all'],
    queryFn: () => api.get('/suppliers', { params: { per_page: 100 } }).then((r) => r.data.data),
    staleTime: 300000,
  })

  const act = useMutation({
    mutationFn: (status) => api.post(`/purchase-requests/${id}/status`, { status, supplier_id: supplierId || null }),
    onSuccess: (res, status) => {
      toast.success(status === 'APPROVED' ? `Создан заказ ${res.data.purchase_order?.number}` : 'Заявка отклонена')
      qc.invalidateQueries({ queryKey: ['purchase-requests'] })
      qc.invalidateQueries({ queryKey: ['purchases'] })
      onClose()
    },
    onError: (e) => toast.error(apiError(e).message),
  })

  if (isLoading || !pr) return <Dialog open onOpenChange={onClose} title="Загрузка..." wide><LoadingState rows={4} /></Dialog>

  const meta = PR_STATUS[pr.status] || PR_STATUS.SUBMITTED

  return (
    <Dialog open onOpenChange={onClose} title={`Заявка ${pr.number}`} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-cream p-4 text-[13.5px] text-walnut">
          <span>{pr.warehouse?.name} · {pr.creator?.name} · {pr.reason || 'без причины'}</span>
          <Badge tone={meta.tone}>{meta.label}</Badge>
        </div>
        <Table>
          <thead><tr><Th>Продукт</Th><Th className="text-right">Остаток на момент заявки</Th><Th className="text-right">Запрошено</Th></tr></thead>
          <tbody>
            {pr.items.map((i) => (
              <tr key={i.id}>
                <Td>{i.product?.name}</Td>
                <Td className="tabular-nums text-right text-stone">{number(i.stock_at_request)} {UNITS[i.product?.unit]}</Td>
                <Td className="tabular-nums text-right font-medium">{number(i.quantity)} {UNITS[i.product?.unit]}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
        {canManage && pr.status === 'SUBMITTED' && (
          <div className="flex flex-wrap items-end justify-end gap-3">
            <Field label="Поставщик для заказа" className="min-w-64">
              <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                <option value="">Выберите поставщика</option>
                {(suppliers || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
            <Button variant="danger" loading={act.isPending} onClick={() => act.mutate('REJECTED')}>Отклонить</Button>
            <Button variant="gold" disabled={!supplierId} loading={act.isPending} onClick={() => act.mutate('APPROVED')}>
              Одобрить и создать заказ
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  )
}

/* --------------------------------------------------------- Goods receipts --- */
export function ReceiptsTab() {
  const [page, setPage] = useState(1)
  const [detail, setDetail] = useState(null)

  const { data, isLoading } = useQuery({
    queryKey: ['goods-receipts', page],
    queryFn: () => api.get('/goods-receipts', { params: { page } }).then((r) => r.data),
  })

  return (
    <Card>
      {isLoading ? (
        <LoadingState rows={6} />
      ) : !data?.data?.length ? (
        <EmptyState title="Приемок нет" description="Приемки создаются из заказа поставщику — полностью или частями, по фактическому весу." />
      ) : (
        <>
          <Table>
            <thead>
              <tr><Th>Номер</Th><Th>Заказ</Th><Th>Поставщик</Th><Th>Принято</Th><Th>Кто принял</Th><Th className="text-right">Позиций</Th><Th className="text-right">Сумма</Th></tr>
            </thead>
            <tbody>
              {data.data.map((gr) => (
                <tr key={gr.id} className="cursor-pointer hover:bg-cream/50" onClick={() => setDetail(gr.id)}>
                  <Td className="font-medium">{gr.number}</Td>
                  <Td>{gr.order?.number}</Td>
                  <Td className="text-stone">{gr.order?.supplier?.name}</Td>
                  <Td className="whitespace-nowrap text-stone">{formatDate(gr.received_at)} {formatTime(gr.received_at?.slice(11))}</Td>
                  <Td className="text-stone">{gr.receiver?.name || '—'}</Td>
                  <Td className="tabular-nums text-right">{gr.items_count}</Td>
                  <Td className="text-right font-medium"><Money value={gr.total} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination meta={data} onPage={setPage} />
        </>
      )}
      {detail && <ReceiptDetail id={detail} onClose={() => setDetail(null)} />}
    </Card>
  )
}

function ReceiptDetail({ id, onClose }) {
  const { data: gr, isLoading } = useQuery({
    queryKey: ['goods-receipt', id],
    queryFn: () => api.get(`/goods-receipts/${id}`).then((r) => r.data.data),
  })

  if (isLoading || !gr) return <Dialog open onOpenChange={onClose} title="Загрузка..." wide><LoadingState rows={4} /></Dialog>

  return (
    <Dialog open onOpenChange={onClose} title={`Приемка ${gr.number}`} wide>
      <div className="space-y-4">
        <p className="rounded-xl bg-cream p-4 text-[13.5px] text-walnut">
          Заказ {gr.order?.number} · {gr.order?.supplier?.name} · {formatDate(gr.received_at)}
          {gr.note && <span className="text-stone"> — {gr.note}</span>}
        </p>
        <Table>
          <thead><tr><Th>Продукт</Th><Th className="text-right">Принято</Th><Th className="text-right">Отклонено</Th><Th className="text-right">Цена</Th><Th className="text-right">Сумма</Th></tr></thead>
          <tbody>
            {gr.items.map((i) => (
              <tr key={i.id}>
                <Td>{i.product?.name}</Td>
                <Td className="tabular-nums text-right font-medium">{number(i.received_quantity)} {UNITS[i.product?.unit]}</Td>
                <Td className="tabular-nums text-right text-loss">{Number(i.rejected_quantity) > 0 ? number(i.rejected_quantity) : '—'}</Td>
                <Td className="text-right"><Money value={i.unit_price} compact={false} /></Td>
                <Td className="text-right font-medium"><Money value={i.total} /></Td>
              </tr>
            ))}
            <tr className="bg-cream/60 font-semibold">
              <Td colSpan={4}>Итого (создана задолженность поставщику)</Td>
              <Td className="text-right"><Money value={gr.total} /></Td>
            </tr>
          </tbody>
        </Table>
      </div>
    </Dialog>
  )
}

/* ------------------------------------------- Partial receive from PO detail --- */
export function ReceiveGoodsModal({ order, onClose }) {
  const qc = useQueryClient()
  const [note, setNote] = useState('')
  const [lines, setLines] = useState(
    order.items
      .filter((i) => Number(i.quantity) - Number(i.received_quantity) > 0.001)
      .map((i) => ({
        product_id: i.product_id,
        name: i.product?.name,
        unit: i.product?.unit,
        remaining: Number(i.quantity) - Number(i.received_quantity),
        received_quantity: Number(i.quantity) - Number(i.received_quantity),
        rejected_quantity: 0,
      }))
  )

  const save = useMutation({
    mutationFn: () =>
      api.post('/goods-receipts', {
        purchase_order_id: order.id,
        note: note || null,
        items: lines.filter((l) => Number(l.received_quantity) > 0),
      }),
    onSuccess: (res) => {
      toast.success(`Приемка ${res.data.data.number}: склад пополнен, создана задолженность`)
      ;['purchases', 'purchase', 'goods-receipts', 'inventory-products', 'inventory-movements', 'debts'].forEach((k) =>
        qc.invalidateQueries({ queryKey: [k] })
      )
      onClose()
    },
    onError: (e) => toast.error(apiError(e).errors?.items?.[0] || apiError(e).message),
  })

  return (
    <Dialog open onOpenChange={onClose} title={`Приемка по заказу ${order.number}`} description="Укажите фактически принятое количество (можно частично)." wide>
      <div className="space-y-4">
        <Table>
          <thead><tr><Th>Продукт</Th><Th className="text-right">Осталось принять</Th><Th className="text-right">Принимаем сейчас</Th><Th className="text-right">Брак/отказ</Th></tr></thead>
          <tbody>
            {lines.map((l, idx) => (
              <tr key={l.product_id}>
                <Td>{l.name}</Td>
                <Td className="tabular-nums text-right text-stone">{number(l.remaining)} {UNITS[l.unit]}</Td>
                <Td className="text-right">
                  <Input
                    type="number" min="0" step="0.001" className="ml-auto h-9 w-28 text-right"
                    value={l.received_quantity}
                    onChange={(e) => setLines((arr) => arr.map((x, i) => (i === idx ? { ...x, received_quantity: e.target.value } : x)))}
                  />
                </Td>
                <Td className="text-right">
                  <Input
                    type="number" min="0" step="0.001" className="ml-auto h-9 w-24 text-right"
                    value={l.rejected_quantity}
                    onChange={(e) => setLines((arr) => arr.map((x, i) => (i === idx ? { ...x, rejected_quantity: e.target.value } : x)))}
                  />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
        <Field label="Комментарий">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Например: первая машина, довоз завтра" />
        </Field>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>Отмена</Button>
          <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>
            <PackageCheck className="h-4 w-4" /> Провести приемку
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
