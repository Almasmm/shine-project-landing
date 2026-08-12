import { useState, useMemo, useRef, useEffect } from 'react'
import { NavLink, Outlet, useNavigate, Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  LayoutDashboard, Store, CalendarRange, Receipt, ArrowDownToLine, ArrowUpFromLine,
  BarChart3, Waves, Landmark, Boxes, ShoppingCart, Truck, ChefHat, Trash2,
  Users, Wallet, Scale, FileBarChart, Bell, Settings, Search, Menu as MenuIcon,
  X, LogOut, ChevronDown, ArrowLeftRight, Check,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { useFilters, PRESETS } from '@/context/FiltersContext'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui'
import { formatDateShort, formatTime } from '@/lib/format'

const NAV = [
  { to: '/dashboard', label: 'Обзор', icon: LayoutDashboard, end: true },
  { to: '/dashboard/restaurants', label: 'Рестораны', icon: Store },
  { to: '/dashboard/events', label: 'Мероприятия', icon: CalendarRange, permission: 'view_events' },
  { divider: 'Финансы' },
  { to: '/dashboard/sales', label: 'Продажи', icon: Receipt, permission: 'view_finance' },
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
  { to: '/dashboard/write-offs', label: 'Списания', icon: Trash2, permission: 'view_inventory' },
  { divider: 'Команда' },
  { to: '/dashboard/employees', label: 'Сотрудники', icon: Users, permission: 'view_hr' },
  { to: '/dashboard/payroll', label: 'Зарплаты', icon: Wallet, permission: 'view_hr' },
  { divider: 'Система' },
  { to: '/dashboard/reports', label: 'Отчеты', icon: FileBarChart, permission: 'view_reports' },
  { to: '/dashboard/settings', label: 'Настройки', icon: Settings },
]

export default function DashboardLayout() {
  const { user, logout, can } = useAuth()
  const { restaurantId, setRestaurantId, preset, setPreset, customRange, setCustomRange } = useFilters()
  const [mobileOpen, setMobileOpen] = useState(false)
  const navigate = useNavigate()

  const { data: restaurants } = useQuery({
    queryKey: ['restaurants-list'],
    queryFn: () => api.get('/restaurants').then((r) => r.data.data),
    staleTime: 5 * 60 * 1000,
  })

  const nav = useMemo(
    () => NAV.filter((item) => item.divider || !item.permission || can(item.permission)),
    [can]
  )

  const sidebar = (
    <div className="flex h-full flex-col bg-charcoal text-ivory">
      <Link to="/dashboard" className="flex items-center gap-3 px-6 py-6">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gold font-serif text-lg font-semibold text-white">
          M
        </span>
        <div>
          <p className="font-serif text-[17px] font-semibold tracking-wide">Maison Group</p>
          <p className="text-[11px] uppercase tracking-[0.18em] text-mist">Management</p>
        </div>
      </Link>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-6">
        {nav.map((item, i) =>
          item.divider ? (
            <p key={i} className="px-3 pb-1 pt-5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-mist/70">
              {item.divider}
            </p>
          ) : (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors',
                  isActive ? 'bg-gold/15 text-gold-light' : 'text-ivory/70 hover:bg-white/5 hover:text-ivory'
                )
              }
            >
              <item.icon className="h-4.5 w-4.5 shrink-0" />
              {item.label}
            </NavLink>
          )
        )}
      </nav>

      <div className="border-t border-white/10 px-4 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gold/20 text-[13px] font-semibold text-gold-light">
            {user?.name?.slice(0, 1)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-medium">{user?.name}</p>
            <p className="truncate text-[11.5px] text-mist">{user?.position || user?.role}</p>
          </div>
          <button
            onClick={async () => {
              await logout()
              navigate('/login')
            }}
            title="Выйти"
            className="rounded-lg p-2 text-mist transition-colors hover:bg-white/10 hover:text-ivory cursor-pointer"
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
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{sidebar}</aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/60" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 animate-fade-in">{sidebar}</aside>
          <button
            className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-ivory"
            onClick={() => setMobileOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}

      <div className="lg:pl-64">
        <Header
          restaurants={restaurants || []}
          restaurantId={restaurantId}
          setRestaurantId={setRestaurantId}
          preset={preset}
          setPreset={setPreset}
          customRange={customRange}
          setCustomRange={setCustomRange}
          onMenu={() => setMobileOpen(true)}
        />
        <main className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ Header - */
function Header({ restaurants, restaurantId, setRestaurantId, preset, setPreset, customRange, setCustomRange, onMenu }) {
  return (
    <header className="sticky top-0 z-20 border-b border-espresso/8 bg-ivory/90 backdrop-blur">
      <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-2 px-4 py-3 sm:px-6 lg:px-8">
        <button onClick={onMenu} className="rounded-lg p-2 text-espresso hover:bg-cream lg:hidden cursor-pointer">
          <MenuIcon className="h-5 w-5" />
        </button>

        <RestaurantSelector restaurants={restaurants} value={restaurantId} onChange={setRestaurantId} />
        <PeriodSelector preset={preset} setPreset={setPreset} customRange={customRange} setCustomRange={setCustomRange} />

        <div className="ml-auto flex items-center gap-1.5">
          <GlobalSearch />
          <NotificationBell />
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
            'absolute z-40 mt-2 max-h-[70vh] overflow-y-auto rounded-xl border border-espresso/10 bg-white py-1.5 shadow-modal animate-fade-in',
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
  const current = value === 'all' ? null : restaurants.find((r) => String(r.id) === String(value))
  return (
    <Dropdown
      trigger={(open) => (
        <button className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-espresso/15 bg-white px-3.5 text-[13.5px] font-medium text-espresso transition-colors hover:border-espresso/30">
          <Store className="h-4 w-4 text-gold" />
          <span className="max-w-[160px] truncate">{current ? current.name : 'Все рестораны'}</span>
          <ChevronDown className={cn('h-3.5 w-3.5 text-stone transition-transform', open && 'rotate-180')} />
        </button>
      )}
    >
      <MenuItemBtn active={value === 'all'} onClick={() => onChange('all')}>
        Все рестораны
      </MenuItemBtn>
      <div className="my-1 border-t border-espresso/8" />
      {restaurants.map((r) => (
        <MenuItemBtn key={r.id} active={String(value) === String(r.id)} onClick={() => onChange(String(r.id))}>
          {r.name}
        </MenuItemBtn>
      ))}
    </Dropdown>
  )
}

function PeriodSelector({ preset, setPreset, customRange, setCustomRange }) {
  const label = PRESETS.find((p) => p.value === preset)?.label
  return (
    <Dropdown
      width="w-72"
      trigger={(open) => (
        <button className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-espresso/15 bg-white px-3.5 text-[13.5px] font-medium text-espresso transition-colors hover:border-espresso/30">
          <CalendarRange className="h-4 w-4 text-gold" />
          {label}
          <ChevronDown className={cn('h-3.5 w-3.5 text-stone transition-transform', open && 'rotate-180')} />
        </button>
      )}
    >
      {PRESETS.filter((p) => p.value !== 'custom').map((p) => (
        <MenuItemBtn key={p.value} active={preset === p.value} onClick={() => setPreset(p.value)}>
          {p.label}
        </MenuItemBtn>
      ))}
      <div className="my-1 border-t border-espresso/8" />
      <div className="space-y-2 px-3 py-2" onClick={(e) => e.stopPropagation()}>
        <p className="text-[12px] font-semibold uppercase tracking-wide text-stone">Свой период</p>
        <div className="flex items-center gap-2">
          <Input
            type="date"
            className="h-8 text-[12.5px]"
            value={customRange.from}
            onChange={(e) => setCustomRange((r) => ({ ...r, from: e.target.value }))}
          />
          <Input
            type="date"
            className="h-8 text-[12.5px]"
            value={customRange.to}
            onChange={(e) => setCustomRange((r) => ({ ...r, to: e.target.value }))}
          />
        </div>
        <button
          className="w-full cursor-pointer rounded-lg bg-espresso py-1.5 text-[12.5px] font-medium text-ivory hover:bg-charcoal disabled:opacity-50"
          disabled={!customRange.from || !customRange.to}
          onClick={() => setPreset('custom')}
        >
          Применить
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
        'flex w-full cursor-pointer items-center justify-between px-3.5 py-2 text-left text-[13.5px] transition-colors hover:bg-cream',
        active ? 'font-semibold text-gold-dark' : 'text-espresso'
      )}
    >
      {children}
      {active && <Check className="h-3.5 w-3.5" />}
    </button>
  )
}

/* --------------------------------------------------------------- Search ---- */
function GlobalSearch() {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const navigate = useNavigate()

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
        className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-espresso/15 bg-white px-3 text-[13px] text-stone transition-colors hover:border-espresso/30"
      >
        <Search className="h-4 w-4" />
        <span className="hidden md:inline">Поиск...</span>
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-ink/50 p-4 pt-[12vh]" onClick={() => setOpen(false)}>
          <div className="w-full max-w-xl rounded-2xl bg-white shadow-modal animate-fade-up" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 border-b border-espresso/10 px-5 py-3.5">
              <Search className="h-4.5 w-4.5 text-stone" />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Ресторан, сотрудник, поставщик, продукт, заявка..."
                className="flex-1 bg-transparent text-[15px] text-espresso outline-none placeholder:text-mist"
              />
              {isFetching && <span className="text-[12px] text-mist">поиск…</span>}
            </div>
            <div className="max-h-[50vh] overflow-y-auto p-2">
              {q.length < 2 ? (
                <p className="px-4 py-8 text-center text-[13.5px] text-stone">Введите минимум 2 символа</p>
              ) : (
                sections.map(([key, title, render, href]) => {
                  const items = data?.[key] || []
                  if (!items.length) return null
                  return (
                    <div key={key} className="mb-1">
                      <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-mist">{title}</p>
                      {items.map((item) => (
                        <button
                          key={item.id}
                          onClick={() => {
                            setOpen(false)
                            navigate(href(item))
                          }}
                          className="w-full cursor-pointer rounded-lg px-3 py-2 text-left text-[13.5px] text-espresso hover:bg-cream"
                        >
                          {render(item)}
                        </button>
                      ))}
                    </div>
                  )
                })
              )}
              {q.length >= 2 && data && !sections.some(([key]) => data[key]?.length) && (
                <p className="px-4 py-8 text-center text-[13.5px] text-stone">Ничего не найдено</p>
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
        <button className="relative cursor-pointer rounded-lg border border-espresso/15 bg-white p-2 text-espresso transition-colors hover:border-espresso/30">
          <Bell className="h-4.5 w-4.5" />
          {unread > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-loss px-1 text-[10px] font-bold text-white">
              {unread}
            </span>
          )}
        </button>
      )}
    >
      <div className="flex items-center justify-between px-4 py-2">
        <p className="text-[13.5px] font-semibold text-espresso">Уведомления</p>
        {unread > 0 && (
          <button
            className="cursor-pointer text-[12.5px] font-medium text-gold-dark hover:underline"
            onClick={async (e) => {
              e.stopPropagation()
              await api.post('/notifications/read-all')
              qc.invalidateQueries({ queryKey: ['notifications'] })
            }}
          >
            Прочитать все
          </button>
        )}
      </div>
      <div className="border-t border-espresso/8">
        {(data?.data || []).slice(0, 8).map((n) => (
          <div key={n.id} className={cn('border-b border-espresso/5 px-4 py-3', !n.read_at && 'bg-warn-soft/40')}>
            <p className="text-[13px] font-semibold text-espresso">{n.title}</p>
            {n.message && <p className="mt-0.5 text-[12.5px] leading-relaxed text-stone">{n.message}</p>}
            <p className="mt-1 text-[11px] text-mist">
              {formatDateShort(n.created_at)} · {formatTime(n.created_at?.slice(11))}
            </p>
          </div>
        ))}
        {!data?.data?.length && <p className="px-4 py-8 text-center text-[13px] text-stone">Уведомлений нет</p>}
      </div>
    </Dropdown>
  )
}
