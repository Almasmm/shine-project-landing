import { Component } from 'react'
import { AlertTriangle } from 'lucide-react'

export default class ErrorBoundary extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) { return { error } }
  componentDidCatch(error, info) { console.error('Unhandled UI error:', error, info?.componentStack) }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex min-h-screen items-center justify-center bg-ivory px-6">
        <div className="max-w-md border border-sand bg-white p-8 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-loss" />
          <h1 className="mt-4 font-serif text-2xl text-espresso">Не удалос открыть страницу</h1>
          <p className="mt-2 text-sm text-stone">Обновите страницу или попробуйте позже.</p>
          <button className="mt-6 bg-gold px-5 py-2 text-sm text-ink" onClick={() => window.location.reload()}>Обновить</button>
        </div>
      </div>
    )
  }
}
