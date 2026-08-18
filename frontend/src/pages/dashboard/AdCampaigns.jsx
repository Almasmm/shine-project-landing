import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Pencil, Trash2, Megaphone } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import {
  Card, Table, Th, Td, Badge, Button, Input, Select, Field, Dialog, ConfirmDialog,
  LoadingState, EmptyState,
} from '@/components/ui'
import { money, formatDate } from '@/lib/format'
import { tr } from '@/lib/i18n'

/*
 * Аккаунт таргета (ТЗ, Этап 1): «есть аккаунт таргета, и можно его включить
 * и сразу видеть аналитику по таргету по социальным сетям».
 *
 * Кампания = канал + период + расход. Расход ложится рядом с лидами того же
 * канала в таблице источников: видно цену лида, цену брони и возврат
 * на рекламу — то есть кто приносит брони, а не звонки.
 */

const CHANNELS = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  '2gis': '2ГИС',
  referral: 'Рекомендации',
  other: 'Другое',
}

const EMPTY = {
  channel: 'instagram',
  name: '',
  date_from: '',
  date_to: '',
  spend: '',
  reach: '',
  clicks: '',
  restaurant_id: '',
}

export default function AdCampaigns() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const isOwner = user?.role === 'OWNER'
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)

  const { data, isLoading } = useQuery({
    queryKey: ['ad-campaigns'],
    queryFn: () => api.get('/ad-campaigns').then((r) => r.data),
  })

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['ad-campaigns'] })
    qc.invalidateQueries({ queryKey: ['owner-sources'] })
  }

  const save = useMutation({
    mutationFn: ({ id, ...payload }) =>
      id ? api.put(`/ad-campaigns/${id}`, payload) : api.post('/ad-campaigns', payload),
    onSuccess: () => {
      toast.success(tr('Кампания сохранена'))
      setEditing(null)
      invalidate()
    },
    onError: (e) => toast.error(apiError(e)),
  })

  const remove = useMutation({
    mutationFn: (id) => api.delete(`/ad-campaigns/${id}`),
    onSuccess: () => {
      setDeleting(null)
      invalidate()
    },
    onError: (e) => toast.error(apiError(e)),
  })

  const rows = data?.data ?? []

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3 px-6 pb-1 pt-5">
        <div>
          <p className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wider text-walnut">
            <Megaphone className="h-4 w-4 text-gold" /> {tr('Реклама и таргет')}
          </p>
          <p className="mt-0.5 text-[11.5px] text-mist">
            {tr('Расход по каналам — попадает в таблицу источников выше')}
            {data?.totals ? ` · ${tr('всего')} ${money(data.totals.spend)}` : ''}
          </p>
        </div>
        {isOwner && (
          <Button size="sm" variant="outline" onClick={() => setEditing('new')}>
            <Plus className="h-3.5 w-3.5" /> Добавить кампанию
          </Button>
        )}
      </div>

      {isLoading ? (
        <LoadingState rows={4} />
      ) : !rows.length ? (
        <EmptyState
          icon={Megaphone}
          title={tr('Кампаний нет')}
          description="Добавьте расход по Instagram или Facebook — стоимость лида появится в таблице источников."
        />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{tr('Кампания')}</Th>
              <Th>{tr('Канал')}</Th>
              <Th>{tr('Период')}</Th>
              <Th className="text-right">{tr('Расход')}</Th>
              <Th className="text-right">{tr('Охват')}</Th>
              <Th className="text-right">{tr('Клики')}</Th>
              {isOwner && <Th className="text-right" />}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 12).map((c) => (
              <tr key={c.id}>
                <Td className="font-medium">{c.name}</Td>
                <Td>
                  <Badge tone="blue">{CHANNELS[c.channel] || c.channel}</Badge>
                </Td>
                <Td className="whitespace-nowrap text-[12.5px] text-stone">
                  {formatDate(c.date_from)} — {formatDate(c.date_to)}
                </Td>
                <Td className="text-right tabular-nums">{money(c.spend)}</Td>
                <Td className="text-right tabular-nums text-stone">{c.reach?.toLocaleString('ru-RU') ?? '—'}</Td>
                <Td className="text-right tabular-nums text-stone">{c.clicks?.toLocaleString('ru-RU') ?? '—'}</Td>
                {isOwner && (
                  <Td className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(c)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setDeleting(c)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </Td>
                )}
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      {editing && (
        <CampaignDialog
          campaign={editing}
          onClose={() => setEditing(null)}
          onSave={(payload) => save.mutate(payload)}
          saving={save.isPending}
        />
      )}

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(v) => !v && setDeleting(null)}
        title={tr('Удалить кампанию?')}
        description={deleting?.name}
        confirmLabel={tr('Удалить')}
        danger
        loading={remove.isPending}
        onConfirm={() => remove.mutate(deleting.id)}
      />
    </Card>
  )
}

function CampaignDialog({ campaign, onClose, onSave, saving }) {
  const isNew = campaign === 'new'
  const [form, setForm] = useState(
    isNew
      ? EMPTY
      : {
          ...EMPTY,
          ...campaign,
          restaurant_id: campaign.restaurant_id ?? '',
          reach: campaign.reach ?? '',
          clicks: campaign.clicks ?? '',
        }
  )
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const { data: restaurants } = useQuery({
    queryKey: ['restaurants-list'],
    queryFn: () => api.get('/restaurants').then((r) => r.data.data),
    staleTime: 5 * 60 * 1000,
  })

  const submit = () => {
    const payload = {
      channel: form.channel,
      name: form.name,
      date_from: form.date_from,
      date_to: form.date_to,
      spend: Number(form.spend) || 0,
      reach: form.reach === '' ? undefined : Number(form.reach),
      clicks: form.clicks === '' ? undefined : Number(form.clicks),
      restaurant_id: form.restaurant_id || undefined,
    }
    onSave(isNew ? payload : { id: campaign.id, ...payload })
  }

  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={isNew ? 'Новая кампания' : campaign.name}
      description="Расход на рекламу по каналу и периоду"
    >
      <div className="space-y-4">
        <Field label="Название" required>
          <Input value={form.name} onChange={set('name')} placeholder="Instagram — той и свадьбы, август" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Канал">
            <Select value={form.channel} onChange={set('channel')}>
              {Object.entries(CHANNELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {tr(l)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Ресторан" hint="Пусто — реклама всей сети">
            <Select value={form.restaurant_id} onChange={set('restaurant_id')}>
              <option value="">{tr('Вся сеть')}</option>
              {(restaurants ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Период с" required>
            <Input type="date" value={form.date_from} onChange={set('date_from')} />
          </Field>
          <Field label="Период по" required>
            <Input type="date" value={form.date_to} onChange={set('date_to')} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Расход, ₸" required>
            <Input type="number" min="0" step="1000" value={form.spend} onChange={set('spend')} />
          </Field>
          <Field label="Охват">
            <Input type="number" min="0" value={form.reach} onChange={set('reach')} />
          </Field>
          <Field label="Клики">
            <Input type="number" min="0" value={form.clicks} onChange={set('clicks')} />
          </Field>
        </div>
        <div className="flex justify-end gap-2.5">
          <Button variant="outline" onClick={onClose}>
            Отмена
          </Button>
          <Button
            variant="gold"
            loading={saving}
            disabled={!form.name.trim() || !form.date_from || !form.date_to}
            onClick={submit}
          >
            Сохранить
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
