const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 })
const nf2 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1, minimumFractionDigits: 0 })

/** ₸ 12 450 000 */
export function money(value, { compact = false, sign = false } = {}) {
  const v = Number(value ?? 0)
  const abs = Math.abs(v)
  const prefix = sign && v > 0 ? '+' : v < 0 ? '−' : ''
  if (compact) {
    if (abs >= 1_000_000_000) return `${prefix}${nf2.format(abs / 1_000_000_000)} млрд ₸`
    if (abs >= 1_000_000) return `${prefix}${nf2.format(abs / 1_000_000)} млн ₸`
    if (abs >= 10_000) return `${prefix}${nf.format(Math.round(abs / 1000))} тыс ₸`
  }
  return `${prefix}${nf.format(abs)} ₸`
}

export function number(value) {
  return nf.format(Number(value ?? 0))
}

export function pct(value, { sign = false } = {}) {
  const v = Number(value ?? 0)
  const prefix = sign && v > 0 ? '+' : ''
  return `${prefix}${nf2.format(v)}%`
}

export function formatDate(value, opts = {}) {
  if (!value) return '—'
  const d = typeof value === 'string' ? new Date(value.slice(0, 10) + 'T00:00:00') : value
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', ...opts })
}

export function formatDateShort(value) {
  if (!value) return '—'
  const d = new Date(String(value).slice(0, 10) + 'T00:00:00')
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
}

export function formatTime(value) {
  if (!value) return '—'
  return String(value).slice(0, 5)
}

/** Percent change between current and previous, null-safe. */
export function delta(current, previous) {
  const prev = Number(previous ?? 0)
  if (!prev) return null
  return ((Number(current ?? 0) - prev) / Math.abs(prev)) * 100
}
