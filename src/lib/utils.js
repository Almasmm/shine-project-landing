import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs) { return twMerge(clsx(inputs)) }

export const EVENT_TYPES = {
  WEDDING: 'Свадьба', ANNIVERSARY: 'Юбилей', KUDALYK: 'Кудалык', AS: 'Ас (поминальный)',
  BIRTHDAY: 'День рождения', CORPORATE: 'Корпоратив', BANQUET: 'Банкет', BUSINESS_DINNER: 'Деловой ужин',
  PRIVATE_DINNER: 'Частный ужин', PRESENTATION: 'Презентация', OTHER: 'Другое',
}

export const BOOKING_OPTIONS = {
  private_hall: 'Отдельный зал', special_menu: 'Специальное меню', decor: 'Декор', live_music: 'Живая музыка',
  dj: 'DJ', projector: 'Проектор', screen: 'Экран', stage: 'Сцена', photographer: 'Фотограф', welcome_drinks: 'Welcome drinks',
}

export function hallLimits(space) {
  const row = (key, label, max, min) => ({ key, label, min: min || 0, max: max || 0, closed: !max, text: !max ? 'не проводятся' : min ? `${min}–${max}` : `до ${max}` })
  return [row('banquet', 'Банкет', space?.capacity_banquet, space?.min_guests_banquet), row('memorial', 'Ас', space?.capacity_memorial, space?.min_guests_memorial)]
}

export function hallLimitsLabel(space) { return hallLimits(space).map((item) => `${item.label} ${item.text}`).join(' · ') }
