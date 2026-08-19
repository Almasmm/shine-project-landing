import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { tr } from '@/lib/i18n'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Pencil, SlidersHorizontal } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { Money } from '@/components/dashboard'
import { Card, Table, Th, Td, Button, Input, Select, Field, Dialog, Badge, Pagination, LoadingState, EmptyState, ErrorState, Segmented } from '@/components/ui'
import ExportButton from '@/components/ExportButton'
import { cn, UNITS } from '@/lib/utils'
import { formatDate, formatTime, number } from '@/lib/format'
import { CountsTab, ProductionTab } from './InventoryExtra'
import Assets from './Assets'
import Transfers from './Transfers'

/*
 * Склад — продукты, имущество и все движения на одном экране (§9, §12.2 ТЗ).
 *
 * Имущество и перемещения были отдельными страницами. Перемещения при этом
 * обязательны по ТЗ: между ресторанами сети регулярно передаются и продукты,
 * и любое имущество, — поэтому механика уходит из сайдбара во вкладку,
 * а не из системы.
 */

const TABS = [
  ['products', 'Продукты'],
  ['assets', 'Имущество'],
  ['movements', 'Движения'],
  ['counts', 'Инвентаризации'],
  ['transfers', 'Перемещения'],
  ['production', 'Производство'],
]

const TAB_KEYS = TABS.map(([key]) => key)

const STOCK_META = {
  IN_STOCK: { label: 'В наличии', tone: 'green' },
  LOW_STOCK: { label: 'Мало', tone: 'gold' },
  OUT_OF_STOCK: { label: 'Нет', tone: 'red' },
}

const MOVEMENT_META = {
  RECEIPT: { label: 'Приход', tone: 'green' },
  ISSUE: { label: 'Расход', tone: 'neutral' },
  WRITE_OFF: { label: 'Списание', tone: 'red' },
  TRANSFER_IN: { label: 'Перемещение +', tone: 'blue' },
  TRANSFER_OUT: { label: 'Перемещение −', tone: 'gold' },
  ADJUSTMENT: { label: 'Корректировка', tone: 'neutral' },
}

