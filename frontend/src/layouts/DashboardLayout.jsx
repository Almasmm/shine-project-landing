import { useState, useMemo, useRef, useEffect } from 'react'
import { NavLink, Outlet, useNavigate, useLocation, Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  LayoutDashboard, Store, CalendarRange, Receipt, Banknote, ArrowDownToLine, ArrowUpFromLine,
  BarChart3, Waves, Landmark, Boxes, ShoppingCart, Truck, ChefHat, Trash2,
  Users, Wallet, Scale, FileBarChart, Bell, Settings, Search, Menu as MenuIcon,
  X, LogOut, ChevronDown, ArrowLeftRight, Check, PanelLeftClose, PanelLeft,
  Moon, Sun, Plus, CalendarDays, ClipboardList, HandCoins, ClipboardCheck, CircleDollarSign, Megaphone, Tags,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { useFilters, PRESETS } from '@/context/FiltersContext'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui'
import { useI18n, LangSwitch, tr } from '@/lib/i18n'
import { formatDateShort, formatTime } from '@/lib/format'

const NAV = [
  { divider: 'Обзор' },
  { to: '/dashboard', label: 'Обзор', icon: LayoutDashboard, end: true },
  { to: '/dashboard/owner', label: 'Панель владельца', icon: BarChart3, permission: 'view_reports' },
  { to: '/dashboard/restaurants', label: 'Рестораны', icon: Store },
  { to: '/dashboard/events', label: 'Мероприятия', icon: CalendarRange, permission: 'view_events' },
  // Новое ТЗ: жесткий контроль задатков, предоплат и наличных на руках.
  { to: '/dashboard/payment-control', label: 'Задатки и оплаты', icon: CircleDollarSign, permission: 'view_events' },
  { to: '/dashboard/tasks', label: 'Задачи от владельца', icon: ClipboardCheck, permission: 'view_events' },
  { to: '/dashboard/banquet-menus', label: 'Банкетные меню', icon: ChefHat, permission: 'view_events' },
  { to: '/dashboard/banquet-reports', label: 'Отчеты банкетов', icon: FileBarChart, permission: 'view_reports' },
  { divider: 'Финансы' },
  // POS-модуль «Продажи» заморожен: банкетный бизнес работает по броням.
  // Кассовые смены остаются как учет наличности ресторана.
  { to: '/dashboard/shifts', label: 'Кассовые смены', icon: Banknote, permission: 'view_finance' },
  { to: '/dashboard/income', label: 'Доходы', icon: ArrowDownToLine, permission: 'view_finance' },
  { to: '/dashboard/expenses', label: 'Расходы', icon: ArrowUpFromLine, permission: 'view_finance' },
  { to: '/dashboard/pnl', label: 'P&L', icon: BarChart3, permission: 'view_reports' },
  { to: '/dashboard/cash-flow', label: 'Движение денег', icon: Waves, permission: 'view_reports' },
  { to: '/dashboard/accounts', label: 'Счета', icon: Landmark, permission: 'view_finance' },
  { to: '/dashboard/debts', label: 'Задолженности', icon: Scale, permission: 'view_finance' },
  { divider: 'Операции' },
  { to: '/dashboard/inventory', label: 'Склад', icon: Boxes, permission: 'view_inventory' },
  { to: '/dashboard/purchases', label: 'Закупки', icon: ShoppingCart, permission: 'view_inventory' },
  { to: '/dashboard/transfers', label: 'Перемещения', icon: ArrowLeftRight, permission: 'view_inventory' },
  { to: '/dashboard/suppliers', label: 'Поставщики', icon: Truck, permission: 'view_inventory' },
  { to: '/dashboard/menu', label: 'Меню и Food Cost', icon: ChefHat, permission: 'view_inventory' },
  { to: '/dashboard/assets', label: 'Имущество', icon: Boxes, permission: 'view_inventory' },
  { to: '/dashboard/write-offs', label: 'Списания', icon: Trash2, permission: 'view_inventory' },
  { divider: 'Команда' },
  { to: '/dashboard/waiters', label: 'Официанты', icon: HandCoins, permission: 'view_hr' },
  { to: '/dashboard/employees', label: 'Сотрудники', icon: Users, permission: 'view_hr' },
  { to: '/dashboard/payroll', label: 'Зарплаты', icon: Wallet, permission: 'view_hr' },
  { divider: 'Управление' },
  { to: '/dashboard/reports', label: 'Отчеты', icon: FileBarChart, permission: 'view_reports' },
  { to: '/dashboard/settings', label: 'Настройки', icon: Settings },
]

export default function DashboardLayout() {
  const { t } = useI18n()
  const { user, logout, can } = useAuth()
  const { restaurantId, setRestaurantId, preset, setPreset, customRange, setCustomRange } = useFilters()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar_collapsed') === '1')
  const [dark, setDark] = useState(() => localStorage.getItem('theme') === 'dark')
  const navigate = useNavigate()
  const location = useLocation()

  // Dark mode is scoped to the dashboard: the public site always stays light.
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('theme', dark ? 'dark' : 'light')
    return () => document.documentElement.classList.remove('dark')
  }, [dark])

  useEffect(() => {
    localStorage.setItem('sidebar_collapsed', collapsed ? '1' : '0')
  }, [collapsed])

  const { data: restaurants } = useQuery({
    queryKey: ['restaurants-list'],
    queryFn: () => api.get('/restaurants').then((r) => r.data.data),
    staleTime: 5 * 60 * 1000,
  })

  const nav = useMemo(
    () => NAV.filter((item) => item.divider || !item.permission || can(item.permission)),
    [can]
  )

  const currentPage = useMemo(() => {
    const match = NAV.filter((i) => i.to).find((i) =>
      i.end ? location.pathname === i.to : location.pathname.startsWith(i.to) && i.to !== '/dashboard'
    )
    if (match) return match.label
    // Only the index route is really "Обзор" — anything else unmatched is a 404.
    return location.pathname.replace(/\/$/, '') === '/dashboard' ? 'Обзор' : 'Раздел не найден'
  }, [location.pathname])

  const sidebar = (
    <div className="flex h-full flex-col bg-[#0F0F0F] text-[#F5F0E8]">
      {/* Brand */}
      <div className={cn('flex items-center gap-2.5 px-4 pb-2 pt-5', collapsed && 'justify-center px-2')}>
        <Link to="/dashboard" className="flex h-8 w-8 shrink-0 items-center justify-center bg-[#C9A84C] font-serif text-[16px] font-medium text-[#0F0F0F]">
          S
        </Link>
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate font-serif text-[15px] uppercase" style={{ letterSpacing: '2.5px' }}>Shine project</p>
            <p className="text-[9.5px] uppercase tracking-[0.2em] text-[#847f74]">By Nurakhmetova</p>
          </div>
        )}
      </div>

      <nav className="flex-1 space-y-px overflow-y-auto overflow-x-hidden px-2.5 pb-4 pt-2">
        {nav.map((item, i) =>
          item.divider ? (
            collapsed ? (
              <div key={i} className="mx-2 my-2.5 border-t border-[#ffffff14]" />
            ) : (
              <p key={i} className="px-2.5 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-[0.13em] text-[#6e6a5f]">
                {t(item.divider)}
              </p>
            )
          ) : (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              title={collapsed ? t(item.label) : undefined}
              className={({ isActive }) =>
                cn(
                  'group relative flex items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[13px] font-medium transition-colors duration-100',
                  collapsed && 'justify-center px-0 py-2',
                  isActive
                    ? 'bg-[#ffffff12] text-[#ffffff]'
                    : 'text-[#a19d93] hover:bg-[#ffffff0a] hover:text-[#F5F0E8]'
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && <span className="absolute left-0 top-1/2 h-4 w-[2.5px] -translate-y-1/2 rounded-full bg-[#C9A84C]" />}
                  <item.icon className={cn('h-[18px] w-[18px] shrink-0', isActive ? 'text-[#C9A84C]' : 'text-[#847f74] group-hover:text-[#e0dbd0]')} />
                  {!collapsed && <span className="truncate">{t(item.label)}</span>}
                </>
              )}
            </NavLink>
          )
        )}
      </nav>

      {/* User */}
      <div className={cn('border-t border-[#ffffff14] px-3 py-3', collapsed && 'px-2')}>
        <div className={cn('flex items-center gap-2.5', collapsed && 'flex-col gap-2')}>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#ffffff1a] text-[12px] font-semibold text-[#C9A84C]">
            {user?.name?.slice(0, 1)}
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] font-medium">{user?.name}</p>
              <p className="truncate text-[11px] text-[#847f74]">{user?.position || user?.role}</p>
            </div>
          )}
          <button
            onClick={async () => {
              await logout()
              navigate('/login')
            }}
            title={tr('Выйти')}
            className="rounded-md p-1.5 text-[#847f74] transition-colors hover:bg-[#ffffff14] hover:text-[#ffffff] cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-ivory">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-30 hidden transition-[width] duration-200 lg:block',
          collapsed ? 'w-16' : 'w-60'
        )}
      >
        {sidebar}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 animate-fade-in">{sidebar}</aside>
          <button
            className="absolute right-4 top-4 rounded-full bg-[#ffffff1a] p-2 text-[#ffffff]"
            onClick={() => setMobileOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}

      <div className={cn('transition-[padding] duration-200', collapsed ? 'lg:pl-16' : 'lg:pl-60')}>
        <Header
          page={currentPage}
          restaurants={restaurants || []}
          restaurantId={restaurantId}
          setRestaurantId={setRestaurantId}
          preset={preset}
          setPreset={setPreset}
          customRange={customRange}
          setCustomRange={setCustomRange}
          onMenu={() => setMobileOpen(true)}
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((c) => !c)}
          dark={dark}
          onToggleDark={() => setDark((d) => !d)}
          can={can}
        />
        <main className="mx-auto max-w-[1480px] px-4 py-5 sm:px-6 lg:px-7">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ Header - */
