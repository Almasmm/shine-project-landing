import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Segmented } from '@/components/ui'
import { tr } from '@/lib/i18n'
import { Roster, Payouts, CookRates } from './Waiters'
import CookPayouts from './CookPayouts'
import Employees from './Employees'
import Payroll from './Payroll'

/*
 * Команда — один экран вместо трёх (§11 ТЗ).
 *
 * Официанты, штат и ведомость выплат разделялись по страницам, хотя
 * администратор смотрит их одним заходом: кто вышел на банкет, кто в
 * штате, кому сколько платить за месяц.
 *
 * Вкладка «Зарплаты» собирает обе половины ФОТ: сдельную ведомость
 * официантов со ставками поваров и оклады штата — раньше они жили на
 * разных страницах, и месячный ФОТ нигде не сходился целиком.
 */

const TABS = [
  ['waiters', 'Официанты'],
  ['staff', 'Сотрудники'],
  ['payroll', 'Зарплаты'],
]

const TAB_KEYS = TABS.map(([key]) => key)

export default function Team() {
  const [search, setSearch] = useSearchParams()

  const requested = search.get('tab')
  const [tab, setTabState] = useState(TAB_KEYS.includes(requested) ? requested : 'waiters')

  const setTab = (value) => {
    setTabState(value)
    const next = new URLSearchParams(search)
    next.set('tab', value)
    setSearch(next, { replace: true })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[30px] font-medium text-espresso">{tr('Команда')}</h1>
          <p className="mt-1 text-[13.5px] text-stone">
            {tr('Официанты на банкетах, штат ресторанов и ведомость выплат за месяц')}
          </p>
        </div>
        <Segmented value={tab} onChange={setTab} options={TABS.map(([v, l]) => [v, tr(l)])} />
      </div>

      {tab === 'waiters' && (
        <>
          <p className="text-[13.5px] text-stone">
            {tr('Один официант — один стол на весь банкет. Ставка за стол, подиум — доп. назначение. Явку отмечает администратор.')}
          </p>
          <Roster />
        </>
      )}

      {tab === 'staff' && <Employees embedded />}

      {tab === 'payroll' && (
        <div className="space-y-8">
          <Payroll embedded />
          <div className="space-y-6 border-t border-espresso/8 pt-8">
            <div>
              <p className="text-[13px] font-semibold uppercase tracking-wider text-walnut">
                {tr('Сдельные выплаты за банкеты')}
              </p>
              <p className="mt-1 text-[13.5px] text-stone">
                {tr('Официанты по сменам и повара по ставке за гостя — вторая половина месячного ФОТ')}
              </p>
            </div>
            <Payouts />
            <CookPayouts />
            <CookRates />
          </div>
        </div>
      )}
    </div>
  )
}