export default function Inventory() {
  const { can } = useAuth()
  const [search, setSearch] = useSearchParams()

  // Вкладка живёт в адресе: со старых страниц имущества и перемещений
  // сюда ведут редиректы, каждый должен открывать свой раздел.
  const requested = search.get('tab')
  const [tab, setTabState] = useState(TAB_KEYS.includes(requested) ? requested : 'products')
  const [warehouseId, setWarehouseId] = useState('')
  const [modal, setModal] = useState(null)
  const [adjustModal, setAdjustModal] = useState(false)

  const { data: warehouses } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => api.get('/warehouses').then((r) => r.data.data),
    staleTime: 300000,
  })

  const setTab = (value) => {
    setTabState(value)
    const next = new URLSearchParams(search)
    next.set('tab', value)
    setSearch(next, { replace: true })
  }

  // Кнопки продуктов не имеют смысла на имуществе и перемещениях —
  // у тех вкладок свои действия.
  const productActions = ['products', 'movements', 'counts', 'production'].includes(tab)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[30px] font-medium text-espresso">Склад</h1>
          <p className="mt-1 text-[13.5px] text-stone">Продукты, имущество и все движения по складам сети</p>
        </div>
        <div className="flex gap-3">
          <ExportButton dataset="inventory" label="Экспорт остатков" params={{ warehouse_id: warehouseId || undefined }} />
          {productActions && can('manage_inventory') && (
            <>
              <Button variant="outline" onClick={() => setAdjustModal(true)}>
                <SlidersHorizontal className="h-4 w-4" /> Корректировка
              </Button>
              <Button variant="gold" onClick={() => setModal({ mode: 'create' })}>
                <Plus className="h-4 w-4" /> Новый продукт
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Segmented value={tab} onChange={setTab} options={TABS.map(([v, l]) => [v, tr(l)])} />
        {/* Склад выбирается только там, где остатки от него зависят */}
        {['products', 'movements'].includes(tab) && (
          <Select className="max-w-[260px] bg-white" value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
            <option value="">Все склады</option>
            {(warehouses || []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
        )}
      </div>

      {tab === 'products' && (
        <ProductsTab warehouseId={warehouseId} onEdit={(p) => setModal({ mode: 'edit', product: p })} canManage={can('manage_inventory')} />
      )}
      {tab === 'assets' && <Assets embedded />}
      {tab === 'movements' && <MovementsTab warehouseId={warehouseId} />}
      {tab === 'counts' && <CountsTab warehouses={warehouses || []} />}
      {tab === 'transfers' && <Transfers embedded />}
      {tab === 'production' && <ProductionTab warehouses={warehouses || []} />}

      {modal && <ProductModal modal={modal} onClose={() => setModal(null)} />}
      {adjustModal && <AdjustModal warehouses={warehouses || []} onClose={() => setAdjustModal(false)} />}
    </div>
  )
}

function ProductsTab({ warehouseId, onEdit, canManage }) {
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [status, setStatus] = useState('')

  const { data: categories } = useQuery({
    queryKey: ['inventory-categories'],
    queryFn: () => api.get('/inventory/categories').then((r) => r.data.data),
    staleTime: 300000,
  })

  const params = {
    page,
    warehouse_id: warehouseId || undefined,
    search: search || undefined,
    category_id: categoryId || undefined,
    status: status || undefined,
  }

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['inventory-products', params],
    queryFn: () => api.get('/inventory/products', { params }).then((r) => r.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <Card>
      <div className="flex flex-wrap gap-3 px-6 pb-2 pt-5">
        <Input placeholder="Поиск по названию или SKU..." className="max-w-xs" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} />
        <Select className="max-w-[200px]" value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1) }}>
          <option value="">Все категории</option>
          {(categories || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Select className="max-w-[160px]" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
          <option value="">Любой остаток</option>
          <option value="low">Мало</option>
          <option value="out">Нет в наличии</option>
        </Select>
      </div>

      {isLoading ? (
        <LoadingState rows={10} />
      ) : !data?.data?.length ? (
        <EmptyState title="Продукты не найдены" />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Продукт</Th>
                <Th>Категория</Th>
                <Th className="text-right">Остаток</Th>
                <Th className="text-right">Мин. остаток</Th>
                <Th className="text-right">Ср. цена</Th>
                <Th className="text-right">Стоимость запаса</Th>
                <Th>Статус</Th>
                {canManage && <Th />}
              </tr>
            </thead>
            <tbody>
              {data.data.map((p) => {
                const meta = STOCK_META[p.stock_status] || STOCK_META.IN_STOCK
                return (
                  <tr key={p.id} className="hover:bg-cream/50">
                    <Td>
                      <p className="font-medium">{p.name}</p>
                      <p className="text-[12px] text-mist">{p.sku}</p>
                    </Td>
                    <Td className="text-stone">{p.category?.name || '—'}</Td>
                    <Td className="tabular-nums text-right">
                      {number(p.current_stock)} {UNITS[p.unit]}
                    </Td>
                    <Td className="tabular-nums text-right text-stone">{number(p.min_stock)} {UNITS[p.unit]}</Td>
                    <Td className="text-right"><Money value={p.avg_price} compact={false} /></Td>
                    <Td className="text-right font-medium"><Money value={p.stock_value} /></Td>
                    <Td><Badge tone={meta.tone}>{meta.label}</Badge></Td>
                    {canManage && (
                      <Td>
                        <button onClick={() => onEdit(p)} className="cursor-pointer rounded-lg p-1.5 text-stone hover:bg-cream hover:text-espresso">
                          <Pencil className="h-4 w-4" />
                        </button>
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
  )
}

function MovementsTab({ warehouseId }) {
  const [page, setPage] = useState(1)
  const [type, setType] = useState('')

  const params = { page, warehouse_id: warehouseId || undefined, type: type || undefined }

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['inventory-movements', params],
    queryFn: () => api.get('/inventory/movements', { params }).then((r) => r.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <Card>
      <div className="flex flex-wrap gap-3 px-6 pb-2 pt-5">
        <Select className="max-w-[220px]" value={type} onChange={(e) => { setType(e.target.value); setPage(1) }}>
          <option value="">Все типы движений</option>
          {Object.entries(MOVEMENT_META).map(([v, m]) => <option key={v} value={v}>{tr(m.label)}</option>)}
        </Select>
      </div>
      {isLoading ? (
        <LoadingState rows={10} />
      ) : !data?.data?.length ? (
        <EmptyState title="Движений нет" description="История появится после приемки закупок, списаний и перемещений." />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Дата</Th>
                <Th>Тип</Th>
                <Th>Продукт</Th>
                <Th>Склад</Th>
                <Th className="text-right">Количество</Th>
                <Th className="text-right">Стоимость</Th>
                <Th>Комментарий</Th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((m) => {
                const meta = MOVEMENT_META[m.type] || { label: m.type, tone: 'neutral' }
                const qty = Number(m.quantity)
                return (
                  <tr key={m.id} className="hover:bg-cream/50">
                    <Td className="whitespace-nowrap">
                      {formatDate(m.created_at)} <span className="text-mist">{formatTime(m.created_at?.slice(11))}</span>
                    </Td>
                    <Td><Badge tone={meta.tone}>{meta.label}</Badge></Td>
                    <Td>
                      <p className="font-medium">{m.product?.name}</p>
                      <p className="text-[12px] text-mist">{m.product?.sku}</p>
                    </Td>
                    <Td className="text-stone">{m.warehouse?.name}</Td>
                    <Td className={cn('tabular-nums text-right font-medium', qty > 0 ? 'text-profit' : 'text-loss')}>
                      {qty > 0 ? '+' : ''}{number(qty)} {UNITS[m.product?.unit]}
                    </Td>
                    <Td className="text-right"><Money value={m.total_cost} /></Td>
                    <Td className="max-w-[240px] truncate text-stone">{m.note || '—'}</Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
          <Pagination meta={data} onPage={setPage} />
        </>
      )}
    </Card>
  )
}

function ProductModal({ modal, onClose }) {
  const qc = useQueryClient()
  const isEdit = modal.mode === 'edit'
  const p = modal.product

  const { data: categories } = useQuery({
    queryKey: ['inventory-categories'],
    queryFn: () => api.get('/inventory/categories').then((r) => r.data.data),
    staleTime: 300000,
  })
  const { data: suppliers } = useQuery({
    queryKey: ['suppliers-all'],
    queryFn: () => api.get('/suppliers', { params: { per_page: 100 } }).then((r) => r.data.data),
    staleTime: 300000,
  })

  const [form, setForm] = useState({
    name: p?.name || '',
    sku: p?.sku || '',
    category_id: p?.category?.id || p?.category_id || '',
    unit: p?.unit || 'kg',
    min_stock: p?.min_stock || 0,
    avg_price: p?.avg_price || 0,
    preferred_supplier_id: p?.preferred_supplier_id || '',
  })
  const [errors, setErrors] = useState({})

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        ...form,
        category_id: form.category_id || null,
        preferred_supplier_id: form.preferred_supplier_id || null,
      }
      return isEdit ? api.put(`/inventory/products/${p.id}`, payload) : api.post('/inventory/products', payload)
    },
    onSuccess: () => {
      toast.success(isEdit ? 'Продукт обновлен' : 'Продукт создан')
      qc.invalidateQueries({ queryKey: ['inventory-products'] })
      onClose()
    },
    onError: (e) => setErrors(apiError(e).errors),
  })

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))

  return (
    <Dialog open onOpenChange={onClose} title={isEdit ? 'Редактировать продукт' : 'Новый продукт'}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Название" error={errors.name?.[0]} required>
            <Input value={form.name} onChange={(e) => set({ name: e.target.value })} error={errors.name} />
          </Field>
          <Field label="SKU" error={errors.sku?.[0]} required>
            <Input value={form.sku} onChange={(e) => set({ sku: e.target.value })} error={errors.sku} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Категория">
            <Select value={form.category_id} onChange={(e) => set({ category_id: e.target.value })}>
              <option value="">Без категории</option>
              {(categories || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Единица" required>
            <Select value={form.unit} onChange={(e) => set({ unit: e.target.value })}>
              {Object.entries(UNITS).map(([v, l]) => <option key={v} value={v}>{tr(l)}</option>)}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Минимальный остаток" error={errors.min_stock?.[0]}>
            <Input type="number" min="0" step="0.001" value={form.min_stock} onChange={(e) => set({ min_stock: e.target.value })} />
          </Field>
          <Field label="Средняя цена, ₸" error={errors.avg_price?.[0]}>
            <Input type="number" min="0" step="0.01" value={form.avg_price} onChange={(e) => set({ avg_price: e.target.value })} />
          </Field>
        </div>
        <Field label="Основной поставщик">
          <Select value={form.preferred_supplier_id} onChange={(e) => set({ preferred_supplier_id: e.target.value })}>
            <option value="">Не указан</option>
            {(suppliers || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose}>Отмена</Button>
          <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>
            {isEdit ? 'Сохранить' : 'Создать'}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

function AdjustModal({ warehouses, onClose }) {
  const qc = useQueryClient()
  const [form, setForm] = useState({ warehouse_id: '', product_id: '', quantity: '', note: '' })
  const [productSearch, setProductSearch] = useState('')
  const [errors, setErrors] = useState({})

  const { data: products } = useQuery({
    queryKey: ['products-search', productSearch],
    queryFn: () => api.get('/inventory/products', { params: { search: productSearch || undefined, per_page: 30 } }).then((r) => r.data.data),
  })

  const save = useMutation({
    mutationFn: () => api.post('/inventory/adjust', form),
    onSuccess: () => {
      toast.success('Корректировка проведена')
      qc.invalidateQueries({ queryKey: ['inventory-products'] })
      qc.invalidateQueries({ queryKey: ['inventory-movements'] })
      onClose()
    },
    onError: (e) => {
      const err = apiError(e)
      setErrors(err.errors)
      if (err.errors.quantity) toast.error(err.errors.quantity[0])
    },
  })

  return (
    <Dialog open onOpenChange={onClose} title="Инвентаризационная корректировка" description="Положительное число увеличит остаток, отрицательное — уменьшит.">
      <div className="space-y-4">
        <Field label="Склад" error={errors.warehouse_id?.[0]} required>
          <Select value={form.warehouse_id} onChange={(e) => setForm((f) => ({ ...f, warehouse_id: e.target.value }))}>
            <option value="">Выберите склад</option>
            {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
        </Field>
        <Field label="Продукт" error={errors.product_id?.[0]} required>
          <Input placeholder="Поиск продукта..." value={productSearch} onChange={(e) => setProductSearch(e.target.value)} className="mb-2" />
          <Select value={form.product_id} onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))}>
            <option value="">Выберите продукт</option>
            {(products || []).map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Изменение количества" error={errors.quantity?.[0]} required>
            <Input type="number" step="0.001" value={form.quantity} onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} placeholder="например, -2.5" />
          </Field>
          <Field label="Комментарий">
            <Input value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
          </Field>
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose}>Отмена</Button>
          <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>Провести</Button>
        </div>
      </div>
    </Dialog>
  )
}
