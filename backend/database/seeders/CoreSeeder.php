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

class CoreSeeder extends Seeder
{
    public function run(): void
    {
        $company = Company::create([
            'name' => 'Maison Restaurant Group',
            'legal_name' => 'ТОО «Maison Restaurant Group» (демо-компания)',
            'tax_id' => '000000000000',
            'phone' => '+7 (727) 000-00-00',
            'email' => 'hello@maison-group.example',
            'address' => 'г. Алматы, пр. Аль-Фараби, 77/8 (демо-адрес)',
        ]);

        // --- Transaction categories -------------------------------------------------
        $income = [
            ['Выручка ресторанов', 'sales', 'operating'],
            ['Доход от мероприятий', 'event_income', 'operating'],
            ['Прочие доходы', 'other_income', 'operating'],
            ['Кредиты и займы', 'loans', 'financing'],
        ];
        foreach ($income as $i => [$name, $slug, $section]) {
            TransactionCategory::create([
                'company_id' => $company->id, 'name' => $name, 'slug' => $slug,
                'type' => 'income', 'cash_flow_section' => $section, 'is_system' => true, 'sort_order' => $i,
            ]);
        }

        $expense = [
            ['Продукты и напитки', 'products', 'operating'],
            ['Аренда', 'rent', 'operating'],
            ['Фонд оплаты труда', 'payroll', 'operating'],
            ['Коммунальные услуги', 'utilities', 'operating'],
            ['Маркетинг', 'marketing', 'operating'],
            ['Ремонт и обслуживание', 'repair', 'operating'],
            ['Доставка и логистика', 'delivery', 'operating'],
            ['Налоги', 'taxes', 'operating'],
            ['Оборудование', 'equipment', 'investing'],
            ['Прочие расходы', 'other', 'operating'],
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
                'name' => 'Aurum',
                'slug' => 'aurum',
                'concept' => 'Modern European Fine Dining',
                'cuisine' => 'Современная европейская кухня',
                'short_description' => 'Гастрономический театр с дегустационными сетами и винной картой из 400 позиций.',
                'description' => "Aurum — флагман группы. Авторская европейская кухня, сезонные дегустационные сеты и одна из лучших винных карт города. Интерьер в тонах шампани и темного дерева, приглушенный свет и вид на горы.\n\nЗдесь проходят самые статусные ужины города: от камерных предложений руки и сердца до закрытых деловых встреч на высшем уровне.",
                'address' => 'пр. Аль-Фараби, 77/8',
                'district' => 'Бостандыкский район',
                'phone' => '+7 (727) 000-01-01',
                'email' => 'aurum@maison-group.example',
                'capacity' => 90,
                'average_check' => 28000,
                'chef_name' => 'Алексей Ким',
                'chef_story' => 'Шеф-повар Алексей Ким восемь лет работал в ресторанах Парижа и Копенгагена. Его кухня — диалог французской классики и казахских вкусов: томленая ягнятина с полынью, осетрина с соусом из кумыса.',
                'cover' => 'photo-1414235077428-338989a2e8c0',
                'gallery' => ['photo-1550966871-3ed3cdb5ed0c', 'photo-1432139555190-58524dae6a55', 'photo-1529692236671-f1f6cf9683ba', 'photo-1470337458703-46ad1756a187'],
                'spaces' => [
                    ['Главный зал', 'Панорамные окна, сцена для живой музыки, посадка до 60 гостей.', 60, 20, 'photo-1517248135467-4c7edcad34c4'],
                    ['Приватный зал «Золото»', 'Камерный зал с отдельным входом и персональным официантом.', 18, 6, 'photo-1544148103-0773bf10d330'],
                    ['Терраса', 'Летняя терраса с видом на горы. Работает с мая по сентябрь.', 40, 15, 'photo-1559339352-11d035aa65de'],
                ],
                'sort' => 1,
            ],
            [
                'name' => 'Ember & Oak',
                'slug' => 'ember-oak',
                'concept' => 'Premium Steakhouse',
                'cuisine' => 'Стейк-хаус, гриль',
                'short_description' => 'Сухое вызревание до 60 дней, дровяной гриль и библиотека виски.',
                'description' => "Ember & Oak — храм мяса. Собственная камера сухого вызревания, дровяной гриль хоспер и отрубы из Казахстана, Австралии и Японии.\n\nТемный дуб, кожа, огонь на открытой кухне. Идеальное место для мужских деловых ужинов и уверенных праздников.",
                'address' => 'пр. Достык, 105',
                'district' => 'Медеуский район',
                'phone' => '+7 (727) 000-02-02',
                'email' => 'ember@maison-group.example',
                'capacity' => 110,
                'average_check' => 24000,
                'chef_name' => 'Марат Оспанов',
                'chef_story' => 'Гриль-мастер Марат Оспанов — чемпион Центральной Азии по BBQ. Он лично отбирает каждый отруб и следит за камерами вызревания: минимум 21 день, флагманские стейки — до 60 дней.',
                'cover' => 'photo-1544025162-d76694265947',
                'gallery' => ['photo-1600891964092-4316c288032e', 'photo-1558030006-450675393462', 'photo-1533777857889-4be7c70b33f7', 'photo-1414235077428-338989a2e8c0'],
                'spaces' => [
                    ['Основной зал', 'Открытая кухня с хоспером, барная стойка, посадка до 70 гостей.', 70, 25, 'photo-1552566626-52f8b828add9'],
                    ['Виски-комната', 'Приватная комната с библиотекой виски и сигарным хьюмидором.', 14, 6, 'photo-1470337458703-46ad1756a187'],
                    ['Банкетный зал', 'Отдельный зал для корпоративов и торжеств.', 45, 20, 'photo-1519225421980-715cb0215aed'],
                ],
                'sort' => 2,
            ],
            [
                'name' => 'Levantine',
                'slug' => 'levantine',
                'concept' => 'Mediterranean Restaurant',
                'cuisine' => 'Средиземноморская кухня',
                'short_description' => 'Свежие морепродукты, печь-таннур и солнечная терраса в сердце города.',
                'description' => "Levantine — средиземноморское солнце в Алматы. Свежайшие морепродукты, овощи с фермерских хозяйств, оливковое масло первого отжима и хлеб из печи-таннур.\n\nСветлый интерьер с арками, льняным текстилем и живыми оливами. Ресторан для долгих семейных обедов и легких романтических ужинов.",
                'address' => 'ул. Кабанбай батыра, 51',
                'district' => 'Алмалинский район',
                'phone' => '+7 (727) 000-03-03',
                'email' => 'levantine@maison-group.example',
                'capacity' => 130,
                'average_check' => 16000,
                'chef_name' => 'Никос Пападакис',
                'chef_story' => 'Шеф Никос Пападакис родом с Крита. Его правило — не больше пяти ингредиентов в блюде: рыба, огонь, лимон, масло и соль. Всё остальное делает продукт.',
                'cover' => 'photo-1544148103-0773bf10d330',
                'gallery' => ['photo-1563379926898-05f4575a45d8', 'photo-1467003909585-2f8a72700288', 'photo-1546069901-ba9599a7e63c', 'photo-1559339352-11d035aa65de'],
                'spaces' => [
                    ['Светлый зал', 'Основной зал с арками и открытой кухней.', 80, 25, 'photo-1552566626-52f8b828add9'],
                    ['Терраса «Эгея»', 'Крытая терраса с оливами и виноградом.', 50, 20, 'photo-1559339352-11d035aa65de'],
                ],
                'sort' => 3,
            ],
            [
                'name' => 'Kokoro',
                'slug' => 'kokoro',
                'concept' => 'Contemporary Asian',
                'cuisine' => 'Современная азиатская кухня',
                'short_description' => 'Омакасе-бар, робата-гриль и коктейли на японских дистиллятах.',
                'description' => "Kokoro — современная Азия без компромиссов. Омакасе-сеты за баром на 10 персон, робата-гриль, свежая рыба трижды в неделю.\n\nМинимализм, камень, теплый свет. Вечером — DJ-сеты и коктейльная карта на японских дистиллятах.",
                'address' => 'ул. Панфилова, 92',
                'district' => 'Медеуский район',
                'phone' => '+7 (727) 000-04-04',
                'email' => 'kokoro@maison-group.example',
                'capacity' => 100,
                'average_check' => 19000,
                'chef_name' => 'Дмитрий Цой',
                'chef_story' => 'Шеф Дмитрий Цой стажировался в Токио и Сеуле. Его омакасе — это 12 подач, в которых японская техника встречается с корейским темпераментом.',
                'cover' => 'photo-1552566626-52f8b828add9',
                'gallery' => ['photo-1555396273-367ea4eb4db5', 'photo-1579871494447-9811cf80d66c', 'photo-1553621042-f6e147245754', 'photo-1533777857889-4be7c70b33f7'],
                'spaces' => [
                    ['Основной зал', 'Зал с робата-грилем и панорамной кухней.', 60, 20, 'photo-1517248135467-4c7edcad34c4'],
                    ['Омакасе-бар', 'Барная стойка шефа на 10 персон. Только дегустационные сеты.', 10, 4, 'photo-1579871494447-9811cf80d66c'],
                    ['Лаунж', 'Вечерний лаунж с диджеем и коктейльной картой.', 30, 10, 'photo-1470337458703-46ad1756a187'],
                ],
                'sort' => 4,
            ],
            [
                'name' => 'Fiorentina',
                'slug' => 'fiorentina',
                'concept' => 'Modern Italian',
                'cuisine' => 'Итальянская кухня',
                'short_description' => 'Паста ручной работы, неаполитанская печь и семейная атмосфера.',
                'description' => "Fiorentina — итальянский дом семьи Maison. Паста раскатывается вручную каждое утро, пицца печется в неаполитанской дровяной печи при 450 градусах, а тирамису собирают при госте.\n\nШумно, тепло, по-домашнему. Большие столы для больших семей и компаний.",
                'address' => 'пр. Абая, 44',
                'district' => 'Бостандыкский район',
                'phone' => '+7 (727) 000-05-05',
                'email' => 'fiorentina@maison-group.example',
                'capacity' => 120,
                'average_check' => 15000,
                'chef_name' => 'Паоло Риччи',
                'chef_story' => 'Шеф Паоло Риччи из Флоренции готовит по рецептам своей бабушки Нонны Розы. Мука — из Италии, томаты — сан-марцано, страсть — семейная.',
                'cover' => 'photo-1424847651672-bf20a4b0982b',
                'gallery' => ['photo-1473093295043-cdd812d0e601', 'photo-1565299624946-b28f40a0ae38', 'photo-1551024506-0bccd828d307', 'photo-1414235077428-338989a2e8c0'],
                'spaces' => [
                    ['Основной зал', 'Зал с открытой печью и семейными столами.', 80, 30, 'photo-1552566626-52f8b828add9'],
                    ['Зал «Тоскана»', 'Отдельный зал для семейных торжеств.', 40, 15, 'photo-1519225421980-715cb0215aed'],
                ],
                'sort' => 5,
            ],
            [
                'name' => 'The Cellar',
                'slug' => 'the-cellar',
                'concept' => 'Private Dining & Lounge',
                'cuisine' => 'Авторская кухня, винный бар',
                'short_description' => 'Закрытый клубный формат: винный погреб, камин и ужины по приглашениям.',
                'description' => "The Cellar — самое закрытое место группы. Винный погреб на 2000 бутылок, каминный зал и кухня, которая работает только под конкретный ужин.\n\nЗдесь не бывает случайных гостей: приватные ужины, закрытые дегустации, переговоры за бокалом бургундского. Каждое мероприятие собирается индивидуально.",
                'address' => 'ул. Гоголя, 24',
                'district' => 'Медеуский район',
                'phone' => '+7 (727) 000-06-06',
                'email' => 'cellar@maison-group.example',
                'capacity' => 60,
                'average_check' => 40000,
                'chef_name' => 'Айгерим Сатпаева',
                'chef_story' => 'Шеф Айгерим Сатпаева не имеет постоянного меню. Каждый ужин она собирает под гостей: от сет-ужина на двоих до гала-ужина на шестьдесят персон.',
                'cover' => 'photo-1470337458703-46ad1756a187',
                'gallery' => ['photo-1510812431401-41d2bd2722f3', 'photo-1414235077428-338989a2e8c0', 'photo-1529692236671-f1f6cf9683ba', 'photo-1533777857889-4be7c70b33f7'],
                'spaces' => [
                    ['Каминный зал', 'Главный зал с камином и длинным дубовым столом.', 30, 10, 'photo-1517248135467-4c7edcad34c4'],
                    ['Винный погреб', 'Стол на 12 персон среди винных стеллажей.', 12, 4, 'photo-1510812431401-41d2bd2722f3'],
                    ['Лаунж', 'Мягкая зона для аперитивов и дижестивов.', 20, 8, 'photo-1470337458703-46ad1756a187'],
                ],
                'sort' => 6,
            ],
        ];

