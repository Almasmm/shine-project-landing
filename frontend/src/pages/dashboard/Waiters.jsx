import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Ban, Pencil, Flame } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { useAuth } from '@/context/AuthContext'
import { Money } from '@/components/dashboard'
import { Card, Table, Th, Td, Button, Input, Select, Field, Dialog, Badge, LoadingState, EmptyState, ErrorState, Segmented } from '@/components/ui'
import { money, formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import ExportButton from '@/components/ExportButton'
import { useI18n, tr } from '@/lib/i18n'

/*
 * Официанты (§5.8): ростер и KPI на одной странице. Официанты без аккаунтов —
 * явку отмечает администратор из карточки банкета. Неявки — главная метрика.
 */

export const WAITER_STATUSES = {
  REGULAR: { label: 'Постоянный', tone: 'green' },
  OCCASIONAL: { label: 'Разовый', tone: 'blue' },
  BLACKLISTED: { label: 'Черный список', tone: 'red' },
}

export default function Waiters() {
  const { t } = useI18n()
  const [tab, setTab] = useState('roster')

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[30px] font-medium text-espresso">{t('Официанты')}</h1>
          <p className="mt-1 text-[13.5px] text-stone">
            {t('Один официант — один стол на весь банкет. Ставка за стол, подиум — доп. назначение. Явку отмечает администратор.')}
          </p>
        </div>
        <Segmented value={tab} onChange={setTab} options={[['roster', t('Ростер и KPI')], ['payouts', t('Ведомость')], ['cooks', t('Ставки поваров')]]} />
      </div>

      {tab === 'roster' && <Roster />}
      {tab === 'payouts' && <Payouts />}
      {tab === 'cooks' && <CookRates />}
    </div>
  )
}