function Header({ page, restaurants, restaurantId, setRestaurantId, preset, setPreset, customRange, setCustomRange, onMenu, collapsed, onToggleCollapse, dark, onToggleDark, can }) {
  const { t } = useI18n()
  return (
    <header className="sticky top-0 z-20 border-b border-espresso/8 bg-ivory/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1480px] flex-wrap items-center gap-2 px-4 py-2.5 sm:px-6 lg:px-7">
        <button onClick={onMenu} className="rounded-md p-2 text-espresso hover:bg-cream lg:hidden cursor-pointer">
          <MenuIcon className="h-5 w-5" />
        </button>
        <button
          onClick={onToggleCollapse}
          title={collapsed ? 'Развернуть меню' : 'Свернуть меню'}
          className="hidden rounded-md p-2 text-stone transition-colors hover:bg-cream hover:text-espresso lg:block cursor-pointer"
        >
          {collapsed ? <PanelLeft className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>

        <span className="hidden text-[13.5px] font-semibold tracking-[-0.01em] text-espresso md:block">{t(page)}</span>

        <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
          <RestaurantSelector restaurants={restaurants} value={restaurantId} onChange={setRestaurantId} />
          <PeriodSelector preset={preset} setPreset={setPreset} customRange={customRange} setCustomRange={setCustomRange} />
          <div className="mx-1 hidden h-5 w-px bg-espresso/10 sm:block" />
          <LangSwitch className="hidden sm:inline-flex" />
          <QuickCreate can={can} />
          <GlobalSearch />
          <NotificationBell />
          <button
            onClick={onToggleDark}
            title={dark ? 'Светлая тема' : 'Темная тема'}
            className="cursor-pointer rounded-md p-2 text-stone transition-colors hover:bg-cream hover:text-espresso"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </header>
  )
}

function Dropdown({ trigger, children, width = 'w-64', align = 'left' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  return (
    <div className="relative" ref={ref}>
      <div onClick={() => setOpen((o) => !o)}>{trigger(open)}</div>
      {open && (
        <div
          className={cn(
            'absolute z-40 mt-1.5 max-h-[70vh] overflow-y-auto rounded-lg bg-white py-1 shadow-pop animate-fade-up',
            width,
            align === 'right' ? 'right-0' : 'left-0'
          )}
          onClick={() => setOpen(false)}
        >
          {children}
        </div>
      )}
    </div>
  )
}

function RestaurantSelector({ restaurants, value, onChange }) {
  const { t } = useI18n()
  const current = value === 'all' ? null : restaurants.find((r) => String(r.id) === String(value))
  return (
    <Dropdown
      width="w-72"
      align="right"
      trigger={(open) => (
        <button className="flex h-8 cursor-pointer items-center gap-2 rounded-md border border-sand bg-white px-2.5 text-[12.5px] font-medium text-espresso transition-colors hover:border-stone/50">
          {current ? (
            <img src={current.cover_image} alt="" className="h-4.5 w-4.5 rounded object-cover" />
          ) : (
            <Store className="h-3.5 w-3.5 text-gold" />
          )}
          <span className="max-w-[130px] truncate">{current ? current.name : t('Все рестораны')}</span>
          <ChevronDown className={cn('h-3 w-3 text-stone transition-transform', open && 'rotate-180')} />
        </button>
      )}
    >
      <MenuItemBtn active={value === 'all'} onClick={() => onChange('all')}>
        <span className="flex items-center gap-2.5">
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-cream"><Store className="h-3.5 w-3.5 text-gold" /></span>
          {t('Все рестораны')}
        </span>
      </MenuItemBtn>
      <div className="my-1 border-t border-espresso/6" />
      {restaurants.map((r) => (
        <MenuItemBtn key={r.id} active={String(value) === String(r.id)} onClick={() => onChange(String(r.id))}>
          <span className="flex min-w-0 items-center gap-2.5">
            <img src={r.cover_image} alt="" className="h-6 w-6 shrink-0 rounded-md object-cover" />
            <span className="min-w-0">
              <span className="block truncate">{r.name}</span>
              <span className="block truncate text-[11px] font-normal text-mist">{r.district}</span>
            </span>
          </span>
        </MenuItemBtn>
      ))}
    </Dropdown>
  )
}

function PeriodSelector({ preset, setPreset, customRange, setCustomRange }) {
  const { t } = useI18n()
  const label = PRESETS.find((p) => p.value === preset)?.label
  return (
    <Dropdown
      width="w-72"
      align="right"
      trigger={(open) => (
        <button className="flex h-8 cursor-pointer items-center gap-2 rounded-md border border-sand bg-white px-2.5 text-[12.5px] font-medium text-espresso transition-colors hover:border-stone/50">
          <CalendarDays className="h-3.5 w-3.5 text-gold" />
          {t(label)}
          <ChevronDown className={cn('h-3 w-3 text-stone transition-transform', open && 'rotate-180')} />
        </button>
      )}
    >
      <div className="grid grid-cols-2 gap-0.5 p-1">
        {PRESETS.filter((p) => p.value !== 'custom').map((p) => (
          <button
            key={p.value}
            onClick={() => setPreset(p.value)}
            className={cn(
              'cursor-pointer rounded-md px-2.5 py-1.5 text-left text-[12.5px] transition-colors hover:bg-cream',
              preset === p.value ? 'bg-champagne font-semibold text-espresso' : 'text-walnut'
            )}
          >
            {t(p.label)}
          </button>
        ))}
      </div>
      <div className="my-1 border-t border-espresso/6" />
      <div className="space-y-2 px-3 py-2" onClick={(e) => e.stopPropagation()}>
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-stone">{t('Свой период')}</p>
        <div className="flex items-center gap-1.5">
          <Input
            type="date"
            className="h-8 text-[12px]"
            value={customRange.from}
            onChange={(e) => setCustomRange((r) => ({ ...r, from: e.target.value }))}
          />
          <Input
            type="date"
            className="h-8 text-[12px]"
            value={customRange.to}
            onChange={(e) => setCustomRange((r) => ({ ...r, to: e.target.value }))}
          />
        </div>
        <button
          className="w-full cursor-pointer rounded-md bg-espresso py-1.5 text-[12px] font-medium text-ivory hover:opacity-90 disabled:opacity-50"
          disabled={!customRange.from || !customRange.to}
          onClick={() => setPreset('custom')}
        >
          {t('Применить')}
        </button>
      </div>
    </Dropdown>
  )
}

function MenuItemBtn({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-left text-[13px] transition-colors hover:bg-cream',
        active ? 'font-semibold text-espresso' : 'text-walnut'
      )}
    >
      {children}
      {active && <Check className="h-3.5 w-3.5 shrink-0 text-gold" />}
    </button>
  )
}

