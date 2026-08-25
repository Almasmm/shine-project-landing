import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Pencil, Archive } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { Money } from '@/components/dashboard'
import {
  Card, Table, Th, Td, Button, Input, Field, Dialog, ConfirmDialog, Badge,
  Pagination, LoadingState, EmptyState, ErrorState,
} from '@/components/ui'
import { formatDate } from '@/lib/format'
import { Segmented } from '@/components/ui'
import { useI18n } from '@/lib/i18n'
import ProductPrices from './ProductPrices'

/*
 * Поставщики и их прайс. Прайс вынесен отдельной вкладкой: по ТЗ цены
 * вводит владелец по чеку поставщика, и от них сразу считается калькуляция.
 */
export default function Suppliers() {
  const { t } = useI18n()
  const [tab, setTab] = useState('list')

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[30px] font-medium text-espresso">{t('Поставщики')}</h1>
          <p className="mt-1 text-[13.5px] text-stone">
            {t('Контрагенты, объемы закупок и закупочные цены. Цены ведет владелец — по чеку поставщика.')}
          </p>
        </div>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[['list', t('Контрагенты')], ['prices', t('Прайс поставщика')]]}
        />
      </div>

      {tab === 'list' ? <SuppliersList /> : <ProductPrices />}
    </div>
  )
}

function SuppliersList() {
  const { can } = useAuth()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [modal, setModal] = useState(null)
  const [confirmArchive, setConfirmArchive] = useState(null)
  const qc = useQueryClient()

  const params = { page, search: search || undefined }

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['suppliers', params],
    queryFn: () => api.get('/suppliers', { params }).then((r) => r.data),
  })

  const archive = useMutation({
    mutationFn: (id) => api.delete(`/suppliers/${id}`),
    onSuccess: () => {
      toast.success('Поставщик перемещен в архив')
      setConfirmArchive(null)
      qc.invalidateQueries({ queryKey: ['suppliers'] })
    },
    onError: (e) => toast.error(apiError(e).message),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  const canManage = can('manage_inventory')

  return (
    <div className="space-y-6">
      {canManage && (
        <div className="flex justify-end">
          <Button variant="gold" onClick={() => setModal({ mode: 'create' })}>
            <Plus className="h-4 w-4" /> Новый поставщик
          </Button>
        </div>
      )}

      <Card>
        <div className="px-6 pb-2 pt-5">
          <Input placeholder="Поиск по названию или контактному лицу..." className="max-w-sm" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} />
        </div>

        {isLoading ? (
          <LoadingState rows={8} />
        ) : !data?.data?.length ? (
          <EmptyState title="Поставщиков нет" />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Поставщик</Th>
                  <Th>Категории</Th>
                  <Th>Контакт</Th>
                  <Th className="text-right">Объем закупок</Th>
                  <Th className="text-right">Долг перед ним</Th>
                  <Th>Последняя поставка</Th>
                  <Th>Статус</Th>
                  {canManage && <Th />}
                </tr>
              </thead>
              <tbody>
                {data.data.map((s) => (
                  <tr key={s.id} className="hover:bg-cream/50">
                    <Td>
                      <p className="font-medium">{s.name}</p>
                      <p className="text-[12px] text-mist">БИН {s.bin || '—'}</p>
                    </Td>
                    <Td className="max-w-[180px] truncate text-stone">{s.categories || '—'}</Td>
                    <Td>
                      <p>{s.contact_person || '—'}</p>
                      <p className="whitespace-nowrap text-[12px] text-mist">{s.phone}</p>
                    </Td>
                    <Td className="text-right font-medium"><Money value={s.purchase_total} /></Td>
                    <Td className="text-right">
                      <Money value={s.outstanding_debt} className={s.outstanding_debt > 0 ? 'font-semibold text-loss' : 'text-stone'} />
                    </Td>
                    <Td className="whitespace-nowrap text-stone">{formatDate(s.last_delivery)}</Td>
                    <Td><Badge tone={s.is_active ? 'green' : 'neutral'}>{s.is_active ? 'Активен' : 'Неактивен'}</Badge></Td>
                    {canManage && (
                      <Td>
                        <div className="flex justify-end gap-1">
                          <button onClick={() => setModal({ mode: 'edit', supplier: s })} className="cursor-pointer rounded-lg p-1.5 text-stone hover:bg-cream hover:text-espresso">
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button onClick={() => setConfirmArchive(s)} className="cursor-pointer rounded-lg p-1.5 text-stone hover:bg-loss-soft hover:text-loss">
                            <Archive className="h-4 w-4" />
                          </button>
                        </div>
                      </Td>
                    )}
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination meta={data} onPage={setPage} />
          </>
        )}
      </Card>

      {modal && <SupplierModal modal={modal} onClose={() => setModal(null)} />}
      <ConfirmDialog
        open={Boolean(confirmArchive)}
        onOpenChange={() => setConfirmArchive(null)}
        title="Архивировать поставщика?"
        description={`«${confirmArchive?.name}» будет перемещен в архив. История закупок сохранится.`}
        confirmLabel="Архивировать"
        danger
        loading={archive.isPending}
        onConfirm={() => archive.mutate(confirmArchive.id)}
      />
    </div>
  )
}

function SupplierModal({ modal, onClose }) {
  const qc = useQueryClient()
  const isEdit = modal.mode === 'edit'
  const s = modal.supplier

  const [form, setForm] = useState({
    name: s?.name || '',
    bin: s?.bin || '',
    contact_person: s?.contact_person || '',
    phone: s?.phone || '',
    email: s?.email || '',
    address: s?.address || '',
    categories: s?.categories || '',
    is_active: s?.is_active ?? true,
  })
  const [errors, setErrors] = useState({})

  const save = useMutation({
    mutationFn: () => (isEdit ? api.put(`/suppliers/${s.id}`, form) : api.post('/suppliers', form)),
    onSuccess: () => {
      toast.success(isEdit ? 'Поставщик обновлен' : 'Поставщик создан')
      qc.invalidateQueries({ queryKey: ['suppliers'] })
      onClose()
    },
    onError: (e) => setErrors(apiError(e).errors),
  })

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))

  return (
    <Dialog open onOpenChange={onClose} title={isEdit ? 'Редактировать поставщика' : 'Новый поставщик'}>
      <div className="space-y-4">
        <Field label="Название" error={errors.name?.[0]} required>
          <Input value={form.name} onChange={(e) => set({ name: e.target.value })} error={errors.name} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="БИН">
            <Input value={form.bin} onChange={(e) => set({ bin: e.target.value })} />
          </Field>
          <Field label="Категории товаров">
            <Input value={form.categories} onChange={(e) => set({ categories: e.target.value })} placeholder="Мясо, рыба..." />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Контактное лицо">
            <Input value={form.contact_person} onChange={(e) => set({ contact_person: e.target.value })} />
          </Field>
          <Field label="Телефон">
            <Input value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Email" error={errors.email?.[0]}>
            <Input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} error={errors.email} />
          </Field>
          <Field label="Адрес">
            <Input value={form.address} onChange={(e) => set({ address: e.target.value })} />
          </Field>
        </div>
        {isEdit && (
          <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px] text-walnut">
            <input type="checkbox" checked={form.is_active} onChange={(e) => set({ is_active: e.target.checked })} className="h-4 w-4 accent-gold" />
            Поставщик активен
          </label>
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
