import { Children, forwardRef, useEffect } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X, Loader2, Inbox, AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/i18n'

/*
 * Перевод на уровне ui-kit (§8): текстовые пропсы и строковые дети
 * прогоняются через tr() — русская строка остается ключом словаря,
 * динамика (JSX, шаблонные строки вне словаря) проходит без изменений.
 */
const T = (v) => (typeof v === 'string' ? tr(v) : v)
const trChildren = (children) =>
  Children.map(children, (c) =>
    typeof c === 'string' && c.trim() ? c.replace(c.trim(), tr(c.trim())) : c
  )

/* ---------------------------------------------------------------- Button ---
 * Primary = graphite. Accent (gold) reserved for the single main action.
 */
const buttonVariants = {
  primary: 'bg-espresso text-ivory hover:opacity-90 disabled:bg-mist',
  gold: 'bg-gold text-[#0F0F0F] hover:opacity-90 disabled:bg-sand',
  outline: 'border border-sand bg-white text-espresso hover:border-stone/60 hover:bg-cream/60',
  ghost: 'text-walnut hover:bg-cream hover:text-espresso',
  danger: 'bg-loss text-[#ffffff] hover:opacity-90',
  subtle: 'bg-cream text-espresso hover:bg-linen',
}

export const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', loading, className, children, ...props },
  ref
) {
  const sizes = {
    sm: 'h-8 px-3 text-[11px]',
    md: 'h-9 px-4 text-[11.5px]',
    lg: 'h-11 px-7 text-[12px]',
    icon: 'h-9 w-9',
  }
  return (
    <button
      ref={ref}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 font-semibold uppercase tracking-[0.1em] transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer select-none whitespace-nowrap',
        buttonVariants[variant],
        sizes[size],
        className
      )}
      disabled={loading || props.disabled}
      {...props}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {trChildren(children)}
    </button>
  )
})

/* ------------------------------------------------- Segmented control ------
 * Mutually exclusive view switch (day/week/month, chart/table). Sharp edges
 * and gold selection, matching the public site's language.
 */
export function Segmented({ value, onChange, options, className, size = 'md' }) {
  return (
    <div
      role="tablist"
      className={cn('inline-flex border border-gold/30 bg-white', className)}
    >
      {options.map(([val, label]) => {
        const active = value === val
        return (
          <button
            key={val}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(val)}
            className={cn(
              'cursor-pointer border-r border-gold/20 font-semibold uppercase tracking-[0.1em] transition-colors last:border-r-0',
              size === 'sm' ? 'px-3 py-1.5 text-[10.5px]' : 'px-4 py-2 text-[11px]',
              active ? 'bg-gold text-[#0F0F0F]' : 'text-stone hover:bg-cream hover:text-espresso'
            )}
          >
            {T(label)}
          </button>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------ Card ---
 * Border-defined surface. No floating shadows.
 */
export function Card({ className, children, ...props }) {
  return (
    <div
      className={cn('rounded-xl bg-white shadow-card', className)}
      {...props}
    >
      {children}
    </div>
  )
}

export function CardHeader({ title, subtitle, action, className }) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-1', className)}>
      <div>
        <h3 className="font-serif text-[19px] font-medium text-espresso">{T(title)}</h3>
        {subtitle && <p className="mt-0.5 text-[12.5px] text-stone">{T(subtitle)}</p>}
      </div>
      {action}
    </div>
  )
}

/* ---------------------------------------------------------------- Inputs --- */
export const Input = forwardRef(function Input({ className, error, placeholder, ...props }, ref) {
  return (
    <input
      ref={ref}
      placeholder={T(placeholder)}
      className={cn(
        'h-9 w-full rounded-lg border bg-white px-3 text-[13.5px] text-espresso placeholder:text-mist transition-colors',
        'focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/15',
        error ? 'border-loss' : 'border-sand',
        className
      )}
      {...props}
    />
  )
})

export const Textarea = forwardRef(function Textarea({ className, error, placeholder, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      placeholder={T(placeholder)}
      className={cn(
        'w-full rounded-lg border bg-white px-3 py-2 text-[13.5px] text-espresso placeholder:text-mist transition-colors',
        'focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/15',
        error ? 'border-loss' : 'border-sand',
        className
      )}
      rows={4}
      {...props}
    />
  )
})

export const Select = forwardRef(function Select({ className, error, children, ...props }, ref) {
  return (
    <select
      ref={ref}
      className={cn(
        'h-9 w-full cursor-pointer appearance-none rounded-lg border bg-white px-3 pr-8 text-[13.5px] text-espresso transition-colors',
        "bg-[url(\"data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%236f6d66' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")] bg-[position:right_10px_center] bg-no-repeat",
        'focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/15',
        error ? 'border-loss' : 'border-sand',
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
})

export function Field({ label, error, hint, required, children, className }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label className="block text-[12.5px] font-medium text-walnut">
          {T(label)}
          {required && <span className="ml-0.5 text-gold">*</span>}
        </label>
      )}
      {children}
      {error && <p className="text-[12px] text-loss">{error}</p>}
      {!error && hint && <p className="text-[11.5px] text-mist">{T(hint)}</p>}
    </div>
  )
}

/* ----------------------------------------------------------------- Badge ---
 * Semantic pills. Color communicates state, never decoration.
 */
const badgeTones = {
  green: 'bg-profit-soft text-profit',
  red: 'bg-loss-soft text-loss',
  gold: 'bg-warn-soft text-warn',
  blue: 'bg-info-soft text-info',
  neutral: 'bg-cream text-stone',
}

export function Badge({ tone = 'neutral', className, children }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap px-2 py-[4px] text-[10.5px] font-semibold uppercase tracking-[0.08em] leading-none',
        badgeTones[tone],
        className
      )}
    >
      {trChildren(children)}
    </span>
  )
}

