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
  WEDDING: 'Свадьба',
  ANNIVERSARY: 'Юбилей',
  KUDALYK: 'Кудалык',
  AS: 'Ас (поминальный)',
  BIRTHDAY: 'День рождения',
  CORPORATE: 'Корпоратив',
  BANQUET: 'Банкет',
  BUSINESS_DINNER: 'Деловой ужин',
  PRIVATE_DINNER: 'Частный ужин',
  PRESENTATION: 'Презентация',
  OTHER: 'Другое',
}

// Стадии лида → CONFIRMED только через депозит → проведено/отменено.
export const EVENT_STATUSES = {
  NEW: { label: 'Новая', tone: 'blue' },
  CONTACTED: { label: 'Связались', tone: 'gold' },
  VISITED: { label: 'Визит в зал', tone: 'gold' },
  AGREED: { label: 'Согласовано', tone: 'gold' },
  CONFIRMED: { label: 'Депозит получен', tone: 'green' },
  COMPLETED: { label: 'Проведено', tone: 'neutral' },
  CANCELLED: { label: 'Отменено', tone: 'red' },
  LOST: { label: 'Потерян', tone: 'neutral' },
}

export const EVENT_SOURCES = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  '2gis': '2GIS',
  referral: 'Рекомендация',
  returning: 'Постоянный клиент',
  website: 'Сайт',
  phone: 'Звонок',
  other: 'Другое',
}

export const PAYMENT_PHASES = {
  deposit: 'Депозит',
  purchasing: 'Закупочный платеж',
  final: 'Финальный платеж',
  refund: 'Возврат',
}

export const PAYMENT_METHODS = {
  cash: 'Наличные',
  card: 'Терминал',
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

/* Штат банкетного ресторана по §2.4 ТЗ. */
export const POSITIONS = {
  OWNER: 'Владелец сети',
  GENERAL_MANAGER: 'Генеральный менеджер',
  RESTAURANT_MANAGER: 'Администратор-управляющий',
  HOT_KITCHEN_COOK: 'Повар горячего цеха',
  COLD_KITCHEN_COOK: 'Повар холодного цеха',
  PASTRY_COOK: 'Кулинар (выпечка, тесто)',
  CHEF: 'Шеф-повар',
  SOUS_CHEF: 'Су-шеф',
  COOK: 'Повар',
  DISHWASHER: 'Посуда (мойка)',
  CLEANER: 'Техничка',
  RUNNER: 'Раннер',
  SOUND_ENGINEER: 'Аппаратщик',
  WAITER: 'Официант',
  BARTENDER: 'Бармен',
  CASHIER: 'Кассир',
  ACCOUNTANT: 'Бухгалтер',
  WAREHOUSE_MANAGER: 'Заведующий складом',
  HOSTESS: 'Хостес',
  SECURITY: 'Охрана',
  YARD_KEEPER: 'Дворник',
  DRIVER: 'Доставщик',
  OTHER: 'Другое',
}

export const UNITS = { kg: 'кг', g: 'г', l: 'л', ml: 'мл', pcs: 'шт' }

/*
 * Границы зала по типам мероприятий (§3 ТЗ).
 *
 * Показываем оба значения сразу, не дожидаясь выбора типа: иначе клиент,
 * планирующий Ас, увидит караоке-зал Absent как подходящий вариант, а зал
 * под Ас закрыт. Пустая вместимость = «не проводятся», а не ноль.
 *
 * @returns {{key: string, label: string, text: string, closed: boolean}[]}
 */
export function hallLimits(space) {
  const row = (key, label, max, min) => ({
    key,
    label,
    closed: !max,
    text: !max ? 'не проводятся' : min ? `${min}–${max}` : `до ${max}`,
  })

  return [
    row('banquet', 'Банкет', space?.capacity_banquet, space?.min_guests_banquet),
    row('memorial', 'Ас', space?.capacity_memorial, space?.min_guests_memorial),
  ]
}

/** «Банкет до 40 · Ас не проводятся» — одной строкой. */
export function hallLimitsLabel(space) {
  return hallLimits(space).map((l) => `${l.label} ${l.text}`).join(' · ')
}
