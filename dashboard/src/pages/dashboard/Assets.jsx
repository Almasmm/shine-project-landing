import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Pencil, Hammer } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { useAuth } from '@/context/AuthContext'
import { Money } from '@/components/dashboard'
import { Card, Table, Th, Td, Button, Input, Select, Field, Dialog, Badge, LoadingState, EmptyState, ErrorState, Segmented } from '@/components/ui'
import { money, formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useI18n, tr } from '@/lib/i18n'

/*
 * Имущество (§4 Inventory): посуда, текстиль, мебель, техника.
 * Бой уменьшает наличие и копит износ; штраф клиенту за бой попадает
 * в отчет его банкета отдельной строкой начислений.
 */

const CATEGORIES = {
  dishware: 'Посуда',
  textile: 'Текстиль',
  furniture: 'Мебель',
  equipment: 'Оборудование',
  electronics: 'Электроника',
}

export default function Assets({ embedded = false }) {
  const { t } = useI18n()
  const [tab, setTab] = useState('assets')

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        {embedded ? (
          <p className="max-w-2xl text-[13.5px] text-stone">
            {t('Посуда, текстиль, мебель, техника. Бой и износ; штраф клиенту за бой — доп. начислением в отчет банкета.')}
          </p>
        ) : (
          <div>
            <h1 className="font-serif text-[30px] font-medium text-espresso">{t('Имущество')}</h1>
            <p className="mt-1 text-[13.5px] text-stone">
              {t('Посуда, текстиль, мебель, техника. Бой и износ; штраф клиенту за бой — доп. начислением в отчет банкета.')}
            </p>
          </div>
        )}
        <Segmented className="ml-auto" value={tab} onChange={setTab} options={[['assets', t('Имущество')], ['breakages', t('Журнал боя')]]} />
      </div>

      {tab === 'assets' ? <AssetsTable /> : <BreakagesTable />}
    </div>
  )
}

