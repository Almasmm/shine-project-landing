const image = (id) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1600&q=80`

const restaurant = (data) => ({
  ...data,
  gis_url: `https://2gis.kz/astana/firm/${data.gis_id}`,
  gis_photos_url: `https://2gis.kz/astana/gallery/firm/${data.gis_id}`,
  phoneHref: `tel:${data.phone.replace(/[^\d+]/g, '')}`,
  whatsapp_url: `https://wa.me/${data.phone.replace(/\D/g, '')}`,
  event_options: ['decor', 'live_music', 'dj', 'projector', 'screen', 'stage', 'photographer', 'welcome_drinks'],
  banquet_menus: [],
  cover_image: image(data.cover_image),
  gallery: data.gallery.map(image),
  // 2ГИС указывает общую вместимость. В подборе не превышаем её,
  // пока администратор не подтвердит отдельные лимиты залов.
  event_spaces: data.event_spaces.map((space) => {
    const capacity_banquet = space.capacity_banquet && Math.min(space.capacity_banquet, data.capacity)
    const capacity_memorial = space.capacity_memorial && Math.min(space.capacity_memorial, data.capacity)
    return {
      ...space,
      capacity_banquet,
      capacity_memorial,
      capacity: Math.max(capacity_memorial || 0, capacity_banquet || 0),
      image: image(space.image),
    }
  }),
})

export const RESTAURANTS = [
  restaurant({
    id: 1,
    name: 'Absent',
    slug: 'absent',
    concept: 'Банкетный ресторан премиум-класса',
    cuisine: 'Казахская и европейская кухня',
    short_description: 'Банкетный зал на улице Ертис для свадеб, семейных торжеств и поминальных обедов.',
    address: 'г. Астана, улица Ертис, 29, 2-й этаж',
    district: 'район Алматы',
    phone: '+7 775 883 53 85',
    gis_id: '70000001032888728',
    capacity: 350,
    opening_hours: [['Пн–Пт', '11:00–20:00'], ['Сб–Вс', '11:00–24:00']],
    visit_note: 'По предварительной записи',
    cover_image: 'photo-1519225421980-715cb0215aed',
    gallery: ['photo-1519167758481-83f550bb49b3', 'photo-1464366400600-7168b8af9bc3', 'photo-1511795409834-ef04bbd61622', 'photo-1529636798458-92182e662485'],
    event_spaces: [
      { id: 1, name: 'Большой зал', description: 'Главный зал с куполом, сценой и LED-экраном.', capacity_memorial: 600, capacity_banquet: 360, min_guests_memorial: null, min_guests_banquet: null, image: 'photo-1519225421980-715cb0215aed' },
      { id: 2, name: 'Малый зал', description: 'Камерный зал для кудалык, юбилеев и поминальных обедов.', capacity_memorial: 84, capacity_banquet: 60, min_guests_memorial: 36, min_guests_banquet: 36, image: 'photo-1464366400600-7168b8af9bc3' },
      { id: 3, name: 'Караоке зал', description: 'Небольшой зал для дружеских вечеров и семейных праздников.', capacity_memorial: null, capacity_banquet: 40, min_guests_memorial: null, min_guests_banquet: null, image: 'photo-1522413452208-996ff3f3e740' },
    ],
  }),
  restaurant({
    id: 2,
    name: 'Diamond',
    slug: 'diamond',
    concept: 'Банкетный ресторан',
    cuisine: 'Казахская и европейская кухня',
    short_description: 'Ресторан на улице Баганалы с банкетными залами для семейных торжеств и поминальных обедов.',
    address: 'г. Астана, улица Баганалы, 24, 1-й этаж',
    district: 'район Алматы',
    phone: '+7 775 319 30 88',
    gis_id: '70000001100522319',
    capacity: 180,
    opening_hours: [['Пн–Чт', '11:00–21:00'], ['Пт–Вс', '11:00–24:00']],
    cover_image: 'photo-1519167758481-83f550bb49b3',
    gallery: ['photo-1519225421980-715cb0215aed', 'photo-1511795409834-ef04bbd61622', 'photo-1522413452208-996ff3f3e740', 'photo-1529636798458-92182e662485'],
    event_spaces: [
      { id: 4, name: 'Большой зал', description: 'Свадьбы и корпоративы до 160 гостей, сцена и танцпол.', capacity_memorial: 220, capacity_banquet: 160, min_guests_memorial: null, min_guests_banquet: null, image: 'photo-1519225421980-715cb0215aed' },
      { id: 5, name: 'Golden', description: 'Средний зал в золотых тонах.', capacity_memorial: null, capacity_banquet: 40, min_guests_memorial: null, min_guests_banquet: 24, image: 'photo-1511795409834-ef04bbd61622' },
      { id: 6, name: 'Silver', description: 'Малый зал для семейных событий.', capacity_memorial: null, capacity_banquet: 35, min_guests_memorial: null, min_guests_banquet: 18, image: 'photo-1464366400600-7168b8af9bc3' },
    ],
  }),
  restaurant({
    id: 3,
    name: 'Qurmet',
    slug: 'qurmet',
    concept: 'Банкетный ресторан национальной кухни',
    cuisine: 'Казахская кухня',
    short_description: 'Банкетные залы в Коктале-2 для семейных торжеств и поминальных обедов.',
    address: 'г. Астана, улица Кызбел, 4',
    district: 'район Сарыарка',
    phone: '+7 705 308 99 97',
    gis_id: '70000001113798521',
    capacity: 250,
    opening_hours: [['Ежедневно', '11:00–20:00']],
    cover_image: 'photo-1522413452208-996ff3f3e740',
    gallery: ['photo-1519167758481-83f550bb49b3', 'photo-1519225421980-715cb0215aed', 'photo-1522413452208-996ff3f3e740', 'photo-1464366400600-7168b8af9bc3'],
    event_spaces: [
      { id: 7, name: 'Большой зал', description: 'Свадьбы, юбилеи, беташар и поминальные обеды.', capacity_memorial: 300, capacity_banquet: 180, min_guests_memorial: null, min_guests_banquet: 84, image: 'photo-1519225421980-715cb0215aed' },
      { id: 8, name: 'Малый зал', description: 'Малый зал для кудалык и семейных торжеств.', capacity_memorial: null, capacity_banquet: 60, min_guests_memorial: null, min_guests_banquet: 24, image: 'photo-1464366400600-7168b8af9bc3' },
    ],
  }),
]

export const restaurantBySlug = (slug) => RESTAURANTS.find((item) => item.slug === slug)
