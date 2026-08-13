import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Eye, FlaskConical, ClipboardList } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { Money } from '@/components/dashboard'
import {
  Card, Table, Th, Td, Button, Input, Select, Field, Dialog, Badge,
  Pagination, LoadingState, EmptyState,
} from '@/components/ui'
import { formatDate, number } from '@/lib/format'
import { cn, UNITS } from '@/lib/utils'

const IC_STATUS = {
  DRAFT: { label: 'Черновик', tone: 'neutral' },
  IN_PROGRESS: { label: 'Идет подсчет', tone: 'blue' },
  COMPLETED: { label: 'Завершена', tone: 'green' },
  CANCELLED: { label: 'Отменена', tone: 'red' },
}

/* ------------------------------------------------------- Inventory counts --- */
export function CountsTab({ warehouses }) {
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const [createOpen, setCreateOpen] = useState(false)
  const [detail, setDetail] = useState(null)
  const [form, setForm] = useState({ warehouse_id: '', date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) })

  const { data, isLoading } = useQuery({
    queryKey: ['inventory-counts', page],
    queryFn: () => api.get('/inventory-counts', { params: { page } }).then((r) => r.data),
  })

  const create = useMutation({
    mutationFn: () => api.post('/inventory-counts', form),
    onSuccess: (res) => {
      toast.success('Инвентаризация начата: системные остатки зафиксированы')
      qc.invalidateQueries({ queryKey: ['inventory-counts'] })
      setCreateOpen(false)
      setDetail(res.data.data.id)
    },
    onError: (e) => toast.error(apiError(e).message),
  })

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button variant="gold" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" /> Начать инвентаризацию
        </Button>
      </div>
      <Card>
        {isLoading ? (
          <LoadingState rows={6} />
        ) : !data?.data?.length ? (
          <EmptyState icon={ClipboardList} title="Инвентаризаций нет" description="Подсчитайте фактические остатки — расхождения станут излишками или недостачами с движениями по складу." />
        ) : (
          <>
            <Table>
              <thead>
                <tr><Th>Номер</Th><Th>Склад</Th><Th>Дата</Th><Th className="text-right">Позиций</Th><Th className="text-right">Излишки</Th><Th className="text-right">Недостача</Th><Th>Статус</Th><Th /></tr>
              </thead>
              <tbody>
                {data.data.map((c) => {
                  const meta = IC_STATUS[c.status] || IC_STATUS.IN_PROGRESS
                  return (
                    <tr key={c.id} className="cursor-pointer hover:bg-cream/50" onClick={() => setDetail(c.id)}>
                      <Td className="font-medium">{c.number}</Td>
                      <Td>{c.warehouse?.name}</Td>
                      <Td className="whitespace-nowrap text-stone">{formatDate(c.date)}</Td>
                      <Td className="tabular-nums text-right">{c.items_count}</Td>
                      <Td className="text-right text-profit"><Money value={c.surplus_value} /></Td>
                      <Td className="text-right text-loss"><Money value={c.shortage_value} /></Td>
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

      {createOpen && (
        <Dialog open onOpenChange={() => setCreateOpen(false)} title="Новая инвентаризация" description="Система зафиксирует текущие остатки склада для сверки.">
          <div className="space-y-4">
            <Field label="Склад" required>
              <Select value={form.warehouse_id} onChange={(e) => setForm((f) => ({ ...f, warehouse_id: e.target.value }))}>
                <option value="">Выберите склад</option>
                {(warehouses || []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </Select>
            </Field>
            <Field label="Дата" required>
              <Input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
            </Field>
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>Отмена</Button>
              <Button variant="gold" loading={create.isPending} onClick={() => create.mutate()}>Начать</Button>
            </div>
          </div>
        </Dialog>
      )}
      {detail && <CountDetail id={detail} onClose={() => setDetail(null)} />}
    </div>
  )
}

function CountDetail({ id, onClose }) {
  const qc = useQueryClient()
  const [edits, setEdits] = useState({})

  const { data: count, isLoading } = useQuery({
    queryKey: ['inventory-count', id],
    queryFn: () => api.get(`/inventory-counts/${id}`).then((r) => r.data.data),
  })

  const invalidate = () => {
    ;['inventory-counts', 'inventory-count', 'inventory-products', 'inventory-movements'].forEach((k) =>
      qc.invalidateQueries({ queryKey: [k] })
    )
  }

  const saveItems = useMutation({
    mutationFn: () =>
      api.put(`/inventory-counts/${id}/items`, {
        items: Object.entries(edits).map(([itemId, actual]) => ({ id: Number(itemId), actual_quantity: actual === '' ? null : actual })),
      }),
    onSuccess: () => {
      toast.success('Подсчет сохранен')
      setEdits({})
      invalidate()
    },
    onError: (e) => toast.error(apiError(e).message),
  })

  const complete = useMutation({
    mutationFn: async () => {
      if (Object.keys(edits).length) {
        await api.put(`/inventory-counts/${id}/items`, {
          items: Object.entries(edits).map(([itemId, actual]) => ({ id: Number(itemId), actual_quantity: actual === '' ? null : actual })),
        })
      }
      return api.post(`/inventory-counts/${id}/complete`)
    },
    onSuccess: () => {
      toast.success('Инвентаризация завершена: движения созданы, остатки скорректированы')
      invalidate()
    },
    onError: (e) => toast.error(apiError(e).message),
  })

  if (isLoading || !count) return <Dialog open onOpenChange={onClose} title="Загрузка..." wide><LoadingState rows={6} /></Dialog>

  const editable = ['DRAFT', 'IN_PROGRESS'].includes(count.status)
  const meta = IC_STATUS[count.status]

  return (
    <Dialog open onOpenChange={onClose} title={`Инвентаризация ${count.number}`} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-cream p-4 text-[13.5px] text-walnut">
          <span>{count.warehouse?.name} · {formatDate(count.date)}</span>
          <Badge tone={meta.tone}>{meta.label}</Badge>
        </div>
        <div className="max-h-[45vh] overflow-y-auto rounded-xl border border-espresso/8">
          <Table>
            <thead>
              <tr><Th>Продукт</Th><Th className="text-right">По системе</Th><Th className="text-right">Фактически</Th><Th className="text-right">Расхождение</Th></tr>
            </thead>
            <tbody>
              {count.items.map((item) => {
                const actual = edits[item.id] ?? item.actual_quantity ?? ''
                const diff = actual === '' ? null : Number(actual) - Number(item.system_quantity)
                return (
                  <tr key={item.id}>
                    <Td>{item.product?.name} <span className="text-[11.5px] text-mist">({UNITS[item.product?.unit]})</span></Td>
                    <Td className="tabular-nums text-right text-stone">{number(item.system_quantity)}</Td>
                    <Td className="text-right">
                      {editable ? (
                        <Input
                          type="number" min="0" step="0.001" className="ml-auto h-8 w-28 text-right"
                          value={actual}
                          onChange={(e) => setEdits((m) => ({ ...m, [item.id]: e.target.value }))}
                        />
                      ) : (
                        <span className="tabular-nums">{item.actual_quantity !== null ? number(item.actual_quantity) : '—'}</span>
                      )}
                    </Td>
                    <Td className={cn('tabular-nums text-right font-medium', diff > 0 ? 'text-profit' : diff < 0 ? 'text-loss' : 'text-mist')}>
                      {diff === null ? '—' : `${diff > 0 ? '+' : ''}${number(diff)}`}
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        </div>
        {editable && (
          <div className="flex justify-end gap-3">
            <Button variant="outline" loading={saveItems.isPending} onClick={() => saveItems.mutate()}>Сохранить подсчет</Button>
            <Button variant="gold" loading={complete.isPending} onClick={() => complete.mutate()}>Завершить и провести</Button>
          </div>
        )}
        {count.status === 'COMPLETED' && (
          <div className="flex justify-between rounded-xl bg-cream px-4 py-3 text-[13.5px]">
            <span className="text-profit">Излишки: <Money value={count.surplus_value} compact={false} /></span>
            <span className="text-loss">Недостача: <Money value={count.shortage_value} compact={false} /></span>
          </div>
        )}
      </div>
    </Dialog>
  )
}

/* ------------------------------------------------------------- Production --- */
export function ProductionTab({ warehouses }) {
  const qc = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)
  const [page, setPage] = useState(1)

  const { data, isLoading } = useQuery({
    queryKey: ['production', page],
    queryFn: () => api.get('/production', { params: { page } }).then((r) => r.data),
  })
  const { data: semiFinished } = useQuery({
    queryKey: ['semi-finished'],
    queryFn: () => api.get('/production/semi-finished').then((r) => r.data.data),
  })

  const complete = useMutation({
    mutationFn: ({ id, qty }) => api.post(`/production/${id}/complete`, { actual_quantity: qty }),
    onSuccess: () => {
      toast.success('Партия произведена: сырье списано, полуфабрикат оприходован')
      ;['production', 'inventory-products', 'inventory-movements', 'semi-finished'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
    },
    onError: (e) => toast.error(apiError(e).errors?.quantity?.[0] || apiError(e).message),
  })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-stone">
          Полуфабрикатов с рецептурой: {(semiFinished || []).length}
        </p>
        <Button variant="gold" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" /> Новая партия
        </Button>
      </div>

      <Card>
        {isLoading ? (
          <LoadingState rows={5} />
        ) : !data?.data?.length ? (
          <EmptyState icon={FlaskConical} title="Производственных партий нет" description="Производите полуфабрикаты: сырье списывается, готовый продукт приходуется по себестоимости партии." />
        ) : (
          <>
            <Table>
              <thead>
                <tr><Th>Партия</Th><Th>Полуфабрикат</Th><Th>Склад</Th><Th className="text-right">План</Th><Th className="text-right">Факт</Th><Th className="text-right">Себестоимость</Th><Th>Статус</Th><Th /></tr>
              </thead>
              <tbody>
                {data.data.map((b) => (
                  <tr key={b.id} className="hover:bg-cream/50">
                    <Td className="font-medium">{b.number}</Td>
                    <Td>{b.product?.name}</Td>
                    <Td className="text-stone">{b.warehouse?.name}</Td>
                    <Td className="tabular-nums text-right">{number(b.planned_quantity)} {UNITS[b.product?.unit]}</Td>
                    <Td className="tabular-nums text-right">{b.actual_quantity ? number(b.actual_quantity) : '—'}</Td>
                    <Td className="text-right"><Money value={b.total_cost} /></Td>
                    <Td>
                      <Badge tone={b.status === 'COMPLETED' ? 'green' : b.status === 'CANCELLED' ? 'red' : 'blue'}>
                        {b.status === 'COMPLETED' ? 'Выпущена' : b.status === 'CANCELLED' ? 'Отменена' : 'Черновик'}
                      </Badge>
                    </Td>
                    <Td>
                      {b.status === 'DRAFT' && (
                        <Button size="sm" variant="outline" loading={complete.isPending} onClick={() => {
                          const qty = window.prompt('Фактически произведено:', b.planned_quantity)
                          if (qty) complete.mutate({ id: b.id, qty })
                        }}>
                          Выпустить
                        </Button>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination meta={data} onPage={setPage} />
          </>
        )}
      </Card>

      {createOpen && <BatchModal warehouses={warehouses} semiFinished={semiFinished || []} onClose={() => setCreateOpen(false)} />}
    </div>
  )
}

function BatchModal({ warehouses, semiFinished, onClose }) {
  const qc = useQueryClient()
  const [form, setForm] = useState({ product_id: '', warehouse_id: '', planned_quantity: '' })

  const save = useMutation({
    mutationFn: () => api.post('/production', form),
    onSuccess: () => {
      toast.success('Партия создана')
      qc.invalidateQueries({ queryKey: ['production'] })
      onClose()
    },
    onError: (e) => toast.error(apiError(e).message),
  })

  const selected = semiFinished.find((p) => String(p.id) === String(form.product_id))

  return (
    <Dialog open onOpenChange={onClose} title="Производственная партия">
      <div className="space-y-4">
        <Field label="Полуфабрикат" required>
          <Select value={form.product_id} onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))}>
            <option value="">Выберите полуфабрикат</option>
            {semiFinished.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        {selected && (
          <div className="rounded-xl bg-cream px-4 py-3 text-[12.5px] text-walnut">
            <p className="mb-1 font-semibold">Рецептура на 1 {UNITS[selected.unit]}:</p>
            {selected.production_recipe?.map((r) => (
              <p key={r.id}>· {r.ingredient?.name} — {number(r.quantity)} {UNITS[r.ingredient?.unit]}</p>
            ))}
          </div>
        )}
        <div className="grid grid-cols-2 gap-4">
          <Field label="Склад" required>
            <Select value={form.warehouse_id} onChange={(e) => setForm((f) => ({ ...f, warehouse_id: e.target.value }))}>
              <option value="">Выберите склад</option>
              {(warehouses || []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </Select>
          </Field>
          <Field label="Плановое количество" required>
            <Input type="number" min="0" step="0.001" value={form.planned_quantity} onChange={(e) => setForm((f) => ({ ...f, planned_quantity: e.target.value }))} />
          </Field>
        </div>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>Отмена</Button>
          <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>Создать партию</Button>
        </div>
      </div>
    </Dialog>
  )
}
