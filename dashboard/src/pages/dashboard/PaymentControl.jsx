import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { AlertTriangle, HandCoins, ShieldAlert, CheckCircle2, Clock, Phone, Wallet } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { useAuth } from '@/context/AuthContext'
import {
  Card, CardHeader, Table, Th, Td, Button, Badge, Field, Textarea,
  Dialog, Segmented, LoadingState, EmptyState, ErrorState,
} from '@/components/ui'
import { money, formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useI18n, tr } from '@/lib/i18n'

/*
 * Панель задатков, предоплат и сумм банкетов (новое ТЗ).
 *
 * «Администратор забывает взять предоплату или задаток. Или берет и забывает
 * отдавать хозяину эти деньги… Если осталось 2 недели до банкета, то
 * администратору в красном цвете должно показываться напоминание, чтобы взял
 * предоплату для закупа.»
 *
 * Три вкладки: контроль оплат по броням, наличные на руках, убытки по вине
 * администратора.
 */

/* Красное — это не украшение: строку надо разруливать сегодня. */
const SEVERITY = {
  critical: {
    label: 'Срочно',
    tone: 'red',
    row: 'bg-loss-soft/50 hover:bg-loss-soft/70',
    bar: 'bg-loss',
  },
  warning: { label: 'Скоро', tone: 'gold', row: 'bg-warn-soft/40 hover:bg-warn-soft/60', bar: 'bg-warn' },
  ok: { label: 'В порядке', tone: 'green', row: 'hover:bg-cream/50', bar: 'bg-profit' },
  idle: { label: 'Ждет', tone: 'neutral', row: 'hover:bg-cream/50', bar: 'bg-mist' },
}

export default function PaymentControl() {
  const { t } = useI18n()
  const { can } = useAuth()
  const [tab, setTab] = useState('control')

  const tabs = [['control', t('Контроль оплат')], ['cash', t('Наличные на руках')]]
  if (can('view_reports')) tabs.push(['faults', t('Убытки по вине админа')])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[30px] font-medium text-espresso">{t('Задатки и оплаты')}</h1>
          <p className="mt-1 max-w-3xl text-[13.5px] text-stone">
            {t('Задаток закрепляет дату, предоплата 50% открывает закуп, финальный платеж закрывает банкет. За две недели до события несобранная предоплата горит красным.')}
          </p>
        </div>
        <Segmented value={tab} onChange={setTab} options={tabs} />
      </div>

      {tab === 'control' && <ControlList />}
      {tab === 'cash' && <CashOnHand />}
      {tab === 'faults' && <AdminFaults />}
    </div>
  )
}

/* ------------------------------------------------ Контроль оплат по броням */

