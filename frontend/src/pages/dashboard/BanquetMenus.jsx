import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, History, ChevronDown, ChevronUp } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { Money } from '@/components/dashboard'
import { Card, Table, Th, Td, Button, Input, Select, Field, Dialog, Badge, LoadingState, EmptyState, ErrorState, Segmented } from '@/components/ui'
import { money } from '@/lib/format'
import { useAuth } from '@/context/AuthContext'
import { useI18n, tr } from '@/lib/i18n'

/*
 * Банкетные меню (§4 Menu): пакет «цена за место» с составом по блюдам.
 * Цена и состав версионируются: изменение = новая версия, старые версии
 * неизменяемы — завершенные банкеты остаются на своей цене навсегда.
 */
export default function BanquetMenus() {
  const { t } = useI18n()
  const [tab, setTab] = useState('menus')

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[30px] font-medium text-espresso">{t('Банкетные меню и услуги')}</h1>
          <p className="mt-1 text-[13.5px] text-stone">
            {t('Цена за место и состав дастархана — версиями; услуги — фикс, за человека или процент от счета.')}
          </p>
        </div>
        <Segmented value={tab} onChange={setTab} options={[['menus', t('Меню')], ['services', t('Услуги')]]} />
      </div>

      {tab === 'menus' ? <MenusTab /> : <ServicesTab />}
    </div>
  )
}

