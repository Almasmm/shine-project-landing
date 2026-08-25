import { useState } from 'react'
import { tr } from '@/lib/i18n'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import {
  Card, CardHeader, Table, Th, Td, Button, Input, Select, Field, Dialog, ConfirmDialog, Badge,
  LoadingState, EmptyState, ErrorState, Pagination,
} from '@/components/ui'
import { formatDate, formatTime } from '@/lib/format'
import { cn } from '@/lib/utils'

const TABS = [
  ['company', 'Компания'],
  ['users', 'Пользователи и роли'],
  ['messages', 'Обращения с сайта'],
  ['audit', 'Журнал аудита'],
]

export default function SettingsPage() {
  const { can } = useAuth()
  const [tab, setTab] = useState('company')

  const tabs = TABS.filter(([key]) => key === 'company' || key === 'messages' ? true : can('manage_users'))

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-[30px] font-medium text-espresso">{tr('Настройки')}</h1>
        <p className="mt-1 text-[13.5px] text-stone">{tr('Компания, доступы и системный журнал')}</p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={cn(
              'cursor-pointer rounded-lg px-4 py-2 text-[13.5px] font-medium transition-colors',
              tab === key ? 'bg-espresso text-ivory' : 'bg-white text-stone shadow-card hover:text-espresso'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'company' && <CompanyTab canManage={can('manage_users')} />}
      {tab === 'users' && can('manage_users') && <UsersTab />}
      {tab === 'messages' && <MessagesTab />}
      {tab === 'audit' && can('manage_users') && <AuditTab />}
    </div>
  )
}

