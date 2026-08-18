import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Trash2, Pencil } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { useFilters } from '@/context/FiltersContext'
import { Money } from '@/components/dashboard'
import { Card, Table, Th, Td, Button, Input, Select, Field, Dialog, Badge, Pagination, LoadingState, EmptyState, ErrorState, Segmented } from '@/components/ui'
import { pct, number } from '@/lib/format'
import { MenuEngineeringTab, VarianceTab } from './MenuAnalytics'
import { cn, UNITS } from '@/lib/utils'

export default function MenuFoodCost() {
  const { can } = useAuth()
  const { params } = useFilters()
  const [tab, setTab] = useState('dishes')
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [modal, setModal] = useState(null)

  const listParams = {
    restaurant_id: params.restaurant_id,
    page,
    search: search || undefined,
    category_id: categoryId || undefined,
  }

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['menu-items', listParams],
    queryFn: () => api.get('/menu/items', { params: listParams }).then((r) => r.data),
  })

  const { data: categories } = useQuery({
    queryKey: ['menu-categories'],
    queryFn: () => api.get('/menu/categories').then((r) => r.data.data),
    staleTime: 300000,
  })

  if (isError) return <ErrorState onRetry={refetch} />

  const canManage = can('manage_inventory')

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[30px] font-medium text-espresso">Меню и Food Cost</h1>
          <p className="mt-1 text-[13.5px] text-stone">
            Технологические карты, menu engineering и контроль фактического расхода
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              ['dishes', 'Блюда'],
              ['engineering', 'Menu Engineering'],
              ['variance', 'Variance'],
            ]}
          />
          {canManage && tab === 'dishes' && (
            <Button variant="gold" onClick={() => setModal({ mode: 'create' })}>
              <Plus className="h-4 w-4" /> Новое блюдо
            </Button>
          )}
        </div>
      </div>

      {tab === 'engineering' && <MenuEngineeringTab />}
      {tab === 'variance' && <VarianceTab />}
      {tab !== 'dishes' ? null : (
      <>

      <Card>
        <div className="flex flex-wrap gap-3 px-6 pb-2 pt-5">
          <Input placeholder="Поиск блюда..." className="max-w-xs" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} />
          <Select className="max-w-[200px]" value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1) }}>
            <option value="">Все категории</option>
            {(categories || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>

        {isLoading ? (
          <LoadingState rows={8} />
        ) : !data?.data?.length ? (
          <EmptyState title="Блюд нет" />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Блюдо</Th>
                  <Th>Ресторан</Th>
                  <Th className="text-right">Цена</Th>
                  <Th className="text-right">Food Cost</Th>
                  <Th className="text-right">Валовая прибыль</Th>
                  <Th className="text-right">Food Cost %</Th>
                  <Th className="text-right">Маржа %</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {data.data.map((item) => (
                  <tr key={item.id} className="cursor-pointer hover:bg-cream/50" onClick={() => setModal({ mode: 'edit', item })}>
                    <Td>
                      <div className="flex items-center gap-3">
                        {item.image && <img src={item.image} alt="" className="h-10 w-10 rounded-lg object-cover" />}
                        <div>
                          <p className="font-medium">{item.name}</p>
                          <p className="text-[12px] text-mist">{item.category?.name}</p>
                        </div>
                      </div>
                    </Td>
                    <Td className="text-stone">{item.restaurant?.name || 'Вся группа'}</Td>
                    <Td className="text-right font-medium"><Money value={item.price} compact={false} /></Td>
                    <Td className="text-right"><Money value={item.food_cost} compact={false} /></Td>
                    <Td className="text-right text-profit"><Money value={item.gross_profit} compact={false} /></Td>
                    <Td className="text-right">
                      <Badge tone={item.food_cost_percent > 40 ? 'red' : item.food_cost_percent > 32 ? 'gold' : 'green'}>
                        {pct(item.food_cost_percent)}
                      </Badge>
                    </Td>
                    <Td className="tabular-nums text-right">{pct(item.margin_percent)}</Td>
                    <Td>{canManage && <Pencil className="h-4 w-4 text-stone" />}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination meta={data} onPage={setPage} />
          </>
        )}
      </Card>

      {modal && <DishModal modal={modal} onClose={() => setModal(null)} canManage={canManage} />}
      </>
      )}
    </div>
  )
}

function DishModal({ modal, onClose, canManage }) {
  const qc = useQueryClient()
  const isEdit = modal.mode === 'edit'

  const { data: full } = useQuery({
    queryKey: ['menu-item', modal.item?.id],
    queryFn: () => api.get(`/menu/items/${modal.item.id}`).then((r) => r.data.data),
    enabled: isEdit,
  })

  const item = full || modal.item

  const { data: categories } = useQuery({
    queryKey: ['menu-categories'],
    queryFn: () => api.get('/menu/categories').then((r) => r.data.data),
    staleTime: 300000,
  })
  const { data: restaurants } = useQuery({
    queryKey: ['restaurants-list'],
    queryFn: () => api.get('/restaurants').then((r) => r.data.data),
    staleTime: 300000,
  })
  const { data: products } = useQuery({
    queryKey: ['products-all'],
    queryFn: () => api.get('/inventory/products', { params: { per_page: 100 } }).then((r) => r.data.data),
    staleTime: 300000,
  })

  const [form, setForm] = useState({
    name: modal.item?.name || '',
    category_id: modal.item?.category?.id || '',
    restaurant_id: modal.item?.restaurant?.id || '',
    price: modal.item?.price || '',
    image: modal.item?.image || '',
    is_active: modal.item?.is_active ?? true,
  })
  const [recipe, setRecipe] = useState(null) // lazily seeded from loaded item
  const [errors, setErrors] = useState({})

  const rows = recipe ?? (item?.recipe_items || []).map((ri) => ({
    product_id: ri.product_id,
    quantity: ri.quantity,
    waste_percent: ri.waste_percent ?? 0,
  }))

  const productById = (id) => (products || []).find((p) => String(p.id) === String(id))

  // Норма — чистый вес на порцию; закупать нужно грязный (ТЗ, Блок 3):
  // 800 г чистыми при 20% отхода — это 1 кг.
  const grossOf = (row) => {
    const waste = Math.min(Math.max(Number(row.waste_percent) || 0, 0), 95)
    return (Number(row.quantity) || 0) / (1 - waste / 100)
  }
  const foodCost = rows.reduce((sum, row) => sum + grossOf(row) * Number(productById(row.product_id)?.avg_price || 0), 0)
  const price = Number(form.price) || 0

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        ...form,
        category_id: form.category_id || null,
        restaurant_id: form.restaurant_id || null,
        image: form.image || null,
        recipe: rows
          .filter((r) => r.product_id && r.quantity)
          .map((r) => ({ ...r, waste_percent: Number(r.waste_percent) || 0 })),
      }
      return isEdit ? api.put(`/menu/items/${item.id}`, payload) : api.post('/menu/items', payload)
    },
    onSuccess: () => {
      toast.success(isEdit ? 'Блюдо обновлено' : 'Блюдо создано')
      qc.invalidateQueries({ queryKey: ['menu-items'] })
      onClose()
    },
    onError: (e) => setErrors(apiError(e).errors),
  })

  const setRow = (idx, patch) => {
    const next = rows.map((r, i) => (i === idx ? { ...r, ...patch } : r))
    setRecipe(next)
  }

  return (
    <Dialog open onOpenChange={onClose} title={isEdit ? item?.name : 'Новое блюдо'} wide>
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Название" error={errors.name?.[0]} required>
            <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} disabled={!canManage} />
          </Field>
          <Field label="Цена продажи, ₸" error={errors.price?.[0]} required>
            <Input type="number" min="0" value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} disabled={!canManage} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Категория">
            <Select value={form.category_id} onChange={(e) => setForm((f) => ({ ...f, category_id: e.target.value }))} disabled={!canManage}>
              <option value="">Без категории</option>
              {(categories || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Ресторан">
            <Select value={form.restaurant_id} onChange={(e) => setForm((f) => ({ ...f, restaurant_id: e.target.value }))} disabled={!canManage}>
              <option value="">Вся группа</option>
              {(restaurants || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
        </div>

        {/* Recipe / tech card */}
        <div>
          <p className="mb-1 text-[13px] font-semibold uppercase tracking-wider text-walnut">Технологическая карта</p>
          <p className="mb-2.5 text-[12px] text-stone">
            Норма — чистый вес на порцию. Отход при чистке добавляет грязный вес: именно он идет в закуп и в себестоимость.
          </p>
          <div className="hidden gap-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-stone sm:flex">
            <span className="flex-1">Ингредиент</span>
            <span className="w-28">Чистыми</span>
            <span className="w-24">Отход, %</span>
            <span className="w-24 text-right">Грязными</span>
            <span className="w-28 text-right">Стоимость</span>
            {canManage && <span className="w-9" />}
          </div>
          <div className="space-y-2.5">
            {rows.map((row, idx) => {
              const product = productById(row.product_id)
              const gross = grossOf(row)
              const lineCost = gross * Number(product?.avg_price || 0)
              return (
                <div key={idx} className="flex flex-wrap items-center gap-2.5">
                  <Select className="min-w-[180px] flex-1" value={row.product_id} onChange={(e) => setRow(idx, { product_id: e.target.value })} disabled={!canManage}>
                    <option value="">Ингредиент...</option>
                    {(products || []).map((p) => <option key={p.id} value={p.id}>{p.name} ({UNITS[p.unit]})</option>)}
                  </Select>
                  <Input
                    type="number" min="0" step="0.0001" placeholder={product ? `Кол-во, ${UNITS[product.unit]}` : 'Кол-во'}
                    className="w-28" value={row.quantity}
                    onChange={(e) => setRow(idx, { quantity: e.target.value })}
                    disabled={!canManage}
                  />
                  <Input
                    type="number" min="0" max="95" step="1" placeholder="0"
                    title="Отход при чистке, %"
                    className="w-24" value={row.waste_percent ?? 0}
                    onChange={(e) => setRow(idx, { waste_percent: e.target.value })}
                    disabled={!canManage}
                  />
                  <span className="w-24 text-right tabular-nums text-[13px] text-walnut">
                    {gross ? `${gross.toFixed(3)} ${product ? UNITS[product.unit] : ''}` : '—'}
                  </span>
                  <span className="tabular-nums w-28 text-right text-[13px] text-stone">
                    <Money value={lineCost} compact={false} />
                  </span>
                  {canManage && (
                    <button
                      onClick={() => setRecipe(rows.filter((_, i) => i !== idx))}
                      className="cursor-pointer rounded-lg p-2 text-stone hover:bg-loss-soft hover:text-loss"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              )
            })}
          </div>
          {canManage && (
            <Button variant="subtle" size="sm" className="mt-3" onClick={() => setRecipe([...rows, { product_id: '', quantity: '', waste_percent: 0 }])}>
              <Plus className="h-3.5 w-3.5" /> Добавить ингредиент
            </Button>
          )}
        </div>

        {/* Food cost summary */}
        <div className="grid grid-cols-2 gap-4 rounded-xl bg-cream p-5 sm:grid-cols-5">
          {[
            ['Цена', <Money key="p" value={price} compact={false} />],
            ['Food Cost', <Money key="fc" value={foodCost} compact={false} />],
            ['Валовая прибыль', <Money key="gp" value={price - foodCost} compact={false} className={price - foodCost >= 0 ? 'text-profit' : 'text-loss'} />],
            ['Food Cost %', <span key="fcp" className={cn('tabular-nums font-semibold', price && foodCost / price > 0.4 ? 'text-loss' : 'text-espresso')}>{price ? pct((foodCost / price) * 100) : '—'}</span>],
            ['Маржа %', <span key="m" className="tabular-nums font-semibold text-profit">{price ? pct(((price - foodCost) / price) * 100) : '—'}</span>],
          ].map(([label, value]) => (
            <div key={label}>
              <p className="text-[11.5px] uppercase tracking-wider text-stone">{label}</p>
              <p className="mt-1 text-[15px] font-semibold text-espresso">{value}</p>
            </div>
          ))}
        </div>

        {canManage && (
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={onClose}>Отмена</Button>
            <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>
              {isEdit ? 'Сохранить' : 'Создать'}
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  )
}