/* ------------------------------------------------------- Ростер + KPI ------- */
export function Roster() {
  const { params } = useFilters()
  const { can } = useAuth()
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [editFor, setEditFor] = useState(null) // null | 'new' | waiter

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['waiters', params.restaurant_id, status, search],
    queryFn: () => api.get('/waiters', {
      params: { restaurant_id: params.restaurant_id, status: status || undefined, search: search || undefined },
    }).then((r) => r.data.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 px-6 pb-2 pt-5">
        <Input placeholder="Имя или телефон..." className="max-w-xs" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select className="max-w-[200px]" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">{tr('Все статусы')}</option>
          {Object.entries(WAITER_STATUSES).map(([v, m]) => <option key={v} value={v}>{tr(m.label)}</option>)}
        </Select>
        {can('manage_events') && (
          <Button variant="gold" className="ml-auto" onClick={() => setEditFor('new')}>
            <Plus className="h-4 w-4" /> Добавить официанта
          </Button>
        )}
      </div>

      {isLoading ? (
        <LoadingState rows={8} />
      ) : !data?.length ? (
        <EmptyState title={tr('Официантов нет')} description="Добавьте ростер — назначения на банкеты делаются из карточки брони." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{tr('Официант')}</Th>
              <Th>{tr('Ресторан')}</Th>
              <Th className="text-right">{tr('Ставка / стол')}</Th>
              <Th className="text-right">{tr('Банкетов')}</Th>
              <Th className="text-right">{tr('Неявки')}</Th>
              <Th className="text-right">{tr('Явка')}</Th>
              <Th className="text-right">{tr('Серия')}</Th>
              <Th className="text-right">{tr('Заработано')}</Th>
              <Th>{tr('Статус')}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {data.map((w) => {
              const meta = WAITER_STATUSES[w.status] || WAITER_STATUSES.REGULAR
              return (
                <tr key={w.id} className={cn(w.status === 'BLACKLISTED' && 'opacity-60')}>
                  <Td>
                    <p className="font-medium">{w.name}</p>
                    <p className="text-[12px] text-mist">{w.phone}</p>
                  </Td>
                  <Td className="text-stone">{w.restaurant?.name || 'Все'}</Td>
                  <Td className="text-right tabular-nums">{money(w.rate_per_table)}</Td>
                  <Td className="text-right tabular-nums">{w.kpi.banquets_worked}</Td>
                  <Td className={cn('text-right tabular-nums font-medium', w.kpi.no_shows > 0 && 'text-loss')}>
                    {w.kpi.no_shows}
                  </Td>
                  <Td className="text-right tabular-nums">
                    {w.kpi.attendance_rate === null ? '—' : (
                      <span className={w.kpi.attendance_rate >= 90 ? 'text-profit' : w.kpi.attendance_rate >= 70 ? 'text-gold-dark' : 'text-loss'}>
                        {w.kpi.attendance_rate}%
                      </span>
                    )}
                  </Td>
                  <Td className="text-right tabular-nums">
                    {w.kpi.streak >= 5 ? (
                      <span className="inline-flex items-center gap-1 text-gold-dark"><Flame className="h-3.5 w-3.5" />{w.kpi.streak}</span>
                    ) : w.kpi.streak}
                  </Td>
                  <Td className="text-right tabular-nums"><Money value={w.kpi.earned} /></Td>
                  <Td><Badge tone={meta.tone}>{meta.label}</Badge></Td>
                  <Td className="text-right">
                    {canManageRow(can) && (
                      <button className="cursor-pointer rounded-md p-1.5 text-stone hover:bg-cream hover:text-espresso" onClick={() => setEditFor(w)}>
                        <Pencil className="h-4 w-4" />
                      </button>
                    )}
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      )}

      {editFor && <WaiterForm waiter={editFor === 'new' ? null : editFor} onClose={() => setEditFor(null)} />}
    </Card>
  )
}

const canManageRow = (can) => can('manage_events')

function WaiterForm({ waiter, onClose }) {
  const qc = useQueryClient()
  const [form, setForm] = useState({
    restaurant_id: waiter?.restaurant_id || '',
    name: waiter?.name || '',
    phone: waiter?.phone || '',
    status: waiter?.status || 'REGULAR',
    rate_per_table: waiter?.rate_per_table || 8000,
    podium_rate: waiter?.podium_rate || 5000,
    note: waiter?.note || '',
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
        restaurant_id: form.restaurant_id ? Number(form.restaurant_id) : null,
        rate_per_table: Number(form.rate_per_table) || 0,
        podium_rate: Number(form.podium_rate) || 0,
        note: form.note || null,
      }
      return waiter ? api.put(`/waiters/${waiter.id}`, payload) : api.post('/waiters', payload)
    },
    onSuccess: () => {
      toast.success(waiter ? 'Сохранено' : 'Официант добавлен в ростер')
      qc.invalidateQueries({ queryKey: ['waiters'] })
      onClose()
    },
    onError: (e) => {
      const err = apiError(e)
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
  })

  return (
    <Dialog open onOpenChange={onClose} title={waiter ? `Официант: ${waiter.name}` : 'Новый официант'}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Имя" required>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Телефон" required>
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label="Ресторан">
            <Select value={form.restaurant_id} onChange={(e) => setForm({ ...form, restaurant_id: e.target.value })}>
              <option value="">{tr('Все рестораны')}</option>
              {(restaurants || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
          <Field label="Статус">
            <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {Object.entries(WAITER_STATUSES).map(([v, m]) => <option key={v} value={v}>{tr(m.label)}</option>)}
            </Select>
          </Field>
          <Field label="Ставка за стол, ₸">
            <Input type="number" min="0" value={form.rate_per_table} onChange={(e) => setForm({ ...form, rate_per_table: e.target.value })} />
          </Field>
          <Field label="Доплата за подиум, ₸">
            <Input type="number" min="0" value={form.podium_rate} onChange={(e) => setForm({ ...form, podium_rate: e.target.value })} />
          </Field>
        </div>
        <Field label="Заметка">
          <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Причина ЧС, особенности и т.п." />
        </Field>
        {form.status === 'BLACKLISTED' && (
          <p className="flex items-center gap-2 rounded-xl bg-loss-soft px-4 py-3 text-[13px] text-loss">
            <Ban className="h-4 w-4 shrink-0" /> Официант в черном списке не может быть назначен на банкеты. Решение попадет в аудит-лог.
          </p>
        )}
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>{tr('Отмена')}</Button>
          <Button variant="gold" disabled={!form.name || !form.phone} loading={save.isPending} onClick={() => save.mutate()}>
            Сохранить
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

/* ------------------------------------------------------ Ведомость месяца ---- */
export function Payouts() {
  const { params } = useFilters()
  const { can } = useAuth()
  const qc = useQueryClient()
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const [payFor, setPayFor] = useState(null)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['waiter-payouts', month, params.restaurant_id],
    queryFn: () => api.get('/waiter-payouts', { params: { month, restaurant_id: params.restaurant_id } }).then((r) => r.data.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-4 px-6 pb-2 pt-5">
        <Field label="Месяц" className="w-44">
          <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </Field>
        <div className="ml-auto"><ExportButton dataset="waiter-payouts" params={{ month }} /></div>
        {data && (
          <p className="text-[13px] text-stone">
            Официантов: <b>{data.totals.waiters}</b> {tr('· начислено:')} <b>{money(data.totals.total)}</b> ·
            к выплате: <b className={data.totals.unpaid > 0 ? 'text-gold-dark' : 'text-profit'}>{money(data.totals.unpaid)}</b>
          </p>
        )}
      </div>

      {isLoading ? (
        <LoadingState rows={6} />
      ) : !data?.rows?.length ? (
        <EmptyState title={tr('Смен за месяц нет')} description="В ведомость попадают только смены с отмеченной явкой." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{tr('Официант')}</Th>
              <Th className="text-right">{tr('Смен')}</Th>
              <Th className="text-right">{tr('Столов')}</Th>
              <Th className="text-right">{tr('Премии')}</Th>
              <Th className="text-right">{tr('Штрафы')}</Th>
              <Th className="text-right">{tr('Начислено')}</Th>
              <Th className="text-right">{tr('К выплате')}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.waiter_id}>
                <Td>
                  <p className="font-medium">{r.name}</p>
                  <p className="text-[12px] text-mist">{r.phone}</p>
                </Td>
                <Td className="text-right tabular-nums">{r.shifts}</Td>
                <Td className="text-right tabular-nums">{r.tables}</Td>
                <Td className="text-right tabular-nums text-profit">{Number(r.bonus) > 0 ? money(r.bonus) : '—'}</Td>
                <Td className="text-right tabular-nums text-loss">{Number(r.penalty) > 0 ? money(r.penalty) : '—'}</Td>
                <Td className="text-right tabular-nums font-medium"><Money value={r.total} /></Td>
                <Td className={cn('text-right tabular-nums font-semibold', Number(r.unpaid) > 0 ? 'text-gold-dark' : 'text-profit')}>
                  <Money value={r.unpaid} />
                </Td>
                <Td className="text-right">
                  {Number(r.unpaid) > 0 && can('manage_payroll') && (
                    <Button size="sm" variant="gold" onClick={() => setPayFor(r)}>{tr('Выплатить')}</Button>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      {payFor && (
        <PayDialog
          row={payFor}
          month={month}
          onClose={() => setPayFor(null)}
          onDone={() => { setPayFor(null); qc.invalidateQueries({ queryKey: ['waiter-payouts'] }) }}
        />
      )}
    </Card>
  )
}

function PayDialog({ row, month, onClose, onDone }) {
  const [accountId, setAccountId] = useState('')

  const { data: accounts } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => api.get('/accounts').then((r) => r.data.data),
    staleTime: 300000,
  })

  const pay = useMutation({
    mutationFn: () => api.post('/waiter-payouts/pay', { waiter_id: row.waiter_id, month, account_id: Number(accountId) }),
    onSuccess: (res) => {
      toast.success(`Выплачено ${money(res.data.data.amount)} — расход проведен по счету`)
      onDone()
    },
    onError: (e) => {
      const err = apiError(e)
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
  })

  return (
    <Dialog open onOpenChange={onClose} title={`Выплата: ${row.name}`}
      description={`Невыплаченные смены за ${month} на сумму ${money(row.unpaid)}. Создастся расходная транзакция, смены будут заблокированы.`}>
      <div className="space-y-4">
        <Field label="Счет выплаты" required>
          <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">{tr('Выберите счет')}</option>
            {(accounts || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>{tr('Отмена')}</Button>
          <Button variant="gold" disabled={!accountId} loading={pay.isPending} onClick={() => pay.mutate()}>
            Выплатить {money(row.unpaid)}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

/* ------------------------------------------------------- Ставки поваров ----- */
export function CookRates() {
  const { can } = useAuth()
  const qc = useQueryClient()
  const [form, setForm] = useState({ restaurant_id: '', rate_per_guest: '', valid_from: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) })

  const { data: rates, isLoading } = useQuery({
    queryKey: ['cook-rates'],
    queryFn: () => api.get('/cook-rates').then((r) => r.data.data),
  })

  const { data: restaurants } = useQuery({
    queryKey: ['restaurants-list'],
    queryFn: () => api.get('/restaurants').then((r) => r.data.data),
    staleTime: 300000,
  })

  const save = useMutation({
    mutationFn: () => api.post('/cook-rates', {
      restaurant_id: form.restaurant_id ? Number(form.restaurant_id) : null,
      rate_per_guest: Number(form.rate_per_guest),
      valid_from: form.valid_from,
    }),
    onSuccess: () => {
      toast.success('Ставка сохранена — банкеты считаются по ставке своей даты')
      setForm((f) => ({ ...f, rate_per_guest: '' }))
      qc.invalidateQueries({ queryKey: ['cook-rates'] })
    },
    onError: (e) => toast.error(apiError(e).message),
  })

  return (
    <Card className="p-6">
      <p className="mb-1 text-[14px] font-semibold text-espresso">{tr('Ставка поваров — за гостя')}</p>
      <p className="mb-4 max-w-2xl text-[12.5px] text-stone">
        Ставка меняется во времени и никогда не зашивается в код (§5.9): каждый банкет считается по ставке,
        действовавшей на его дату. Ставка ресторана перекрывает общую по сети.
      </p>

      {can('manage_payroll') && (
        <div className="mb-5 flex flex-wrap items-end gap-3">
          <Field label="Ресторан" className="w-52">
            <Select value={form.restaurant_id} onChange={(e) => setForm({ ...form, restaurant_id: e.target.value })}>
              <option value="">{tr('Вся сеть')}</option>
              {(restaurants || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
          <Field label="Ставка, ₸ за гостя" className="w-40">
            <Input type="number" min="0" value={form.rate_per_guest} onChange={(e) => setForm({ ...form, rate_per_guest: e.target.value })} />
          </Field>
          <Field label="Действует с" className="w-44">
            <Input type="date" value={form.valid_from} onChange={(e) => setForm({ ...form, valid_from: e.target.value })} />
          </Field>
          <Button variant="gold" disabled={!form.rate_per_guest} loading={save.isPending} onClick={() => save.mutate()}>
            Добавить ставку
          </Button>
        </div>
      )}

      {isLoading ? (
        <LoadingState rows={4} />
      ) : !rates?.length ? (
        <EmptyState title={tr('Ставки не заданы')} description="Без ставки затраты поваров в отчете банкета считаются нулем." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{tr('Область действия')}</Th>
              <Th className="text-right">{tr('Ставка за гостя')}</Th>
              <Th>{tr('Действует с')}</Th>
            </tr>
          </thead>
          <tbody>
            {rates.map((r) => (
              <tr key={r.id}>
                <Td className="font-medium">{r.restaurant?.name || 'Вся сеть'}</Td>
                <Td className="text-right tabular-nums">{money(r.rate_per_guest)}</Td>
                <Td>{formatDate(r.valid_from)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  )
}