/* --------------------------------------------------------------- Company --- */
function CompanyTab({ canManage }) {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ['company'],
    queryFn: () => api.get('/settings/company').then((r) => r.data.data),
  })
  const [form, setForm] = useState(null)
  const [errors, setErrors] = useState({})

  const f = form || data || {}

  const save = useMutation({
    mutationFn: () => api.put('/settings/company', f),
    onSuccess: () => {
      toast.success('Данные компании сохранены')
      qc.invalidateQueries({ queryKey: ['company'] })
    },
    onError: (e) => setErrors(apiError(e).errors),
  })

  if (isLoading) return <Card><LoadingState /></Card>

  return (
    <Card className="max-w-2xl p-6">
      <div className="space-y-4">
        <Field label="Название" error={errors.name?.[0]} required>
          <Input value={f.name || ''} onChange={(e) => setForm({ ...f, name: e.target.value })} disabled={!canManage} />
        </Field>
        <Field label="Юридическое название">
          <Input value={f.legal_name || ''} onChange={(e) => setForm({ ...f, legal_name: e.target.value })} disabled={!canManage} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="БИН / налоговый номер">
            <Input value={f.tax_id || ''} onChange={(e) => setForm({ ...f, tax_id: e.target.value })} disabled={!canManage} />
          </Field>
          <Field label="Телефон">
            <Input value={f.phone || ''} onChange={(e) => setForm({ ...f, phone: e.target.value })} disabled={!canManage} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Email" error={errors.email?.[0]}>
            <Input value={f.email || ''} onChange={(e) => setForm({ ...f, email: e.target.value })} disabled={!canManage} />
          </Field>
          <Field label="Адрес">
            <Input value={f.address || ''} onChange={(e) => setForm({ ...f, address: e.target.value })} disabled={!canManage} />
          </Field>
        </div>
        {/* Банкетные параметры (§5.1, §5.9, §5.10): «настраиваемое» из спеки */}
        <div className="border-t border-espresso/8 pt-4">
          <p className="mb-1 text-[13px] font-semibold uppercase tracking-wider text-walnut">{tr('Банкетные параметры')}</p>
          <p className="mb-4 text-[12px] text-mist">
            Правила, на которые опирается календарь и отчеты. Изменения попадают в аудит-лог.
          </p>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Перерыв между событиями зала, мин" error={errors['settings.booking_gap_minutes']?.[0]}
              hint="Минимум 30. Календарь блокирует пересечения с учетом перерыва.">
              <Input type="number" min="30" max="240" step="30" disabled={!canManage}
                value={f.settings?.booking_gap_minutes ?? 60}
                onChange={(e) => setForm({ ...f, settings: { ...f.settings, booking_gap_minutes: Number(e.target.value) || 60 } })} />
            </Field>
            <Field label="Порог одобрения расхода, ₸" error={errors['settings.expense_approval_threshold']?.[0]}
              hint="Расход администратора выше — через одобрение владельца.">
              <Input type="number" min="0" step="10000" disabled={!canManage}
                value={f.settings?.expense_approval_threshold ?? 500000}
                onChange={(e) => setForm({ ...f, settings: { ...f.settings, expense_approval_threshold: Number(e.target.value) || 0 } })} />
            </Field>
            <Field label="Складской учет ведется с" error={errors['settings.consumption_basis_from']?.[0]}
              hint="Дата, с которой продукты становятся расходом в момент выдачи на банкет, а не в момент оплаты поставщику. Отчеты за более ранние месяцы считались иначе и подписаны об этом — сравнивать их с новыми напрямую нельзя. Оставьте пустым, пока склад не запущен.">
              <Input type="date" disabled={!canManage}
                value={f.settings?.consumption_basis_from || ''}
                onChange={(e) => setForm({ ...f, settings: { ...f.settings, consumption_basis_from: e.target.value || null } })} />
            </Field>
            <Field label="Аллокация фиксированных затрат" error={errors['settings.allocation_method']?.[0]}
              hint="Как делить аренду/ФОТ/коммуналку между банкетами месяца.">
              <Select disabled={!canManage}
                value={f.settings?.allocation_method || 'revenue_share'}
                onChange={(e) => setForm({ ...f, settings: { ...f.settings, allocation_method: e.target.value } })}>
                <option value="revenue_share">{tr('Пропорционально выручке')}</option>
                <option value="per_banquet">{tr('Поровну между банкетами')}</option>
              </Select>
            </Field>
          </div>
        </div>

        {/* Контроль задатков и предоплат — параметры красной зоны (новое ТЗ) */}
        <div className="border-t border-espresso/8 pt-4">
          <p className="mb-1 text-[13px] font-semibold uppercase tracking-wider text-walnut">{tr('Задатки и предоплаты')}</p>
          <p className="mb-4 text-[12px] text-mist">
            От этих цифр зависит панель «Задатки и оплаты»: когда напоминание о предоплате становится красным и сколько денег должно быть собрано до закупа.
          </p>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Минимальный задаток, ₸" error={errors['settings.min_deposit']?.[0]}
              hint="По ТЗ — 50 000 – 100 000 ₸. Ниже минимума строка помечается предупреждением.">
              <Input type="number" min="0" step="5000" disabled={!canManage}
                value={f.settings?.min_deposit ?? 50000}
                onChange={(e) => setForm({ ...f, settings: { ...f.settings, min_deposit: Number(e.target.value) || 0 } })} />
            </Field>
            <Field label="Предоплата на закуп, %" error={errors['settings.prepayment_percent']?.[0]}
              hint="Сколько процентов суммы банкета должно быть собрано до закупа. По ТЗ — 50%.">
              <Input type="number" min="0" max="100" step="5" disabled={!canManage}
                value={f.settings?.prepayment_percent ?? 50}
                onChange={(e) => setForm({ ...f, settings: { ...f.settings, prepayment_percent: Number(e.target.value) || 0 } })} />
            </Field>
            <Field label="Красная зона, дней до банкета" error={errors['settings.prepayment_days']?.[0]}
              hint="За сколько дней несобранная предоплата начинает гореть красным. По ТЗ — 14.">
              <Input type="number" min="1" max="60" disabled={!canManage}
                value={f.settings?.prepayment_days ?? 14}
                onChange={(e) => setForm({ ...f, settings: { ...f.settings, prepayment_days: Number(e.target.value) || 14 } })} />
            </Field>
            <Field label="Сервисный сбор, ₸" error={errors['settings.service_fee_amount']?.[0]}
              hint="Обязательный невозвратный сбор, покрывающий бой имущества. По ТЗ — 10 000 ₸.">
              <Input type="number" min="0" step="1000" disabled={!canManage}
                value={f.settings?.service_fee_amount ?? 10000}
                onChange={(e) => setForm({ ...f, settings: { ...f.settings, service_fee_amount: Number(e.target.value) || 0 } })} />
            </Field>
          </div>
        </div>

        {canManage && (
          <div className="flex justify-end">
            <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>{tr('Сохранить')}</Button>
          </div>
        )}
      </div>
    </Card>
  )
}

