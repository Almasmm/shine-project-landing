import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts'
import { TrendingDown, FileBarChart, AlertTriangle } from 'lucide-react'
import { api } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { Money } from '@/components/dashboard'
import { Card, Table, Th, Td, Badge, LoadingState, ErrorState, EmptyState } from '@/components/ui'
import { money } from '@/lib/format'
import { cn, EVENT_SOURCES } from '@/lib/utils'
import { useI18n, tr } from '@/lib/i18n'
import AdCampaigns from './AdCampaigns'
import { ReportsTable, CancelledTable } from './BanquetReports'

/*
 * Панель владельца (§6.3): читаемые метрики, не стена графиков.
 * Drill-down: сеть → ресторан (селектор в шапке) → зал → банкет.
 * Все цифры — из отчетов банкетов (gross/net), броней и склада.
 */

const fmtMonth = (m) => {
  const [y, mm] = m.split('-')
  return ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'][Number(mm) - 1] + ' ' + y.slice(2)
}

const useOwnerQuery = (key, url, params, extra = {}) => useQuery({
  queryKey: [key, params, extra],
  queryFn: () => api.get(url, { params: { ...params, ...extra } }).then((r) => r.data.data),
})

export default function OwnerPanel() {
  const { t } = useI18n()
  const { params } = useFilters()
  const navigate = useNavigate()

  const summary = useOwnerQuery('owner-summary', '/owner/summary', params)
  const trend = useQuery({
    queryKey: ['owner-trend', params.restaurant_id],
    queryFn: () => api.get('/owner/margin-trend', { params: { restaurant_id: params.restaurant_id, months: 12 } }).then((r) => r.data.data),
  })
  const halls = useOwnerQuery('owner-halls', '/owner/halls', params)
  const menus = useOwnerQuery('owner-menus', '/owner/menus', params)
  const sources = useOwnerQuery('owner-sources', '/owner/lead-sources', params)
  const prices = useOwnerQuery('owner-prices', '/owner/ingredient-prices', params)
  const receivables = useOwnerQuery('owner-receivables', '/owner/receivables', params)

  if (summary.isError) return <ErrorState onRetry={summary.refetch} />
  if (summary.isLoading || !summary.data) return <Card><LoadingState rows={8} /></Card>

  const cur = summary.data.current
  const prev = summary.data.previous
  const losses = [
    ...summary.data.restaurants.filter((r) => r.is_loss).map((r) => `${r.name} (${money(r.net)})`),
    ...(halls.data?.halls || []).filter((h) => h.is_loss).map((h) => `зал «${h.name}» · ${h.restaurant}`),
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-[30px] font-medium text-espresso">{t('Панель владельца')}</h1>
        <p className="mt-1 text-[13.5px] text-stone">
          {t('Сеть → ресторан (селектором сверху) → зал → банкет. Gross — качество меню, Net — после фиксированных затрат.')}
        </p>
      </div>

      {/* KPI: сравнение с предыдущим периодом такой же длины */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Выручка банкетов" value={money(cur.revenue)} delta={delta(cur.revenue, prev.revenue)} />
        <Kpi label="Банкетов" value={cur.banquets} delta={delta(cur.banquets, prev.banquets)} />
        <Kpi label="Gross margin" value={money(cur.gross)} tone={cur.gross >= 0 ? 'profit' : 'loss'} delta={delta(cur.gross, prev.gross)} />
        <Kpi label="Net profit" value={money(cur.net)} tone={cur.net >= 0 ? 'profit' : 'loss'} delta={delta(cur.net, prev.net)} />
        <Kpi label="Выручка на место" value={money(cur.revenue_per_seat)} />
        <button
          onClick={() => navigate('/dashboard/banquet-reports')}
          className="cursor-pointer rounded-xl border border-gold/30 bg-champagne/40 px-4 py-3 text-left transition-colors hover:bg-champagne/70"
        >
          <p className="text-[11px] uppercase tracking-wider text-stone">{tr('Отчеты в очереди')}</p>
          <p className="mt-1 flex items-center gap-2 text-[20px] font-bold tabular-nums text-gold-dark">
            <FileBarChart className="h-4.5 w-4.5" /> {cur.reports_queue}
          </p>
        </button>
      </div>

      {/* Что работает в минус — сразу и явно */}
      {losses.length > 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-loss/30 bg-loss-soft px-5 py-4">
          <TrendingDown className="mt-0.5 h-4.5 w-4.5 shrink-0 text-loss" />
          <div>
            <p className="text-[13.5px] font-semibold text-loss">{tr('Работает в минус за период')}</p>
            <p className="mt-0.5 text-[13px] text-walnut">{losses.join(' · ')}</p>
          </div>
        </div>
      )}

      {/* Маржа по месяцам: MoM и сезонность */}
      <Card className="p-5">
        <p className="mb-1 text-[13px] font-semibold uppercase tracking-wider text-walnut">{tr('Выручка и маржа, 12 месяцев')}</p>
        <p className="mb-4 text-[12px] text-mist">{tr('Лето — пик сезона тоев; Net уходит вниз в тихие месяцы из-за фиксированных затрат.')}</p>
        {trend.data?.length ? (
          <div className="h-[280px]">
            <ResponsiveContainer>
              <ComposedChart data={trend.data} margin={{ top: 4, right: 8, left: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e0d5" vertical={false} />
                <XAxis dataKey="month" tickFormatter={fmtMonth} tick={{ fontSize: 11, fill: '#8a8377' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => money(v, { compact: true })} tick={{ fontSize: 11, fill: '#8a8377' }} axisLine={false} tickLine={false} width={70} />
                <Tooltip
                  formatter={(v, name) => [money(v), { revenue: tr('Выручка'), gross: 'Gross', net: 'Net' }[name] || name]}
                  labelFormatter={fmtMonth}
                  contentStyle={{ borderRadius: 10, border: '1px solid #e5e0d5', fontSize: 12.5 }}
                />
                <Legend formatter={(v) => ({ revenue: tr('Выручка'), gross: 'Gross margin', net: 'Net profit' }[v] || v)} wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="revenue" fill="#d9d2c5" radius={[4, 4, 0, 0]} barSize={18} />
                <Line dataKey="gross" stroke="#c9821f" strokeWidth={2} dot={false} />
                <Line dataKey="net" stroke="#1f8a5f" strokeWidth={2} dot={{ r: 2.5, fill: '#1f8a5f' }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <LoadingState rows={4} />
        )}
      </Card>

      {/*
        * Очередь отчетов и отмененные мероприятия (§13.5, §14 ТЗ) переехали
        * сюда с отдельной страницы: и то, и другое владелец смотрит здесь,
        * а сам отчет живет в карточке мероприятия.
        */}
      <ReportsTable queueOnly />

      <div className="space-y-3">
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-wider text-walnut">
            {tr('Отмененные мероприятия')}
          </p>
          <p className="mt-0.5 text-[11.5px] text-mist">
            {tr('Удержанный задаток, фактические потери и итог по каждому отмененному событию')}
          </p>
        </div>
        <CancelledTable />
      </div>

      {/* Рестораны и залы */}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <SectionTitle>{tr('Рестораны за период')}</SectionTitle>
          <Table>
            <thead>
              <tr><Th>{tr('Ресторан')}</Th><Th className="text-right">{tr('Банкетов')}</Th><Th className="text-right">{tr('Выручка')}</Th><Th className="text-right">Gross</Th><Th className="text-right">Net</Th></tr>
            </thead>
            <tbody>
              {summary.data.restaurants.map((r) => (
                <tr key={r.restaurant_id} className={cn(r.is_loss && 'bg-loss-soft/40')}>
                  <Td className="font-medium">{r.name}{r.is_loss && <AlertTriangle className="ml-1.5 inline h-3.5 w-3.5 text-loss" />}</Td>
                  <Td className="text-right tabular-nums">{r.banquets}</Td>
                  <Td className="text-right"><Money value={r.revenue} /></Td>
                  <Td className={cn('text-right font-medium', r.gross >= 0 ? 'text-profit' : 'text-loss')}><Money value={r.gross} /></Td>
                  <Td className={cn('text-right font-semibold', r.net >= 0 ? 'text-profit' : 'text-loss')}><Money value={r.net} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>

        <Card>
          <SectionTitle hint={halls.data ? tr('дней в периоде: {n}; в дне зала два слота — дневной и вечерний', { n: halls.data.days }) : ''}>
            {tr('Загрузка залов')}
          </SectionTitle>
          {!halls.data?.halls?.length ? <EmptyState title={tr('Нет данных')} /> : (
            <Table>
              <thead>
                <tr><Th>{tr('Зал')}</Th><Th className="text-right">{tr('Банкетов')}</Th><Th>{tr('Дни')}</Th><Th>{tr('Слоты')}</Th><Th className="text-right">Net</Th></tr>
              </thead>
              <tbody>
                {halls.data.halls.map((h) => (
                  <tr key={h.hall_id} className={cn(h.is_loss && 'bg-loss-soft/40')}>
                    <Td>
                      <p className="font-medium">{h.name}</p>
                      <p className="text-[11.5px] text-mist">{h.restaurant} · {tr('до {n} гостей', { n: h.capacity })}</p>
                    </Td>
                    <Td className="text-right tabular-nums">{h.banquets}</Td>
                    <Td><Utilization value={h.day_utilization} /></Td>
                    <Td><Utilization value={h.slot_utilization} /></Td>
                    <Td className={cn('text-right font-semibold', h.net >= 0 ? 'text-profit' : 'text-loss')}><Money value={h.net} /></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>

      {/* Меню и источники */}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <SectionTitle hint="по утвержденным и собранным отчетам банкетов периода">{tr('Прибыльность меню')}</SectionTitle>
          {!menus.data?.length ? <EmptyState title={tr('Нет данных')} /> : (
            <Table>
              <thead>
                <tr><Th>{tr('Меню')}</Th><Th className="text-right">{tr('Банкетов')}</Th><Th className="text-right">{tr('Выручка')}</Th><Th className="text-right">Food cost</Th><Th className="text-right">{tr('Маржа')}</Th></tr>
              </thead>
              <tbody>
                {menus.data.map((m) => (
                  <tr key={`${m.menu_id}`}>
                    <Td>
                      <p className="font-medium">{m.name}</p>
                      <p className="text-[11.5px] text-mist">{m.restaurant}</p>
                    </Td>
                    <Td className="text-right tabular-nums">{m.banquets}</Td>
                    <Td className="text-right"><Money value={m.revenue} /></Td>
                    <Td className="text-right tabular-nums">{m.food_cost_percent === null ? '—' : `${m.food_cost_percent}%`}</Td>
                    <Td className={cn('text-right font-semibold tabular-nums', m.gross >= 0 ? 'text-profit' : 'text-loss')}>
                      {m.margin_percent === null ? '—' : `${m.margin_percent}%`}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>

      {/* Источники и таргет — во всю ширину: 8 колонок экономики рекламы */}
      <Card>
        <SectionTitle hint="лиды за период по дате создания заявки; расход — из рекламных кампаний">
          {tr('Источники и таргет: брони, а не звонки')}
        </SectionTitle>
        {!sources.data?.length ? <EmptyState title={tr('Нет данных')} /> : (
          <Table>
            <thead>
              <tr>
                <Th>{tr('Источник')}</Th>
                <Th className="text-right">{tr('Лидов')}</Th>
                <Th className="text-right">{tr('Броней')}</Th>
                <Th className="text-right">{tr('Конверсия')}</Th>
                <Th className="text-right">{tr('Расход')}</Th>
                <Th className="text-right">{tr('Цена лида')}</Th>
                <Th className="text-right">{tr('Выручка')}</Th>
                <Th className="text-right">{tr('ROMI')}</Th>
              </tr>
            </thead>
            <tbody>
              {sources.data.map((s) => (
                <tr key={s.source}>
                  <Td className="font-medium">{EVENT_SOURCES[s.source] || s.source}</Td>
                  <Td className="text-right tabular-nums">{s.leads}</Td>
                  <Td className="text-right tabular-nums">{s.booked}</Td>
                  <Td className="text-right tabular-nums">
                    <span className={s.conversion_percent >= 30 ? 'text-profit' : s.conversion_percent >= 15 ? 'text-gold-dark' : 'text-stone'}>
                      {s.conversion_percent}%
                    </span>
                  </Td>
                  <Td className="text-right tabular-nums text-stone">{s.ad_spend ? money(s.ad_spend, { compact: true }) : '—'}</Td>
                  <Td className="text-right tabular-nums">{s.cost_per_lead != null ? money(s.cost_per_lead) : '—'}</Td>
                  <Td className="text-right font-medium"><Money value={s.revenue} /></Td>
                  <Td className="text-right tabular-nums">
                    {s.romi_percent == null ? '—' : (
                      <span className={s.romi_percent >= 0 ? 'text-profit' : 'text-loss'}>
                        {s.romi_percent > 0 ? '+' : ''}{s.romi_percent}%
                      </span>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {/* Аккаунт таргета: кампании и их расход (ТЗ, Этап 1) */}
      <AdCampaigns />

      {/* Цены ингредиентов и дебиторка */}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <SectionTitle hint={prices.data ? `${tr('суммарный удар по марже')}: ${money(prices.data.total_impact)}` : ''}>
            {tr('Подорожавшие ингредиенты')}
          </SectionTitle>
          {!prices.data?.rows?.length ? (
            <EmptyState title={tr('Недостаточно приемок')} description="Динамика цен строится по приемкам склада за период." />
          ) : (
            <Table>
              <thead>
                <tr><Th>{tr('Продукт')}</Th><Th className="text-right">{tr('Было')}</Th><Th className="text-right">{tr('Стало')}</Th><Th className="text-right">{tr('Рост')}</Th><Th className="text-right">{tr('Удар по марже')}</Th></tr>
              </thead>
              <tbody>
                {prices.data.rows.slice(0, 10).map((p) => (
                  <tr key={p.product_id}>
                    <Td>
                      <p className="font-medium">{p.name}</p>
                      <p className="text-[11.5px] text-mist">{p.first_month} → {p.last_month} · {tr('расход')} {p.usage} {p.unit}</p>
                    </Td>
                    <Td className="text-right tabular-nums">{money(p.first_price)}</Td>
                    <Td className="text-right tabular-nums">{money(p.last_price)}</Td>
                    <Td className={cn('text-right tabular-nums font-medium', p.change_percent > 0 ? 'text-loss' : 'text-profit')}>
                      {p.change_percent > 0 ? '+' : ''}{p.change_percent}%
                    </Td>
                    <Td className={cn('text-right font-semibold', p.margin_impact > 0 ? 'text-loss' : 'text-profit')}>
                      <Money value={p.margin_impact} />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>

        <Card>
          <SectionTitle hint={receivables.data ? `${tr('итого')}: ${money(receivables.data.total)}` : ''}>
            {tr('Дебиторка — кто должен')}
          </SectionTitle>
          {!receivables.data?.rows?.length ? (
            <EmptyState title={tr('Долгов нет')} description="Незакрытые остатки по банкетам появятся здесь." />
          ) : (
            <Table>
              <thead>
                <tr><Th>{tr('Клиент')}</Th><Th>{tr('Ресторан')}</Th><Th className="text-right">{tr('Долг')}</Th><Th className="text-right">{tr('Просрочка')}</Th></tr>
              </thead>
              <tbody>
                {receivables.data.rows.slice(0, 10).map((d) => (
                  <tr key={d.id}>
                    <Td>
                      <p className="font-medium">{d.counterparty}</p>
                      <p className="max-w-[220px] truncate text-[11.5px] text-mist">{d.description}</p>
                    </Td>
                    <Td className="text-stone">{d.restaurant || '—'}</Td>
                    <Td className="text-right font-semibold text-gold-dark"><Money value={d.outstanding} /></Td>
                    <Td className="text-right">
                      {d.days_overdue > 0 ? <Badge tone="red">{d.days_overdue} {tr('дн.')}</Badge> : <Badge tone="neutral">{tr('в срок')}</Badge>}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
    </div>
  )
}

const delta = (cur, prev) => (prev > 0 ? Math.round((cur - prev) / prev * 100) : null)

function Kpi({ label, value, tone, delta: d }) {
  return (
    <Card className="px-4 py-3">
      <p className="text-[11px] uppercase tracking-wider text-stone">{tr(label)}</p>
      <p className={cn('mt-1 text-[20px] font-bold tabular-nums', tone === 'profit' && 'text-profit', tone === 'loss' && 'text-loss', !tone && 'text-espresso')}>
        {value}
      </p>
      {d !== null && d !== undefined && (
        <p className={cn('text-[11.5px] font-medium', d >= 0 ? 'text-profit' : 'text-loss')}>
          {d >= 0 ? '+' : ''}{d}% {tr('к пред. периоду')}
        </p>
      )}
    </Card>
  )
}

function SectionTitle({ children, hint }) {
  return (
    <div className="px-6 pb-1 pt-5">
      <p className="text-[13px] font-semibold uppercase tracking-wider text-walnut">{children}</p>
      {hint && <p className="mt-0.5 text-[11.5px] text-mist">{hint}</p>}
    </div>
  )
}

function Utilization({ value }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-cream">
        <div
          className={cn('h-full rounded-full', value >= 60 ? 'bg-profit' : value >= 30 ? 'bg-gold' : 'bg-stone/50')}
          style={{ width: `${Math.min(value, 100)}%` }}
        />
      </div>
      <span className="text-[12px] tabular-nums text-walnut">{value}%</span>
    </div>
  )
}
