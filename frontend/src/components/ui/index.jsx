import { forwardRef, useEffect } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X, Loader2, Inbox, AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'

/* ---------------------------------------------------------------- Button --- */
const buttonVariants = {
  primary:
    'bg-espresso text-ivory hover:bg-charcoal shadow-sm disabled:bg-stone',
  gold: 'bg-gold text-white hover:bg-gold-dark shadow-sm disabled:bg-sand',
  outline:
    'border border-espresso/20 text-espresso hover:border-espresso/40 hover:bg-cream/60',
  ghost: 'text-espresso hover:bg-cream/80',
  danger: 'bg-loss text-white hover:opacity-90',
  subtle: 'bg-cream text-espresso hover:bg-champagne/60',
}

export const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', loading, className, children, ...props },
  ref
) {
  const sizes = {
    sm: 'h-8 px-3 text-[13px]',
    md: 'h-10 px-5 text-sm',
    lg: 'h-12 px-7 text-[15px]',
    icon: 'h-9 w-9',
  }
  return (
    <button
      ref={ref}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium tracking-wide transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer select-none',
        buttonVariants[variant],
        sizes[size],
        className
      )}
      disabled={loading || props.disabled}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  )
})

/* ------------------------------------------------------------------ Card --- */
export function Card({ className, children, ...props }) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-espresso/8 bg-white shadow-card',
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export function CardHeader({ title, subtitle, action, className }) {
  return (
    <div className={cn('flex items-start justify-between gap-4 px-6 pt-5 pb-1', className)}>
      <div>
        <h3 className="font-sans text-[15px] font-semibold text-espresso">{title}</h3>
        {subtitle && <p className="mt-0.5 text-[13px] text-stone">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

/* ---------------------------------------------------------------- Inputs --- */
export const Input = forwardRef(function Input({ className, error, ...props }, ref) {
  return (
    <input
      ref={ref}
      className={cn(
        'h-10 w-full rounded-lg border bg-white px-3.5 text-sm text-espresso placeholder:text-mist transition-colors',
        'focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/20',
        error ? 'border-loss' : 'border-espresso/15',
        className
      )}
      {...props}
    />
  )
})

export const Textarea = forwardRef(function Textarea({ className, error, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      className={cn(
        'w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-espresso placeholder:text-mist transition-colors',
        'focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/20',
        error ? 'border-loss' : 'border-espresso/15',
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
        'h-10 w-full cursor-pointer appearance-none rounded-lg border bg-white px-3.5 pr-9 text-sm text-espresso transition-colors',
        "bg-[url(\"data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%238a8377' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")] bg-[position:right_12px_center] bg-no-repeat",
        'focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/20',
        error ? 'border-loss' : 'border-espresso/15',
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
})

export function Field({ label, error, required, children, className }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label className="block text-[13px] font-medium text-walnut">
          {label}
          {required && <span className="ml-0.5 text-gold">*</span>}
        </label>
      )}
      {children}
      {error && <p className="text-[12.5px] text-loss">{error}</p>}
    </div>
  )
}

/* ----------------------------------------------------------------- Badge --- */
const badgeTones = {
  green: 'bg-profit-soft text-profit',
  red: 'bg-loss-soft text-loss',
  gold: 'bg-warn-soft text-gold-dark',
  blue: 'bg-[#e8eef7] text-[#3a5f9f]',
  neutral: 'bg-cream text-stone',
}

export function Badge({ tone = 'neutral', className, children }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-medium',
        badgeTones[tone],
        className
      )}
    >
      {children}
    </span>
  )
}

/* ---------------------------------------------------------------- Dialog --- */
export function Dialog({ open, onOpenChange, title, description, children, wide }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink/50 backdrop-blur-[2px] data-[state=open]:animate-fade-in" />
        <DialogPrimitive.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-ivory p-6 shadow-modal data-[state=open]:animate-fade-up',
            wide ? 'max-w-3xl' : 'max-w-lg'
          )}
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <DialogPrimitive.Title className="font-sans text-lg font-semibold text-espresso">
                {title}
              </DialogPrimitive.Title>
              {description && (
                <DialogPrimitive.Description className="mt-1 text-[13.5px] text-stone">
                  {description}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close className="rounded-lg p-1.5 text-stone transition-colors hover:bg-cream hover:text-espresso cursor-pointer">
              <X className="h-4.5 w-4.5" />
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
      <div className="mt-2 flex justify-end gap-3">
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
  return <div className={cn('animate-pulse rounded-lg bg-espresso/8', className)} />
}

export function LoadingState({ rows = 4 }) {
  return (
    <div className="space-y-3 p-6">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  )
}

export function EmptyState({ title = 'Пока пусто', description, action, icon: Icon = Inbox }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-cream">
        <Icon className="h-5.5 w-5.5 text-stone" />
      </div>
      <div>
        <p className="font-medium text-espresso">{title}</p>
        {description && <p className="mt-1 max-w-sm text-[13.5px] text-stone">{description}</p>}
      </div>
      {action}
    </div>
  )
}

export function ErrorState({ message = 'Не удалось загрузить данные', onRetry }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-loss-soft">
        <AlertTriangle className="h-5.5 w-5.5 text-loss" />
      </div>
      <p className="text-[14px] text-espresso">{message}</p>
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
  const { current_page, last_page, total } = meta
  return (
    <div className="flex items-center justify-between border-t border-espresso/8 px-6 py-3.5">
      <p className="text-[13px] text-stone">
        Стр. {current_page} из {last_page} · всего {total}
      </p>
      <div className="flex gap-2">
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

/* ------------------------------------------------------------ Table -------- */
export function Table({ children, className }) {
  return (
    <div className="overflow-x-auto">
      <table className={cn('w-full text-left text-sm', className)}>{children}</table>
    </div>
  )
}

export function Th({ className, children, ...props }) {
  return (
    <th
      className={cn(
        'whitespace-nowrap border-b border-espresso/10 px-4 py-3 text-[12px] font-semibold uppercase tracking-wider text-stone first:pl-6 last:pr-6',
        className
      )}
      {...props}
    >
      {children}
    </th>
  )
}

export function Td({ className, children, ...props }) {
  return (
    <td
      className={cn(
        'border-b border-espresso/6 px-4 py-3.5 align-middle text-[13.5px] text-espresso first:pl-6 last:pr-6',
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
