import { PassThrough } from 'node:stream'
import { renderToPipeableStream } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import { AppRoutes } from './App'
import ErrorBoundary from './components/ErrorBoundary'
import { I18nProvider } from './lib/i18n'
import { RESTAURANTS } from './data/restaurants'

export const pages = [
  { path: '/', page: 'Landing' },
  ...RESTAURANTS.map(({ name, slug, short_description }) => ({
    page: 'RestaurantPage',
    path: `/restaurants/${slug}`,
    title: `${name} — банкетные залы · Shine project`,
    description: short_description,
  })),
  { path: '/booking', page: 'BookingPage', title: 'Бронирование зала — Shine project', description: 'Заявка на бронирование банкетного зала в Астане.' },
]

export function render(path) {
  return new Promise((resolve, reject) => {
    const stream = new PassThrough()
    let html = ''
    stream.setEncoding('utf8')
    stream.on('data', (chunk) => { html += chunk })
    stream.on('end', () => resolve(html))
    stream.on('error', reject)
    const { pipe } = renderToPipeableStream(
      <ErrorBoundary>
        <I18nProvider>
          <StaticRouter location={path}><AppRoutes /></StaticRouter>
        </I18nProvider>
      </ErrorBoundary>,
      { onAllReady: () => pipe(stream), onError: reject },
    )
  })
}
