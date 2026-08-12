import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Pencil, Archive, ArchiveRestore, BarChart3 } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import {
  Card, Button, Input, Textarea, Field, Dialog, ConfirmDialog, Badge, Skeleton, ErrorState,
} from '@/components/ui'
import { money } from '@/lib/format'
import { cn } from '@/lib/utils'

export default function RestaurantsAdmin() {
  const { can } = useAuth()
  const qc = useQueryClient()
  const [showArchived, setShowArchived] = useState(false)
  const [modal, setModal] = useState(null)
  const [confirmArchive, setConfirmArchive] = useState(null)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['restaurants-admin', showArchived],
    queryFn: () => api.get('/restaurants', { params: showArchived ? { archived: 1 } : {} }).then((r) => r.data.data),
  })

  const archive = useMutation({
    mutationFn: (id) => api.post(`/restaurants/${id}/archive`),
    onSuccess: () => {
      toast.success('Ресторан перемещен в архив')
      setConfirmArchive(null)
      qc.invalidateQueries({ queryKey: ['restaurants-admin'] })
      qc.invalidateQueries({ queryKey: ['restaurants-list'] })
    },
    onError: (e) => toast.error(apiError(e).message),
  })

  const restore = useMutation({
    mutationFn: (id) => api.post(`/restaurants/${id}/restore`),
    onSuccess: () => {
      toast.success('Ресторан восстановлен')
      qc.invalidateQueries({ queryKey: ['restaurants-admin'] })
      qc.invalidateQueries({ queryKey: ['restaurants-list'] })
    },
    onError: (e) => toast.error(apiError(e).message),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  const canManage = can('manage_restaurants')

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.015em] text-espresso">Рестораны</h1>
          <p className="mt-1 text-[13.5px] text-stone">Управление ресторанами группы</p>
        </div>
        <div className="flex items-center gap-3">
          {canManage && (
            <>
              <button
                onClick={() => setShowArchived((v) => !v)}
                className={cn(
                  'cursor-pointer rounded-lg border px-4 py-2 text-[13px] font-medium transition-colors',
                  showArchived ? 'border-gold bg-warn-soft text-gold-dark' : 'border-espresso/15 bg-white text-stone hover:text-espresso'
                )}
              >
                {showArchived ? 'Показать активные' : 'Архив'}
              </button>
              <Button variant="gold" onClick={() => setModal({ mode: 'create' })}>
                <Plus className="h-4 w-4" /> Новый ресторан
              </Button>
            </>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-72 rounded-2xl" />)}
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {(data || []).map((r) => (
            <Card key={r.id} className="group overflow-hidden">
              <div className="relative aspect-[16/8] overflow-hidden">
                <img src={r.cover_image} alt={r.name} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-ink/60 to-transparent" />
                <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between">
                  <div>
                    <p className="font-serif text-xl font-semibold text-white">{r.name}</p>
                    <p className="text-[12px] text-white/75">{r.concept}</p>
                  </div>
                  {!r.is_active && <Badge tone="neutral">В архиве</Badge>}
                </div>
              </div>
              <div className="p-5">
                <div className="grid grid-cols-3 gap-3 text-center">
                  {[
                    ['Вместимость', r.capacity],
                    ['Ср. чек', money(r.average_check, { compact: true })],
                    ['Залов', r.event_spaces_count],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl bg-cream py-2.5">
                      <p className="tabular-nums text-[15px] font-bold text-espresso">{value}</p>
                      <p className="text-[10.5px] uppercase tracking-wider text-stone">{label}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex gap-2.5">
                  <Link to={`/dashboard/restaurants/${r.id}`} className="flex-1">
                    <Button variant="primary" size="sm" className="w-full">
                      <BarChart3 className="h-3.5 w-3.5" /> Аналитика
                    </Button>
                  </Link>
                  {canManage && (
                    <>
                      <Button variant="outline" size="sm" onClick={() => setModal({ mode: 'edit', restaurant: r })}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      {showArchived ? (
                        <Button variant="outline" size="sm" onClick={() => restore.mutate(r.id)}>
                          <ArchiveRestore className="h-3.5 w-3.5" />
                        </Button>
                      ) : (
                        <Button variant="outline" size="sm" onClick={() => setConfirmArchive(r)}>
                          <Archive className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {modal && <RestaurantModal modal={modal} onClose={() => setModal(null)} />}
      <ConfirmDialog
        open={Boolean(confirmArchive)}
        onOpenChange={() => setConfirmArchive(null)}
        title="Архивировать ресторан?"
        description={`«${confirmArchive?.name}» исчезнет с сайта и из активных списков. Данные и история сохранятся.`}
        confirmLabel="Архивировать"
        danger
        loading={archive.isPending}
        onConfirm={() => archive.mutate(confirmArchive.id)}
      />
    </div>
  )
}

function RestaurantModal({ modal, onClose }) {
  const qc = useQueryClient()
  const isEdit = modal.mode === 'edit'
  const r = modal.restaurant

  const [form, setForm] = useState({
    name: r?.name || '',
    concept: r?.concept || '',
    cuisine: r?.cuisine || '',
    short_description: r?.short_description || '',
    description: r?.description || '',
    address: r?.address || '',
    district: r?.district || '',
    phone: r?.phone || '',
    email: r?.email || '',
    capacity: r?.capacity || 0,
    average_check: r?.average_check || 0,
    cover_image: r?.cover_image || '',
    chef_name: r?.chef_name || '',
    is_active: r?.is_active ?? true,
  })
  const [errors, setErrors] = useState({})

  const save = useMutation({
    mutationFn: () => (isEdit ? api.put(`/restaurants/${r.id}`, form) : api.post('/restaurants', form)),
    onSuccess: () => {
      toast.success(isEdit ? 'Ресторан обновлен' : 'Ресторан создан (склад создан автоматически)')
      qc.invalidateQueries({ queryKey: ['restaurants-admin'] })
      qc.invalidateQueries({ queryKey: ['restaurants-list'] })
      onClose()
    },
    onError: (e) => setErrors(apiError(e).errors),
  })

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))

  return (
    <Dialog open onOpenChange={onClose} title={isEdit ? `Редактировать: ${r.name}` : 'Новый ресторан'} wide>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Название" error={errors.name?.[0]} required>
            <Input value={form.name} onChange={(e) => set({ name: e.target.value })} error={errors.name} />
          </Field>
          <Field label="Концепция">
            <Input value={form.concept} onChange={(e) => set({ concept: e.target.value })} placeholder="Fine Dining..." />
          </Field>
          <Field label="Кухня">
            <Input value={form.cuisine} onChange={(e) => set({ cuisine: e.target.value })} />
          </Field>
        </div>
        <Field label="Короткое описание (карточка на сайте)">
          <Input value={form.short_description} onChange={(e) => set({ short_description: e.target.value })} />
        </Field>
        <Field label="Полное описание">
          <Textarea rows={4} value={form.description} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Адрес">
            <Input value={form.address} onChange={(e) => set({ address: e.target.value })} />
          </Field>
          <Field label="Район">
            <Input value={form.district} onChange={(e) => set({ district: e.target.value })} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Телефон">
            <Input value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
          </Field>
          <Field label="Email" error={errors.email?.[0]}>
            <Input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} />
          </Field>
          <Field label="Вместимость">
            <Input type="number" min="0" value={form.capacity} onChange={(e) => set({ capacity: e.target.value })} />
          </Field>
          <Field label="Средний чек, ₸">
            <Input type="number" min="0" value={form.average_check} onChange={(e) => set({ average_check: e.target.value })} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Обложка (URL изображения)" error={errors.cover_image?.[0]}>
            <Input value={form.cover_image} onChange={(e) => set({ cover_image: e.target.value })} placeholder="https://..." />
          </Field>
          <Field label="Шеф-повар">
            <Input value={form.chef_name} onChange={(e) => set({ chef_name: e.target.value })} />
          </Field>
        </div>
        {form.cover_image && (
          <img src={form.cover_image} alt="Предпросмотр обложки" className="aspect-[21/7] w-full rounded-xl object-cover" />
        )}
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