function MenusTab() {
  const { params } = useFilters()
  const { can } = useAuth()
  const [createOpen, setCreateOpen] = useState(false)
  const [versionFor, setVersionFor] = useState(null) // меню, которому создаем версию
  const [expanded, setExpanded] = useState(null)

  const { data: menus, isLoading, isError, refetch } = useQuery({
    queryKey: ['banquet-menus', params.restaurant_id],
    queryFn: () => api.get('/banquet-menus', { params: { restaurant_id: params.restaurant_id } }).then((r) => r.data.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <div className="space-y-4">
      {can('manage_events') && (
        <div className="flex justify-end">
          <Button variant="gold" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Новое меню
          </Button>
        </div>
      )}

      {isLoading ? (
        <Card><LoadingState rows={6} /></Card>
      ) : !menus?.length ? (
        <Card><EmptyState title={tr('Меню пока нет')} description="Создайте первый пакет: цена за место и блюда дастархана." /></Card>
      ) : (
        <div className="space-y-4">
          {menus.map((menu) => (
            <MenuCard
              key={menu.id}
              menu={menu}
              expanded={expanded === menu.id}
              onToggle={() => setExpanded(expanded === menu.id ? null : menu.id)}
              onNewVersion={() => setVersionFor(menu)}
              canManage={can('manage_events')}
            />
          ))}
        </div>
      )}

      {createOpen && <MenuForm onClose={() => setCreateOpen(false)} />}
      {versionFor && <MenuForm menu={versionFor} onClose={() => setVersionFor(null)} />}
    </div>
  )
}

/* -------------------------------------------------- Услуги (§4 Service) ----- */
const SERVICE_TYPES = {
  fixed: 'Фиксированная сумма',
  per_person: 'За человека',
  percent: 'Процент от счета',
}

function ServicesTab() {
  const { params } = useFilters()
  const { can } = useAuth()
  const qc = useQueryClient()
  const [editFor, setEditFor] = useState(null) // null | 'new' | service

  const { data: services, isLoading, isError, refetch } = useQuery({
    queryKey: ['services-catalog', params.restaurant_id],
    queryFn: () => api.get('/services', { params: { restaurant_id: params.restaurant_id } }).then((r) => r.data.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 px-6 pb-2 pt-5">
        <p className="text-[12.5px] text-mist">
          Привязка услуги к брони снапшотит цену — смена прайса не трогает существующие банкеты.
          Сервисный сбор 10% — услуга типа «процент от счета», идет в кассу ресторана.
        </p>
        {can('manage_events') && (
          <Button variant="gold" className="ml-auto" onClick={() => setEditFor('new')}>
            <Plus className="h-4 w-4" /> Новая услуга
          </Button>
        )}
      </div>

      {isLoading ? (
        <LoadingState rows={6} />
      ) : !services?.length ? (
        <EmptyState title={tr('Услуг нет')} description="Оборудование, оформление, детский стол, доп. сервировка, сервисный сбор." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{tr('Услуга')}</Th>
              <Th>{tr('Область')}</Th>
              <Th>{tr('Тип')}</Th>
              <Th className="text-right">{tr('Цена')}</Th>
              <Th>{tr('Статус')}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {services.map((s) => (
              <tr key={s.id}>
                <Td className="font-medium">{s.name}</Td>
                <Td className="text-stone">{s.restaurant?.name || 'Вся сеть'}</Td>
                <Td><Badge tone="neutral">{SERVICE_TYPES[s.type]}</Badge></Td>
                <Td className="text-right tabular-nums">
                  {s.type === 'percent' ? `${Number(s.price)}%` : money(s.price) + (s.type === 'per_person' ? '/чел' : '')}
                </Td>
                <Td><Badge tone={s.is_active ? 'green' : 'neutral'}>{s.is_active ? 'Активна' : 'Скрыта'}</Badge></Td>
                <Td className="text-right">
                  {can('manage_events') && (
                    <button className="cursor-pointer rounded-md p-1.5 text-stone hover:bg-cream hover:text-espresso" onClick={() => setEditFor(s)}>
                      <History className="h-4 w-4" />
                    </button>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      {editFor && (
        <ServiceForm
          service={editFor === 'new' ? null : editFor}
          onClose={() => setEditFor(null)}
          onDone={() => { setEditFor(null); qc.invalidateQueries({ queryKey: ['services-catalog'] }) }}
        />
      )}
    </Card>
  )
}

function ServiceForm({ service, onClose, onDone }) {
  const [form, setForm] = useState({
    restaurant_id: service?.restaurant_id || '',
    name: service?.name || '',
    type: service?.type || 'fixed',
    price: service?.price || '',
    is_active: service?.is_active ?? true,
  })

  const { data: restaurants } = useQuery({
    queryKey: ['restaurants-list'],
    queryFn: () => api.get('/restaurants').then((r) => r.data.data),
    staleTime: 300000,
  })

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        restaurant_id: form.restaurant_id ? Number(form.restaurant_id) : null,
        name: form.name,
        type: form.type,
        price: Number(form.price),
        is_active: form.is_active,
      }
      return service ? api.put(`/services/${service.id}`, payload) : api.post('/services', payload)
    },
    onSuccess: () => { toast.success('Сохранено'); onDone() },
    onError: (e) => {
      const err = apiError(e)
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
  })

  return (
    <Dialog open onOpenChange={onClose} title={service ? `Услуга: ${service.name}` : 'Новая услуга'}
      description={service ? 'Изменение цены коснется только будущих привязок — существующие брони держат снапшот.' : undefined}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Название" className="sm:col-span-2" required>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="LED-экран / Оформление зала / Сервисный сбор" />
          </Field>
          <Field label="Ресторан">
            <Select value={form.restaurant_id} onChange={(e) => setForm({ ...form, restaurant_id: e.target.value })}>
              <option value="">{tr('Вся сеть')}</option>
              {(restaurants || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
          <Field label="Тип">
            <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              {Object.entries(SERVICE_TYPES).map(([v, l]) => <option key={v} value={v}>{tr(l)}</option>)}
            </Select>
          </Field>
          <Field label={form.type === 'percent' ? 'Процент от счета' : form.type === 'per_person' ? 'Цена за человека, ₸' : 'Цена, ₸'} required>
            <Input type="number" min="0" step={form.type === 'percent' ? '0.5' : '1'} value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })} />
          </Field>
          <Field label="Активна">
            <label className="flex h-10 cursor-pointer items-center gap-2 text-[13.5px] text-walnut">
              <input type="checkbox" className="accent-[#C9A84C]" checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
              Показывать в списке при добавлении к брони
            </label>
          </Field>
        </div>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>{tr('Отмена')}</Button>
          <Button variant="gold" disabled={!form.name || form.price === ''} loading={save.isPending} onClick={() => save.mutate()}>
            Сохранить
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

function MenuCard({ menu, expanded, onToggle, onNewVersion, canManage }) {
  const version = menu.current_version
  return (
    <Card className="p-0">
      <div className="flex flex-wrap items-center gap-3 px-6 py-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[15px] font-semibold text-espresso">{menu.name}</p>
            <Badge tone={menu.is_active ? 'green' : 'neutral'}>{menu.is_active ? 'Активно' : 'Скрыто'}</Badge>
            {version && <Badge tone="gold">v{version.version}</Badge>}
          </div>
          <p className="mt-0.5 text-[12.5px] text-mist">{menu.restaurant?.name}{menu.description ? ` · ${menu.description}` : ''}</p>
        </div>
        <p className="text-[17px] font-bold tabular-nums text-espresso">
          {version ? `${money(version.price_per_seat)} / место` : '—'}
        </p>
        {canManage && (
          <Button size="sm" variant="outline" onClick={onNewVersion}>
            <History className="h-3.5 w-3.5" /> Новая версия
          </Button>
        )}
        <button onClick={onToggle} className="cursor-pointer rounded-md p-2 text-stone hover:bg-cream">
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>

      {expanded && version && (
        <div className="border-t border-espresso/8 px-6 py-4">
          <Table>
            <thead>
              <tr>
                <Th>{tr('Блюдо')}</Th>
                <Th className="text-right">{tr('Тарелок на стол')}</Th>
                <Th className="text-right">{tr('На подиум')}</Th>
                <Th>{tr('Кто обеспечивает')}</Th>
              </tr>
            </thead>
            <tbody>
              {version.items?.map((it) => (
                <tr key={it.id}>
                  <Td className="font-medium">{it.menu_item?.name}</Td>
                  <Td className="text-right tabular-nums">{it.plates_per_table}</Td>
                  <Td className="text-right tabular-nums">{it.podium_plates}</Td>
                  <Td>
                    {it.provided_by === 'client'
                      ? <Badge tone="gold">{tr('Клиент')}</Badge>
                      : <span className="text-stone">{tr('Ресторан')}</span>}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </Card>
  )
}

/* Создание меню или новой версии существующего. */
function MenuForm({ menu, onClose }) {
  const qc = useQueryClient()
  const isVersion = Boolean(menu)
  const current = menu?.current_version

  const [form, setForm] = useState({
    restaurant_id: menu?.restaurant_id || '',
    name: menu?.name || '',
    description: menu?.description || '',
    price_per_seat: current?.price_per_seat || '',
    note: '',
    items: current?.items?.map((it) => ({
      menu_item_id: it.menu_item_id,
      plates_per_table: it.plates_per_table,
      podium_plates: it.podium_plates,
      provided_by: it.provided_by,
    })) || [],
  })

  const { data: restaurants } = useQuery({
    queryKey: ['restaurants-list'],
    queryFn: () => api.get('/restaurants').then((r) => r.data.data),
    staleTime: 300000,
  })

  const { data: dishes } = useQuery({
    queryKey: ['menu-items-all', form.restaurant_id],
    queryFn: () => api.get('/menu/items', { params: { per_page: 100, restaurant_id: form.restaurant_id || undefined } }).then((r) => r.data.data),
  })

  const grouped = useMemo(() => {
    const map = {}
    for (const d of dishes || []) {
      const cat = d.category?.name || 'Без категории'
      ;(map[cat] ||= []).push(d)
    }
    return map
  }, [dishes])

  const selected = useMemo(() => new Map(form.items.map((i) => [i.menu_item_id, i])), [form.items])

  const toggleDish = (dish) => {
    setForm((f) => {
      const items = [...f.items]
      const idx = items.findIndex((i) => i.menu_item_id === dish.id)
      if (idx >= 0) items.splice(idx, 1)
      else items.push({ menu_item_id: dish.id, plates_per_table: 2, podium_plates: 1, provided_by: 'restaurant' })
      return { ...f, items }
    })
  }

  const patchItem = (dishId, patch) => {
    setForm((f) => ({
      ...f,
      items: f.items.map((i) => (i.menu_item_id === dishId ? { ...i, ...patch } : i)),
    }))
  }

  const save = useMutation({
    mutationFn: () =>
      isVersion
        ? api.post(`/banquet-menus/${menu.id}/versions`, {
            price_per_seat: Number(form.price_per_seat),
            note: form.note || null,
            items: form.items,
          })
        : api.post('/banquet-menus', {
            restaurant_id: Number(form.restaurant_id),
            name: form.name,
            description: form.description || null,
            price_per_seat: Number(form.price_per_seat),
            items: form.items,
          }),
    onSuccess: () => {
      toast.success(isVersion ? 'Новая версия меню создана' : 'Меню создано')
      qc.invalidateQueries({ queryKey: ['banquet-menus'] })
      onClose()
    },
    onError: (e) => {
      const err = apiError(e)
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
  })

  return (
    <Dialog open onOpenChange={onClose} wide
      title={isVersion ? `${menu.name} — новая версия (v${(current?.version || 0) + 1})` : 'Новое банкетное меню'}
      description={isVersion ? 'Текущая версия закроется. Брони на старых версиях не изменятся.' : undefined}
    >
      <div className="space-y-4">
        {!isVersion && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Ресторан" required>
              <Select value={form.restaurant_id} onChange={(e) => setForm({ ...form, restaurant_id: e.target.value, items: [] })}>
                <option value="">{tr('Выберите ресторан')}</option>
                {(restaurants || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
            </Field>
            <Field label="Название" required>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Той-даcтархан Standard" />
            </Field>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Цена за место, ₸" required>
            <Input type="number" min="0" value={form.price_per_seat} onChange={(e) => setForm({ ...form, price_per_seat: e.target.value })} />
          </Field>
          {isVersion ? (
            <Field label="Комментарий к версии">
              <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Сезонное обновление цен" />
            </Field>
          ) : (
            <Field label="Описание">
              <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
          )}
        </div>

        <div>
          <p className="mb-2 text-[12.5px] font-medium text-walnut">
            Состав ({form.items.length} блюд) — обычный стол получает 2 тарелки каждого блюда, подиум 1
          </p>
          <div className="max-h-[40vh] space-y-3 overflow-y-auto rounded-xl border border-espresso/10 p-4">
            {Object.entries(grouped).map(([cat, list]) => (
              <div key={cat}>
                <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-mist">{cat}</p>
                <div className="space-y-1">
                  {list.map((dish) => {
                    const sel = selected.get(dish.id)
                    return (
                      <div key={dish.id} className="flex flex-wrap items-center gap-2 rounded-lg px-2 py-1 hover:bg-cream/60">
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-[13px]">
                          <input type="checkbox" checked={Boolean(sel)} onChange={() => toggleDish(dish)} className="accent-[#C9A84C]" />
                          <span className="truncate">{dish.name}</span>
                        </label>
                        {sel && (
                          <div className="flex items-center gap-1.5 text-[12px]">
                            <span className="text-mist">{tr('стол')}</span>
                            <Input type="number" min="1" max="10" className="h-7 w-14 text-[12px]"
                              value={sel.plates_per_table}
                              onChange={(e) => patchItem(dish.id, { plates_per_table: Number(e.target.value) || 1 })} />
                            <span className="text-mist">{tr('подиум')}</span>
                            <Input type="number" min="0" max="10" className="h-7 w-14 text-[12px]"
                              value={sel.podium_plates}
                              onChange={(e) => patchItem(dish.id, { podium_plates: Number(e.target.value) })} />
                            <Select className="h-7 w-28 text-[12px]" value={sel.provided_by}
                              onChange={(e) => patchItem(dish.id, { provided_by: e.target.value })}>
                              <option value="restaurant">{tr('Ресторан')}</option>
                              <option value="client">{tr('Клиент')}</option>
                            </Select>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
            {!dishes?.length && <p className="py-6 text-center text-[13px] text-stone">{tr('Сначала выберите ресторан — здесь появятся блюда с техкартами.')}</p>}
          </div>
        </div>

        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>{tr('Отмена')}</Button>
          <Button
            variant="gold"
            loading={save.isPending}
            disabled={!form.price_per_seat || !form.items.length || (!isVersion && (!form.restaurant_id || !form.name))}
            onClick={() => save.mutate()}
          >
            {isVersion ? 'Создать версию' : 'Создать меню'}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
