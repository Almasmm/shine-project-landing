import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Pencil, DoorOpen, ChevronRight } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { useFilters } from '@/context/FiltersContext'
import { Money } from '@/components/dashboard'
import {
  Card, CardHeader, Table, Th, Td, Button, Field, Input, Textarea,
  Dialog, EmptyState,
} from '@/components/ui'
import { formatDate, pct } from '@/lib/format'
import { tr } from '@/lib/i18n'

/*
 * Залы ресторана (§3 ТЗ). У зала не одна вместимость, а своя под поминки
 * (Ас) и своя под банкет: на поминках стол ставится плотнее, подиума и
 * танцпола нет, поэтому в тот же зал помещается больше. У части залов
 * есть и нижняя граница, тоже своя для каждого типа — у Qurmet Большого
 * банкет от 84 гостей, а у Ас нижней границы нет.
 *
 * Пустой максимум означает, что зал такие мероприятия не проводит вовсе:
 * караоке-зал Absent закрыт под Ас именно так, а не вместимостью в ноль.
 */

const EMPTY = {
  name: '',
  description: '',
  capacity: '',
  capacity_memorial: '',
  capacity_banquet: '',
  min_guests_memorial: '',
  min_guests_banquet: '',
  tables_count: '',
  is_active: true,
}

/** «36–60», «до 360» или «—», если зал такие мероприятия не проводит. */
function limits(min, max) {
  if (!max) return '—'
  return min ? `${min}–${max}` : `до ${max}`
}

