import { TrendingUp, TrendingDown, Minus } from 'lucide-react'
import { Card, Skeleton } from '@/components/ui'
import { money, number, pct, delta } from '@/lib/format'
import { cn } from '@/lib/utils'

/* --------------------------------------------------------------- KpiCard --- */
export function KpiCard({ label, value, previous, format = 'money', invert = false, loading }) {
  if (loading) {
    return (
      <Card className="p-5">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-3 h-8 w-36" />
        <Skeleton className="mt-2 h-4 w-28" />
      </Card>
    )
  }

  const d = delta(value, previous)
  const positive = d !== null && (invert ? d < 0 : d > 0)
  const negative = d !== null && (invert ? d > 0 : d < 0)
  const fmt = format === 'money' ? (v) => money(v, { compact: true }) : format === 'number' ? number : (v) => pct(v)

  return (
    <Card className="p-5 transition-shadow hover:shadow-card-hover">
      <p className="text-[12.5px] font-medium uppercase tracking-wider text-stone">{label}</p>
      <p className="tabular-nums mt-2 font-sans text-[26px] font-bold leading-none text-espresso">
        {fmt(value)}
      </p>
      <div className="mt-2.5 flex items-center gap-1.5 text-[12.5px]">
        {d === null ? (
          <span className="flex items-center gap-1 text-mist">
            <Minus className="h-3.5 w-3.5" /> нет данных за прошлый период
          </span>
        ) : (
          <>
            <span
              className={cn(
                'flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold',
                positive && 'bg-profit-soft text-profit',
                negative && 'bg-loss-soft text-loss',
                !positive && !negative && 'bg-cream text-stone'
              )}
            >
              {d > 0 ? <TrendingUp className="h-3 w-3" /> : d < 0 ? <TrendingDown className="h-3 w-3" /> : null}
              {pct(Math.abs(d))}
            </span>
            <span className="text-mist">vs прошлый период</span>
          </>
        )}
      </div>
    </Card>
  )
}

/* ------------------------------------------------------------- ChartCard --- */
export function ChartCard({ title, subtitle, action, children, className, loading, height = 320 }) {
  return (
    <Card className={cn('flex flex-col', className)}>
      <div className="flex flex-wrap items-start justify-between gap-3 px-6 pt-5">
        <div>
          <h3 className="font-sans text-[15px] font-semibold text-espresso">{title}</h3>
          {subtitle && <p className="mt-0.5 text-[13px] text-stone">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="min-w-0 flex-1 px-3 pb-4 pt-3" style={{ minHeight: height }}>
        {loading ? <Skeleton className="mx-3 h-full min-h-[260px]" /> : children}
      </div>
    </Card>
  )
}

/* --------------------------------------------------------- Money / Pct ----- */
export function Money({ value, compact = true, signed = false, className }) {
  const v = Number(value ?? 0)
  return (
    <span className={cn('tabular-nums whitespace-nowrap', signed && v > 0 && 'text-profit', signed && v < 0 && 'text-loss', className)}>
      {money(v, { compact, sign: signed })}
    </span>
  )
}

export function PctChange({ value, className }) {
  if (value === null || value === undefined) return <span className="text-mist">—</span>
  const v = Number(value)
  return (
    <span
      className={cn(
        'tabular-nums inline-flex items-center gap-0.5 text-[13px] font-medium',
        v > 0 ? 'text-profit' : v < 0 ? 'text-loss' : 'text-stone',
        className
      )}
    >
      {v > 0 ? <TrendingUp className="h-3.5 w-3.5" /> : v < 0 ? <TrendingDown className="h-3.5 w-3.5" /> : null}
      {pct(Math.abs(v))}
    </span>
  )
}

/* ------------------------------------------------------- Chart tooltip ----- */
export function ChartTooltip({ active, payload, label, formatter = (v) => money(v, { compact: true }) }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-espresso/10 bg-white/95 px-3.5 py-2.5 shadow-card backdrop-blur">
      <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-stone">{label}</p>
      {payload.map((entry) => (
        <div key={entry.dataKey} className="flex items-center justify-between gap-6 py-0.5">
          <span className="flex items-center gap-1.5 text-[13px] text-walnut">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: entry.color }} />
            {entry.name}
          </span>
          <span className="tabular-nums text-[13px] font-semibold text-espresso">{formatter(entry.value)}</span>
        </div>
      ))}
    </div>
  )
}
