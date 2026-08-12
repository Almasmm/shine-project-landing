import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui'

export default function About() {
  useEffect(() => {
    document.title = 'О нас — Maison Group'
  }, [])

  return (
    <div className="pb-24 pt-32">
      <div className="mx-auto max-w-4xl px-5 lg:px-8">
        <p className="text-[12px] font-semibold uppercase tracking-[0.3em] text-gold-dark">О группе</p>
        <h1 className="mt-3 font-serif text-4xl font-semibold text-espresso lg:text-5xl">
          Мы строим рестораны, в которые возвращаются
        </h1>
        <div className="mt-8 space-y-5 text-[15.5px] leading-relaxed text-walnut/90">
          <p>
            Maison Restaurant Group — семья из шести ресторанов в Алматы. Мы не тиражируем одну концепцию:
            каждый наш проект — самостоятельная история со своим шефом, своей кухней и своим поводом прийти.
          </p>
          <p>
            Aurum — для важных ужинов. Ember & Oak — для уверенных встреч за стейком. Levantine — для долгих
            семейных обедов. Kokoro — для тех, кто любит Азию без компромиссов. Fiorentina — для шумных
            итальянских вечеров. The Cellar — для событий, о которых не пишут в социальных сетях.
          </p>
          <p>
            Отдельное направление группы — частные и корпоративные мероприятия: от ужина на двоих до свадьбы
            на сто пятьдесят гостей. Собственная событийная команда, банкетные меню шести кухонь и залы на
            любой формат.
          </p>
        </div>

        <img
          src="https://images.unsplash.com/photo-1559339352-11d035aa65de?auto=format&fit=crop&w=1800&q=80"
          alt="Терраса ресторана Maison Group"
          className="mt-12 aspect-[21/9] w-full rounded-3xl object-cover"
        />

        <div className="mt-14 grid gap-8 sm:grid-cols-3">
          {[
            ['2016', 'год основания группы'],
            ['420+', 'сотрудников в команде'],
            ['6', 'авторских концепций'],
          ].map(([num, label]) => (
            <div key={label} className="rounded-2xl bg-cream p-7 text-center">
              <p className="font-serif text-4xl font-semibold text-gold-dark">{num}</p>
              <p className="mt-2 text-[13px] uppercase tracking-wider text-walnut/70">{label}</p>
            </div>
          ))}
        </div>

        <div className="mt-14 text-center">
          <Link to="/events">
            <Button variant="gold" size="lg">Провести мероприятие с нами</Button>
          </Link>
        </div>
      </div>
    </div>
  )
}
