import { TrendingUp, TrendingDown, Minus } from 'lucide-react'
import { Card, Skeleton } from '@/components/ui'
import { money, number, pct, delta } from '@/lib/format'
import { cn } from '@/lib/utils'

/* --------------------------------------------------------------- KpiCard ---
 * Typography-led: label, big tabular number, small semantic delta.
 */
export function KpiCard({ label, value, previous, format = 'money', invert = false, loading }) {
  if (loading) {
    return (
      <Card className="p-4">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="mt-3 h-7 w-32" />
        <Skeleton className="mt-2 h-3.5 w-24" />
      </Card>
    )
  }

  const d = delta(value, previous)
  const positive = d !== null && (invert ? d < 0 : d > 0)
  const negative = d !== null && (invert ? d > 0 : d < 0)
  const fmt = format === 'money' ? (v) => money(v, { compact: true }) : format === 'number' ? number : (v) => pct(v)

  return (
    <Card className="p-4 transition-shadow hover:shadow-card-hover">
      <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-stone">{label}</p>
      <p className="tabular-nums mt-1.5 text-[24px] font-semibold leading-none tracking-[-0.02em] text-espresso">
        {fmt(value)}
      </p>
      <div className="mt-2 flex items-center gap-1.5 text-[12px]">
        {d === null ? (
          <span className="flex items-center gap-1 text-mist">
            <Minus className="h-3 w-3" /> нет данных для сравнения
          </span>
        ) : (
          <>
            <span
              className={cn(
                'tabular-nums flex items-center gap-0.5 font-semibold',
                positive && 'text-profit',
                negative && 'text-loss',
                !positive && !negative && 'text-stone'
              )}
            >
              {d > 0 ? <TrendingUp className="h-3 w-3" /> : d < 0 ? <TrendingDown className="h-3 w-3" /> : <Minus className="h-3 w-3" />}
              {pct(Math.abs(d))}
            </span>
            <span className="text-mist">к прошлому периоду</span>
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
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4">
        <div>
          <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-espresso">{title}</h3>
          {subtitle && <p className="mt-0.5 text-[12.5px] text-stone">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="min-w-0 flex-1 px-2 pb-3 pt-3" style={{ minHeight: height }}>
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
        'tabular-nums inline-flex items-center gap-0.5 text-[12.5px] font-medium',
        v > 0 ? 'text-profit' : v < 0 ? 'text-loss' : 'text-stone',
        className
      )}
    >
      {v > 0 ? <TrendingUp className="h-3 w-3" /> : v < 0 ? <TrendingDown className="h-3 w-3" /> : null}
      {pct(Math.abs(v))}
    </span>
  )
}

/* ------------------------------------------------------- Chart tooltip ----- */
export function ChartTooltip({ active, payload, label, formatter = (v) => money(v, { compact: true }) }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg bg-white px-3 py-2.5 shadow-pop">
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-stone">{label}</p>
      {payload.map((entry) => (
        <div key={entry.dataKey} className="flex items-center justify-between gap-6 py-0.5">
          <span className="flex items-center gap-1.5 text-[12.5px] text-walnut">
            <span className="h-2 w-2 rounded-full" style={{ background: entry.color }} />
            {entry.name}
          </span>
          <span className="tabular-nums text-[12.5px] font-semibold text-espresso">{formatter(entry.value)}</span>
        </div>
      ))}
    </div>
  )
}