        $eventOptions = ['private_hall', 'special_menu', 'decor', 'live_music', 'dj', 'projector', 'screen', 'stage', 'photographer', 'welcome_drinks'];

        $openingHours = [
            'mon' => '12:00–00:00', 'tue' => '12:00–00:00', 'wed' => '12:00–00:00',
            'thu' => '12:00–00:00', 'fri' => '12:00–02:00', 'sat' => '12:00–02:00', 'sun' => '12:00–23:00',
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
                'address' => 'г. Алматы, '.$data['address'],
                'district' => $data['district'],
                'phone' => $data['phone'],
                'email' => $data['email'],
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

            foreach ($data['spaces'] as [$name, $description, $capacity, $min, $image]) {
                EventSpace::create([
                    'restaurant_id' => $restaurant->id,
                    'name' => $name,
                    'description' => $description,
                    'capacity' => $capacity,
                    'minimum_guests' => $min,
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
                'opening_balance' => 500000,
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
            'opening_balance' => 45000000,
        ]);

        Account::create([
            'company_id' => $company->id,
            'restaurant_id' => null,
            'name' => 'Корпоративная карта',
            'type' => 'card',
            'opening_balance' => 3000000,
        ]);

        // --- Users ------------------------------------------------------------------
        User::create([
            'company_id' => $company->id,
            'name' => 'Асель Нурланова',
            'email' => 'owner@maison.kz',
            'password' => 'password',
            'role' => 'OWNER',
            'position' => 'Владелец группы',
            'phone' => '+7 (701) 000-00-01',
        ]);

        User::create([
            'company_id' => $company->id,
            'name' => 'Гульнара Ахметова',
            'email' => 'accountant@maison.kz',
            'password' => 'password',
            'role' => 'ACCOUNTANT',
            'position' => 'Главный бухгалтер',
            'phone' => '+7 (701) 000-00-02',
        ]);

        $manager = User::create([
            'company_id' => $company->id,
            'name' => 'Тимур Жаксылыков',
            'email' => 'manager@maison.kz',
            'password' => 'password',
            'role' => 'RESTAURANT_MANAGER',
            'position' => 'Управляющий Aurum',
            'phone' => '+7 (701) 000-00-03',
        ]);
        $manager->restaurants()->sync([Restaurant::where('slug', 'aurum')->value('id')]);

        User::create([
            'company_id' => $company->id,
            'name' => 'Ерлан Досжанов',
            'email' => 'warehouse@maison.kz',
            'password' => 'password',
            'role' => 'WAREHOUSE_MANAGER',
            'position' => 'Заведующий складом',
            'phone' => '+7 (701) 000-00-04',
        ]);
    }
}
