const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 })
const nf2 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1, minimumFractionDigits: 0 })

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
