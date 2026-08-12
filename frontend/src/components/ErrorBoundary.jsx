import { Component } from 'react'
import { AlertTriangle } from 'lucide-react'

/*
 * Without this, a single render error blanks the whole app. Catch it, show
 * something branded, and give the user a way out that doesn't involve the
 * browser's reload button.
 */
export default class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    // Kept in the console on purpose: this is the only trace in a demo build.
    console.error('Unhandled UI error:', error, info?.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children

    return (
      <div className="flex min-h-screen items-center justify-center px-6" style={{ background: '#FAF8F3' }}>
        <div className="max-w-md text-center">
          <div
            className="mx-auto flex h-12 w-12 items-center justify-center border"
            style={{ borderColor: '#C9A84C66' }}
          >
            <AlertTriangle className="h-5 w-5" style={{ color: '#8a6d33' }} />
          </div>
          <h1 className="mt-7 font-serif text-[30px] font-medium text-[#1a1917]">Что-то пошло не так</h1>
          <div className="mx-auto mt-6 h-px w-[60px]" style={{ background: '#C9A84C' }} />
          <p className="mt-6 text-[14px] font-light leading-relaxed text-[#1a1917]/65">
            Страница не смогла отрисоваться. Попробуйте обновить — если ошибка повторится,
            вернитесь на главную.
          </p>
          <pre className="mt-6 max-h-32 overflow-auto border px-4 py-3 text-left text-[11.5px] leading-relaxed text-[#1a1917]/50" style={{ borderColor: '#C9A84C33' }}>
            {String(this.state.error?.message || this.state.error)}
          </pre>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button
              onClick={() => window.location.reload()}
              className="cursor-pointer px-7 py-3.5 text-[12px] font-semibold uppercase tracking-[0.14em] text-[#0F0F0F] transition-opacity hover:opacity-90"
              style={{ background: '#C9A84C' }}
            >
              Обновить страницу
            </button>
            <a
              href="/"
              className="cursor-pointer border px-7 py-3.5 text-[12px] font-semibold uppercase tracking-[0.14em] transition-colors hover:bg-[#C9A84C] hover:text-[#0F0F0F]"
              style={{ borderColor: '#C9A84C', color: '#8a6d33' }}
            >
              На главную
            </a>
          </div>
        </div>
      </div>
    )
  }
}
