import { Link } from 'react-router-dom'
import { MapPin, Users, Banknote } from 'lucide-react'
import { money } from '@/lib/format'
import { Button } from '@/components/ui'

export default function RestaurantCard({ restaurant, index = 0 }) {
  return (
    <article
      className="group overflow-hidden rounded-2xl bg-white shadow-card transition-all duration-300 hover:-translate-y-1 hover:shadow-card-hover"
      style={{ animationDelay: `${index * 70}ms` }}
    >
      <Link to={`/restaurants/${restaurant.slug}`} className="relative block aspect-[16/10] overflow-hidden">
        <img
          src={restaurant.cover_image}
          alt={restaurant.name}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/60 via-transparent to-transparent" />
        <div className="absolute bottom-4 left-5 right-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold-light">{restaurant.concept}</p>
          <h3 className="mt-1 font-serif text-[26px] font-semibold text-white">{restaurant.name}</h3>
        </div>
      </Link>
      <div className="p-5">
        <p className="line-clamp-2 min-h-[42px] text-[13.5px] leading-relaxed text-walnut/85">
          {restaurant.short_description}
        </p>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-[12.5px] text-stone">
          <span className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-gold" /> {restaurant.district}
          </span>
          <span className="flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-gold" /> до {restaurant.capacity} гостей
          </span>
          <span className="flex items-center gap-1.5">
            <Banknote className="h-3.5 w-3.5 text-gold" /> средний чек {money(restaurant.average_check, { compact: true })}
          </span>
        </div>
        <div className="mt-5 flex gap-3">
          <Link to={`/restaurants/${restaurant.slug}`} className="flex-1">
            <Button variant="outline" className="w-full">Подробнее</Button>
          </Link>
          <Link to={`/events?restaurant=${restaurant.id}`} className="flex-1">
            <Button variant="primary" className="w-full">Мероприятие</Button>
          </Link>
        </div>
      </div>
    </article>
  )
}
