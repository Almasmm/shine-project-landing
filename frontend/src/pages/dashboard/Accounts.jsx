import { useState } from 'react'
import { tr } from '@/lib/i18n'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Pencil, Landmark, CreditCard, Banknote, Wallet, ArrowLeftRight } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { Money } from '@/components/dashboard'
import { Card, Button, Input, Select, Field, Dialog, Badge, ErrorState, Skeleton } from '@/components/ui'

const TYPE_META = {
  cash_register: { label: 'Касса', icon: Banknote },
  bank: { label: 'Банковский счет', icon: Landmark },
  card: { label: 'Корпоративная карта', icon: CreditCard },
  other: { label: 'Другое', icon: Wallet },
}

export default function Accounts() {
  const { can } = useAuth()
  const [modal, setModal] = useState(null)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => api.get('/accounts').then((r) => r.data.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  const total = (data || []).reduce((sum, a) => sum + a.balance, 0)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[30px] font-medium text-espresso">Счета</h1>
          <p className="mt-1 text-[13.5px] text-stone">Кассы, банковские счета и карты компании</p>
        </div>
        {can('manage_finance') && (
          <div className="flex gap-3">
            <Button variant="outline" onClick={() => setModal({ mode: 'transfer' })}>
              <ArrowLeftRight className="h-4 w-4" /> Перевод между счетами
            </Button>
            <Button variant="gold" onClick={() => setModal({ mode: 'create' })}>
              <Plus className="h-4 w-4" /> Добавить счет
            </Button>
          </div>
        )}
      </div>

      <Card className="border-gold/40 bg-warn-soft/40 p-6">
        <p className="text-[12.5px] uppercase tracking-wider text-stone">Суммарный остаток по всем счетам</p>
        <p className="tabular-nums mt-2 font-sans text-4xl font-bold text-espresso">
          {isLoading ? '…' : <Money value={total} compact={false} />}
        </p>
      </Card>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-36 rounded-2xl" />)}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(data || []).map((account) => {
            const meta = TYPE_META[account.type] || TYPE_META.other
            return (
              <Card key={account.id} className="group p-5 transition-shadow hover:shadow-card-hover">
                <div className="flex items-start justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cream">
                    <meta.icon className="h-5 w-5 text-gold-dark" />
                  </span>
                  <div className="flex items-center gap-2">
                    {!account.is_active && <Badge tone="neutral">Неактивен</Badge>}
                    {can('manage_finance') && (
                      <button
                        onClick={() => setModal({ mode: 'edit', account })}
                        className="cursor-pointer rounded-lg p-1.5 text-stone opacity-0 transition-opacity hover:bg-cream group-hover:opacity-100"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="mt-3 font-medium text-espresso">{account.name}</p>
                <p className="text-[12.5px] text-stone">
                  {meta.label}{account.restaurant ? ` · ${account.restaurant.name}` : ' · вся компания'}
                </p>
                <p className="tabular-nums mt-3 font-sans text-2xl font-bold text-espresso">
                  <Money value={account.balance} compact={false} />
                </p>
              </Card>
            )
          })}
        </div>
      )}

      {modal && modal.mode === 'transfer'
        ? <TransferModal accounts={data || []} onClose={() => setModal(null)} />
        : modal && <AccountModal modal={modal} onClose={() => setModal(null)} />}
    </div>
  )
}

function AccountModal({ modal, onClose }) {
  const qc = useQueryClient()
  const isEdit = modal.mode === 'edit'
  const account = modal.account

  const { data: restaurants } = useQuery({
    queryKey: ['restaurants-list'],
    queryFn: () => api.get('/restaurants').then((r) => r.data.data),
    staleTime: 300000,
  })

  const [form, setForm] = useState({
    name: account?.name || '',
    type: account?.type || 'bank',
    restaurant_id: account?.restaurant?.id || '',
    opening_balance: account?.opening_balance ?? 0,
    is_active: account?.is_active ?? true,
  })
  const [errors, setErrors] = useState({})

  const save = useMutation({
    mutationFn: () => {
      const payload = { ...form, restaurant_id: form.restaurant_id || null }
      return isEdit ? api.put(`/accounts/${account.id}`, payload) : api.post('/accounts', payload)
    },
    onSuccess: () => {
      toast.success(isEdit ? 'Счет обновлен' : 'Счет создан')
      qc.invalidateQueries({ queryKey: ['accounts'] })
      onClose()
    },
    onError: (e) => setErrors(apiError(e).errors),
  })

  return (
    <Dialog open onOpenChange={onClose} title={isEdit ? 'Редактировать счет' : 'Новый счет'}>
      <div className="space-y-4">
        <Field label="Название" error={errors.name?.[0]} required>
          <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} error={errors.name} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Тип" required>
            <Select value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}>
              {Object.entries(TYPE_META).map(([v, m]) => <option key={v} value={v}>{tr(m.label)}</option>)}
            </Select>
          </Field>
          <Field label="Ресторан">
            <Select value={form.restaurant_id} onChange={(e) => setForm((f) => ({ ...f, restaurant_id: e.target.value }))}>
              <option value="">Вся компания</option>
              {(restaurants || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Начальный остаток, ₸" error={errors.opening_balance?.[0]}>
          <Input
            type="number"
            value={form.opening_balance}
            onChange={(e) => setForm((f) => ({ ...f, opening_balance: e.target.value }))}
            disabled={isEdit}
          />
        </Field>
        {isEdit && (
          <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px] text-walnut">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
              className="h-4 w-4 accent-gold"
            />
            Счет активен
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

function TransferModal({ accounts, onClose }) {
  const qc = useQueryClient()
  const [form, setForm] = useState({
    from_account_id: '', to_account_id: '', amount: '',
    date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10), description: '',
  })
  const [errors, setErrors] = useState({})

  const save = useMutation({
    mutationFn: () => api.post('/accounts/transfer', form),
    onSuccess: () => {
      toast.success('Перевод проведен: балансы обновлены, P&L не затронут')
      qc.invalidateQueries({ queryKey: ['accounts'] })
      onClose()
    },
    onError: (e) => setErrors(apiError(e).errors),
  })

  return (
    <Dialog open onOpenChange={onClose} title="Перевод между счетами" description="Это не доход и не расход — деньги двигаются внутри компании.">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Со счета" error={errors.from_account_id?.[0]} required>
            <Select value={form.from_account_id} onChange={(e) => setForm((f) => ({ ...f, from_account_id: e.target.value }))}>
              <option value="">Выберите счет</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
          </Field>
          <Field label="На счет" error={errors.to_account_id?.[0]} required>
            <Select value={form.to_account_id} onChange={(e) => setForm((f) => ({ ...f, to_account_id: e.target.value }))}>
              <option value="">Выберите счет</option>
              {accounts.filter((a) => String(a.id) !== String(form.from_account_id)).map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Сумма, ₸" error={errors.amount?.[0]} required>
            <Input type="number" min="0" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} />
          </Field>
          <Field label="Дата" required>
            <Input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
          </Field>
        </div>
        <Field label="Назначение">
          <Input value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="Инкассация, пополнение кассы..." />
        </Field>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>Отмена</Button>
          <Button variant="gold" loading={save.isPending} onClick={() => save.mutate()}>Перевести</Button>
        </div>
      </div>
    </Dialog>
  )
}
