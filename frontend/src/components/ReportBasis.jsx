import { Info } from 'lucide-react'
import { tr } from '@/lib/i18n'

/*
 * Подпись базы расчёта отчёта банкета.
 *
 * До даты отсечки расход признавался в момент оплаты поставщику, после —
 * в момент потребления продуктов на банкете. История не пересчитывается:
 * выдач продуктов на прошедшие банкеты не существует, восстановить их
 * неоткуда. Поэтому подпись обязана быть видимой — иначе владелец
 * сравнит два месяца на разных базах и решит, что бизнес просел.
 */
export default function ReportBasis({ basis, className = '' }) {
  if (basis !== 'payment') return null

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md bg-cream px-2 py-1 text-[11px] leading-tight text-walnut ${className}`}
      title="Расход признан в момент оплаты поставщику, а не в момент потребления продуктов. С таким отчётом нельзя напрямую сравнивать периоды после перехода на учёт по потреблению."
    >
      <Info className="h-3.5 w-3.5 shrink-0 text-gold-dark" />
      {tr('старая база: расход по оплате')}
    </span>
  )
}
