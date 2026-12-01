import { onCLS, onINP, onLCP, onTTFB } from 'web-vitals'

export function observeVitals(initialPath) {
  // Web Vitals use the initial document URL, including during SPA navigations.
  const path = initialPath.replace(/\/$/, '') || '/'
  const route = /^\/restaurants\/(absent|diamond|qurmet)$/.test(path) ? path : ['/', '/booking'].includes(path) ? path : '/other'
  const report = ({ name, value, rating }) => {
    navigator.sendBeacon('/rum', JSON.stringify({ name, value, rating, route }))
  }
  for (const observe of [onLCP, onINP, onCLS, onTTFB]) observe(report)
}
