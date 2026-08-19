import { useState } from 'react'
import { tr } from '@/lib/i18n'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Pencil, Archive } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { useFilters } from '@/context/FiltersContext'
import { Money } from '@/components/dashboard'
import {
  Card, Table, Th, Td, Button, Input, Select, Field, Dialog, ConfirmDialog, Badge,
  Pagination, LoadingState, EmptyState, ErrorState,
} from '@/components/ui'
import { formatDate } from '@/lib/format'
import { POSITIONS } from '@/lib/utils'

const STATUS = {
  ACTIVE: { label: 'Работает', tone: 'green' },
  ON_LEAVE: { label: 'В отпуске', tone: 'gold' },
  TERMINATED: { label: 'Уволен', tone: 'neutral' },
}

export default function Employees({ embedded = false }) {
  const { can } = useAuth()
  const { params } = useFilters()
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [position, setPosition] = useState('')
  const [modal, setModal] = useState(null)
  const [confirmArchive, setConfirmArchive] = useState(null)

  const listParams = {
    restaurant_id: params.restaurant_id,
    page,
    search: search || undefined,
    position: position || undefined,
  }

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['employees', listParams],
    queryFn: () => api.get('/employees', { params: listParams }).then((r) => r.data),
  })

  const archive = useMutation({
    mutationFn: (id) => api.delete(`/employees/${id}`),
    onSuccess: () => {
      toast.success('Сотрудник перемещен в архив')
      setConfirmArchive(null)
      qc.invalidateQueries({ queryKey: ['employees'] })
    },
    onError: (e) => toast.error(apiError(e).message),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        {embedded ? (
          <p className="text-[13.5px] text-stone">Штат сети: должности, ставки и оклады</p>
        ) : (
          <div>
            <h1 className="font-serif text-[30px] font-medium text-espresso">Сотрудники</h1>
            <p className="mt-1 text-[13.5px] text-stone">Команда ресторанной группы</p>
          </div>
        )}
        <Button variant="gold" className="ml-auto" onClick={() => setModal({ mode: 'create' })}>
          <Plus className="h-4 w-4" /> Новый сотрудник
        </Button>
      </div>

      <Card>
        <div className="flex flex-wrap gap-3 px-6 pb-2 pt-5">
          <Input placeholder="Поиск по имени или телефону..." className="max-w-xs" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} />
          <Select className="max-w-[220px]" value={position} onChange={(e) => { setPosition(e.target.value); setPage(1) }}>
            <option value="">Все должности</option>
            {Object.entries(POSITIONS).map(([v, l]) => <option key={v} value={v}>{tr(l)}</option>)}
          </Select>
        </div>

        {isLoading ? (
          <LoadingState rows={10} />
        ) : !data?.data?.length ? (
          <EmptyState title="Сотрудники не найдены" />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Сотрудник</Th>
                  <Th>Должность</Th>
                  <Th>Ресторан</Th>
                  <Th>Дата найма</Th>
                  <Th className="text-right">Оклад</Th>
                  <Th>Статус</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {data.data.map((e) => {
                  const meta = STATUS[e.status] || STATUS.ACTIVE
                  return (
                    <tr key={e.id} className="hover:bg-cream/50">
                      <Td>
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-cream text-[13px] font-semibold text-walnut">
                            {e.name.slice(0, 1)}
                          </span>
                          <div>
                            <p className="font-medium">{e.name}</p>
                            <p className="whitespace-nowrap text-[12px] text-mist">{e.phone || '—'}</p>
                          </div>
                        </div>
                      </Td>
                      <Td>{POSITIONS[e.position] || e.position}</Td>
                      <Td className="text-stone">{e.restaurant?.name || 'Головной офис'}</Td>
                      <Td className="whitespace-nowrap text-stone">{formatDate(e.hire_date)}</Td>
                      <Td className="text-right font-medium"><Money value={e.base_salary} /></Td>
                      <Td><Badge tone={meta.tone}>{meta.label}</Badge></Td>
                      <Td>
                        <div className="flex justify-end gap-1">
                          <button onClick={() => setModal({ mode: 'edit', employee: e })} className="cursor-pointer rounded-lg p-1.5 text-stone hover:bg-cream hover:text-espresso">
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button onClick={() => setConfirmArchive(e)} className="cursor-pointer rounded-lg p-1.5 text-stone hover:bg-loss-soft hover:text-loss">
                            <Archive className="h-4 w-4" />
                          </button>
                        </div>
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

      {modal && <EmployeeModal modal={modal} onClose={() => setModal(null)} />}
      <ConfirmDialog
        open={Boolean(confirmArchive)}
        onOpenChange={() => setConfirmArchive(null)}
        title="Архивировать сотрудника?"
        description={`${confirmArchive?.name} будет перемещен(а) в архив.`}
        confirmLabel="Архивировать"
        danger
        loading={archive.isPending}
        onConfirm={() => archive.mutate(confirmArchive.id)}
      />
    </div>
  )
}

function EmployeeModal({ modal, onClose }) {
  const qc = useQueryClient()
  const isEdit = modal.mode === 'edit'
  const e0 = modal.employee

  const { data: restaurants } = useQuery({
    queryKey: ['restaurants-list'],
    queryFn: () => api.get('/restaurants').then((r) => r.data.data),
    staleTime: 300000,
  })

  const [form, setForm] = useState({
    name: e0?.name || '',
    position: e0?.position || 'WAITER',
    restaurant_id: e0?.restaurant?.id || e0?.restaurant_id || '',
    phone: e0?.phone || '',
    email: e0?.email || '',
    hire_date: e0?.hire_date?.slice(0, 10) || '',
    salary_type: e0?.salary_type || 'monthly',
    base_salary: e0?.base_salary || '',
    status: e0?.status || 'ACTIVE',
  })
  const [errors, setErrors] = useState({})

  const save = useMutation({
    mutationFn: () => {
      const payload = { ...form, restaurant_id: form.restaurant_id || null, hire_date: form.hire_date || null }
      return isEdit ? api.put(`/employees/${e0.id}`, payload) : api.post('/employees', payload)
    },
    onSuccess: () => {
      toast.success(isEdit ? 'Сотрудник обновлен' : 'Сотрудник добавлен')
      qc.invalidateQueries({ queryKey: ['employees'] })
      onClose()
    },
    onError: (e) => setErrors(apiError(e).errors),
  })

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))

  return (
    <Dialog open onOpenChange={onClose} title={isEdit ? 'Редактировать сотрудника' : 'Новый сотрудник'}>
      <div className="space-y-4">
        <Field label="Имя и фамилия" error={errors.name?.[0]} required>
          <Input value={form.name} onChange={(e) => set({ name: e.target.value })} error={errors.name} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Должность" required>
            <Select value={form.position} onChange={(e) => set({ position: e.target.value })}>
              {Object.entries(POSITIONS).map(([v, l]) => <option key={v} value={v}>{tr(l)}</option>)}
            </Select>
          </Field>
          <Field label="Ресторан">
            <Select value={form.restaurant_id} onChange={(e) => set({ restaurant_id: e.target.value })}>
              <option value="">Головной офис</option>
              {(restaurants || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Телефон">
            <Input value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
          </Field>
          <Field label="Email" error={errors.email?.[0]}>
            <Input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} />
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-4">
          <Field label="Дата найма">
            <Input type="date" value={form.hire_date} onChange={(e) => set({ hire_date: e.target.value })} />
          </Field>
          <Field label="Тип оплаты">
            <Select value={form.salary_type} onChange={(e) => set({ salary_type: e.target.value })}>
              <option value="monthly">Месячный оклад</option>
              <option value="hourly">Почасовая</option>
              <option value="shift">За смену</option>
            </Select>
          </Field>
          <Field label="Оклад, ₸" error={errors.base_salary?.[0]} required>
            <Input type="number" min="0" value={form.base_salary} onChange={(e) => set({ base_salary: e.target.value })} error={errors.base_salary} />
          </Field>
        </div>
        <Field label="Статус">
          <Select value={form.status} onChange={(e) => set({ status: e.target.value })}>
            {Object.entries(STATUS).map(([v, m]) => <option key={v} value={v}>{tr(m.label)}</option>)}
          </Select>
        </Field>
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose}>Отмена</Button>
          <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>
            {isEdit ? 'Сохранить' : 'Добавить'}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
