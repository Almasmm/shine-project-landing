import { useState } from 'react'
import { tr } from '@/lib/i18n'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Trash2, Eye } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { useFilters } from '@/context/FiltersContext'
import { Money } from '@/components/dashboard'
import {
  Card, Table, Th, Td, Button, Input, Select, Field, Dialog, Badge,
  Pagination, LoadingState, EmptyState, ErrorState,
} from '@/components/ui'
import ExportButton from '@/components/ExportButton'
import { formatDate, number, pct } from '@/lib/format'
import { UNITS } from '@/lib/utils'

const REASONS = {
  SPOILAGE: { label: 'Порча', tone: 'red' },
  KITCHEN: { label: 'Кухня / проработка', tone: 'gold' },
  STAFF_MEAL: { label: 'Питание персонала', tone: 'blue' },
  DAMAGE: { label: 'Повреждение', tone: 'red' },
  ERROR: { label: 'Ошибка', tone: 'neutral' },
  OTHER: { label: 'Другое', tone: 'neutral' },
}

export default function WriteOffs() {
  const { can } = useAuth()
  const { params } = useFilters()
  const [page, setPage] = useState(1)
  const [reason, setReason] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [detailId, setDetailId] = useState(null)

  const listParams = { ...params, page, reason: reason || undefined }

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['write-offs', listParams],
    queryFn: () => api.get('/write-offs', { params: listParams }).then((r) => r.data),
  })

  const report = useQuery({
    queryKey: ['write-offs-report', params],
    queryFn: () => api.get('/reports/write-offs', { params }).then((r) => r.data.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[30px] font-medium text-espresso">Списания</h1>
          <p className="mt-1 text-[13.5px] text-stone">Каждое списание уменьшает остатки и фиксирует стоимость потерь</p>
        </div>
        <div className="flex items-center gap-2.5">
          <ExportButton dataset="write-offs" />
          {can('manage_inventory') && (
            <Button variant="gold" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> Новое списание
            </Button>
          )}
        </div>
      </div>

      {/* Analytics */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5">
          <p className="text-[12.5px] uppercase tracking-wider text-stone">Сумма списаний за период</p>
          <p className="tabular-nums mt-1.5 text-3xl font-bold text-loss"><Money value={report.data?.total} /></p>
        </Card>
        <Card className="p-5 lg:col-span-2">
          <p className="mb-3 text-[12.5px] uppercase tracking-wider text-stone">По ресторанам</p>
          <div className="space-y-2">
            {(report.data?.by_restaurant || []).map((r) => {
              const max = Math.max(...(report.data?.by_restaurant || []).map((x) => Number(x.total)), 1)
              return (
                <div key={r.name} className="flex items-center gap-3">
                  <span className="w-28 truncate text-[13px] text-walnut">{r.name}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-cream">
                    <div className="h-full rounded-full bg-loss/70" style={{ width: `${(Number(r.total) / max) * 100}%` }} />
                  </div>
                  <span className="tabular-nums w-24 text-right text-[13px] font-medium"><Money value={r.total} /></span>
                </div>
              )
            })}
            {!report.data?.by_restaurant?.length && <p className="text-[13px] text-stone">Нет данных за период</p>}
          </div>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap gap-3 px-6 pb-2 pt-5">
          <Select className="max-w-[220px]" value={reason} onChange={(e) => { setReason(e.target.value); setPage(1) }}>
            <option value="">Все причины</option>
            {Object.entries(REASONS).map(([v, m]) => <option key={v} value={v}>{tr(m.label)}</option>)}
          </Select>
        </div>

        {isLoading ? (
          <LoadingState rows={8} />
        ) : !data?.data?.length ? (
          <EmptyState title="Списаний нет" />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Номер</Th>
                  <Th>Дата</Th>
                  <Th>Ресторан</Th>
                  <Th>Причина</Th>
                  <Th className="text-right">Позиций</Th>
                  <Th className="text-right">Стоимость</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {data.data.map((wo) => {
                  const meta = REASONS[wo.reason] || REASONS.OTHER
                  return (
                    <tr key={wo.id} className="cursor-pointer hover:bg-cream/50" onClick={() => setDetailId(wo.id)}>
                      <Td className="font-medium">{wo.number}</Td>
                      <Td className="whitespace-nowrap">{formatDate(wo.date)}</Td>
                      <Td className="text-stone">{wo.restaurant?.name || '—'}</Td>
                      <Td><Badge tone={meta.tone}>{meta.label}</Badge></Td>
                      <Td className="tabular-nums text-right">{wo.items_count}</Td>
                      <Td className="text-right font-semibold text-loss"><Money value={wo.total_cost} /></Td>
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

      {createOpen && <WriteOffModal onClose={() => setCreateOpen(false)} />}
      {detailId && <WriteOffDetail id={detailId} onClose={() => setDetailId(null)} />}
    </div>
  )
}

function WriteOffModal({ onClose }) {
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

  const [form, setForm] = useState({
    warehouse_id: '',
    reason: 'SPOILAGE',
    date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10),
    comment: '',
  })
  const [items, setItems] = useState([{ product_id: '', quantity: '' }])
  const [errors, setErrors] = useState({})

  const save = useMutation({
    mutationFn: () =>
      api.post('/write-offs', { ...form, items: items.filter((i) => i.product_id && i.quantity) }),
    onSuccess: () => {
      toast.success('Списание проведено: остатки уменьшены')
      qc.invalidateQueries({ queryKey: ['write-offs'] })
      qc.invalidateQueries({ queryKey: ['write-offs-report'] })
      qc.invalidateQueries({ queryKey: ['inventory-products'] })
      qc.invalidateQueries({ queryKey: ['inventory-movements'] })
      onClose()
    },
    onError: (e) => {
      const err = apiError(e)
      setErrors(err.errors)
      toast.error(err.errors.quantity?.[0] || err.message)
    },
  })

  const productById = (id) => (products || []).find((p) => String(p.id) === String(id))
  const total = items.reduce((sum, i) => sum + (Number(i.quantity) || 0) * Number(productById(i.product_id)?.avg_price || 0), 0)

  return (
    <Dialog open onOpenChange={onClose} title="Новое списание" wide>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Склад" error={errors.warehouse_id?.[0]} required>
            <Select value={form.warehouse_id} onChange={(e) => setForm((f) => ({ ...f, warehouse_id: e.target.value }))}>
              <option value="">Выберите склад</option>
              {(warehouses || []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </Select>
          </Field>
          <Field label="Причина" required>
            <Select value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}>
              {Object.entries(REASONS).map(([v, m]) => <option key={v} value={v}>{tr(m.label)}</option>)}
            </Select>
          </Field>
          <Field label="Дата" required>
            <Input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
          </Field>
        </div>

        <div>
          <p className="mb-2 text-[13px] font-medium text-walnut">Позиции списания</p>
          <div className="space-y-2.5">
            {items.map((item, idx) => {
              const product = productById(item.product_id)
              return (
                <div key={idx} className="flex items-center gap-2.5">
                  <Select className="flex-1" value={item.product_id} onChange={(e) => setItems((arr) => arr.map((x, i) => (i === idx ? { ...x, product_id: e.target.value } : x)))}>
                    <option value="">Продукт...</option>
                    {(products || []).map((p) => <option key={p.id} value={p.id}>{p.name} ({UNITS[p.unit]})</option>)}
                  </Select>
                  <Input
                    type="number" min="0" step="0.001" className="w-32"
                    placeholder={product ? `Кол-во, ${UNITS[product.unit]}` : 'Кол-во'}
                    value={item.quantity}
                    onChange={(e) => setItems((arr) => arr.map((x, i) => (i === idx ? { ...x, quantity: e.target.value } : x)))}
                  />
                  <span className="tabular-nums w-24 text-right text-[13px] text-stone">
                    <Money value={(Number(item.quantity) || 0) * Number(product?.avg_price || 0)} compact={false} />
                  </span>
                  <button
                    onClick={() => setItems((arr) => arr.filter((_, i) => i !== idx))}
                    disabled={items.length === 1}
                    className="cursor-pointer rounded-lg p-2 text-stone hover:bg-loss-soft hover:text-loss disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              )
            })}
          </div>
          <Button variant="subtle" size="sm" className="mt-3" onClick={() => setItems((arr) => [...arr, { product_id: '', quantity: '' }])}>
            <Plus className="h-3.5 w-3.5" /> Добавить позицию
          </Button>
        </div>

        <Field label="Комментарий">
          <Input value={form.comment} onChange={(e) => setForm((f) => ({ ...f, comment: e.target.value }))} />
        </Field>

        <div className="flex items-center justify-between border-t border-espresso/8 pt-4">
          <p className="text-[14px] text-walnut">
            Стоимость списания: <span className="tabular-nums font-semibold text-loss"><Money value={total} compact={false} /></span>
          </p>
          <div className="flex gap-3">
            <Button variant="outline" onClick={onClose}>Отмена</Button>
            <Button variant="danger" loading={save.isPending} onClick={() => save.mutate()}>Провести списание</Button>
          </div>
        </div>
      </div>
    </Dialog>
  )
}

function WriteOffDetail({ id, onClose }) {
  const { data, isLoading } = useQuery({
    queryKey: ['write-off', id],
    queryFn: () => api.get(`/write-offs/${id}`).then((r) => r.data.data),
  })

  return (
    <Dialog open onOpenChange={onClose} title={data ? `Списание ${data.number}` : 'Загрузка...'} wide>
      {isLoading || !data ? (
        <LoadingState rows={4} />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 rounded-xl bg-cream p-5 sm:grid-cols-4">
            {[
              ['Дата', formatDate(data.date)],
              ['Ресторан', data.restaurant?.name || '—'],
              ['Причина', REASONS[data.reason]?.label || data.reason],
              ['Автор', data.creator?.name || '—'],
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
                <Th className="text-right">Количество</Th>
                <Th className="text-right">Цена</Th>
                <Th className="text-right">Стоимость</Th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr key={item.id}>
                  <Td>{item.product?.name}</Td>
                  <Td className="tabular-nums text-right">{number(item.quantity)} {UNITS[item.product?.unit]}</Td>
                  <Td className="text-right"><Money value={item.unit_cost} compact={false} /></Td>
                  <Td className="text-right font-medium"><Money value={item.total_cost} /></Td>
                </tr>
              ))}
              <tr className="bg-cream/60 font-semibold">
                <Td colSpan={3}>Итого</Td>
                <Td className="text-right text-loss"><Money value={data.total_cost} /></Td>
              </tr>
            </tbody>
          </Table>
        </div>
      )}
    </Dialog>
  )
}