export default function EventSpacesCard({ restaurantId }) {
  const { can } = useAuth()
  const { params } = useFilters()
  const qc = useQueryClient()
  const [editing, setEditing] = useState(null) // null | 'new' | space

  const { data: restaurant } = useQuery({
    queryKey: ['restaurant-info', String(restaurantId)],
    queryFn: () => api.get(`/restaurants/${restaurantId}`).then((r) => r.data.data),
  })

  // Сводка по залам заняла место «ближайших мероприятий»: они переехали
  // на страницу зала, где им и место (§3 ТЗ).
  const { data: summary } = useQuery({
    queryKey: ['halls-summary', String(restaurantId), params],
    queryFn: () => api.get(`/restaurants/${restaurantId}/halls-summary`, { params }).then((r) => r.data.data.halls),
  })

  const save = useMutation({
    mutationFn: ({ id, ...payload }) =>
      id
        ? api.put(`/restaurants/${restaurantId}/spaces/${id}`, payload)
        : api.post(`/restaurants/${restaurantId}/spaces`, payload),
    onSuccess: () => {
      toast.success(tr('Зал сохранен'))
      setEditing(null)
      qc.invalidateQueries({ queryKey: ['restaurant-info', String(restaurantId)] })
    },
    onError: (e) => toast.error(apiError(e)),
  })

  const spaces = restaurant?.event_spaces ?? []
  const canManage = can('manage_restaurants')
  const byId = Object.fromEntries((summary ?? []).map((h) => [h.id, h]))

  return (
    <Card>
      <CardHeader
        title="Залы"
        subtitle="Ближайшая дата, загрузка и результат по каждому залу за выбранный период. Прочерк в границах означает, что зал такие мероприятия не проводит."
        action={
          canManage && (
            <Button variant="outline" size="sm" onClick={() => setEditing('new')}>
              <Plus className="h-3.5 w-3.5" /> Добавить зал
            </Button>
          )
        }
      />

      {!spaces.length ? (
        <EmptyState
          icon={DoorOpen}
          title={tr('Залов нет')}
          description="Добавьте залы — без них нельзя ставить брони и вести календарь."
        />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{tr('Зал')}</Th>
              <Th className="text-right">{tr('Банкет')}</Th>
              <Th className="text-right">{tr('Ас')}</Th>
              <Th>{tr('Ближайшая дата')}</Th>
              <Th className="text-right">{tr('Загрузка')}</Th>
              <Th className="text-right">{tr('Выручка')}</Th>
              <Th className="text-right">{tr('Чистая прибыль')}</Th>
              {canManage && <Th className="text-right" />}
            </tr>
          </thead>
          <tbody>
            {spaces.map((space) => {
              const s = byId[space.id]
              return (
                <tr key={space.id} className="hover:bg-cream/50">
                  {/* Зал ведет на свою страницу: календарь, журнал, экономика */}
                  <Td>
                    <Link
                      to={`/dashboard/restaurants/${restaurantId}/halls/${space.id}`}
                      className="group inline-flex items-center gap-1.5 font-medium text-espresso hover:text-gold-dark"
                    >
                      {space.name}
                      <ChevronRight className="h-3.5 w-3.5 text-mist transition-transform group-hover:translate-x-0.5 group-hover:text-gold-dark" />
                    </Link>
                    <p className="mt-0.5 text-[12px] text-mist">
                      {space.tables_count ? tr('{n} столов', { n: space.tables_count }) : tr('столы не заданы')}
                      {!space.is_active && ` · ${tr('закрыт')}`}
                    </p>
                  </Td>
                  <Td className="text-right tabular-nums">{limits(space.min_guests_banquet, space.capacity_banquet)}</Td>
                  <Td className="text-right tabular-nums">{limits(space.min_guests_memorial, space.capacity_memorial)}</Td>
                  <Td className="whitespace-nowrap">
                    {s?.next_event ? (
                      <>
                        <p>{formatDate(s.next_event.date)}</p>
                        <p className="text-[12px] text-mist">
                          {s.next_event.customer} · {s.next_event.seats} {tr('мест')}
                        </p>
                      </>
                    ) : (
                      <span className="text-mist">—</span>
                    )}
                  </Td>
                  <Td className="text-right tabular-nums">
                    {s ? pct(s.day_utilization) : '—'}
                    <p className="text-[12px] text-mist">{s ? tr('{n} банкетов', { n: s.banquets }) : ''}</p>
                  </Td>
                  <Td className="text-right tabular-nums"><Money value={s?.revenue} /></Td>
                  <Td className="text-right tabular-nums">
                    <Money value={s?.net_profit} className={s?.net_profit < 0 ? 'text-loss' : undefined} />
                  </Td>
                  {canManage && (
                    <Td className="text-right">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(space)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    </Td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </Table>
      )}

      {editing && (
        <SpaceDialog
          space={editing}
          onClose={() => setEditing(null)}
          onSave={(payload) => save.mutate(payload)}
          saving={save.isPending}
        />
      )}
    </Card>
  )
}

function SpaceDialog({ space, onClose, onSave, saving }) {
  const isNew = space === 'new'
  const [form, setForm] = useState(
    isNew
      ? EMPTY
      : {
          ...EMPTY,
          ...space,
          capacity_memorial: space.capacity_memorial ?? '',
          capacity_banquet: space.capacity_banquet ?? '',
          min_guests_memorial: space.min_guests_memorial ?? '',
          min_guests_banquet: space.min_guests_banquet ?? '',
          tables_count: space.tables_count ?? '',
          description: space.description ?? '',
        }
  )

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const submit = () => {
    // Пустой максимум = зал такие мероприятия не проводит. Шлем именно null,
    // а не ноль и не пропуск ключа: на бэкенде null и означает «закрыт».
    const banquet = Number(form.capacity_banquet) || null
    const memorial = Number(form.capacity_memorial) || null
    const minBanquet = banquet ? Number(form.min_guests_banquet) || null : null
    const minMemorial = memorial ? Number(form.min_guests_memorial) || null : null

    // Общий минимум — нижняя граница среди типов, которые зал принимает.
    const applicable = [banquet ? minBanquet ?? 0 : null, memorial ? minMemorial ?? 0 : null]
      .filter((v) => v !== null)

    const payload = {
      name: form.name,
      description: form.description || null,
      // Общая вместимость — максимум из двух потолков: физический предел зала.
      capacity: Math.max(Number(form.capacity) || 0, banquet || 0, memorial || 0),
      capacity_banquet: banquet,
      capacity_memorial: memorial,
      min_guests_banquet: minBanquet,
      min_guests_memorial: minMemorial,
      minimum_guests: applicable.length ? Math.min(...applicable) : 0,
      tables_count: Number(form.tables_count) || undefined,
      is_active: form.is_active,
    }
    onSave(isNew ? payload : { id: space.id, ...payload })
  }

  return (
    <Dialog open onOpenChange={onClose} title={isNew ? 'Новый зал' : space.name} description="Границы зала по типам мероприятий: сколько гостей он принимает на банкет и на Ас">
      <div className="space-y-4">
        <Field label="Название" required>
          <Input value={form.name} onChange={set('name')} placeholder="Большой зал" />
        </Field>
        <Field label="Описание">
          <Textarea rows={2} value={form.description} onChange={set('description')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Банкет: максимум гостей" hint="Свадьба, той, юбилей, кудалык — с подиумом и танцполом. Пусто — зал банкеты не проводит">
            <Input type="number" min="1" value={form.capacity_banquet} onChange={set('capacity_banquet')} placeholder="не проводятся" />
          </Field>
          <Field label="Банкет: минимум гостей" hint="Пусто — нижней границы нет">
            <Input type="number" min="1" value={form.min_guests_banquet} onChange={set('min_guests_banquet')}
              placeholder="без ограничения" disabled={!form.capacity_banquet} />
          </Field>
          <Field label="Ас (поминки): максимум гостей" hint="Столы ставятся плотнее — обычно больше банкетного. Пусто — зал поминки не проводит">
            <Input type="number" min="1" value={form.capacity_memorial} onChange={set('capacity_memorial')} placeholder="не проводятся" />
          </Field>
          <Field label="Ас (поминки): минимум гостей" hint="Пусто — нижней границы нет">
            <Input type="number" min="1" value={form.min_guests_memorial} onChange={set('min_guests_memorial')}
              placeholder="без ограничения" disabled={!form.capacity_memorial} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Столов в зале" hint="Столько же официантов нужно на банкет">
            <Input type="number" min="1" value={form.tables_count} onChange={set('tables_count')} />
          </Field>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-[13px] text-walnut">
          <input
            type="checkbox"
            className="h-4 w-4 cursor-pointer accent-[#C9A84C]"
            checked={!!form.is_active}
            onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
          />
          {tr('Зал работает и доступен для броней')}
        </label>
        <div className="flex justify-end gap-2.5">
          <Button variant="outline" onClick={onClose}>
            Отмена
          </Button>
          <Button variant="gold" loading={saving} disabled={!form.name.trim()} onClick={submit}>
            Сохранить
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
