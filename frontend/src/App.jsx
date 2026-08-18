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
const RestaurantsAdmin = lazy(() => import('@/pages/dashboard/RestaurantsAdmin'))
const EventsCrm = lazy(() => import('@/pages/dashboard/EventsCrm'))
const PaymentControl = lazy(() => import('@/pages/dashboard/PaymentControl'))
const Tasks = lazy(() => import('@/pages/dashboard/Tasks'))
const BanquetMenus = lazy(() => import('@/pages/dashboard/BanquetMenus'))
const BanquetReports = lazy(() => import('@/pages/dashboard/BanquetReports'))
const Waiters = lazy(() => import('@/pages/dashboard/Waiters'))
const OwnerPanel = lazy(() => import('@/pages/dashboard/OwnerPanel'))
const Assets = lazy(() => import('@/pages/dashboard/Assets'))
const Sales = lazy(() => import('@/pages/dashboard/Sales'))
const Shifts = lazy(() => import('@/pages/dashboard/Shifts'))
const Income = lazy(() => import('@/pages/dashboard/Income'))
const Expenses = lazy(() => import('@/pages/dashboard/Expenses'))
const Pnl = lazy(() => import('@/pages/dashboard/Pnl'))
const CashFlow = lazy(() => import('@/pages/dashboard/CashFlow'))
const Accounts = lazy(() => import('@/pages/dashboard/Accounts'))
const Debts = lazy(() => import('@/pages/dashboard/Debts'))
const Inventory = lazy(() => import('@/pages/dashboard/Inventory'))
const Purchases = lazy(() => import('@/pages/dashboard/Purchases'))
const Transfers = lazy(() => import('@/pages/dashboard/Transfers'))
const Suppliers = lazy(() => import('@/pages/dashboard/Suppliers'))
const MenuFoodCost = lazy(() => import('@/pages/dashboard/MenuFoodCost'))
const WriteOffs = lazy(() => import('@/pages/dashboard/WriteOffs'))
const Employees = lazy(() => import('@/pages/dashboard/Employees'))
const Payroll = lazy(() => import('@/pages/dashboard/Payroll'))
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
            <Route path="events" element={<EventsCrm />} />
            <Route path="payment-control" element={<PaymentControl />} />
            <Route path="tasks" element={<Tasks />} />
            <Route path="banquet-menus" element={<BanquetMenus />} />
            <Route path="banquet-reports" element={<BanquetReports />} />
            <Route path="waiters" element={<Waiters />} />
            <Route path="owner" element={<OwnerPanel />} />
            <Route path="assets" element={<Assets />} />
            <Route path="sales" element={<Sales />} />
            <Route path="shifts" element={<Shifts />} />
            <Route path="income" element={<Income />} />
            <Route path="expenses" element={<Expenses />} />
            <Route path="pnl" element={<Pnl />} />
            <Route path="cash-flow" element={<CashFlow />} />
            <Route path="accounts" element={<Accounts />} />
            <Route path="debts" element={<Debts />} />
            <Route path="inventory" element={<Inventory />} />
            <Route path="purchases" element={<Purchases />} />
            <Route path="transfers" element={<Transfers />} />
            <Route path="suppliers" element={<Suppliers />} />
            <Route path="menu" element={<MenuFoodCost />} />
            <Route path="write-offs" element={<WriteOffs />} />
            <Route path="employees" element={<Employees />} />
            <Route path="payroll" element={<Payroll />} />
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
