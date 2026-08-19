import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'sonner'
import { useAuth } from '@/context/AuthContext'
import { FiltersProvider } from '@/context/FiltersContext'
import DashboardLayout from '@/layouts/DashboardLayout'
import { SearchX } from 'lucide-react'
import { Card, EmptyState, Button } from '@/components/ui'

// Public site: immersive landing + per-restaurant pages.
import Landing from '@/pages/public/Landing'
const RestaurantPage = lazy(() => import('@/pages/public/RestaurantPage'))
const NotFound = lazy(() => import('@/pages/public/NotFound'))

// Auth
const Login = lazy(() => import('@/pages/auth/Login'))
const ForgotPassword = lazy(() => import('@/pages/auth/ForgotPassword'))
const ResetPassword = lazy(() => import('@/pages/auth/ResetPassword'))

// Dashboard
const Overview = lazy(() => import('@/pages/dashboard/Overview'))
const RestaurantDashboard = lazy(() => import('@/pages/dashboard/RestaurantDashboard'))
const HallDashboard = lazy(() => import('@/pages/dashboard/HallDashboard'))
const EventPage = lazy(() => import('@/pages/dashboard/EventPage'))
const RestaurantsAdmin = lazy(() => import('@/pages/dashboard/RestaurantsAdmin'))
const EventsCrm = lazy(() => import('@/pages/dashboard/EventsCrm'))
const PaymentControl = lazy(() => import('@/pages/dashboard/PaymentControl'))
const Tasks = lazy(() => import('@/pages/dashboard/Tasks'))
const BanquetMenus = lazy(() => import('@/pages/dashboard/BanquetMenus'))
// Финансы, Склад и Команда собирают бывшие отдельные страницы вкладками;
// сами страницы остаются в кодовой базе и импортируются оттуда.
const Team = lazy(() => import('@/pages/dashboard/Team'))
const Finance = lazy(() => import('@/pages/dashboard/Finance'))
const OwnerPanel = lazy(() => import('@/pages/dashboard/OwnerPanel'))
const Sales = lazy(() => import('@/pages/dashboard/Sales'))
const Shifts = lazy(() => import('@/pages/dashboard/Shifts'))
const Pnl = lazy(() => import('@/pages/dashboard/Pnl'))
const Accounts = lazy(() => import('@/pages/dashboard/Accounts'))
const Inventory = lazy(() => import('@/pages/dashboard/Inventory'))
const Purchases = lazy(() => import('@/pages/dashboard/Purchases'))
const Suppliers = lazy(() => import('@/pages/dashboard/Suppliers'))
const MenuFoodCost = lazy(() => import('@/pages/dashboard/MenuFoodCost'))
const WriteOffs = lazy(() => import('@/pages/dashboard/WriteOffs'))
const Reports = lazy(() => import('@/pages/dashboard/Reports'))
const SettingsPage = lazy(() => import('@/pages/dashboard/Settings'))

function Protected({ children }) {
  const { user, loading } = useAuth()
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ivory">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-gold border-t-transparent" />
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  return children
}

/* An unknown /dashboard/* URL is a dead end — say so instead of spinning. */
function DashboardNotFound() {
  return (
    <Card>
      <EmptyState
        icon={SearchX}
        title="Раздел не найден"
        description="Такой страницы в системе нет. Возможно, ссылка устарела или у вас нет доступа к этому разделу."
        action={
          <Button variant="gold" onClick={() => (window.location.href = '/dashboard')}>
            К обзору
          </Button>
        }
      />
    </Card>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Toaster
        position="top-right"
        toastOptions={{
          style: { background: '#0F0F0F', color: '#F5F0E8', border: '1px solid #C9A84C55', borderRadius: 0, fontSize: 13.5 },
        }}
      />
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-ivory">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-gold border-t-transparent" />
          </div>
        }
      >
        <Routes>
          <Route path="/" element={<Landing />} />
          {/* Legacy public URLs collapse into landing sections */}
          <Route path="/restaurants" element={<Navigate to="/#restaurants" replace />} />
          <Route path="/restaurants/:slug" element={<RestaurantPage />} />
          <Route path="/events" element={<Navigate to="/#booking" replace />} />
          <Route path="/about" element={<Navigate to="/#philosophy" replace />} />
          <Route path="/contacts" element={<Navigate to="/#location" replace />} />

          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />

          <Route
            path="/dashboard"
            element={
              <Protected>
                <FiltersProvider>
                  <DashboardLayout />
                </FiltersProvider>
              </Protected>
            }
          >
            <Route index element={<Overview />} />
            <Route path="restaurants" element={<RestaurantsAdmin />} />
            <Route path="restaurants/:id" element={<RestaurantDashboard />} />
            {/* Зал — самостоятельный объект: свой календарь, журнал, экономика */}
            <Route path="restaurants/:id/halls/:hallId" element={<HallDashboard />} />
            <Route path="events" element={<EventsCrm />} />
            {/* Полный отчет банкета не помещался в модальное окно */}
            <Route path="events/:id" element={<EventPage />} />
            <Route path="payment-control" element={<PaymentControl />} />
            <Route path="tasks" element={<Tasks />} />
            <Route path="banquet-menus" element={<BanquetMenus />} />
            {/* Отчет живет в карточке мероприятия; очередь на утверждение
                и отмененные события — в панели владельца */}
            <Route path="banquet-reports" element={<Navigate to="/dashboard/owner" replace />} />
            <Route path="owner" element={<OwnerPanel />} />
            <Route path="sales" element={<Sales />} />
            <Route path="pnl" element={<Pnl />} />
            <Route path="accounts" element={<Accounts />} />
            <Route path="inventory" element={<Inventory />} />
            <Route path="purchases" element={<Purchases />} />
            <Route path="suppliers" element={<Suppliers />} />
            <Route path="menu" element={<MenuFoodCost />} />
            <Route path="write-offs" element={<WriteOffs />} />

            {/* Объединенные экраны: Финансы, Склад и Команда вместо восьми страниц */}
            <Route path="finance" element={<Finance />} />
            <Route path="team" element={<Team />} />

            {/*
             * Старые адреса живут редиректами на свою вкладку: ссылки из
             * закладок и переписки не должны упираться в «раздел не найден».
             * Сами страницы остаются в кодовой базе — они и есть содержимое
             * вкладок.
             */}
            <Route path="income" element={<Navigate to="/dashboard/finance?tab=income" replace />} />
            <Route path="expenses" element={<Navigate to="/dashboard/finance?tab=expenses" replace />} />
            <Route path="debts" element={<Navigate to="/dashboard/finance?tab=debts" replace />} />
            <Route path="cash-flow" element={<Navigate to="/dashboard/finance?tab=cash-flow" replace />} />
            <Route path="assets" element={<Navigate to="/dashboard/inventory?tab=assets" replace />} />
            <Route path="transfers" element={<Navigate to="/dashboard/inventory?tab=transfers" replace />} />
            <Route path="waiters" element={<Navigate to="/dashboard/team?tab=waiters" replace />} />
            <Route path="employees" element={<Navigate to="/dashboard/team?tab=staff" replace />} />
            <Route path="payroll" element={<Navigate to="/dashboard/team?tab=payroll" replace />} />
            {/* Кассовые смены: POS-модуль заморожен, страница вне навигации */}
            <Route path="shifts" element={<Shifts />} />
            <Route path="reports" element={<Reports />} />
            <Route path="settings" element={<SettingsPage />} />
            {/* Unknown dashboard URL: a real dead end, not a stuck skeleton */}
            <Route path="*" element={<DashboardNotFound />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
