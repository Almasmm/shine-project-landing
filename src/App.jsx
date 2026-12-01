import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

const Landing = lazy(() => import('@/pages/public/Landing'))

const RestaurantPage = lazy(() => import('@/pages/public/RestaurantPage'))
const BookingPage = lazy(() => import('@/pages/public/BookingPage'))
const NotFound = lazy(() => import('@/pages/public/NotFound'))

export function AppRoutes() {
  return (
    <Suspense fallback={
      <div className="route-skeleton" role="status" aria-label="Загрузка страницы">
        <span /><span /><span />
      </div>
    }>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/restaurants" element={<Navigate to="/#restaurants" replace />} />
        <Route path="/restaurants/:slug" element={<RestaurantPage />} />
        <Route path="/booking" element={<BookingPage />} />
        <Route path="/events" element={<Navigate to="/booking" replace />} />
        <Route path="/about" element={<Navigate to="/#restaurants" replace />} />
        <Route path="/contacts" element={<Navigate to="/#location" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  )
}

export default function App() {
  return <BrowserRouter><AppRoutes /></BrowserRouter>
}
