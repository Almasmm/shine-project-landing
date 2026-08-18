import { useState } from 'react'
import { tr } from '@/lib/i18n'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Trash2, PackageCheck, Eye, ClipboardList } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { Money } from '@/components/dashboard'
import { Card, Table, Th, Td, Button, Input, Select, Field, Dialog, ConfirmDialog, Badge, Pagination, LoadingState, EmptyState, ErrorState, Segmented } from '@/components/ui'
import ExportButton from '@/components/ExportButton'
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
          <h1 className="font-serif text-[30px] font-medium text-espresso">{tr('Закупки')}</h1>
          <p className="mt-1 text-[13.5px] text-stone">{tr('Заявка → заказ → приемка → задолженность → оплата')}</p>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-3">
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              ['orders', 'Заказы'],
              ['requests', 'Заявки'],
              ['receipts', 'Приемки'],
            ]}
          />
          <ExportButton dataset="purchases" />
          {can('manage_inventory') && tab === 'orders' && (
            <>
              <SuggestedListButton />
              <Button variant="gold" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" /> Новый заказ
              </Button>
            </>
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
            <option value="">{tr('Все статусы')}</option>
            {Object.entries(PO_STATUS).map(([v, m]) => <option key={v} value={v}>{tr(m.label)}</option>)}
          </Select>
        </div>

        {isLoading ? (
          <LoadingState rows={8} />
        ) : !data?.data?.length ? (
          <EmptyState title={tr('Заказов нет')} />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>{tr('Номер')}</Th>
                  <Th>{tr('Поставщик')}</Th>
                  <Th>{tr('Склад')}</Th>
                  <Th>{tr('Дата заказа')}</Th>
                  <Th>{tr('Ожидается')}</Th>
                  <Th className="text-right">{tr('Позиций')}</Th>
                  <Th className="text-right">{tr('Сумма')}</Th>
                  <Th>{tr('Статус')}</Th>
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
    order_date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10),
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
    <Dialog open onOpenChange={onClose} title={tr('Новый заказ поставщику')} wide>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Поставщик" error={errors.supplier_id?.[0]} required>
            <Select value={form.supplier_id} onChange={(e) => setForm((f) => ({ ...f, supplier_id: e.target.value }))}>
              <option value="">{tr('Выберите поставщика')}</option>
              {(suppliers || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label="Склад приемки" error={errors.warehouse_id?.[0]} required>
            <Select value={form.warehouse_id} onChange={(e) => setForm((f) => ({ ...f, warehouse_id: e.target.value }))}>
              <option value="">{tr('Выберите склад')}</option>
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
              <option value="DRAFT">{tr('Черновик')}</option>
              <option value="ORDERED">{tr('Заказан')}</option>
            </Select>
          </Field>
        </div>

        <div>
          <p className="mb-2 text-[13px] font-medium text-walnut">{tr('Позиции заказа')}</p>
          {errors.items && <p className="mb-2 text-[12.5px] text-loss">{errors.items[0]}</p>}
          <div className="space-y-2.5">
            {items.map((item, idx) => {
              // §5.6.7: «2 ящика колы» разворачиваются в базовые единицы.
              const product = (products || []).find((p) => String(p.id) === String(item.product_id))
              const perPack = Number(product?.units_per_package) || 0
              return (
                <div key={idx} className="flex items-center gap-2.5">
                  <Select className="flex-1" value={item.product_id} onChange={(e) => setItem(idx, { product_id: e.target.value })}>
                    <option value="">{tr('Продукт...')}</option>
                    {(products || []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({UNITS[p.unit] || p.unit}{p.units_per_package ? ` · ${p.package_name || 'упак'} = ${number(p.units_per_package)}` : ''})
                      </option>
                    ))}
                  </Select>
                  {perPack > 0 && (
                    <Input
                      type="number" min="0" step="1"
                      placeholder={product.package_name || 'Упак.'}
                      title={`${product.package_name || 'Упаковок'} — пересчитается в ${UNITS[product.unit] || product.unit}`}
                      className="w-20"
                      onChange={(e) => {
                        const packs = Number(e.target.value)
                        if (packs > 0) setItem(idx, { quantity: String(Math.round(packs * perPack * 1000) / 1000) })
                      }}
                    />
                  )}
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
              )
            })}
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
            <Button variant="outline" onClick={onClose}>{tr('Отмена')}</Button>
            <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>{tr('Создать заказ')}</Button>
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
                <Th>{tr('Продукт')}</Th>
                <Th className="text-right">{tr('Заказано')}</Th>
                <Th className="text-right">{tr('Получено')}</Th>
                <Th className="text-right">{tr('Цена')}</Th>
                <Th className="text-right">{tr('Сумма')}</Th>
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
                <Td colSpan={4}>{tr('Итого')}</Td>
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

/* --------------------------------------------- Лист закупки (§5.6.1) -------- */
/*
 * Суммарная потребность подтвержденных банкетов периода по нормам меню
 * минус остатки склада. Расчет — черновик: администратор правит количество
 * и создает заказ поставщику одной кнопкой.
 */
function SuggestedListButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <ClipboardList className="h-4 w-4" /> Лист закупки
      </Button>
      {open && <SuggestedListDialog onClose={() => setOpen(false)} />}
    </>
  )
}

function SuggestedListDialog({ onClose }) {
  const qc = useQueryClient()
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  const inTwoWeeks = new Date(Date.now() + 14 * 864e5 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)

  const [filters, setFilters] = useState({ warehouse_id: '', date_from: today, date_to: inTwoWeeks })
  const [supplierId, setSupplierId] = useState('')
  const [edits, setEdits] = useState({}) // product_id -> qty override

  const { data: warehouses } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => api.get('/warehouses').then((r) => r.data.data),
    staleTime: 300000,
  })

  const { data: suppliers } = useQuery({
    queryKey: ['suppliers-list'],
    queryFn: () => api.get('/suppliers', { params: { per_page: 100 } }).then((r) => r.data.data),
    staleTime: 300000,
  })

  const { data, isFetching } = useQuery({
    queryKey: ['suggested-purchase', filters],
    queryFn: () => api.get('/purchases/suggested', { params: filters }).then((r) => r.data.data),
    enabled: Boolean(filters.warehouse_id),
  })

  const qtyFor = (row) => (edits[row.product_id] !== undefined ? edits[row.product_id] : row.shortfall)
  const chosen = (data?.rows || []).filter((r) => Number(qtyFor(r)) > 0)

  const createOrder = useMutation({
    mutationFn: () =>
      api.post('/purchases', {
        supplier_id: Number(supplierId),
        warehouse_id: Number(filters.warehouse_id),
        order_date: today,
        status: 'DRAFT',
        note: `Лист закупки: банкеты ${filters.date_from} — ${filters.date_to}`,
        items: chosen.map((r) => ({
          product_id: r.product_id,
          quantity: Number(qtyFor(r)),
          unit_price: r.avg_price,
        })),
      }),
    onSuccess: () => {
      toast.success('Черновик заказа создан из листа закупки')
      qc.invalidateQueries({ queryKey: ['purchases'] })
      onClose()
    },
    onError: (e) => {
      const err = apiError(e)
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
  })

  return (
    <Dialog open onOpenChange={onClose} wide title={tr('Лист закупки')}
      description="Потребность подтвержденных банкетов периода по нормам меню минус остаток склада. Количества можно править — расчет лишь предлагает.">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Склад" required>
            <Select value={filters.warehouse_id} onChange={(e) => setFilters({ ...filters, warehouse_id: e.target.value })}>
              <option value="">{tr('Выберите склад')}</option>
              {(warehouses || []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </Select>
          </Field>
          <Field label="С даты">
            <Input type="date" value={filters.date_from} onChange={(e) => setFilters({ ...filters, date_from: e.target.value })} />
          </Field>
          <Field label="По дату">
            <Input type="date" value={filters.date_to} onChange={(e) => setFilters({ ...filters, date_to: e.target.value })} />
          </Field>
        </div>

        {/* «Обычно делают закуп на три дня, на два дня, на один день» (ТЗ, Этап 4):
            один клик — и потребность собрана по всем банкетам этих дней сразу. */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] text-stone">{tr('Закуп на:')}</span>
          {[[0, tr('сегодня')], [1, `1 ${tr('день')}`], [2, `2 ${tr('дня')}`], [3, `3 ${tr('дня')}`], [7, `7 ${tr('дней')}`], [14, `14 ${tr('дней')}`]].map(
            ([days, label]) => {
              const to = new Date(Date.now() + days * 864e5 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
              const active = filters.date_from === today && filters.date_to === to
              return (
                <Button
                  key={days}
                  size="sm"
                  variant={active ? 'primary' : 'outline'}
                  onClick={() => setFilters({ ...filters, date_from: today, date_to: to })}
                >
                  {label}
                </Button>
              )
            }
          )}
        </div>

        {!filters.warehouse_id ? (
          <p className="py-8 text-center text-[13px] text-stone">{tr('Выберите склад ресторана — система соберет потребность его банкетов.')}</p>
        ) : isFetching ? (
          <LoadingState rows={5} />
        ) : !data?.rows?.length ? (
          <EmptyState title={tr('Потребности нет')} description="В периоде нет подтвержденных банкетов с привязанным меню." />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12.5px] text-stone">
                Банкетов в периоде: <b>{data.bookings.length}</b> {tr('· позиций к закупке:')} <b>{data.totals.to_buy}</b> ·
                оценка: <b><Money value={data.totals.estimated_cost} compact={false} /></b>
              </p>
              <ExportButton dataset="purchase-list" params={filters} />
            </div>
            <div className="max-h-[42vh] overflow-y-auto rounded-xl border border-espresso/10">
              <Table>
                <thead>
                  <tr>
                    <Th>{tr('Продукт')}</Th>
                    <Th className="text-right">{tr('Потребность')}</Th>
                    <Th className="text-right">{tr('Остаток')}</Th>
                    <Th className="text-right">{tr('Дефицит')}</Th>
                    <Th className="text-right">{tr('Закупить')}</Th>
                    <Th className="text-right">{tr('Оценка')}</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.product_id} className={cn(r.shortfall <= 0 && 'opacity-50')}>
                      <Td>
                        {r.name}
                        <span className="block text-[11px] text-mist">
                          {UNITS[r.unit] || r.unit}
                          {r.units_per_package ? ` · ${r.package_name || 'упаковка'} = ${number(r.units_per_package)}` : ''}
                        </span>
                      </Td>
                      <Td className="text-right tabular-nums">{number(r.demand)}</Td>
                      <Td className="text-right tabular-nums">{number(r.stock)}</Td>
                      <Td className={cn('text-right tabular-nums font-medium', r.shortfall > 0 && 'text-loss')}>{number(r.shortfall)}</Td>
                      <Td className="text-right">
                        <Input type="number" min="0" step="0.001" className="ml-auto h-8 w-24 text-right text-[12.5px]"
                          value={qtyFor(r)}
                          onChange={(e) => setEdits((s) => ({ ...s, [r.product_id]: e.target.value }))} />
                      </Td>
                      <Td className="text-right tabular-nums">
                        <Money value={Number(qtyFor(r) || 0) * r.avg_price} />
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-3">
              <Field label="Поставщик для заказа" className="min-w-[240px]">
                <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                  <option value="">{tr('Выберите поставщика')}</option>
                  {(suppliers || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </Field>
              <div className="flex gap-3">
                <Button variant="outline" onClick={onClose}>{tr('Закрыть')}</Button>
                <Button variant="gold" disabled={!supplierId || !chosen.length} loading={createOrder.isPending}
                  onClick={() => createOrder.mutate()}>
                  Создать заказ ({chosen.length} поз.)
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </Dialog>
  )
}