/* ---------------------------------------------------------- Quick create --- */
function QuickCreate({ can }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const items = [
    ['Расход', '/dashboard/expenses', ArrowUpFromLine, 'view_finance'],
    ['Закупка', '/dashboard/purchases', ShoppingCart, 'manage_inventory'],
    ['Списание', '/dashboard/write-offs', Trash2, 'manage_inventory'],
    ['Мероприятие', '/dashboard/events', CalendarRange, 'manage_events'],
    ['Платеж по долгу', '/dashboard/debts', HandCoins, 'manage_finance'],
    ['Инвентаризация', '/dashboard/inventory', ClipboardList, 'manage_inventory'],
  ].filter(([, , , perm]) => !perm || can(perm))

  if (!items.length) return null

  return (
    <Dropdown
      width="w-56"
      align="right"
      trigger={() => (
        <button className="flex h-8 cursor-pointer items-center gap-1 rounded-md bg-espresso px-2.5 text-[12.5px] font-medium text-ivory transition-opacity hover:opacity-90">
          <Plus className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">{t('Создать')}</span>
        </button>
      )}
    >
      {items.map(([label, href, Icon]) => (
        <button
          key={label}
          onClick={() => navigate(href)}
          className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-1.5 text-left text-[13px] text-walnut transition-colors hover:bg-cream hover:text-espresso"
        >
          <Icon className="h-4 w-4 text-stone" />
          {t(label)}
        </button>
      ))}
    </Dropdown>
  )
}

