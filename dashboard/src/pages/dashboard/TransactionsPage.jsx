import { useMemo, useState } from 'react'
import { tr } from '@/lib/i18n'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Pencil, Trash2, CheckCircle2, HandCoins, XCircle } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { useAuth } from '@/context/AuthContext'
import { Money } from '@/components/dashboard'
import {
  Card, CardHeader, Table, Th, Td, Button, Input, Select, Field, Dialog, ConfirmDialog,
  Pagination, LoadingState, EmptyState, ErrorState, Badge,
} from '@/components/ui'
import ExportButton from '@/components/ExportButton'
import { formatDate } from '@/lib/format'

// Оплата в сети строго наличная (раздел 17 ТЗ). Прежние способы остаются
// в словаре, чтобы старые операции не показывались пустой строкой.
const PAYMENT_METHODS = { cash: 'Наличные', card: 'Карта', bank_transfer: 'Банковский перевод', online: 'Онлайн' }

const TX_STATUS = {
  DRAFT: { label: 'Черновик', tone: 'neutral' },
  SUBMITTED: { label: 'Ждет одобрения', tone: 'gold' },
  APPROVED: { label: 'Одобрен, не оплачен', tone: 'blue' },
  PAID: { label: 'Оплачен', tone: 'green' },
  REJECTED: { label: 'Отклонен', tone: 'red' },
}

/**
 * Доходы и расходы: одна таблица под оба типа операций.
 *
 * `embedded` — режим вкладки внутри «Финансов»: собственный заголовок и
 * итог по типу не рисуются, их место занимают общие показатели периода
 * над вкладками.
 */
