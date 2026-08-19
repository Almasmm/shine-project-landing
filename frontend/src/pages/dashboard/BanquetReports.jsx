import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, apiError } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { useAuth } from '@/context/AuthContext'
import { Money } from '@/components/dashboard'
import { Card, Table, Th, Td, Button, Select, Dialog, Field, Input, Badge, Pagination, LoadingState, EmptyState, ErrorState, Segmented } from '@/components/ui'
import { formatDate, money } from '@/lib/format'
import { EVENT_TYPES } from '@/lib/utils'
import ExportButton from '@/components/ExportButton'
import ReportBasis from '@/components/ReportBasis'

/** Скачивание PDF через авторизованный запрос. */
async function downloadPdf(url, filename, onError) {
  try {
    const res = await api.get(url, { responseType: 'blob' })
    const href = URL.createObjectURL(res.data)
    const a = document.createElement('a')
    a.href = href
    a.download = filename
    a.click()
    URL.revokeObjectURL(href)
  } catch {
    onError?.()
  }
}
import { useI18n, tr } from '@/lib/i18n'

/*
 * Отчеты банкетов (§5.12): очередь на утверждение владельцу, две цифры
 * прибыли (§5.9) и честный блок по отмененным событиям (§5.11).
 */

const REPORT_STATUSES = {
  DRAFT: { label: 'Черновик', tone: 'blue' },
  SUBMITTED: { label: 'На утверждении', tone: 'gold' },
  APPROVED: { label: 'Утвержден', tone: 'green' },
}

export default function BanquetReports() {
  const { t } = useI18n()
  const [tab, setTab] = useState('reports')

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[30px] font-medium text-espresso">{t('Отчеты банкетов')}</h1>
          <p className="mt-1 text-[13.5px] text-stone">
            {t('Gross — качество меню и цены; Net — после доли фиксированных затрат месяца. Утвержденный отчет заблокирован.')}
          </p>
        </div>
        <Segmented value={tab} onChange={setTab} options={[['reports', t('Отчеты')], ['cancelled', t('Отмененные события')]]} />
      </div>

      {tab === 'reports' ? <ReportsTable /> : <CancelledTable />}
    </div>
  )
}

/*
 * `queueOnly` — режим блока панели владельца: только очередь на
 * утверждение, без фильтра статуса. Отдельная страница отчетов ушла из
 * навигации, сам отчет живет в карточке мероприятия.
 */