function ControlList() {
  const { t } = useI18n()
  const { params } = useFilters()
  const [severity, setSeverity] = useState('')

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['payment-control', params.restaurant_id, severity],
    queryFn: () =>
      api
        .get('/payment-control', {
          params: { restaurant_id: params.restaurant_id, severity: severity || undefined },
        })
        .then((r) => r.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  const rows = data?.data ?? []
  const totals = data?.totals
  const settings = data?.settings

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SignalCard
          icon={AlertTriangle}
          tone="red"
          label={t('Горит красным')}
          value={totals?.critical ?? 0}
          hint={t('Броней требуют денег сегодня')}
          loading={isLoading}
        />
        <SignalCard
          icon={Wallet}
          tone="gold"
          label={t('Не хватает до 50%')}
          value={money(totals?.prepayment_gap_total ?? 0, { compact: true })}
          hint={t('Суммарный недобор предоплаты на закуп')}
          loading={isLoading}
        />
        <SignalCard
          icon={HandCoins}
          tone="blue"
          label={t('Наличные на руках')}
          value={money(totals?.cash_on_hand_total ?? 0, { compact: true })}
          hint={t('Получено, но не передано владельцу')}
          loading={isLoading}
        />
        <SignalCard
          icon={ShieldAlert}
          tone="red"
          label={t('Закуп без предоплаты')}
          value={totals?.at_risk ?? 0}
          hint={t('Риск убытка по вине администратора')}
          loading={isLoading}
        />
      </div>

      <Card>
        <CardHeader
          title="Банкеты и их оплаты"
          subtitle={
            settings
              ? `${tr('Предоплата')} ${settings.prepayment_percent}% ${tr('за')} ${settings.prepayment_days} ${tr('дней до события')} · ${tr('минимальный задаток')} ${money(settings.min_deposit)}`
              : undefined
          }
          action={
            <div className="flex flex-wrap gap-1.5">
              {[['', t('Все')], ['critical', t('Срочно')], ['warning', t('Скоро')], ['ok', t('В порядке')]].map(
                ([val, label]) => (
                  <Button
                    key={val || 'all'}
                    size="sm"
                    variant={severity === val ? 'primary' : 'outline'}
                    onClick={() => setSeverity(val)}
                  >
                    {label}
                  </Button>
                )
              )}
            </div>
          }
        />

        {isLoading ? (
          <LoadingState rows={8} />
        ) : !rows.length ? (
          <EmptyState
            icon={CheckCircle2}
            title={tr('Все оплаты под контролем')}
            description="Ни одной брони с недобором денег в горизонте планирования."
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{tr('Банкет')}</Th>
                <Th>{tr('Дата')}</Th>
                <Th>{tr('Клиент')}</Th>
                <Th className="text-right">{tr('Сумма')}</Th>
                <Th className="text-right">{tr('Получено')}</Th>
                <Th>{tr('Этапы оплаты')}</Th>
                <Th className="text-right">{tr('Остаток')}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <ControlRow key={row.id} row={row} />
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  )
}

function ControlRow({ row }) {
  const s = SEVERITY[row.severity] ?? SEVERITY.idle
  const prepayment = row.stages.find((st) => st.key === 'prepayment')

  return (
    <tr className={cn('transition-colors', s.row)}>
      <Td>
        <div className="flex items-start gap-2">
          <span className={cn('mt-0.5 h-8 w-[3px] shrink-0 rounded-full', s.bar)} />
          <div className="min-w-0">
            <Link to="/dashboard/events" className="font-medium text-espresso hover:text-gold-dark">
              {row.public_id}
            </Link>
            <p className="text-[11.5px] text-stone">
              {row.restaurant}
              {row.space ? ` · ${row.space}` : ''}
            </p>
            {row.at_risk && (
              <Badge tone="red" className="mt-1">
                <ShieldAlert className="h-3 w-3" /> {tr('Закуп без 50%')}
              </Badge>
            )}
          </div>
        </div>
      </Td>
      <Td>
        <p className="whitespace-nowrap tabular-nums">{formatDate(row.date)}</p>
        <p
          className={cn(
            'whitespace-nowrap text-[11.5px] tabular-nums',
            row.days_left <= 14 && row.days_left >= 0 ? 'font-semibold text-loss' : 'text-stone'
          )}
        >
          {row.days_left < 0
            ? `${tr('прошел')} ${Math.abs(row.days_left)} ${tr('дн. назад')}`
            : row.days_left === 0
              ? tr('сегодня')
              : `${tr('через')} ${row.days_left} ${tr('дн.')}`}
        </p>
      </Td>
      <Td>
        <p className="text-[12.5px]">{row.customer ?? '—'}</p>
        {row.customer_phone && (
          <a
            href={`tel:${row.customer_phone}`}
            className="inline-flex items-center gap-1 text-[11.5px] text-stone hover:text-gold-dark"
          >
            <Phone className="h-3 w-3" /> {row.customer_phone}
          </a>
        )}
      </Td>
      <Td className="text-right tabular-nums">{money(row.invoice_total)}</Td>
      <Td className="text-right tabular-nums">
        {money(row.paid_total)}
        <p className="text-[11.5px] text-stone">{row.paid_percent}%</p>
      </Td>
      <Td>
        <div className="flex flex-wrap gap-1.5">
          {row.stages.map((stage) => (
            <StagePill key={stage.key} stage={stage} />
          ))}
        </div>
        {prepayment?.hint && (
          <p
            className={cn(
              'mt-1.5 max-w-md text-[11.5px] leading-snug',
              prepayment.severity === 'critical' ? 'font-semibold text-loss' : 'text-stone'
            )}
          >
            {prepayment.hint}
          </p>
        )}
      </Td>
      <Td className="text-right tabular-nums">
        <span className={cn(row.balance > 0 && 'font-medium text-loss')}>{money(row.balance)}</span>
        {row.cash_on_hand > 0 && (
          <p className="whitespace-nowrap text-[11px] text-info">
            {tr('на руках')} {money(row.cash_on_hand)}
          </p>
        )}
      </Td>
    </tr>
  )
}

const STAGE_LABEL = { deposit: 'Задаток', prepayment: 'Предоплата 50%', final: 'Финал' }

function StagePill({ stage }) {
  const tone =
    stage.severity === 'critical' ? 'red' : stage.severity === 'warning' ? 'gold' : stage.done ? 'green' : 'neutral'

  return (
    <Badge tone={tone} title={stage.hint ?? undefined}>
      {stage.done ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
      {tr(STAGE_LABEL[stage.key])}
      {!stage.done && stage.expected > 0 ? ` · ${money(stage.expected - stage.received)}` : ''}
    </Badge>
  )
}

function SignalCard({ icon: Icon, tone, label, value, hint, loading }) {
  const tones = {
    red: 'bg-loss-soft text-loss',
    gold: 'bg-warn-soft text-warn',
    blue: 'bg-info-soft text-info',
  }

  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', tones[tone])}>
          <Icon className="h-4.5 w-4.5" />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-stone">{tr(label)}</p>
          <p className="mt-1 font-serif text-[26px] font-medium tabular-nums text-espresso">
            {loading ? '—' : value}
          </p>
          <p className="mt-0.5 text-[11.5px] leading-snug text-mist">{tr(hint)}</p>
        </div>
      </div>
    </Card>
  )
}

/* --------------------------------------------- Наличные на руках админа --- */

function CashOnHand() {
  const { t } = useI18n()
  const { can } = useAuth()
  const qc = useQueryClient()
  const [selected, setSelected] = useState([])
  const [confirming, setConfirming] = useState(false)
  const [note, setNote] = useState('')

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['cash-on-hand'],
    queryFn: () => api.get('/payment-control/cash-on-hand').then((r) => r.data),
  })

  const handOver = useMutation({
    mutationFn: (payload) => api.post('/payment-control/hand-over', payload),
    onSuccess: (r) => {
      toast.success(`${tr('Передано владельцу')}: ${money(r.data.data.total)}`)
      setSelected([])
      setNote('')
      setConfirming(false)
      qc.invalidateQueries({ queryKey: ['cash-on-hand'] })
      qc.invalidateQueries({ queryKey: ['payment-control'] })
    },
    onError: (e) => toast.error(apiError(e)),
  })

  const rows = data?.data ?? []
  const selectedTotal = useMemo(
    () => rows.filter((r) => selected.includes(r.id)).reduce((sum, r) => sum + Number(r.amount), 0),
    [rows, selected]
  )

  if (isError) return <ErrorState onRetry={refetch} />

  const toggle = (id) => setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  return (
    <Card>
      <CardHeader
        title="Наличные, не переданные владельцу"
        subtitle="Задатки и платежи, принятые наличными. Отметьте те, что физически переданы."
        action={
          can('manage_finance') && (
            <Button variant="gold" disabled={!selected.length} onClick={() => setConfirming(true)}>
              <HandCoins className="h-4 w-4" /> {t('Передать')} {selected.length ? money(selectedTotal) : ''}
            </Button>
          )
        }
      />

      {isLoading ? (
        <LoadingState rows={6} />
      ) : !rows.length ? (
        <EmptyState
          icon={CheckCircle2}
          title={tr('На руках ничего нет')}
          description="Все наличные платежи переданы владельцу."
        />
      ) : (
        <>
          <div className="border-b border-espresso/6 bg-cream/60 px-5 py-2.5 text-[12.5px] text-walnut">
            {tr('Всего на руках')}: <span className="font-semibold tabular-nums">{money(data.total)}</span>
          </div>
          <Table>
            <thead>
              <tr>
                <Th className="w-10" />
                <Th>{tr('Банкет')}</Th>
                <Th>{tr('Клиент')}</Th>
                <Th>{tr('Платеж')}</Th>
                <Th>{tr('Дата')}</Th>
                <Th className="text-right">{tr('Сумма')}</Th>
                <Th className="text-right">{tr('Дней на руках')}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className={cn('hover:bg-cream/50', row.days_held >= 3 && 'bg-warn-soft/40')}>
                  <Td>
                    <input
                      type="checkbox"
                      className="h-4 w-4 cursor-pointer accent-[#C9A84C]"
                      checked={selected.includes(row.id)}
                      onChange={() => toggle(row.id)}
                    />
                  </Td>
                  <Td>
                    <p className="font-medium">{row.public_id}</p>
                    <p className="text-[11.5px] text-stone">{row.restaurant}</p>
                  </Td>
                  <Td>{row.customer ?? '—'}</Td>
                  <Td>
                    <Badge tone={row.type === 'deposit' ? 'blue' : row.type === 'final' ? 'green' : 'gold'}>
                      {tr(
                        row.type === 'deposit' ? 'Задаток' : row.type === 'purchasing' ? 'На закуп' : 'Финальный'
                      )}
                    </Badge>
                  </Td>
                  <Td className="whitespace-nowrap tabular-nums">{formatDate(row.date)}</Td>
                  <Td className="text-right tabular-nums">{money(row.amount)}</Td>
                  <Td
                    className={cn(
                      'text-right tabular-nums',
                      row.days_held >= 3 ? 'font-semibold text-loss' : 'text-stone'
                    )}
                  >
                    {row.days_held}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      )}

      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Передача наличных владельцу"
        description={`${tr('К передаче')}: ${money(selectedTotal)} (${selected.length} ${tr('платежей')})`}
      >
        <div className="space-y-4">
          <Field label="Комментарий" hint="Например: передано лично 18 августа, при свидетеле">
            <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Отмена
            </Button>
            <Button
              variant="gold"
              loading={handOver.isPending}
              onClick={() => handOver.mutate({ payment_ids: selected, note: note || undefined })}
            >
              Подтвердить передачу
            </Button>
          </div>
        </div>
      </Dialog>
    </Card>
  )
}

