import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Pencil, Trash2, CheckCircle2, PlayCircle, ClipboardList } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { useAuth } from '@/context/AuthContext'
import {
  Card, Table, Th, Td, Button, Badge, Field, Input, Select, Textarea,
  Dialog, ConfirmDialog, Segmented, LoadingState, EmptyState, ErrorState,
} from '@/components/ui'
import { formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useI18n, tr } from '@/lib/i18n'

/*
 * Задачи владельца администраторам (новое ТЗ): «Нужно сделать такой панель
 * для администратора, где ставятся задачи от хозяина ресторана».
 *
 * Владелец ставит и снимает, администратор ведет до «Выполнено» и пишет,
 * что именно сделал. Просроченная задача горит красным.
 */

const STATUS = {
  OPEN: { label: 'Новая', tone: 'blue' },
  IN_PROGRESS: { label: 'В работе', tone: 'gold' },
  DONE: { label: 'Выполнено', tone: 'green' },
  CANCELLED: { label: 'Снята', tone: 'neutral' },
}

const PRIORITY = {
  HIGH: { label: 'Высокий', tone: 'red' },
  NORMAL: { label: 'Обычный', tone: 'neutral' },
  LOW: { label: 'Низкий', tone: 'neutral' },
}

const EMPTY = { title: '', description: '', priority: 'NORMAL', due_date: '', restaurant_id: '', assigned_to: '' }