/* --------------------------------------------------------------- Search ---- */
function GlobalSearch() {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const navigate = useNavigate()

  useEffect(() => {
    const handler = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((o) => !o)
      }
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const ACTIONS = [
    ['Создать расход', '/dashboard/expenses'],
    ['Создать закупку', '/dashboard/purchases'],
    ['Новое списание', '/dashboard/write-offs'],
    ['Открыть P&L', '/dashboard/pnl'],
    ['Прогноз денег', '/dashboard/cash-flow'],
    ['Кассовые смены', '/dashboard/shifts'],
    ['Инвентаризация', '/dashboard/inventory'],
    ['Мероприятия', '/dashboard/events'],
  ]

  const { data, isFetching } = useQuery({
    queryKey: ['search', q],
    queryFn: () => api.get('/search', { params: { q } }).then((r) => r.data.data),
    enabled: q.length >= 2,
    staleTime: 30000,
  })

  const sections = [
    ['restaurants', 'Рестораны', (i) => i.name, () => '/dashboard/restaurants'],
    ['events', 'Мероприятия', (i) => `${i.public_id} · ${i.customer?.name ?? ''}`, () => '/dashboard/events'],
    ['employees', 'Сотрудники', (i) => i.name, () => '/dashboard/employees'],
    ['suppliers', 'Поставщики', (i) => i.name, () => '/dashboard/suppliers'],
    ['products', 'Склад', (i) => `${i.name} (${i.sku})`, () => '/dashboard/inventory'],
    ['purchases', 'Закупки', (i) => i.number, () => '/dashboard/purchases'],
    ['transactions', 'Операции', (i) => `${i.description ?? i.type} · ${i.date}`, () => '/dashboard/expenses'],
  ]

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title={tr('Поиск (Ctrl+K)')}
        className="flex h-8 cursor-pointer items-center gap-1.5 rounded-md p-2 text-stone transition-colors hover:bg-cream hover:text-espresso"
      >
        <Search className="h-4 w-4" />
        <kbd className="hidden rounded border border-sand bg-white px-1 py-px text-[10px] font-semibold text-mist xl:inline">⌘K</kbd>
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-ink/40 p-4 pt-[14vh] backdrop-blur-[1px]" onClick={() => setOpen(false)}>
          <div className="w-full max-w-xl overflow-hidden rounded-xl bg-white shadow-modal animate-fade-up" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 border-b border-espresso/8 px-4 py-3">
              <Search className="h-4 w-4 text-stone" />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t('Найти или перейти...')}
                className="flex-1 bg-transparent text-[14px] text-espresso outline-none placeholder:text-mist"
              />
              {isFetching ? (
                <span className="text-[11px] text-mist">{t('поиск…')}</span>
              ) : (
                <kbd className="rounded border border-sand px-1.5 py-0.5 text-[10px] text-mist">esc</kbd>
              )}
            </div>
            <div className="max-h-[46vh] overflow-y-auto p-1.5">
              {q.length < 2 ? (
                <div>
                  <p className="px-3 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-mist">{t('Быстрые действия')}</p>
                  {ACTIONS.filter(([label]) => !q || label.toLowerCase().includes(q.toLowerCase())).map(([label, href]) => (
                    <button
                      key={href + label}
                      onClick={() => { setOpen(false); navigate(href) }}
                      className="w-full cursor-pointer rounded-md px-3 py-1.5 text-left text-[13px] text-walnut hover:bg-cream hover:text-espresso"
                    >
                      {t(label)}
                    </button>
                  ))}
                </div>
              ) : (
                sections.map(([key, title, render, href]) => {
                  const items = data?.[key] || []
                  if (!items.length) return null
                  return (
                    <div key={key} className="mb-1">
                      <p className="px-3 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-mist">{t(title)}</p>
                      {items.map((item) => (
                        <button
                          key={item.id}
                          onClick={() => {
                            setOpen(false)
                            navigate(href(item))
                          }}
                          className="w-full cursor-pointer rounded-md px-3 py-1.5 text-left text-[13px] text-walnut hover:bg-cream hover:text-espresso"
                        >
                          {render(item)}
                        </button>
                      ))}
                    </div>
                  )
                })
              )}
              {q.length >= 2 && data && !sections.some(([key]) => data[key]?.length) && (
                <p className="px-4 py-8 text-center text-[13px] text-stone">{t('Ничего не найдено')}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

/* -------------------------------------------------------- Notifications ---- */
function NotificationBell() {
  const { t } = useI18n()
  const qc = useQueryClient()
  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.get('/notifications').then((r) => r.data),
    refetchInterval: 60000,
  })

  const unread = data?.unread_count || 0

  return (
    <Dropdown
      align="right"
      width="w-96"
      trigger={() => (
        <button className="relative cursor-pointer rounded-md p-2 text-stone transition-colors hover:bg-cream hover:text-espresso">
          <Bell className="h-4 w-4" />
          {unread > 0 && (
            <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-loss px-1 text-[9.5px] font-bold text-[#ffffff]">
              {unread}
            </span>
          )}
        </button>
      )}
    >
      <div className="flex items-center justify-between px-4 py-2">
        <p className="text-[13px] font-semibold text-espresso">{t('Уведомления')}</p>
        {unread > 0 && (
          <button
            className="cursor-pointer text-[12px] font-medium text-gold-dark hover:underline"
            onClick={async (e) => {
              e.stopPropagation()
              await api.post('/notifications/read-all')
              qc.invalidateQueries({ queryKey: ['notifications'] })
            }}
          >
            {t('Прочитать все')}
          </button>
        )}
      </div>
      <div className="border-t border-espresso/6">
        {(data?.data || []).slice(0, 8).map((n) => (
          <div key={n.id} className={cn('border-b border-espresso/5 px-4 py-2.5', !n.read_at && 'bg-warn-soft/40')}>
            <p className="text-[12.5px] font-semibold text-espresso">{n.title}</p>
            {n.message && <p className="mt-0.5 text-[12px] leading-relaxed text-stone">{n.message}</p>}
            <p className="mt-1 text-[10.5px] text-mist">
              {formatDateShort(n.created_at)} · {formatTime(n.created_at?.slice(11))}
            </p>
          </div>
        ))}
        {!data?.data?.length && <p className="px-4 py-8 text-center text-[12.5px] text-stone">{t('Уведомлений нет')}</p>}
      </div>
    </Dropdown>
  )
}