/* ----------------------------------------------------------------- Users --- */
function UsersTab() {
  const qc = useQueryClient()
  const [modal, setModal] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(null)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.get('/users').then((r) => r.data),
  })

  const { data: roles } = useQuery({
    queryKey: ['roles'],
    queryFn: () => api.get('/users/roles').then((r) => r.data.data),
    staleTime: Infinity,
  })

  const remove = useMutation({
    mutationFn: (id) => api.delete(`/users/${id}`),
    onSuccess: () => {
      toast.success('Пользователь деактивирован')
      setConfirmDelete(null)
      qc.invalidateQueries({ queryKey: ['users'] })
    },
    onError: (e) => toast.error(apiError(e).errors?.user?.[0] || apiError(e).message),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  const roleLabel = (value) => (roles || []).find((r) => r.value === value)?.label || value

  return (
    <>
      <Card>
        <CardHeader
          title={tr('Пользователи системы')}
          subtitle="Роли определяют доступ к модулям; менеджеры видят только назначенные рестораны"
          action={
            <Button variant="gold" size="sm" onClick={() => setModal({ mode: 'create' })}>
              <Plus className="h-4 w-4" /> Пригласить
            </Button>
          }
        />
        {isLoading ? (
          <LoadingState rows={5} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{tr('Пользователь')}</Th>
                <Th>{tr('Роль')}</Th>
                <Th>{tr('Рестораны')}</Th>
                <Th>{tr('Статус')}</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {(data?.data || []).map((u) => (
                <tr key={u.id} className="hover:bg-cream/50">
                  <Td>
                    <p className="font-medium">{u.name}</p>
                    <p className="text-[12px] text-mist">{u.email}</p>
                  </Td>
                  <Td><Badge tone={u.role === 'OWNER' ? 'gold' : 'neutral'}>{roleLabel(u.role)}</Badge></Td>
                  <Td className="text-stone">
                    {['OWNER', 'ADMIN', 'ACCOUNTANT'].includes(u.role)
                      ? 'Все рестораны'
                      : u.restaurants?.map((r) => r.name).join(', ') || '—'}
                  </Td>
                  <Td><Badge tone={u.is_active ? 'green' : 'red'}>{u.is_active ? 'Активен' : 'Отключен'}</Badge></Td>
                  <Td>
                    <div className="flex justify-end gap-1">
                      <button onClick={() => setModal({ mode: 'edit', user: u })} className="cursor-pointer rounded-lg p-1.5 text-stone hover:bg-cream hover:text-espresso">
                        <Pencil className="h-4 w-4" />
                      </button>
                      {u.role !== 'OWNER' && (
                        <button onClick={() => setConfirmDelete(u)} className="cursor-pointer rounded-lg p-1.5 text-stone hover:bg-loss-soft hover:text-loss">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {/* Role reference */}
      <Card className="p-6">
        <p className="mb-4 text-[13px] font-semibold uppercase tracking-wider text-walnut">{tr('Права ролей')}</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {(roles || []).map((r) => (
            <div key={r.value} className="rounded-xl bg-cream p-4">
              <p className="text-[13.5px] font-semibold text-espresso">{r.label}</p>
              <p className="mt-1 text-[12px] leading-relaxed text-stone">{r.description}</p>
            </div>
          ))}
        </div>
      </Card>

      {modal && <UserModal modal={modal} roles={roles || []} onClose={() => setModal(null)} />}
      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onOpenChange={() => setConfirmDelete(null)}
        title={tr('Деактивировать пользователя?')}
        description={`${confirmDelete?.name} потеряет доступ к системе.`}
        confirmLabel="Деактивировать"
        danger
        loading={remove.isPending}
        onConfirm={() => remove.mutate(confirmDelete.id)}
      />
    </>
  )
}

function UserModal({ modal, roles, onClose }) {
  const qc = useQueryClient()
  const isEdit = modal.mode === 'edit'
  const u = modal.user

  const { data: restaurants } = useQuery({
    queryKey: ['restaurants-list'],
    queryFn: () => api.get('/restaurants').then((r) => r.data.data),
    staleTime: 300000,
  })

  const [form, setForm] = useState({
    name: u?.name || '',
    email: u?.email || '',
    password: '',
    role: u?.role || 'RESTAURANT_MANAGER',
    phone: u?.phone || '',
    position: u?.position || '',
    is_active: u?.is_active ?? true,
    restaurant_ids: u?.restaurants?.map((r) => r.id) || [],
  })
  const [errors, setErrors] = useState({})

  const save = useMutation({
    mutationFn: () => {
      const payload = { ...form }
      if (isEdit && !payload.password) delete payload.password
      return isEdit ? api.put(`/users/${u.id}`, payload) : api.post('/users', payload)
    },
    onSuccess: () => {
      toast.success(isEdit ? 'Пользователь обновлен' : 'Пользователь создан')
      qc.invalidateQueries({ queryKey: ['users'] })
      onClose()
    },
    onError: (e) => setErrors(apiError(e).errors),
  })

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const needsRestaurants = ['RESTAURANT_MANAGER', 'WAREHOUSE_MANAGER'].includes(form.role)

  return (
    <Dialog open onOpenChange={onClose} title={isEdit ? `Пользователь: ${u.name}` : 'Новый пользователь'}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Имя" error={errors.name?.[0]} required>
            <Input value={form.name} onChange={(e) => set({ name: e.target.value })} error={errors.name} />
          </Field>
          <Field label="Email" error={errors.email?.[0]} required>
            <Input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} error={errors.email} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label={isEdit ? 'Новый пароль (не обязательно)' : 'Пароль'} error={errors.password?.[0]} required={!isEdit}>
            <Input type="password" value={form.password} onChange={(e) => set({ password: e.target.value })} error={errors.password} />
          </Field>
          <Field label="Роль" error={errors.role?.[0]} required>
            <Select value={form.role} onChange={(e) => set({ role: e.target.value })}>
              {roles.map((r) => <option key={r.value} value={r.value}>{tr(r.label)}</option>)}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Телефон">
            <Input value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
          </Field>
          <Field label="Должность">
            <Input value={form.position} onChange={(e) => set({ position: e.target.value })} />
          </Field>
        </div>

        {needsRestaurants && (
          <Field label="Доступ к ресторанам" error={errors.restaurant_ids?.[0]}>
            <div className="flex flex-wrap gap-2">
              {(restaurants || []).map((r) => {
                const active = form.restaurant_ids.includes(r.id)
                return (
                  <button
                    key={r.id}
                    onClick={() =>
                      set({
                        restaurant_ids: active
                          ? form.restaurant_ids.filter((id) => id !== r.id)
                          : [...form.restaurant_ids, r.id],
                      })
                    }
                    className={cn(
                      'cursor-pointer rounded-full border px-3.5 py-1.5 text-[12.5px] font-medium transition-colors',
                      active ? 'border-gold bg-warn-soft text-gold-dark' : 'border-espresso/15 text-walnut hover:border-espresso/35'
                    )}
                  >
                    {r.name}
                  </button>
                )
              })}
            </div>
          </Field>
        )}

        {isEdit && (
          <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px] text-walnut">
            <input type="checkbox" checked={form.is_active} onChange={(e) => set({ is_active: e.target.checked })} className="h-4 w-4 accent-gold" />
            Доступ активен
          </label>
        )}

        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose}>{tr('Отмена')}</Button>
          <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>
            {isEdit ? 'Сохранить' : 'Создать'}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

/* -------------------------------------------------------------- Messages --- */
function MessagesTab() {
  const qc = useQueryClient()
  const [page, setPage] = useState(1)

  const { data, isLoading } = useQuery({
    queryKey: ['contact-messages', page],
    queryFn: () => api.get('/contact-messages', { params: { page } }).then((r) => r.data),
  })

  const markProcessed = useMutation({
    mutationFn: (id) => api.put(`/contact-messages/${id}`, { status: 'PROCESSED' }),
    onSuccess: () => {
      toast.success('Отмечено как обработанное')
      qc.invalidateQueries({ queryKey: ['contact-messages'] })
    },
  })

  return (
    <Card>
      <CardHeader title={tr('Обращения с сайта')} subtitle="Сообщения из публичной контактной формы" />
      {isLoading ? (
        <LoadingState rows={5} />
      ) : !data?.data?.length ? (
        <EmptyState title={tr('Обращений нет')} />
      ) : (
        <>
          <div className="divide-y divide-espresso/6">
            {data.data.map((m) => (
              <div key={m.id} className="flex flex-wrap items-start justify-between gap-3 px-6 py-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <p className="font-medium text-espresso">{m.name}</p>
                    <span className="text-[12.5px] text-mist">{m.phone} {m.email && `· ${m.email}`}</span>
                    <span className="text-[12px] text-mist">{formatDate(m.created_at)}</span>
                  </div>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-walnut/90">{m.message}</p>
                </div>
                {m.status === 'NEW' ? (
                  <Button size="sm" variant="outline" onClick={() => markProcessed.mutate(m.id)}>{tr('Обработано')}</Button>
                ) : (
                  <Badge tone="green">{tr('Обработано')}</Badge>
                )}
              </div>
            ))}
          </div>
          <Pagination meta={data} onPage={setPage} />
        </>
      )}
    </Card>
  )
}

/* ----------------------------------------------------------------- Audit --- */
function AuditTab() {
  const [page, setPage] = useState(1)

  const { data, isLoading } = useQuery({
    queryKey: ['audit-logs', page],
    queryFn: () => api.get('/audit-logs', { params: { page } }).then((r) => r.data),
  })

  return (
    <Card>
      <CardHeader title={tr('Журнал аудита')} subtitle="Важные действия пользователей в системе" />
      {isLoading ? (
        <LoadingState rows={8} />
      ) : !data?.data?.length ? (
        <EmptyState title={tr('Записей нет')} />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>{tr('Время')}</Th>
                <Th>{tr('Пользователь')}</Th>
                <Th>{tr('Действие')}</Th>
                <Th>{tr('Объект')}</Th>
                <Th>{tr('Изменения')}</Th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((log) => (
                <tr key={log.id} className="hover:bg-cream/50">
                  <Td className="whitespace-nowrap text-stone">
                    {formatDate(log.created_at)} {formatTime(log.created_at?.slice(11))}
                  </Td>
                  <Td>{log.user?.name || 'Система'}</Td>
                  <Td><Badge tone="neutral">{log.action}</Badge></Td>
                  <Td className="text-stone">{log.entity_type?.split('\\').pop()} #{log.entity_id}</Td>
                  <Td className="max-w-[320px]">
                    <p className="truncate text-[12.5px] text-stone">
                      {log.new_values ? JSON.stringify(log.new_values) : '—'}
                    </p>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination meta={data} onPage={setPage} />
        </>
      )}
    </Card>
  )
}