export default function Tasks() {
  const { t } = useI18n()
  const { user } = useAuth()
  const { params } = useFilters()
  const qc = useQueryClient()
  const isOwner = user?.role === 'OWNER'

  const [filter, setFilter] = useState('ACTIVE')
  const [editing, setEditing] = useState(null) // null | 'new' | task
  const [deleting, setDeleting] = useState(null)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-tasks', params.restaurant_id, filter],
    queryFn: () =>
      api
        .get('/admin-tasks', { params: { restaurant_id: params.restaurant_id, status: filter || undefined } })
        .then((r) => r.data),
  })

  const { data: restaurants } = useQuery({
    queryKey: ['restaurants-list'],
    queryFn: () => api.get('/restaurants').then((r) => r.data.data),
    staleTime: 5 * 60 * 1000,
  })

  const { data: assignees } = useQuery({
    queryKey: ['task-assignees'],
    queryFn: () => api.get('/admin-tasks/assignees').then((r) => r.data.data),
    enabled: isOwner,
    staleTime: 5 * 60 * 1000,
  })

  const save = useMutation({
    mutationFn: ({ id, ...payload }) =>
      id ? api.put(`/admin-tasks/${id}`, payload) : api.post('/admin-tasks', payload),
    onSuccess: () => {
      toast.success(tr('Задача сохранена'))
      setEditing(null)
      qc.invalidateQueries({ queryKey: ['admin-tasks'] })
    },
    onError: (e) => toast.error(apiError(e)),
  })

  const remove = useMutation({
    mutationFn: (id) => api.delete(`/admin-tasks/${id}`),
    onSuccess: () => {
      toast.success(tr('Задача удалена'))
      setDeleting(null)
      qc.invalidateQueries({ queryKey: ['admin-tasks'] })
    },
    onError: (e) => toast.error(apiError(e)),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  const rows = data?.data ?? []
  const totals = data?.totals

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[30px] font-medium text-espresso">{t('Задачи от владельца')}</h1>
          <p className="mt-1 max-w-3xl text-[13.5px] text-stone">
            {isOwner
              ? t('Поручения администраторам ресторанов: срок, приоритет, отметка о выполнении. Закрытие задачи приходит уведомлением.')
              : t('Поручения владельца по вашему ресторану. Отметьте, что сделано — владелец увидит это сразу.')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[['ACTIVE', t('Активные')], ['DONE', t('Выполненные')], ['', t('Все')]]}
          />
          {isOwner && (
            <Button variant="gold" onClick={() => setEditing('new')}>
              <Plus className="h-4 w-4" /> Поставить задачу
            </Button>
          )}
        </div>
      </div>

      {totals && (
        <div className="flex flex-wrap gap-3">
          <Stat label={t('В работе')} value={totals.open} />
          <Stat label={t('Просрочено')} value={totals.overdue} danger={totals.overdue > 0} />
          <Stat label={t('Выполнено')} value={totals.done} />
        </div>
      )}

      <Card>
        {isLoading ? (
          <LoadingState rows={6} />
        ) : !rows.length ? (
          <EmptyState
            icon={ClipboardList}
            title={tr('Задач нет')}
            description={isOwner ? 'Поставьте первую задачу администратору ресторана.' : 'Владелец пока не ставил задач по вашему ресторану.'}
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{tr('Задача')}</Th>
                <Th>{tr('Ресторан')}</Th>
                <Th>{tr('Исполнитель')}</Th>
                <Th>{tr('Приоритет')}</Th>
                <Th>{tr('Срок')}</Th>
                <Th>{tr('Статус')}</Th>
                <Th className="text-right">{tr('Действия')}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((task) => (
                <tr key={task.id} className={cn('hover:bg-cream/50', task.is_overdue && 'bg-loss-soft/40')}>
                  <Td>
                    <p className="font-medium text-espresso">{task.title}</p>
                    {task.description && (
                      <p className="mt-0.5 max-w-lg text-[12px] leading-snug text-stone">{task.description}</p>
                    )}
                    {task.result_note && (
                      <p className="mt-1 max-w-lg text-[12px] leading-snug text-profit">
                        {tr('Результат')}: {task.result_note}
                      </p>
                    )}
                  </Td>
                  <Td className="text-[12.5px]">{task.restaurant?.name ?? tr('Вся сеть')}</Td>
                  <Td className="text-[12.5px]">{task.assignee?.name ?? '—'}</Td>
                  <Td>
                    <Badge tone={PRIORITY[task.priority]?.tone}>{tr(PRIORITY[task.priority]?.label)}</Badge>
                  </Td>
                  <Td>
                    <span
                      className={cn(
                        'whitespace-nowrap tabular-nums text-[12.5px]',
                        task.is_overdue && 'font-semibold text-loss'
                      )}
                    >
                      {task.due_date ? formatDate(task.due_date) : '—'}
                    </span>
                    {task.is_overdue && <p className="text-[11px] font-semibold text-loss">{tr('просрочена')}</p>}
                  </Td>
                  <Td>
                    <Badge tone={STATUS[task.status]?.tone}>{tr(STATUS[task.status]?.label)}</Badge>
                  </Td>
                  <Td>
                    <div className="flex justify-end gap-1.5">
                      {task.status === 'OPEN' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => save.mutate({ id: task.id, status: 'IN_PROGRESS' })}
                        >
                          <PlayCircle className="h-3.5 w-3.5" /> В работу
                        </Button>
                      )}
                      {task.status !== 'DONE' && task.status !== 'CANCELLED' && (
                        <Button size="sm" variant="gold" onClick={() => setEditing({ ...task, _complete: true })}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Выполнено
                        </Button>
                      )}
                      {isOwner && (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => setEditing(task)} title={tr('Изменить')}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setDeleting(task)} title={tr('Удалить')}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {editing && (
        <TaskDialog
          task={editing}
          isOwner={isOwner}
          restaurants={restaurants}
          assignees={assignees}
          onClose={() => setEditing(null)}
          onSave={(payload) => save.mutate(payload)}
          saving={save.isPending}
        />
      )}

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(v) => !v && setDeleting(null)}
        title={tr('Удалить задачу?')}
        description={deleting?.title}
        confirmLabel={tr('Удалить')}
        danger
        loading={remove.isPending}
        onConfirm={() => remove.mutate(deleting.id)}
      />
    </div>
  )
}

function Stat({ label, value, danger }) {
  return (
    <div className={cn('rounded-lg border border-sand bg-white px-4 py-2.5', danger && 'border-loss/40 bg-loss-soft/50')}>
      <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-stone">{label}</p>
      <p className={cn('font-serif text-[22px] font-medium tabular-nums text-espresso', danger && 'text-loss')}>
        {value}
      </p>
    </div>
  )
}

function TaskDialog({ task, isOwner, restaurants, assignees, onClose, onSave, saving }) {
  const isNew = task === 'new'
  const completing = task?._complete === true
  const [form, setForm] = useState(
    isNew
      ? EMPTY
      : {
          ...EMPTY,
          ...task,
          restaurant_id: task.restaurant_id ?? '',
          assigned_to: task.assigned_to ?? '',
          due_date: task.due_date ?? '',
          result_note: task.result_note ?? '',
        }
  )

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const submit = () => {
    if (completing) {
      onSave({ id: task.id, status: 'DONE', result_note: form.result_note || undefined })
      return
    }

    const payload = {
      title: form.title,
      description: form.description || undefined,
      priority: form.priority,
      due_date: form.due_date || undefined,
      restaurant_id: form.restaurant_id || undefined,
      assigned_to: form.assigned_to || undefined,
    }
    onSave(isNew ? payload : { id: task.id, ...payload })
  }

  if (completing) {
    return (
      <Dialog open onOpenChange={onClose} title="Отметить выполнение" description={task.title}>
        <div className="space-y-4">
          <Field label="Что сделано" hint="Владелец увидит эту запись в уведомлении">
            <Textarea rows={3} value={form.result_note} onChange={set('result_note')} />
          </Field>
          <div className="flex justify-end gap-2.5">
            <Button variant="outline" onClick={onClose}>
              Отмена
            </Button>
            <Button variant="gold" loading={saving} onClick={submit}>
              Задача выполнена
            </Button>
          </div>
        </div>
      </Dialog>
    )
  }

  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={isNew ? 'Новая задача' : 'Изменить задачу'}
      description="Поручение администратору ресторана"
    >
      <div className="space-y-4">
        <Field label="Задача" required>
          <Input value={form.title} onChange={set('title')} placeholder="Собрать предоплату по субботнему тою" />
        </Field>
        <Field label="Описание">
          <Textarea rows={3} value={form.description} onChange={set('description')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Приоритет">
            <Select value={form.priority} onChange={set('priority')}>
              {Object.entries(PRIORITY).map(([v, m]) => (
                <option key={v} value={v}>
                  {tr(m.label)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Срок">
            <Input type="date" value={form.due_date} onChange={set('due_date')} />
          </Field>
        </div>
        {isOwner && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Ресторан">
              <Select value={form.restaurant_id} onChange={set('restaurant_id')}>
                <option value="">{tr('Вся сеть')}</option>
                {(restaurants ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Исполнитель">
              <Select value={form.assigned_to} onChange={set('assigned_to')}>
                <option value="">{tr('Не назначен')}</option>
                {(assignees ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                    {u.restaurants?.length ? ` — ${u.restaurants.join(', ')}` : ''}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        )}
        <div className="flex justify-end gap-2.5">
          <Button variant="outline" onClick={onClose}>
            Отмена
          </Button>
          <Button variant="gold" loading={saving} disabled={!form.title.trim()} onClick={submit}>
            Сохранить
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
