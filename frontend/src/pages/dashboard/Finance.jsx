import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { Wallet } from 'lucide-react'
import { KpiCard } from '@/components/dashboard'
import { money } from '@/lib/format'
import { Segmented, ErrorState } from '@/components/ui'
import { tr } from '@/lib/i18n'
import TransactionsPage from './TransactionsPage'
import Debts from './Debts'
import CashFlow from './CashFlow'

/*
 * Финансы — один экран вместо четырёх (§12, §13.3 ТЗ).
 *
 * Раньше доход и расход жили на разных страницах, и чистую прибыль
 * приходилось считать в уме, переключаясь между ними. Теперь три главные
 * цифры периода стоят сверху и читаются сразу, а разбор по операциям
 * уехал во вкладки.
 *
 * Дебиторка сюда переехала со своей страницы: она уходит из сайдбара, но
 * не из системы — по §14 владелец обязан видеть, кто и сколько должен.
 */

const TABS = [
  ['income', 'Доходы'],
  ['expenses', 'Расходы'],
  ['debts', 'Долги'],
  ['cash-flow', 'Движение денег'],
]

const TAB_KEYS = TABS.map(([key]) => key)

export default function Finance() {
  const { params } = useFilters()
  const [search, setSearch] = useSearchParams()

  // Вкладка живёт в адресе: со старых страниц сюда ведут редиректы,
  // и каждый должен открывать свой раздел, а не «Доходы».
  const requested = search.get('tab')
  const [tab, setTabState] = useState(TAB_KEYS.includes(requested) ? requested : 'income')

  const setTab = (value) => {
    setTabState(value)
    const next = new URLSearchParams(search)
    next.set('tab', value)
    setSearch(next, { replace: true })
  }

  /*
   * Показатели берём из того же источника, что и «Обзор»: выручка —
   * признанная на датах мероприятий, расход — на датах потребления.
   * Иначе одна и та же прибыль отличалась бы на двух экранах.
   */
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['finance-kpis', params],
    queryFn: () => api.get('/dashboard/overview', { params }).then((r) => r.data.data),
  })

  if (isError) return <ErrorState onRetry={refetch} />

  const cur = data?.current
  const prev = data?.previous

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[30px] font-medium text-espresso">{tr('Финансы')}</h1>
          <p className="mt-1 text-[13.5px] text-stone">
            {tr('Доход, расход и чистая прибыль за выбранный период — и вся расшифровка по операциям')}
          </p>
        </div>
        <Segmented value={tab} onChange={setTab} options={TABS.map(([v, l]) => [v, tr(l)])} />
      </div>

      {/* Три главные цифры периода: чистая прибыль читается без вычислений */}
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Доход" value={cur?.revenue} previous={prev?.revenue} loading={isLoading} />
        <KpiCard label="Расход" value={cur?.expenses} previous={prev?.expenses} invert loading={isLoading} />
        <KpiCard label="Чистая прибыль" value={cur?.net_profit} previous={prev?.net_profit} loading={isLoading} />
      </div>

      {/*
        * Доход — признанный на датах мероприятий. Задатки за будущие
        * свадьбы в него не входят, и без этой строки они выглядели бы
        * пропавшими: деньги в кассе есть, а в выручке их нет.
        */}
      {cur?.prepaid_future > 0 && (
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-l-2 border-gold bg-cream/60 px-4 py-3">
          <Wallet className="h-4 w-4 shrink-0 self-center text-gold-dark" />
          <span className="text-[13px] text-walnut">{tr('Получено авансом за будущие мероприятия')}</span>
          <span className="tabular-nums text-[15px] font-semibold text-espresso">{money(cur.prepaid_future)}</span>
          <span className="text-[12px] text-mist">
            {tr('деньги уже в кассе; выручкой станут на датах этих мероприятий')}
          </span>
        </div>
      )}

      {tab === 'income' && (
        <TransactionsPage embedded basis="profit" type="income" title="Доходы"
          subtitle="Признанная выручка мероприятий и прочие доходы периода. Полученные деньги — во вкладке «Движение денег»" />
      )}
      {tab === 'expenses' && (
        <TransactionsPage embedded basis="profit" type="expense" title="Расходы"
          subtitle="Расходы, признанные в периоде: продукты по выдачам, персонал по банкетам, постоянные затраты" />
      )}
      {tab === 'debts' && <Debts embedded />}
      {tab === 'cash-flow' && <CashFlow embedded />}
    </div>
  )
}