export function ReportsTable({ queueOnly = false }) {
  const { params } = useFilters()
  const { can } = useAuth()
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [reopenFor, setReopenFor] = useState(null)

  const listParams = {
    restaurant_id: params.restaurant_id,
    page,
    status: queueOnly ? 'SUBMITTED' : status || undefined,
  }

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['banquet-reports', listParams],
    queryFn: () => api.get('/banquet-reports', { params: listParams }).then((r) => r.data),
  })

  const act = useMutation({
    mutationFn: ({ id, action, body }) => api.post(`/banquet-reports/${id}/${action}`, body || {}),
    onSuccess: (_, v) => {
      toast.success(v.action === 'approve' ? 'Отчет утвержден и заблокирован' : v.action === 'reopen' ? 'Отчет переоткрыт (причина в аудит-логе)' : 'Отчет отправлен на утверждение')
      setReopenFor(null)
      qc.invalidateQueries({ queryKey: ['banquet-reports'] })
    },
    onError: (e) => {
      const err = apiError(e)
      const first = err.errors && Object.values(err.errors)[0]
      toast.error((Array.isArray(first) ? first[0] : first) || err.message)
    },
  })

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 px-6 pb-2 pt-5">
        {queueOnly ? (
          <p className="text-[13px] font-semibold uppercase tracking-wider text-walnut">
            {tr('Очередь на утверждение')}
          </p>
        ) : (
          <Select className="max-w-[220px]" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
            <option value="">{tr('Все статусы')}</option>
            {Object.entries(REPORT_STATUSES).map(([v, m]) => <option key={v} value={v}>{tr(m.label)}</option>)}
          </Select>
        )}
        <div className="ml-auto"><ExportButton dataset="banquet-reports" /></div>
      </div>

      {isLoading ? (
        <LoadingState rows={8} />
      ) : !data?.data?.length ? (
        <EmptyState
          title={tr(queueOnly ? 'Очередь пуста' : 'Отчетов нет')}
          description={queueOnly
            ? 'Отчеты, отправленные администраторами на утверждение, появятся здесь.'
            : 'Отчет собирается из карточки банкета кнопкой «Собрать отчет».'}
        />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>{tr('Банкет')}</Th>
                <Th>{tr('Ресторан')}</Th>
                <Th>{tr('Дата')}</Th>
                <Th className="text-right">{tr('Выручка')}</Th>
                <Th className="text-right">{tr('Себестоимость')}</Th>
                <Th className="text-right">Gross</Th>
                <Th className="text-right">Net</Th>
                <Th>{tr('Статус')}</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {data.data.map((r) => {
                const meta = REPORT_STATUSES[r.status] || REPORT_STATUSES.DRAFT
                const cogs = Number(r.cogs_actual) > 0 ? r.cogs_actual : r.cogs_plan
                return (
                  <tr key={r.id}>
                    <Td className="font-medium">
                      {r.booking?.public_id}
                      <span className="block text-[11.5px] font-normal text-mist">
                        {r.booking?.customer?.name} · {EVENT_TYPES[r.booking?.event_type] || r.booking?.event_type}
                      </span>
                      <ReportBasis basis={r.basis} className="mt-1" />
                    </Td>
                    <Td>{r.restaurant?.name}</Td>
                    <Td className="whitespace-nowrap">{formatDate(r.booking?.date)}</Td>
                    <Td className="text-right"><Money value={r.revenue_total} /></Td>
                    <Td className="text-right">
                      <Money value={cogs} />
                      {Number(r.cogs_actual) <= 0 && <span className="block text-[10.5px] text-mist">{tr('план')}</span>}
                    </Td>
                    <Td className={`text-right font-semibold ${Number(r.gross_margin) >= 0 ? 'text-profit' : 'text-loss'}`}>
                      <Money value={r.gross_margin} />
                    </Td>
                    <Td className={`text-right font-semibold ${Number(r.net_profit) >= 0 ? 'text-profit' : 'text-loss'}`}>
                      <Money value={r.net_profit} />
                    </Td>
                    <Td><Badge tone={meta.tone}>{meta.label}</Badge></Td>
                    <Td className="text-right">
                      {r.status === 'SUBMITTED' && can('manage_users') && (
                        <Button size="sm" variant="gold" loading={act.isPending}
                          onClick={() => act.mutate({ id: r.id, action: 'approve' })}>
                          Утвердить
                        </Button>
                      )}
                      {r.status === 'DRAFT' && (
                        <Button size="sm" variant="outline" loading={act.isPending}
                          onClick={() => act.mutate({ id: r.id, action: 'submit' })}>
                          Отправить
                        </Button>
                      )}
                      {r.status === 'APPROVED' && can('manage_users') && (
                        <Button size="sm" variant="outline" onClick={() => setReopenFor(r)}>
                          Переоткрыть
                        </Button>
                      )}
                      <Button size="sm" variant="outline" className="ml-1.5"
                        title={tr('Печатная форма отчета')}
                        onClick={() => downloadPdf(`/banquet-reports/${r.id}/pdf`, `otchet-${r.booking?.public_id}.pdf`, () => toast.error('Не удалось сформировать PDF'))}>
                        PDF
                      </Button>
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
          <Pagination meta={data} onPage={setPage} />
        </>
      )}

      {reopenFor && (
        <ReopenDialog
          report={reopenFor}
          loading={act.isPending}
          onClose={() => setReopenFor(null)}
          onConfirm={(reason) => act.mutate({ id: reopenFor.id, action: 'reopen', body: { reason } })}
        />
      )}
    </Card>
  )
}

function ReopenDialog({ report, loading, onClose, onConfirm }) {
  const [reason, setReason] = useState('')
  return (
    <Dialog open onOpenChange={onClose} title={`Переоткрыть отчет ${report.booking?.public_id}`}
      description="Утвержденный отчет заблокирован. Переоткрытие фиксируется в аудит-логе вместе с причиной.">
      <div className="space-y-4">
        <Field label="Причина переоткрытия" required>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Например: не учтен расход на доставку" />
        </Field>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose}>{tr('Отмена')}</Button>
          <Button variant="gold" disabled={!reason.trim()} loading={loading} onClick={() => onConfirm(reason.trim())}>
            Переоткрыть
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

/* Отмененные события: удержанные депозиты — доход, потери — честно (§5.11). */
export function CancelledTable() {
  const { params } = useFilters()

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['cancelled-events', params.restaurant_id],
    queryFn: () => api.get('/reports/cancelled-events', { params: { restaurant_id: params.restaurant_id } }).then((r) => r.data.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />
  if (isLoading) return <Card><LoadingState rows={6} /></Card>

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Отменено событий', data.totals.count, ''],
          ['Удержано депозитов', money(data.totals.deposit_kept), 'text-profit'],
          ['Фактические потери', money(data.totals.losses), 'text-loss'],
          ['Чистый результат', money(data.totals.net_result), data.totals.net_result >= 0 ? 'text-profit' : 'text-loss'],
        ].map(([label, value, cls]) => (
          <Card key={label} className="px-4 py-3">
            <p className="text-[11px] uppercase tracking-wider text-stone">{label}</p>
            <p className={`mt-1 text-[18px] font-bold tabular-nums ${cls}`}>{value}</p>
          </Card>
        ))}
      </div>

      <Card>
        {!data.rows.length ? (
          <EmptyState title={tr('Отмен не было')} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{tr('Бронь')}</Th>
                <Th>{tr('Ресторан')}</Th>
                <Th>{tr('Клиент')}</Th>
                <Th>{tr('Дата')}</Th>
                <Th>{tr('Причина')}</Th>
                <Th className="text-right">{tr('Депозит удержан')}</Th>
                <Th className="text-right">{tr('Потери')}</Th>
                <Th className="text-right">{tr('Итог')}</Th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id}>
                  <Td className="font-medium">{r.public_id}</Td>
                  <Td>{r.restaurant}</Td>
                  <Td>{r.customer}</Td>
                  <Td className="whitespace-nowrap">{formatDate(r.date)}</Td>
                  <Td className="max-w-[240px] truncate text-stone">{r.reason || '—'}</Td>
                  <Td className="text-right text-profit"><Money value={r.deposit_kept} /></Td>
                  <Td className="text-right text-loss"><Money value={r.losses} /></Td>
                  <Td className={`text-right font-semibold ${r.net_result >= 0 ? 'text-profit' : 'text-loss'}`}>
                    <Money value={r.net_result} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  )
}
