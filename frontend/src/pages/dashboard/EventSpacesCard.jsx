import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Pencil, DoorOpen } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import {
  Card, CardHeader, Table, Th, Td, Button, Badge, Field, Input, Textarea,
  Dialog, EmptyState,
} from '@/components/ui'
import { tr } from '@/lib/i18n'

/*
 * Залы ресторана (§3 ТЗ). Ключевая правка нового ТЗ: у зала два потолка —
 * «максимальное кол-во гостей на поминковидные мероприятия» и
 * «максимальное кол-во гостей на банкетновидные». На поминках стол ставится
 * плотнее, подиума и танцпола нет, поэтому в тот же зал помещается больше.
 *
 * Минимум гостей нужен, чтобы не сажать компанию из сорока человек
 * в зал на двести.
 */

const EMPTY = {
  name: '',
  description: '',
  capacity: '',
  capacity_memorial: '',
  capacity_banquet: '',
  minimum_guests: '',
  tables_count: '',
  is_active: true,
}

export default function EventSpacesCard({ restaurantId }) {
  const { can } = useAuth()
  const qc = useQueryClient()
  const [editing, setEditing] = useState(null) // null | 'new' | space

  const { data: restaurant } = useQuery({
    queryKey: ['restaurant-info', String(restaurantId)],
    queryFn: () => api.get(`/restaurants/${restaurantId}`).then((r) => r.data.data),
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

  return (
    <Card>
      <CardHeader
        title="Залы"
        subtitle="У зала два потолка: на поминки (Ас) и на банкет. Календарь и брони проверяют тот, который соответствует типу события."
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
              <Th className="text-right">{tr('Банкет, макс.')}</Th>
              <Th className="text-right">{tr('Ас (поминки), макс.')}</Th>
              <Th className="text-right">{tr('Минимум гостей')}</Th>
              <Th className="text-right">{tr('Столов')}</Th>
              <Th>{tr('Статус')}</Th>
              {canManage && <Th className="text-right" />}
            </tr>
          </thead>
          <tbody>
            {spaces.map((space) => (
              <tr key={space.id} className="hover:bg-cream/50">
                <Td>
                  <p className="font-medium text-espresso">{space.name}</p>
                  {space.description && (
                    <p className="mt-0.5 max-w-md text-[12px] leading-snug text-stone">{space.description}</p>
                  )}
                </Td>
                <Td className="text-right tabular-nums">{space.capacity_banquet ?? space.capacity}</Td>
                <Td className="text-right tabular-nums">{space.capacity_memorial ?? space.capacity}</Td>
                <Td className="text-right tabular-nums">{space.minimum_guests || '—'}</Td>
                <Td className="text-right tabular-nums">{space.tables_count || '—'}</Td>
                <Td>
                  <Badge tone={space.is_active ? 'green' : 'neutral'}>
                    {tr(space.is_active ? 'Работает' : 'Закрыт')}
                  </Badge>
                </Td>
                {canManage && (
                  <Td className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(space)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  </Td>
                )}
              </tr>
            ))}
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
          minimum_guests: space.minimum_guests ?? '',
          tables_count: space.tables_count ?? '',
          description: space.description ?? '',
        }
  )

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const submit = () => {
    const banquet = Number(form.capacity_banquet) || 0
    const memorial = Number(form.capacity_memorial) || 0

    const payload = {
      name: form.name,
      description: form.description || null,
      // Общая вместимость — максимум из двух потолков: это физический предел зала.
      capacity: Math.max(Number(form.capacity) || 0, banquet, memorial),
      capacity_banquet: banquet || undefined,
      capacity_memorial: memorial || undefined,
      minimum_guests: Number(form.minimum_guests) || undefined,
      tables_count: Number(form.tables_count) || undefined,
      is_active: form.is_active,
    }
    onSave(isNew ? payload : { id: space.id, ...payload })
  }

  return (
    <Dialog open onOpenChange={onClose} title={isNew ? 'Новый зал' : space.name} description="Параметры зала и его потолки по типам мероприятий">
      <div className="space-y-4">
        <Field label="Название" required>
          <Input value={form.name} onChange={set('name')} placeholder="Большой зал" />
        </Field>
        <Field label="Описание">
          <Textarea rows={2} value={form.description} onChange={set('description')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Максимум на банкет" hint="Свадьба, той, юбилей, кудалык — с подиумом и танцполом">
            <Input type="number" min="1" value={form.capacity_banquet} onChange={set('capacity_banquet')} />
          </Field>
          <Field label="Максимум на Ас (поминки)" hint="Столы ставятся плотнее — обычно больше банкетного">
            <Input type="number" min="1" value={form.capacity_memorial} onChange={set('capacity_memorial')} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Минимум гостей" hint="Чтобы не сажать маленькую компанию в большой зал">
            <Input type="number" min="1" value={form.minimum_guests} onChange={set('minimum_guests')} />
          </Field>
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