function AssetsTable() {
  const { params } = useFilters()
  const { can } = useAuth()
  const [category, setCategory] = useState('')
  const [editFor, setEditFor] = useState(null)     // null | 'new' | asset
  const [breakFor, setBreakFor] = useState(null)   // asset

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['assets', params.restaurant_id, category],
    queryFn: () => api.get('/assets', { params: { restaurant_id: params.restaurant_id, category: category || undefined } }).then((r) => r.data.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 px-6 pb-2 pt-5">
        <Select className="max-w-[200px]" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">{tr('Все категории')}</option>
          {Object.entries(CATEGORIES).map(([v, l]) => <option key={v} value={v}>{tr(l)}</option>)}
        </Select>
        {can('manage_inventory') && (
          <Button variant="gold" className="ml-auto" onClick={() => setEditFor('new')}>
            <Plus className="h-4 w-4" /> Добавить позицию
          </Button>
        )}
      </div>

      {isLoading ? (
        <LoadingState rows={8} />
      ) : !data?.length ? (
        <EmptyState title={tr('Имущество не заведено')} description="Посуда, скатерти, стулья, техника — с количеством и восстановительной стоимостью." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{tr('Позиция')}</Th>
              <Th>{tr('Ресторан')}</Th>
              <Th>{tr('Категория')}</Th>
              <Th className="text-right">{tr('В наличии')}</Th>
              <Th className="text-right">{tr('Бой/износ')}</Th>
              <Th className="text-right">{tr('Восст. стоимость')}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {data.map((a) => (
              <tr key={a.id}>
                <Td className="font-medium">{a.name}{a.note && <span className="block text-[11.5px] font-normal text-mist">{a.note}</span>}</Td>
                <Td className="text-stone">{a.restaurant?.name}</Td>
                <Td><Badge tone="neutral">{CATEGORIES[a.category] || a.category}</Badge></Td>
                <Td className="text-right tabular-nums font-medium">{a.quantity}</Td>
                <Td className={cn('text-right tabular-nums', a.broken_quantity > 0 && 'text-loss')}>{a.broken_quantity}</Td>
                <Td className="text-right tabular-nums">{Number(a.replacement_cost) > 0 ? money(a.replacement_cost) : '—'}</Td>
                <Td className="text-right">
                  {can('manage_inventory') && (
                    <div className="flex justify-end gap-1">
                      <button title={tr('Списать бой')} className="cursor-pointer rounded-md p-1.5 text-stone hover:bg-cream hover:text-loss" onClick={() => setBreakFor(a)}>
                        <Hammer className="h-4 w-4" />
                      </button>
                      <button title={tr('Изменить')} className="cursor-pointer rounded-md p-1.5 text-stone hover:bg-cream hover:text-espresso" onClick={() => setEditFor(a)}>
                        <Pencil className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      {editFor && <AssetForm asset={editFor === 'new' ? null : editFor} onClose={() => setEditFor(null)} />}
      {breakFor && <BreakageDialog asset={breakFor} onClose={() => setBreakFor(null)} />}
    </Card>
  )
}

function AssetForm({ asset, onClose }) {
  const qc = useQueryClient()
  const [form, setForm] = useState({
    restaurant_id: asset?.restaurant_id || '',
    name: asset?.name || '',
    category: asset?.category || 'dishware',
    quantity: asset?.quantity ?? '',
    replacement_cost: asset?.replacement_cost || '',
    note: asset?.note || '',
  })

  const { data: restaurants } = useQuery({
    queryKey: ['restaurants-list'],
    queryFn: () => api.get('/restaurants').then((r) => r.data.data),
    staleTime: 300000,
  })

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        ...form,
        restaurant_id: Number(form.restaurant_id),
        quantity: Number(form.quantity) || 0,
        replacement_cost: Number(form.replacement_cost) || 0,
        note: form.note || null,
      }
      return asset ? api.put(`/assets/${asset.id}`, payload) : api.post('/assets', payload)
    },
    onSuccess: () => {
      toast.success('Сохранено')
      qc.invalidateQueries({ queryKey: ['assets'] })
      onClose()
    },
    onError: (e) => {
      const err = apiError(e)
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
  })

  return (
    <Dialog open onOpenChange={onClose} title={asset ? `Позиция: ${asset.name}` : 'Новая позиция имущества'}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Ресторан" required>
            <Select value={form.restaurant_id} onChange={(e) => setForm({ ...form, restaurant_id: e.target.value })}>
              <option value="">{tr('Выберите')}</option>
              {(restaurants || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
          <Field label="Категория">
            <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {Object.entries(CATEGORIES).map(([v, l]) => <option key={v} value={v}>{tr(l)}</option>)}
            </Select>
          </Field>
          <Field label="Название" className="sm:col-span-2" required>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Тарелка банкетная 27 см" />
          </Field>
          <Field label="Количество" required>
            <Input type="number" min="0" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
          </Field>
          <Field label="Восстановительная стоимость, ₸" hint="База для штрафа клиенту за бой">
            <Input type="number" min="0" value={form.replacement_cost} onChange={(e) => setForm({ ...form, replacement_cost: e.target.value })} />
          </Field>
        </div>
        <Field label="Заметка">
          <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </Field>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>{tr('Отмена')}</Button>
          <Button variant="gold" disabled={!form.name || !form.restaurant_id || form.quantity === ''} loading={save.isPending} onClick={() => save.mutate()}>
            Сохранить
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

function BreakageDialog({ asset, onClose }) {
  const qc = useQueryClient()
  const [form, setForm] = useState({ quantity: 1, event_booking_id: '', charge_client: false, penalty_amount: '', note: '' })

  // Недавние банкеты ресторана — для привязки штрафа.
  const { data: bookings } = useQuery({
    queryKey: ['recent-bookings', asset.restaurant_id],
    queryFn: () => api.get('/events', {
      params: { restaurant_id: asset.restaurant_id, per_page: 30 },
    }).then((r) => r.data.data.filter((b) => ['CONFIRMED', 'COMPLETED'].includes(b.status))),
  })

  const save = useMutation({
    mutationFn: () => api.post(`/assets/${asset.id}/breakage`, {
      quantity: Number(form.quantity),
      event_booking_id: form.event_booking_id ? Number(form.event_booking_id) : null,
      charge_client: form.charge_client,
      penalty_amount: form.penalty_amount === '' ? undefined : Number(form.penalty_amount),
      note: form.note || null,
    }),
    onSuccess: () => {
      toast.success(form.charge_client ? 'Бой списан, штраф добавлен в отчет банкета' : 'Бой списан')
      qc.invalidateQueries({ queryKey: ['assets'] })
      qc.invalidateQueries({ queryKey: ['asset-breakages'] })
      onClose()
    },
    onError: (e) => {
      const err = apiError(e)
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
  })

  const defaultPenalty = Number(form.quantity || 0) * Number(asset.replacement_cost || 0)

  return (
    <Dialog open onOpenChange={onClose} title={`Бой: ${asset.name}`}
      description={`В наличии ${asset.quantity} шт. Штраф клиенту попадет в отчет его банкета отдельной строкой.`}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Количество, шт" required>
            <Input type="number" min="1" max={asset.quantity} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
          </Field>
          <Field label="Банкет (для штрафа)">
            <Select value={form.event_booking_id} onChange={(e) => setForm({ ...form, event_booking_id: e.target.value })}>
              <option value="">{tr('Без привязки (износ)')}</option>
              {(bookings || []).map((b) => (
                <option key={b.id} value={b.id}>{b.public_id} · {formatDate(b.date)} · {b.customer?.name}</option>
              ))}
            </Select>
          </Field>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-[13.5px] text-walnut">
          <input type="checkbox" className="accent-[#C9A84C]" checked={form.charge_client}
            disabled={!form.event_booking_id}
            onChange={(e) => setForm({ ...form, charge_client: e.target.checked })} />
          Выставить штраф клиенту
        </label>
        {form.charge_client && (
          <Field label="Сумма штрафа, ₸" hint={`По умолчанию — восстановительная стоимость: ${money(defaultPenalty)}`}>
            <Input type="number" min="0" placeholder={String(defaultPenalty)} value={form.penalty_amount}
              onChange={(e) => setForm({ ...form, penalty_amount: e.target.value })} />
          </Field>
        )}
        <Field label="Комментарий">
          <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </Field>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>{tr('Отмена')}</Button>
          <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>{tr('Списать бой')}</Button>
        </div>
      </div>
    </Dialog>
  )
}

function BreakagesTable() {
  const { params } = useFilters()
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['asset-breakages', params.restaurant_id],
    queryFn: () => api.get('/asset-breakages', { params: { restaurant_id: params.restaurant_id } }).then((r) => r.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <Card>
      {isLoading ? (
        <LoadingState rows={6} />
      ) : !data?.data?.length ? (
        <EmptyState title={tr('Боя не зафиксировано')} />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{tr('Дата')}</Th>
              <Th>{tr('Позиция')}</Th>
              <Th className="text-right">{tr('Кол-во')}</Th>
              <Th>{tr('Банкет')}</Th>
              <Th className="text-right">{tr('Штраф клиенту')}</Th>
              <Th>{tr('Комментарий')}</Th>
            </tr>
          </thead>
          <tbody>
            {data.data.map((b) => (
              <tr key={b.id}>
                <Td className="whitespace-nowrap">{formatDate(b.created_at)}</Td>
                <Td className="font-medium">{b.asset?.name}</Td>
                <Td className="text-right tabular-nums">{b.quantity}</Td>
                <Td className="text-stone">{b.booking?.public_id || '—'}</Td>
                <Td className="text-right">
                  {b.charge_client ? <span className="font-semibold text-gold-dark"><Money value={b.penalty_amount} /></span> : '—'}
                </Td>
                <Td className="max-w-[240px] truncate text-stone">{b.note || '—'}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  )
}
