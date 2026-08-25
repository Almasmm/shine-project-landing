import { AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Skeleton({ className }) {
  return <div className={cn('animate-pulse bg-cream', className)} />
}

export function ErrorState({ message = 'Не удалось загрузить данные', onRetry }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <div className="flex h-10 w-10 items-center justify-center bg-loss-soft"><AlertTriangle className="h-4.5 w-4.5 text-loss" /></div>
      <p className="text-[13.5px] text-espresso">{message}</p>
      {onRetry && <button className="border border-sand px-4 py-2 text-sm" onClick={onRetry}>Повторить</button>}
    </div>
  )
}
