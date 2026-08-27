import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import Landing from '@/pages/public/Landing'

const RestaurantPage = lazy(() => import('@/pages/public/RestaurantPage'))
const BookingPage = lazy(() => import('@/pages/public/BookingPage'))
const NotFound = lazy(() => import('@/pages/public/NotFound'))

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-ivory"><div className="h-8 w-8 animate-spin border-2 border-gold border-t-transparent" /></div>}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/restaurants" element={<Navigate to="/#restaurants" replace />} />
          <Route path="/restaurants/:slug" element={<RestaurantPage />} />
          <Route path="/booking" element={<BookingPage />} />
          <Route path="/events" element={<Navigate to="/booking" replace />} />
          <Route path="/about" element={<Navigate to="/#philosophy" replace />} />
          <Route path="/contacts" element={<Navigate to="/#location" replace />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
