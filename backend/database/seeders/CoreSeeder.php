<?php

namespace Database\Seeders;

use App\Models\Account;
use App\Models\Company;
use App\Models\EventSpace;
use App\Models\Restaurant;
use App\Models\TransactionCategory;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Database\Seeder;

/**
 * Сеть банкетных ресторанов в Астане: Absent, Diamond, Qurmet (§1 ТЗ).
 * Одно юридическое лицо — «Shine project by Nurakhmetova»: кассы и
 * отчетность не разделяются.
 */
class CoreSeeder extends Seeder
{
    public function run(): void
    {
        $company = Company::create([
            'name' => 'Shine project',
            'legal_name' => 'Shine project by Nurakhmetova',
            'tax_id' => '000000000000',
            'phone' => '+7 (7172) 00-00-00',
            'email' => 'hello@shineproject.kz',
            'address' => 'г. Астана',
            'settings' => [
                'brand_tagline' => 'By Nurakhmetova',   // подпись под названием сети (§1 ТЗ)
                'service_charge_percent' => 10,        // обслуживание 10% — в кассу ресторана
                'service_fee_amount' => 10000,         // сервисный сбор 10 000 ₸ (Этап 7 ТЗ)
                'booking_gap_minutes' => 60,           // технический перерыв между событиями зала
                // §12 ТЗ: постоянные расходы делятся пропорционально выручке
                // банкета. Метод переключается в настройках компании.
                'allocation_method' => 'revenue_share',
                'expense_approval_threshold' => 500000, // крупный расход — одобрение владельца
                // Контроль задатков и предоплат (новое ТЗ):
                'min_deposit' => 50000,                // задаток 50 000 – 100 000 ₸
                'prepayment_percent' => 50,            // 50% от суммы банкета на закуп
                'prepayment_days' => 14,               // за 2 недели — красное напоминание
            ],
        ]);

        // --- Transaction categories -------------------------------------------------
        $income = [
            ['Доход от мероприятий', 'event_income', 'operating'],
            ['Удержанные депозиты', 'forfeited_deposits', 'operating'],
            ['Прочие доходы', 'other_income', 'operating'],
            ['Кредиты и займы', 'loans', 'financing'],
        ];
        foreach ($income as $i => [$name, $slug, $section]) {
            TransactionCategory::create([
                'company_id' => $company->id, 'name' => $name, 'slug' => $slug,
                'type' => 'income', 'cash_flow_section' => $section, 'is_system' => true, 'sort_order' => $i,
            ]);
        }

        // §2.4 ТЗ: базовые и дополнительные статьи расходов ресторана.
        // Список открытый — администратор заводит свою статью в любой месяц.
        $expense = [
            ['Продукты и напитки', 'products', 'operating'],
            ['Аренда', 'rent', 'operating'],
            ['Фонд оплаты труда', 'payroll', 'operating'],
            ['Официанты (банкетные)', 'waiters', 'operating'],
            ['Повара (сдельно)', 'cooks', 'operating'],
            ['Коммунальные услуги', 'utilities', 'operating'],
            ['Маркетинг и таргет', 'marketing', 'operating'],
            ['Ремонт и обслуживание', 'repair', 'operating'],
            ['Доставка и закуп (транспорт)', 'delivery', 'operating'],
            ['Прачечная и текстиль', 'laundry', 'operating'],
            ['Хозтовары и клининг', 'cleaning', 'operating'],
            ['Налоги', 'taxes', 'operating'],
            ['Оборудование', 'equipment', 'investing'],
            // Прочие базовые расходы (§2.4 ТЗ)
            ['Магазин', 'shop', 'operating'],
            ['Выпечка', 'bakery', 'operating'],
            ['Надпись', 'lettering', 'operating'],
            ['Вода', 'water', 'operating'],
            ['Такчи', 'takshi', 'operating'],
            ['Микрозелень', 'microgreens', 'operating'],
            // Прочие дополнительные расходы (§2.4 ТЗ)
            ['Септик', 'septic', 'operating'],
            ['Мусор', 'garbage', 'operating'],
            ['Крот (пробивка септика)', 'drain_cleaning', 'operating'],
            ['Прочие расходы (форс-мажор)', 'other', 'operating'],
        ];
        foreach ($expense as $i => [$name, $slug, $section]) {
            TransactionCategory::create([
                'company_id' => $company->id, 'name' => $name, 'slug' => $slug,
                'type' => 'expense', 'cash_flow_section' => $section, 'is_system' => true, 'sort_order' => $i,
            ]);
        }

        // --- Restaurants ------------------------------------------------------------
        $img = fn (string $id) => "https://images.unsplash.com/{$id}?auto=format&fit=crop&w=1600&q=80";

        $restaurants = [
            [
                'name' => 'Absent',
                'slug' => 'absent',
                'concept' => 'Банкетный ресторан премиум-класса',
                'cuisine' => 'Казахская и европейская кухня',
                'short_description' => 'Флагманский банкетный зал сети: свадьбы до 360 гостей, панорамный купол и сцена.',
                'description' => "Absent — флагман сети. Большой зал с панорамным куполом, профессиональной сценой и LED-экраном: банкет до 360 гостей, поминальный обед до 600.\n\nЗдесь проходят самые масштабные тои города: свадьбы, юбилеи, кудалык. Собственная кухня работает и в казахской, и в европейской традиции.",
                'address' => 'улица Ертис, 29',
                'district' => 'Алматинский район',
                'phone' => '+7 (7172) 00-01-01',
                'email' => 'absent@shineproject.kz',
                'gis_url' => 'https://go.2gis.com/20F4N',
                'seats_per_table' => 12,
                'capacity' => 600,
                'average_check' => 15000,
                'chef_name' => 'Бахыт Омаров',
                'chef_story' => 'Шеф-повар Бахыт Омаров двадцать лет готовит той-даcтархан: его бешбармак и ет асу знают в трех областях. Европейская часть меню — на су-шефе с опытом ресторанов Алматы.',
                'cover' => 'photo-1519225421980-715cb0215aed',
                'gallery' => ['photo-1519167758481-83f550bb49b3', 'photo-1464366400600-7168b8af9bc3', 'photo-1478146896981-b80fe463b330', 'photo-1529636798458-92182e662485'],
                'spaces' => [
                    // [название, описание, потолок Ас, потолок банкета, минимум Ас, минимум банкета, фото]
                    ['Большой зал', 'Главный зал с куполом, сценой и LED-экраном: свадьбы и юбилеи до 360 гостей, поминальные обеды до 600.', 600, 360, null, null, 'photo-1519225421980-715cb0215aed'],
                    ['Малый зал', 'Камерный зал для кудалык, юбилеев и поминальных обедов.', 84, 60, 36, 36, 'photo-1464366400600-7168b8af9bc3'],
                    ['Караоке зал', 'Небольшой зал с караоке для дружеских вечеров и семейных праздников. Поминальные обеды здесь не проводятся.', null, 40, null, null, 'photo-1522413452208-996ff3f3e740'],
                ],
                'sort' => 1,
            ],
            [
                'name' => 'Diamond',
                'slug' => 'diamond',
                'concept' => 'Банкетный ресторан',
                'cuisine' => 'Казахская и европейская кухня',
                'short_description' => 'Три зала — Большой, Golden и Silver: от семейного вечера на 18 гостей до свадьбы на 160.',
                'description' => "Diamond — три зала под одним куполом: Большой на 160 гостей для больших торжеств, Golden на 40 для юбилеев и кудалык, Silver на 35 для семейных событий.\n\nЗалы работают независимо: три события могут идти одновременно, у каждого зала свой вход и своя команда официантов.",
                'address' => 'Baganaly, 24',
                'district' => 'Алматинский район',
                'phone' => '+7 (7172) 00-02-02',
                'email' => 'diamond@shineproject.kz',
                'gis_url' => 'https://go.2gis.com/BpqY4',
                'seats_per_table' => 14,
                'capacity' => 220,
                'average_check' => 13000,
                'chef_name' => 'Салтанат Ержанова',
                'chef_story' => 'Шеф Салтанат Ержанова начинала поваром на тоях у себя в ауле, сегодня под ее началом кухня на три зала. Фирменное блюдо — казы собственного посола.',
                'cover' => 'photo-1519167758481-83f550bb49b3',
                'gallery' => ['photo-1519225421980-715cb0215aed', 'photo-1478146896981-b80fe463b330', 'photo-1522413452208-996ff3f3e740', 'photo-1529636798458-92182e662485'],
                'spaces' => [
                    ['Большой зал', 'Главный зал: свадьбы и корпоративы до 160 гостей, сцена и танцпол. Поминальные обеды до 220.', 220, 160, null, null, 'photo-1519225421980-715cb0215aed'],
                    ['Golden', 'Средний зал в золотых тонах: юбилеи и кудалык от 24 до 40 гостей.', null, 40, null, 24, 'photo-1478146896981-b80fe463b330'],
                    ['Silver', 'Малый зал для семейных событий: от 18 до 35 гостей.', null, 35, null, 18, 'photo-1464366400600-7168b8af9bc3'],
                ],
                'sort' => 2,
            ],
            [
                'name' => 'Qurmet',
                'slug' => 'qurmet',
                'concept' => 'Банкетный ресторан национальной кухни',
                'cuisine' => 'Казахская кухня',
                'short_description' => 'Той-даcтархан по всем традициям: бешбармак, казы и живая домбра.',
                'description' => "Qurmet — дом казахских традиций. Той-даcтархан накрывается по всем правилам: бешбармак из конины, казы собственного посола, баурсаки из печи.\n\nБольшой зал принимает свадьбы и юбилеи до 180 гостей и поминальные обеды до 300, малый — кудалык и беташар.",
                'address' => 'улица Кызбел, 4',
                'district' => 'Сарыаркинский район',
                'phone' => '+7 (7172) 00-03-03',
                'email' => 'qurmet@shineproject.kz',
                'gis_url' => 'https://go.2gis.com/L0yrH',
                'seats_per_table' => 12,
                'capacity' => 300,
                'average_check' => 11000,
                'chef_name' => 'Ержан Кайратулы',
                'chef_story' => 'Шеф Ержан Кайратулы — хранитель рецептов: тесто на бешбармак раскатывается вручную, мясо томится шесть часов, казы вялится в собственном цеху.',
                'cover' => 'photo-1478146896981-b80fe463b330',
                'gallery' => ['photo-1519167758481-83f550bb49b3', 'photo-1519225421980-715cb0215aed', 'photo-1522413452208-996ff3f3e740', 'photo-1464366400600-7168b8af9bc3'],
                'spaces' => [
                    ['Большой зал', 'Главный зал: свадьбы, юбилеи, беташар от 84 до 180 гостей. Поминальные обеды до 300.', 300, 180, null, 84, 'photo-1519225421980-715cb0215aed'],
                    ['Малый зал', 'Малый зал для кудалык и семейных торжеств: от 24 до 60 гостей.', null, 60, null, 24, 'photo-1464366400600-7168b8af9bc3'],
                ],
                'sort' => 3,
            ],
        ];

        $eventOptions = ['decor', 'live_music', 'dj', 'projector', 'screen', 'stage', 'photographer', 'welcome_drinks'];

        $openingHours = [
            'mon' => '10:00–24:00', 'tue' => '10:00–24:00', 'wed' => '10:00–24:00',
            'thu' => '10:00–24:00', 'fri' => '10:00–24:00', 'sat' => '10:00–24:00', 'sun' => '10:00–24:00',
        ];

        foreach ($restaurants as $data) {
            $restaurant = Restaurant::create([
                'company_id' => $company->id,
                'name' => $data['name'],
                'slug' => $data['slug'],
                'concept' => $data['concept'],
                'cuisine' => $data['cuisine'],
                'short_description' => $data['short_description'],
                'description' => $data['description'],
                'address' => 'г. Астана, '.$data['address'],
                'district' => $data['district'],
                'phone' => $data['phone'],
                'email' => $data['email'],
                'gis_url' => $data['gis_url'],
                'seats_per_table' => $data['seats_per_table'],
                'capacity' => $data['capacity'],
                'average_check' => $data['average_check'],
                'opening_hours' => $openingHours,
                'event_options' => $eventOptions,
                'cover_image' => $img($data['cover']),
                'gallery' => array_map($img, $data['gallery']),
                'chef_name' => $data['chef_name'],
                'chef_story' => $data['chef_story'],
                'is_active' => true,
                'sort_order' => $data['sort'],
            ]);

            // §3 ТЗ: у зала свои границы под Ас и под банкет. null во
            // вместимости = зал под этот тип не работает (караоке-зал
            // Absent не принимает поминки), null в минимуме = нижней
            // границы нет.
            foreach ($data['spaces'] as [$name, $description, $capAs, $capBanquet, $minAs, $minBanquet, $image]) {
                $applicableMinimums = array_filter([
                    $capAs !== null ? (int) $minAs : null,
                    $capBanquet !== null ? (int) $minBanquet : null,
                ], fn ($v) => $v !== null);

                EventSpace::create([
                    'restaurant_id' => $restaurant->id,
                    'name' => $name,
                    'description' => $description,
                    'capacity' => max((int) $capAs, (int) $capBanquet),
                    // На поминки зал вмещает больше: стол ставится плотнее,
                    // подиума и танцпола нет.
                    'capacity_memorial' => $capAs,
                    'capacity_banquet' => $capBanquet,
                    'min_guests_memorial' => $minAs,
                    'min_guests_banquet' => $minBanquet,
                    'minimum_guests' => $applicableMinimums ? min($applicableMinimums) : 0,
                    // Столов — под банкетный потолок: на Ас сажают плотнее,
                    // но столы физически те же.
                    'tables_count' => (int) ceil(max((int) $capBanquet, 1) / $data['seats_per_table']),
                    'image' => $img($image),
                    'is_active' => true,
                ]);
            }

            Warehouse::create([
                'company_id' => $company->id,
                'restaurant_id' => $restaurant->id,
                'name' => 'Склад — '.$restaurant->name,
                'type' => 'restaurant',
            ]);

            Account::create([
                'company_id' => $company->id,
                'restaurant_id' => $restaurant->id,
                'name' => 'Касса — '.$restaurant->name,
                'type' => 'cash_register',
                'opening_balance' => 300000,
            ]);
        }

        Warehouse::create([
            'company_id' => $company->id,
            'restaurant_id' => null,
            'name' => 'Центральный склад',
            'type' => 'central',
        ]);

        Account::create([
            'company_id' => $company->id,
            'restaurant_id' => null,
            'name' => 'Расчетный счет — Halyk Bank',
            'type' => 'bank',
            'opening_balance' => 25000000,
        ]);

        // --- Users: владелец + администратор на каждый ресторан ----------------------
        User::create([
            'company_id' => $company->id,
            'name' => 'Нурлан Абенов',
            'email' => 'owner@shineproject.kz',
            'password' => 'password',
            'role' => 'OWNER',
            'position' => 'Владелец сети',
            'phone' => '+7 (701) 000-00-01',
        ]);

        $admins = [
            ['Айгерим Сапарова', 'admin.absent@shineproject.kz', 'absent', '+7 (701) 000-00-02'],
            ['Тимур Жаксылыков', 'admin.diamond@shineproject.kz', 'diamond', '+7 (701) 000-00-03'],
            ['Динара Ешимова', 'admin.qurmet@shineproject.kz', 'qurmet', '+7 (701) 000-00-04'],
        ];
        foreach ($admins as [$name, $email, $slug, $phone]) {
            $admin = User::create([
                'company_id' => $company->id,
                'name' => $name,
                'email' => $email,
                'password' => 'password',
                'role' => 'ADMIN',
                'position' => 'Администратор ресторана',
                'phone' => $phone,
            ]);
            $admin->restaurants()->sync([Restaurant::where('slug', $slug)->value('id')]);
        }
    }
}
