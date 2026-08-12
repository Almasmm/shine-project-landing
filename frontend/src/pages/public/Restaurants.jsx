import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { Skeleton, ErrorState } from '@/components/ui'
import RestaurantCard from '@/components/public/RestaurantCard'

export default function Restaurants() {
  useEffect(() => {
    document.title = 'Рестораны — Maison Group'
  }, [])

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-restaurants'],
    queryFn: () => api.get('/public/restaurants').then((r) => r.data.data),
  })

  return (
    <div className="mx-auto max-w-7xl px-5 pb-24 pt-32 lg:px-8">
      <div className="mb-12 max-w-2xl">
        <p className="text-[12px] font-semibold uppercase tracking-[0.3em] text-gold-dark">Maison Group</p>
        <h1 className="mt-3 font-serif text-4xl font-semibold text-espresso lg:text-5xl">Рестораны группы</h1>
        <p className="mt-4 text-[15.5px] leading-relaxed text-walnut/80">
          Каждый ресторан — самостоятельная концепция со своим шефом, характером и поводом прийти.
        </p>
      </div>

      {isError && <ErrorState onRetry={refetch} />}

      {isLoading ? (
        <div className="grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[4/5] rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
          {(data || []).map((r, i) => (
            <RestaurantCard key={r.id} restaurant={r} index={i} />
          ))}
        </div>
      )}
    </div>
  )
}