/* ------------------------------- Убытки по вине администратора (Этап 3) --- */

function AdminFaults() {
  const { params } = useFilters()

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-faults', params.restaurant_id, params.preset, params.date_from, params.date_to],
    queryFn: () => api.get('/reports/admin-faults', { params }).then((r) => r.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  const rows = data?.data ?? []

  return (
    <Card>
      <CardHeader
        title="Убытки по вине администратора"
        subtitle="Закуп и подготовка сделаны без 50% предоплаты, клиент пропал. Отмечает владелец, случай уходит в журнал изменений."
      />

      {isLoading ? (
        <LoadingState rows={5} />
      ) : !rows.length ? (
        <EmptyState
          icon={CheckCircle2}
          title={tr('Таких случаев нет')}
          description="За выбранный период ни один банкет не отмечен как убыток по вине администратора."
        />
      ) : (
        <>
          <div className="flex flex-wrap gap-6 border-b border-espresso/6 bg-loss-soft/40 px-5 py-3 text-[12.5px]">
            <span>
              {tr('Случаев')}: <span className="font-semibold tabular-nums">{data.totals.cases}</span>
            </span>
            <span>
              {tr('Убыток')}:{' '}
              <span className="font-semibold tabular-nums text-loss">{money(data.totals.loss_total)}</span>
            </span>
            <span>
              {tr('Удержано задатками')}:{' '}
              <span className="font-semibold tabular-nums">{money(data.totals.kept_deposits)}</span>
            </span>
          </div>
          <Table>
            <thead>
              <tr>
                <Th>{tr('Банкет')}</Th>
                <Th>{tr('Дата')}</Th>
                <Th>{tr('Клиент')}</Th>
                <Th>{tr('Администратор')}</Th>
                <Th className="text-right">{tr('Сумма банкета')}</Th>
                <Th className="text-right">{tr('Получено')}</Th>
                <Th className="text-right">{tr('Убыток')}</Th>
                <Th>{tr('Что произошло')}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-cream/50">
                  <Td className="font-medium">{row.public_id}</Td>
                  <Td className="whitespace-nowrap tabular-nums">{formatDate(row.date)}</Td>
                  <Td>{row.customer ?? '—'}</Td>
                  <Td>{row.manager ?? '—'}</Td>
                  <Td className="text-right tabular-nums">{money(row.invoice_total)}</Td>
                  <Td className="text-right tabular-nums">{money(row.paid_total)}</Td>
                  <Td className="text-right font-semibold tabular-nums text-loss">{money(row.loss)}</Td>
                  <Td className="max-w-md text-[12px] leading-snug text-stone">{row.note}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      )}
    </Card>
  )
}