export default function TransactionsPage({ type, title, subtitle, embedded = false, basis }) {
  const { params } = useFilters()
  const { can } = useAuth()
  const qc = useQueryClient()

  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [modal, setModal] = useState(null) // null | {mode:'create'} | {mode:'edit', tx}
  const [confirmDelete, setConfirmDelete] = useState(null)

  const listParams = useMemo(
    () => ({ ...params, type, basis, page, search: search || undefined, category_id: categoryId || undefined }),
    [params, type, basis, page, search, categoryId]
  )

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['transactions', listParams],
    queryFn: () => api.get('/transactions', { params: listParams }).then((r) => r.data),
  })

  const { data: categories } = useQuery({
    queryKey: ['tx-categories'],
    queryFn: () => api.get('/transaction-categories').then((r) => r.data.data),
    staleTime: 300000,
  })

  const { data: accounts } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => api.get('/accounts').then((r) => r.data.data),
    staleTime: 300000,
  })

  const { data: restaurants } = useQuery({
    queryKey: ['restaurants-list'],
    queryFn: () => api.get('/restaurants').then((r) => r.data.data),
    staleTime: 300000,
  })

  const workflow = useMutation({
    mutationFn: ({ id, action }) => api.post(`/transactions/${id}/${action}`),
    onSuccess: (_, { action }) => {
      toast.success(action === 'approve' ? 'Расход одобрен (признан в P&L)' : action === 'pay' ? 'Расход оплачен (отражен в движении денег)' : 'Расход отклонен')
      qc.invalidateQueries({ queryKey: ['transactions'] })
      qc.invalidateQueries({ queryKey: ['overview'] })
    },
    onError: (e) => toast.error(apiError(e).message),
  })

  const remove = useMutation({
    mutationFn: (id) => api.delete(`/transactions/${id}`),
    onSuccess: () => {
      toast.success('Операция удалена')
      setConfirmDelete(null)
      qc.invalidateQueries({ queryKey: ['transactions'] })
    },
    onError: (e) => toast.error(apiError(e).message),
  })

  const typeCategories = (categories || []).filter((c) => c.type === type)
  const canManage = can('manage_finance')

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        {embedded ? (
          <p className="text-[13.5px] text-stone">{subtitle}</p>
        ) : (
          <div>
            <h1 className="font-serif text-[30px] font-medium text-espresso">{title}</h1>
            <p className="mt-1 text-[13.5px] text-stone">{subtitle}</p>
          </div>
        )}
        <div className="ml-auto flex items-center gap-2.5">
          <ExportButton dataset="transactions" params={{ type }} />
          {canManage && (
            <Button variant="gold" onClick={() => setModal({ mode: 'create' })}>
              <Plus className="h-4 w-4" /> Добавить
            </Button>
          )}
        </div>
      </div>

      {/* Итог по типу: во вкладке его заменяют общие показатели периода */}
      {!embedded && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Card className="p-5">
            <p className="text-[12.5px] uppercase tracking-wider text-stone">Итого за период</p>
            <p className="tabular-nums mt-1.5 font-sans text-3xl font-bold text-espresso">
              <Money value={type === 'income' ? data?.summary?.total_income : data?.summary?.total_expense} />
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-[12.5px] uppercase tracking-wider text-stone">Записей найдено</p>
            <p className="tabular-nums mt-1.5 font-sans text-3xl font-bold text-espresso">{data?.total ?? '—'}</p>
          </Card>
        </div>
      )}

      {/* Filters */}
      <Card>
        <div className="flex flex-wrap gap-3 px-6 pb-2 pt-5">
          <Input
            placeholder="Поиск по описанию или контрагенту..."
            className="max-w-xs"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
          />
          <Select
            className="max-w-[220px]"
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value)
              setPage(1)
            }}
          >
            <option value="">Все категории</option>
            {typeCategories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
        </div>

        {isLoading ? (
          <LoadingState rows={8} />
        ) : !data?.data?.length ? (
          <EmptyState title="Операций нет" description="Измените фильтры или добавьте первую операцию." />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Дата</Th>
                  <Th>Категория</Th>
                  <Th>Ресторан</Th>
                  <Th>Контрагент / описание</Th>
                  <Th>Счет</Th>
                  {type === 'expense' && <Th>Статус</Th>}
                  <Th className="text-right">Сумма</Th>
                  {canManage && <Th className="w-24" />}
                </tr>
              </thead>
              <tbody>
                {data.data.map((tx) => (
                  <tr key={tx.id} className="hover:bg-cream/50">
                    <Td className="whitespace-nowrap">{formatDate(tx.date)}</Td>
                    <Td><Badge tone={type === 'income' ? 'green' : 'neutral'}>{tx.category?.name || '—'}</Badge></Td>
                    <Td className="text-stone">{tx.restaurant?.name || 'Вся компания'}</Td>
                    <Td>
                      <p className="max-w-[320px] truncate">{tx.counterparty_name || tx.description || '—'}</p>
                      {tx.counterparty_name && tx.description && (
                        <p className="max-w-[320px] truncate text-[12px] text-mist">{tx.description}</p>
                      )}
                    </Td>
                    <Td className="text-stone">{tx.account?.name}</Td>
                    {type === 'expense' && (
                      <Td>
                        <Badge tone={(TX_STATUS[tx.status] || TX_STATUS.PAID).tone}>
                          {(TX_STATUS[tx.status] || TX_STATUS.PAID).label}
                        </Badge>
                      </Td>
                    )}
                    <Td className="text-right">
                      <Money value={tx.amount} className={type === 'income' ? 'font-semibold text-profit' : 'font-semibold'} />
                    </Td>
                    {canManage && (
                      <Td>
                        <div className="flex justify-end gap-1">
                          {tx.status === 'SUBMITTED' && (
                            <>
                              <button title="Одобрить" onClick={() => workflow.mutate({ id: tx.id, action: 'approve' })} className="cursor-pointer rounded-lg p-1.5 text-profit hover:bg-profit-soft">
                                <CheckCircle2 className="h-4 w-4" />
                              </button>
                              <button title="Отклонить" onClick={() => workflow.mutate({ id: tx.id, action: 'reject' })} className="cursor-pointer rounded-lg p-1.5 text-loss hover:bg-loss-soft">
                                <XCircle className="h-4 w-4" />
                              </button>
                            </>
                          )}
                          {tx.status === 'APPROVED' && (
                            <button title="Оплатить" onClick={() => workflow.mutate({ id: tx.id, action: 'pay' })} className="cursor-pointer rounded-lg p-1.5 text-gold-dark hover:bg-warn-soft">
                              <HandCoins className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            onClick={() => setModal({ mode: 'edit', tx })}
                            className="cursor-pointer rounded-lg p-1.5 text-stone hover:bg-cream hover:text-espresso"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => setConfirmDelete(tx)}
                            className="cursor-pointer rounded-lg p-1.5 text-stone hover:bg-loss-soft hover:text-loss"
                          >
                            <Trash2 className="h-4 w-4" />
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

      {modal && (
        <TransactionModal
          type={type}
          modal={modal}
          onClose={() => setModal(null)}
          categories={typeCategories}
          accounts={accounts || []}
          restaurants={restaurants || []}
        />
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onOpenChange={() => setConfirmDelete(null)}
        title="Удалить операцию?"
        description="Операция будет перемещена в архив с сохранением следа в журнале аудита."
        confirmLabel="Удалить"
        danger
        loading={remove.isPending}
        onConfirm={() => remove.mutate(confirmDelete.id)}
      />
    </div>
  )
}

function TransactionModal({ type, modal, onClose, categories, accounts, restaurants }) {
  const qc = useQueryClient()
  const isEdit = modal.mode === 'edit'
  const tx = modal.tx

  const [form, setForm] = useState({
    date: tx?.date?.slice(0, 10) || new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10),
    amount: tx?.amount || '',
    category_id: tx?.category?.id || tx?.category_id || '',
    account_id: tx?.account?.id || tx?.account_id || accounts[0]?.id || '',
    restaurant_id: tx?.restaurant?.id || tx?.restaurant_id || '',
    payment_method: tx?.payment_method || 'cash',
    counterparty_name: tx?.counterparty_name || '',
    description: tx?.description || '',
  })
  const [errors, setErrors] = useState({})

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        ...form,
        type,
        category_id: form.category_id || null,
        restaurant_id: form.restaurant_id || null,
      }
      return isEdit ? api.put(`/transactions/${tx.id}`, payload) : api.post('/transactions', payload)
    },
    onSuccess: () => {
      toast.success(isEdit ? 'Операция обновлена' : 'Операция добавлена')
      qc.invalidateQueries({ queryKey: ['transactions'] })
      qc.invalidateQueries({ queryKey: ['overview'] })
      onClose()
    },
    onError: (e) => {
      const err = apiError(e)
      setErrors(err.errors)
      if (!Object.keys(err.errors).length) toast.error(err.message)
    },
  })

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))

  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={isEdit ? 'Редактировать операцию' : type === 'income' ? 'Новый доход' : 'Новый расход'}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Дата" error={errors.date?.[0]} required>
            <Input type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} error={errors.date} />
          </Field>
          <Field label="Сумма, ₸" error={errors.amount?.[0]} required>
            <Input type="number" min="0" step="0.01" value={form.amount} onChange={(e) => set({ amount: e.target.value })} error={errors.amount} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Категория" error={errors.category_id?.[0]}>
            <Select value={form.category_id} onChange={(e) => set({ category_id: e.target.value })}>
              <option value="">Без категории</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Счет" error={errors.account_id?.[0]} required>
            <Select value={form.account_id} onChange={(e) => set({ account_id: e.target.value })} error={errors.account_id}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Ресторан">
            <Select value={form.restaurant_id} onChange={(e) => set({ restaurant_id: e.target.value })}>
              <option value="">Вся компания</option>
              {restaurants.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
          <Field label="Способ оплаты">
            <Input value={tr(PAYMENT_METHODS[form.payment_method] || PAYMENT_METHODS.cash)} readOnly disabled />
          </Field>
        </div>
        <Field label="Контрагент" error={errors.counterparty_name?.[0]}>
          <Input value={form.counterparty_name} onChange={(e) => set({ counterparty_name: e.target.value })} placeholder="Название компании или имя" />
        </Field>
        <Field label="Описание" error={errors.description?.[0]}>
          <Input value={form.description} onChange={(e) => set({ description: e.target.value })} placeholder="Комментарий к операции" />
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
