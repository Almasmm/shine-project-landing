import { createContext, useContext, useMemo, useState } from 'react'

const FiltersContext = createContext(null)

export const PRESETS = [
  { value: 'today', label: 'Сегодня' },
  { value: 'yesterday', label: 'Вчера' },
  { value: '7d', label: '7 дней' },
  { value: '30d', label: '30 дней' },
  { value: 'month', label: 'Этот месяц' },
  { value: 'last_month', label: 'Прошлый месяц' },
  { value: 'year', label: 'Этот год' },
  { value: 'custom', label: 'Свой период' },
]

/**
 * Global dashboard filters: selected restaurant + reporting period.
 * UI state lives here; the data itself is always fetched from the API.
 */
export function FiltersProvider({ children }) {
  const [restaurantId, setRestaurantId] = useState('all')
  const [preset, setPreset] = useState('30d')
  const [customRange, setCustomRange] = useState({ from: '', to: '' })

  const periodParams = useMemo(() => {
    if (preset === 'custom' && customRange.from && customRange.to) {
      return { date_from: customRange.from, date_to: customRange.to }
    }
    return { preset: preset === 'custom' ? '30d' : preset }
  }, [preset, customRange])

  const params = useMemo(
    () => ({
      ...periodParams,
      ...(restaurantId !== 'all' ? { restaurant_id: restaurantId } : {}),
    }),
    [periodParams, restaurantId]
  )

  return (
    <FiltersContext.Provider
      value={{ restaurantId, setRestaurantId, preset, setPreset, customRange, setCustomRange, params }}
    >
      {children}
    </FiltersContext.Provider>
  )
}

export function useFilters() {
  return useContext(FiltersContext)
}
