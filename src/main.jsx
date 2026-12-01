import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { I18nProvider } from '@/lib/i18n'
import ErrorBoundary from '@/components/ErrorBoundary'
import App from './App.jsx'
import '@fontsource-variable/cormorant-garamond/wght.css'
import '@fontsource-variable/cormorant-garamond/wght-italic.css'
import '@fontsource-variable/inter/wght.css'
import './index.css'

const root = document.getElementById('root')
const app = (
  <StrictMode>
    <ErrorBoundary>
      <I18nProvider><App /></I18nProvider>
    </ErrorBoundary>
  </StrictMode>
)

const prerendered = root.dataset.prerendered
if (prerendered === (window.location.pathname.replace(/\/$/, '') || '/') && !window.location.search) {
  hydrateRoot(root, app)
} else {
  createRoot(root).render(app)
}

if (import.meta.env.VITE_RUM === '1') {
  const initialPath = window.location.pathname
  const startMetrics = () => {
    const start = () => import('./lib/rum.js').then(({ observeVitals }) => observeVitals(initialPath)).catch(() => {})
    if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 2000 })
    else setTimeout(start, 0)
  }
  if (document.readyState === 'complete') startMetrics()
  else window.addEventListener('load', startMetrics, { once: true })
}
