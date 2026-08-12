import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs) {
  return twMerge(clsx(inputs))
}

export const CHART_COLORS = {
  gold: '#c9821f',
  blue: '#3a6fbf',
  green: '#1f8a5f',
  red: '#c04a3a',
  stone: '#8a8377',
}

export const SERIES = ['#c9821f', '#3a6fbf', '#1f8a5f', '#c04a3a']

export const EVENT_TYPES = {
  BIRTHDAY: 'День рождения',
  WEDDING: 'Свадьба',
  CORPORATE: 'Корпоратив',
  BANQUET: 'Банкет',
  BUSINESS_DINNER: 'Деловой ужин',
  PRIVATE_DINNER: 'Частный ужин',
  PRESENTATION: 'Презентация',
  ANNIVERSARY: 'Юбилей',
  OTHER: 'Другое',
}

export const EVENT_STATUSES = {
  NEW: { label: 'Новая', tone: 'blue' },
  CONTACTED: { label: 'Связались', tone: 'gold' },
  NEGOTIATION: { label: 'Переговоры', tone: 'gold' },
  CONFIRMED: { label: 'Подтверждено', tone: 'green' },
  COMPLETED: { label: 'Завершено', tone: 'neutral' },
  CANCELLED: { label: 'Отменено', tone: 'red' },
}

export const BOOKING_OPTIONS = {
  private_hall: 'Отдельный зал',
  special_menu: 'Специальное меню',
  decor: 'Декор',
  live_music: 'Живая музыка',
  dj: 'DJ',
  projector: 'Проектор',
  screen: 'Экран',
  stage: 'Сцена',
  photographer: 'Фотограф',
  welcome_drinks: 'Welcome drinks',
}

export const POSITIONS = {
  GENERAL_MANAGER: 'Генеральный менеджер',
  RESTAURANT_MANAGER: 'Менеджер ресторана',
  CHEF: 'Шеф-повар',
  SOUS_CHEF: 'Су-шеф',
  COOK: 'Повар',
  WAITER: 'Официант',
  BARTENDER: 'Бармен',
  CASHIER: 'Кассир',
  ACCOUNTANT: 'Бухгалтер',
  WAREHOUSE_MANAGER: 'Заведующий складом',
  HOSTESS: 'Хостес',
  CLEANER: 'Клинер',
  OTHER: 'Другое',
}

export const UNITS = { kg: 'кг', g: 'г', l: 'л', ml: 'мл', pcs: 'шт' }