/* ---------------------------------------------------------------- Dialog --- */
export function Dialog({ open, onOpenChange, title, description, children, wide }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-[1px] data-[state=open]:animate-fade-in" />
        <DialogPrimitive.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl bg-white p-5 shadow-modal data-[state=open]:animate-fade-up',
            wide ? 'max-w-3xl' : 'max-w-lg'
          )}
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <DialogPrimitive.Title className="font-serif text-[24px] font-medium text-espresso">
                {T(title)}
              </DialogPrimitive.Title>
              {description && (
                <DialogPrimitive.Description className="mt-1 text-[13px] text-stone">
                  {T(description)}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close className="rounded-md p-1.5 text-stone transition-colors hover:bg-cream hover:text-espresso cursor-pointer">
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel = 'Подтвердить', onConfirm, loading, danger }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title} description={description}>
      <div className="mt-2 flex justify-end gap-2.5">
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          Отмена
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  )
}

/* --------------------------------------------------------------- States ---- */
export function Skeleton({ className }) {
  return <div className={cn('animate-pulse rounded-md bg-cream', className)} />
}

export function LoadingState({ rows = 4 }) {
  return (
    <div className="space-y-2.5 p-5">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  )
}

export function EmptyState({ title = 'Пока пусто', description, action, icon: Icon = Inbox }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <div className="flex h-10 w-10 items-center justify-center border border-gold/30">
        <Icon className="h-4.5 w-4.5 text-gold-dark" />
      </div>
      <div>
        <p className="font-serif text-[19px] font-medium text-espresso">{T(title)}</p>
        {description && <p className="mt-1 max-w-sm text-[12.5px] leading-relaxed text-stone">{T(description)}</p>}
      </div>
      {action}
    </div>
  )
}

export function ErrorState({ message = 'Не удалось загрузить данные', onRetry }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-loss-soft">
        <AlertTriangle className="h-4.5 w-4.5 text-loss" />
      </div>
      <p className="text-[13.5px] text-espresso">{T(message)}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Повторить
        </Button>
      )}
    </div>
  )
}

/* ----------------------------------------------------------- Pagination ---- */
export function Pagination({ meta, onPage }) {
  if (!meta || meta.last_page <= 1) return null
  const { current_page, last_page, total, per_page } = meta
  const from = (current_page - 1) * per_page + 1
  const to = Math.min(current_page * per_page, total)
  return (
    <div className="flex items-center justify-between border-t border-espresso/6 px-5 py-3">
      <p className="tabular-nums text-[12.5px] text-stone">
        {from}–{to} {tr('из')} {total}
      </p>
      <div className="flex gap-1.5">
        <Button variant="outline" size="sm" disabled={current_page <= 1} onClick={() => onPage(current_page - 1)}>
          Назад
        </Button>
        <Button variant="outline" size="sm" disabled={current_page >= last_page} onClick={() => onPage(current_page + 1)}>
          Вперед
        </Button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------ Table --------
 * Enterprise density: 44px rows, sticky header, right-aligned numerics.
 */
export function Table({ children, className }) {
  return (
    <div className="max-h-[70vh] overflow-auto">
      <table className={cn('w-full text-left text-sm', className)}>{children}</table>
    </div>
  )
}

export function Th({ className, children, ...props }) {
  return (
    <th
      className={cn(
        'sticky top-0 z-10 whitespace-nowrap border-b border-gold/25 bg-white px-3.5 py-2.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-gold-dark first:pl-5 last:pr-5',
        className
      )}
      {...props}
    >
      {trChildren(children)}
    </th>
  )
}

export function Td({ className, children, ...props }) {
  return (
    <td
      className={cn(
        'border-b border-espresso/6 px-3.5 py-2.5 align-middle text-[13px] leading-snug text-espresso first:pl-5 last:pr-5',
        className
      )}
      {...props}
    >
      {children}
    </td>
  )
}

/* ----------------------------------------------------------- Scroll lock --- */
export function useBodyScrollLock(locked) {
  useEffect(() => {
    if (!locked) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [locked])
}
