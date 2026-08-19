<?php

namespace Database\Seeders;

use App\Models\Account;
use App\Models\Company;
use App\Models\Customer;
use App\Models\Debt;
use App\Models\EventBooking;
use App\Models\PurchaseOrder;
use App\Models\Restaurant;
use App\Models\Transaction;
use App\Models\TransactionCategory;
use App\Models\User;
use App\Models\WaitlistEntry;
use App\Services\InventoryService;
use Carbon\Carbon;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

/**
 * 12 месяцев банкетной истории: брони по залам (без пересечений), платежи
 * тремя фазами через реальные транзакции, фиксированные расходы месяца,
 * дебиторка «не доплатили», лист ожидания и немного закупок.
 */
class BanquetHistorySeeder extends Seeder
{
    private array $incomeCat;

    private array $expenseCat;

    private Account $bank;

    /** restaurant_id => ['standard' => BanquetMenuVersion, 'premium' => BanquetMenuVersion] */
    private array $menus = [];

    /** restaurant_id => массив Service (включая общесетевые). */
    private array $servicePool = [];

    public function run(): void
    {
        mt_srand(20260812);

        $company = Company::first();
        $owner = User::where('role', 'OWNER')->first();
        $restaurants = Restaurant::with('eventSpaces')->get();

        $this->bank = Account::where('type', 'bank')->firstOrFail();
        $this->incomeCat = TransactionCategory::where('company_id', $company->id)->where('type', 'income')->pluck('id', 'slug')->all();
        $this->expenseCat = TransactionCategory::where('company_id', $company->id)->where('type', 'expense')->pluck('id', 'slug')->all();

        // --- Клиенты ----------------------------------------------------------------
        $first = ['Айгерим', 'Асел', 'Бакыт', 'Гульмира', 'Данияр', 'Ерлан', 'Жанар', 'Кайрат', 'Мадина', 'Нурсултан',
            'Салтанат', 'Серик', 'Толкын', 'Айбек', 'Динара', 'Женис', 'Куаныш', 'Лязат', 'Марат', 'Сауле'];
        $last = ['Абенов', 'Бекова', 'Габдуллин', 'Дюсембаев', 'Ержанова', 'Жумабеков', 'Ибраев', 'Касымова',
            'Мухамеджанов', 'Нурпеисова', 'Омаров', 'Рахимова', 'Сулейменов', 'Токтарова', 'Утегенов'];

        $customers = [];
        for ($i = 0; $i < 60; $i++) {
            $customers[] = Customer::create([
                'company_id' => $company->id,
                'name' => $first[array_rand($first)].' '.$last[array_rand($last)],
                'phone' => '+7 (7'.mt_rand(0, 7).'7) '.mt_rand(100, 999).'-'.sprintf('%02d', mt_rand(0, 99)).'-'.sprintf('%02d', mt_rand(0, 99)),
                'email' => 'client'.($i + 1).'@example.kz',
            ]);
        }

        // --- Банкетные меню: пакет «цена за место», версия 1 годовой давности --------
        $this->createMenus($company, $restaurants, $owner);

        // --- Персонал: ставки поваров (с историей) и ростер официантов ---------------
        \App\Models\CookRate::create([
            'company_id' => $company->id, 'rate_per_guest' => 200,
            'valid_from' => now()->subMonths(12)->startOfMonth()->toDateString(), 'created_by' => $owner->id,
        ]);
        \App\Models\CookRate::create([
            'company_id' => $company->id, 'rate_per_guest' => 250,
            'valid_from' => now()->subMonths(3)->startOfMonth()->toDateString(), 'created_by' => $owner->id,
        ]);
        $this->createWaiters($company, $restaurants, $first, $last);
        $this->createServices($company, $restaurants);

        // --- Брони: по датам и залам, без пересечений by construction ----------------
        $seq = 1;
        $start = now()->copy()->subMonths(12)->startOfMonth();
        $end = now()->copy()->addDays(60);

        foreach ($restaurants as $restaurant) {
            $admin = $restaurant->users()->first() ?? $owner;
            $cash = Account::where('restaurant_id', $restaurant->id)->where('type', 'cash_register')->first();
            $pricePerSeat = match ($restaurant->slug) {
                'absent' => 15000,
                'diamond' => 13000,
                default => 11000,
            };

            for ($date = $start->copy(); $date->lte($end); $date->addDay()) {
                $isWeekend = $date->isFriday() || $date->isSaturday() || $date->isSunday();
                $isSummer = in_array($date->month, [6, 7, 8]);

                foreach ($restaurant->eventSpaces as $space) {
                    // Вечерний банкет
                    $chance = ($isWeekend ? 55 : 18) + ($isSummer ? 20 : 0);
                    if (mt_rand(1, 100) <= $chance) {
                        $this->makeBooking($company, $restaurant, $space, $customers, $admin, $owner, $cash, $pricePerSeat, $date, 'evening', $seq++);
                    }

                    // Дневной Ас / кудалык
                    if (mt_rand(1, 100) <= ($isWeekend ? 22 : 10)) {
                        $this->makeBooking($company, $restaurant, $space, $customers, $admin, $owner, $cash, $pricePerSeat, $date, 'day', $seq++);
                    }
                }
            }

            $this->seedMonthlyExpenses($company, $restaurant);
            $this->seedPurchases($company, $restaurant, $admin);
        }

        // --- Смены официантов: явки, неявки, оплата -----------------------------------
        $this->seedShifts($company);

        // --- Складской оборот: приход под потребность, выдачи на банкеты ------------
        $this->seedConsumptionFlow($company, $restaurants);

        // --- История закупочных цен: помесячные приемки для аналитики владельца ------
        $this->seedPriceHistory($company);

        // --- Имущество и товары клиента ----------------------------------------------
        $this->seedAssetsAndClientGoods($company, $restaurants, $owner);

        // --- Отчеты банкетов: старые утверждены, свежие в очереди владельца ----------
        $this->seedReports($company, $owner);

        // --- Связанные брони (§5.1): кудалык днем + той вечером у одного клиента -----
        $this->linkRelatedPairs($company);

        // --- Лист ожидания на ближайшие занятые субботы -------------------------------
        $busy = EventBooking::where('status', 'CONFIRMED')
            ->where('date', '>=', now()->toDateString())
            ->orderBy('date')->limit(3)->get();
        foreach ($busy as $b) {
            WaitlistEntry::create([
                'company_id' => $company->id,
                'restaurant_id' => $b->restaurant_id,
                'event_space_id' => $b->event_space_id,
                'customer_id' => $customers[array_rand($customers)]->id,
                'date' => $b->date,
                'desired_start' => '18:00:00',
                'desired_end' => '23:00:00',
                'guests' => $b->guests,
                'note' => 'Готовы занять дату, если освободится.',
                'status' => 'WAITING',
                'created_by' => $owner->id,
            ]);
        }
    }

    /** Меню-пакеты: Standard по базовой цене ресторана, Premium дороже. */
    private function createMenus(Company $company, $restaurants, User $owner): void
    {
        foreach ($restaurants as $restaurant) {
            $basePrice = match ($restaurant->slug) {
                'absent' => 15000,
                'diamond' => 13000,
                default => 11000,
            };

            $dishes = \App\Models\MenuItem::where('company_id', $company->id)
                ->where(fn ($q) => $q->whereNull('restaurant_id')->orWhere('restaurant_id', $restaurant->id))
                ->with('category:id,name')
                ->get();

            $lightCats = ['Хлебная корзина', 'Напитки', 'Десерты и чайный стол'];

            foreach ([
                ['Той-даcтархан Standard', $basePrice, 0.75],
                ['Той-даcтархан Premium', $basePrice + 4000, 1.0],
            ] as [$name, $price, $share]) {
                $menu = \App\Models\BanquetMenu::create([
                    'company_id' => $company->id,
                    'restaurant_id' => $restaurant->id,
                    'name' => $name,
                    'description' => $share < 1 ? 'Базовый пакет дастархана' : 'Расширенный пакет с фирменными блюдами',
                    'is_active' => true,
                ]);

                $version = $menu->versions()->create([
                    'version' => 1,
                    'price_per_seat' => $price,
                    'valid_from' => now()->subMonths(12)->startOfMonth()->toDateString(),
                    'is_current' => true,
                    'created_by' => $owner->id,
                ]);

                $selected = $dishes->filter(fn ($d) => $share >= 1 || mt_rand(1, 100) <= $share * 100)->values();
                foreach ($selected as $i => $dish) {
                    $version->items()->create([
                        'menu_item_id' => $dish->id,
                        'plates_per_table' => in_array($dish->category?->name, $lightCats) ? 1 : 2,
                        'podium_plates' => 1,
                        'provided_by' => 'restaurant',
                        'sort_order' => $i,
                    ]);
                }

                $this->menus[$restaurant->id][$share < 1 ? 'standard' : 'premium'] = $version;
            }
        }
    }

    /** Каталог услуг: сетевые (сервисный сбор, сервировка) + ресторанные допы. */
    private function createServices(Company $company, $restaurants): void
    {
        $network = [
            // Обслуживание 10% — в кассу ресторана, не официантам (§5.3 ТЗ).
            \App\Models\Service::create(['company_id' => $company->id, 'name' => 'Обслуживание 10%', 'type' => 'percent', 'price' => 10, 'sort_order' => 0]),
            // Сервисный сбор 10 000 ₸ (Этап 7 ТЗ): обязателен, не возвращается,
            // покрывает бой имущества; сверх суммы — доначисление клиенту.
            \App\Models\Service::create([
                'company_id' => $company->id, 'name' => 'Сервисный сбор (покрытие боя)',
                'type' => 'fixed', 'price' => 10000, 'sort_order' => 1,
                'is_mandatory' => true, 'covers_damage' => true, 'is_refundable' => false,
            ]),
            \App\Models\Service::create(['company_id' => $company->id, 'name' => 'Доп. сервировка', 'type' => 'per_person', 'price' => 1500, 'sort_order' => 6]),
        ];

        foreach ($restaurants as $restaurant) {
            $own = [
                \App\Models\Service::create(['company_id' => $company->id, 'restaurant_id' => $restaurant->id, 'name' => 'Оформление зала', 'type' => 'fixed', 'price' => $restaurant->slug === 'absent' ? 200000 : 150000, 'sort_order' => 2]),
                // Аппаратура: светомузыка, звук, LED-экран — 150 000 ₸ (§5.3 ТЗ).
                \App\Models\Service::create(['company_id' => $company->id, 'restaurant_id' => $restaurant->id, 'name' => 'Аппаратура (свет, звук, LED-экран)', 'type' => 'fixed', 'price' => 150000, 'sort_order' => 3]),
                \App\Models\Service::create(['company_id' => $company->id, 'restaurant_id' => $restaurant->id, 'name' => 'Детский стол', 'type' => 'fixed', 'price' => 45000, 'sort_order' => 4]),
                \App\Models\Service::create(['company_id' => $company->id, 'restaurant_id' => $restaurant->id, 'name' => 'Фуршетный стол', 'type' => 'fixed', 'price' => 60000, 'sort_order' => 5]),
            ];

            $this->servicePool[$restaurant->id] = array_merge($network, $own);
        }
    }

    private function makeBooking(Company $company, Restaurant $restaurant, $space, array $customers, User $admin, User $owner, ?Account $cash, int $pricePerSeat, Carbon $date, string $slot, int $seq): void
    {
        $isDay = $slot === 'day';
        $type = $isDay
            ? (mt_rand(1, 100) <= 55 ? 'AS' : 'KUDALYK')
            : ['WEDDING', 'WEDDING', 'ANNIVERSARY', 'KUDALYK', 'CORPORATE', 'BIRTHDAY'][mt_rand(0, 5)];

        // §3 ТЗ: часть залов один из типов не проводит вовсе — караоке-зал
        // Absent, Golden, Silver и малый зал Qurmet закрыты под Ас.
        if ($type === 'AS' && ! $space->accepts('AS')) {
            $type = 'KUDALYK';
        }
        if (! $space->accepts($type)) {
            return;
        }

        // Пакет: в основном Standard, каждый пятый банкет — Premium.
        $menuVersion = $this->menus[$restaurant->id][mt_rand(1, 100) <= 20 ? 'premium' : 'standard'] ?? null;
        if ($menuVersion) {
            $pricePerSeat = (int) $menuVersion->price_per_seat;
        }

        // Ас — 1.5–3 часа днем; банкет — 5–6 часов вечером. Сетка 30 минут.
        $startMinute = $isDay ? [720, 750, 780][mt_rand(0, 2)] : [1020, 1050, 1080][mt_rand(0, 2)];
        $durationMinutes = $isDay ? [90, 120, 150, 180][mt_rand(0, 3)] : [300, 330, 360][mt_rand(0, 2)];

        // Гости — внутри границ ЭТОГО типа мероприятия, а не общей
        // вместимости зала: на Ас сажают плотнее, чем на банкет.
        $ceiling = $space->capacityFor($type);
        $floor = $space->minGuestsFor($type);
        $guests = min($ceiling, max($floor, (int) round($ceiling * mt_rand(55, 95) / 100)));
        $podium = $type === 'WEDDING' ? 4 : 0;
        $isPast = $date->lt(now()->startOfDay());

        // Статусы: прошлое — проведено/отменено/потеряно; будущее — воронка.
        $roll = mt_rand(1, 100);
        if ($isPast) {
            $status = $roll <= 86 ? 'COMPLETED' : ($roll <= 93 ? 'CANCELLED' : 'LOST');
        } else {
            $status = $roll <= 35 ? 'CONFIRMED' : ($roll <= 55 ? 'AGREED' : ($roll <= 70 ? 'VISITED' : ($roll <= 85 ? 'CONTACTED' : 'NEW')));
        }

        $sources = ['instagram', 'instagram', 'instagram', 'instagram', '2gis', '2gis', 'referral', 'referral', 'returning', 'website', 'phone', 'other'];

        $hasDiscount = in_array($status, ['COMPLETED', 'CONFIRMED']) && mt_rand(1, 100) <= 15;
        $discountPercent = $hasDiscount ? [5, 5, 7, 10][mt_rand(0, 3)] : null;

        $booking = EventBooking::create([
            'public_id' => sprintf('EV-%s-%04d', $date->format('Y'), $seq),
            'company_id' => $company->id,
            'restaurant_id' => $restaurant->id,
            'event_space_id' => $space->id,
            'customer_id' => $customers[array_rand($customers)]->id,
            'date' => $date->toDateString(),
            'start_time' => sprintf('%02d:%02d:00', intdiv($startMinute, 60), $startMinute % 60),
            'end_time' => $startMinute + $durationMinutes >= 1440 ? '23:59:59' : sprintf('%02d:%02d:00', intdiv($startMinute + $durationMinutes, 60), ($startMinute + $durationMinutes) % 60),
            'duration_minutes' => $durationMinutes,
            'duration_hours' => (int) ceil($durationMinutes / 60),
            'guests' => $guests,
            'seats' => $guests,
            'podium_seats' => $podium,
            'price_per_seat' => in_array($status, ['NEW', 'CONTACTED']) ? null : $pricePerSeat,
            'banquet_menu_version_id' => in_array($status, ['NEW', 'CONTACTED']) ? null : $menuVersion?->id,
            'discount_percent' => $discountPercent,
            'discount_reason' => $discountPercent ? ($discountPercent >= 10 ? 'Согласовано с владельцем' : 'Постоянный клиент') : null,
            'discount_by' => $discountPercent ? $owner->id : null,
            'event_type' => $type,
            'source' => $sources[array_rand($sources)],
            'options' => [],
            'status' => $status,
            'cancelled_reason' => $status === 'CANCELLED' ? 'Клиент отменил мероприятие' : null,
            'manager_id' => $admin->id,
            'created_at' => $date->copy()->subDays(mt_rand(25, 70)),
        ]);

        // Услуги: банкеты берут допы (Ас — обычно без них). Снапшоты цен.
        if (! $isDay && ! in_array($status, ['NEW', 'CONTACTED', 'LOST'])) {
            $pool = $this->servicePool[$restaurant->id] ?? [];
            foreach ($pool as $svc) {
                $chance = match (true) {
                    $svc->is_mandatory => 100,               // сервисный сбор — всегда
                    $svc->type === 'percent' => 65,          // обслуживание 10%
                    $svc->name === 'Оформление зала' => 40,
                    str_starts_with($svc->name, 'Аппаратура') => 30,
                    default => 15,
                };
                if (mt_rand(1, 100) <= $chance) {
                    // Фуршет иногда идет подарком: продукты и повар — от ресторана (§5.3 ТЗ).
                    $isGift = $svc->name === 'Фуршетный стол' && mt_rand(1, 100) <= 30;

                    $booking->services()->create([
                        'service_id' => $svc->id,
                        'name' => $svc->name,
                        'type' => $svc->type,
                        'price' => $svc->price,
                        'covers_damage' => (bool) $svc->covers_damage,
                        'quantity' => 1,
                        'is_gift' => $isGift,
                        'gift_cost' => $isGift ? mt_rand(18, 34) * 1000 : 0,
                    ]);
                }
            }
            $booking->unsetRelation('services');
        }

        // Платежи: депозит держит дату; отмененные успели внести только депозит.
        if (in_array($status, ['CONFIRMED', 'COMPLETED', 'CANCELLED'])) {
            $invoice = $booking->invoiceTotal();
            $depositAmount = [50000, 70000, 100000][mt_rand(0, 2)];
            $paid = $this->payment($booking, 'deposit', $depositAmount, $date->copy()->subDays(mt_rand(20, 60)), $cash);

            if ($status !== 'CANCELLED') {
                // Закупочный платеж ~половина остатка за 1–2 недели до события.
                if ($status === 'COMPLETED' || $date->copy()->subDays(14)->isPast()) {
                    $purchasing = round(($invoice - $depositAmount) * mt_rand(40, 55) / 100, -3);
                    if ($purchasing > 0) {
                        $paid += $this->payment($booking, 'purchasing', $purchasing, $date->copy()->subDays(mt_rand(7, 14)), $cash);
                    }
                }

                if ($status === 'COMPLETED') {
                    $booking->update(['final_amount' => $invoice]);

                    // 6% «знакомых владельца» не закрывают счет — висит дебиторка.
                    if (mt_rand(1, 100) <= 6) {
                        Debt::create([
                            'company_id' => $company->id,
                            'restaurant_id' => $restaurant->id,
                            'type' => 'receivable',
                            'counterparty_type' => Customer::class,
                            'counterparty_id' => $booking->customer_id,
                            'counterparty_name' => $booking->customer->name,
                            'amount' => round($invoice - $paid, 2),
                            'paid_amount' => 0,
                            'due_date' => $date->copy()->addDays(7)->toDateString(),
                            'status' => 'OVERDUE',
                            'description' => "Остаток по мероприятию {$booking->public_id}",
                            'reference_type' => EventBooking::class,
                            'reference_id' => $booking->id,
                        ]);
                    } else {
                        $this->payment($booking, 'final', round($invoice - $paid, 2), $date, $cash);
                    }
                }
            }

            $booking->update(['deposit' => $depositAmount]);
        }
    }

    /** Платеж фазы + реальная транзакция дохода. Возвращает сумму. */
    private function payment(EventBooking $booking, string $type, float $amount, Carbon $date, ?Account $cash): float
    {
        if ($amount <= 0) {
            return 0;
        }

        // Оплата в сети строго наличными (ответ раздела 17 ТЗ).
        $method = 'cash';
        $account = $method === 'cash' && $cash ? $cash : $this->bank;

        // Платёж клиента — движение денег. Выручка признаётся отдельно,
        // датой мероприятия: иначе задаток за будущую свадьбу попал бы
        // в прибыль месяца, в котором свадьбы ещё не было.
        $tx = Transaction::create([
            ...\App\Support\LedgerEvent::flags(\App\Support\LedgerEvent::CLIENT_PAYMENT),
            'company_id' => $booking->company_id,
            'restaurant_id' => $booking->restaurant_id,
            'account_id' => $account->id,
            'category_id' => $this->incomeCat['event_income'] ?? null,
            'type' => 'income',
            'status' => 'PAID',
            'amount' => $amount,
            'date' => $date->toDateString(),
            'paid_date' => $date->toDateString(),
            'payment_method' => $method,
            'counterparty_name' => $booking->customer->name,
            'description' => match ($type) {
                'deposit' => "Депозит по брони {$booking->public_id}",
                'purchasing' => "Закупочный платеж по брони {$booking->public_id}",
                default => "Финальный платеж по брони {$booking->public_id}",
            },
            'reference_type' => EventBooking::class,
            'reference_id' => $booking->id,
            'created_at' => $date,
        ]);

        $booking->payments()->create([
            'company_id' => $booking->company_id,
            'type' => $type,
            'amount' => $amount,
            'method' => $method,
            'account_id' => $account->id,
            'date' => $date->toDateString(),
            'transaction_id' => $tx->id,
            'created_at' => $date,
        ]);

        return $amount;
    }

    /**
     * Несколько пар «дневной кудалык + вечерний той» в один день у одного
     * клиента: связываем группой и выравниваем клиента (§5.1).
     */
    private function linkRelatedPairs(Company $company): void
    {
        $days = EventBooking::where('company_id', $company->id)
            ->whereIn('status', ['CONFIRMED', 'COMPLETED'])
            ->selectRaw('restaurant_id, date, COUNT(*) as cnt')
            ->groupBy('restaurant_id', 'date')
            ->having('cnt', '>=', 2)
            ->orderByDesc('date')
            ->limit(6)
            ->get();

        foreach ($days as $day) {
            $pair = EventBooking::where('restaurant_id', $day->restaurant_id)
                ->whereDate('date', $day->date)
                ->whereIn('status', ['CONFIRMED', 'COMPLETED'])
                ->orderBy('start_time')
                ->limit(2)->get();

            if ($pair->count() < 2 || $pair[0]->event_space_id === $pair[1]->event_space_id) {
                continue;
            }

            $groupId = \Illuminate\Support\Str::uuid()->toString();
            $customerId = $pair[0]->customer_id;

            // Дневное событие становится кудалыком — а у кудалыка границы
            // зала банкетные, не поминочные. Ужимаем гостей под них, иначе
            // бывший Ас на 480 человек окажется в зале на 360.
            $space = $pair[0]->eventSpace;
            $seats = (int) ($pair[0]->seats ?? $pair[0]->guests);
            if ($space && $space->accepts('KUDALYK')) {
                $seats = min($space->capacityFor('KUDALYK'), max($space->minGuestsFor('KUDALYK'), $seats));
            }

            $pair[0]->update([
                'related_group_id' => $groupId,
                'event_type' => 'KUDALYK',
                'guests' => $seats,
                'seats' => $seats,
            ]);
            $pair[1]->update(['related_group_id' => $groupId, 'customer_id' => $customerId]);
        }
    }

    /** Ростер официантов: 14–16 на ресторан, пара разовых, один в ЧС. */
    private function createWaiters(Company $company, $restaurants, array $first, array $last): void
    {
        foreach ($restaurants as $restaurant) {
            $count = mt_rand(14, 16);
            for ($i = 0; $i < $count; $i++) {
                $status = $i === 0 ? 'BLACKLISTED' : ($i <= 3 ? 'OCCASIONAL' : 'REGULAR');
                \App\Models\Waiter::create([
                    'company_id' => $company->id,
                    'restaurant_id' => $restaurant->id,
                    'name' => $first[array_rand($first)].' '.$last[array_rand($last)],
                    'phone' => '+7 (70'.mt_rand(0, 9).') '.mt_rand(100, 999).'-'.sprintf('%02d', mt_rand(0, 99)).'-'.sprintf('%02d', mt_rand(0, 99)),
                    'status' => $status,
                    'rate_per_table' => [7000, 8000, 8000, 9000][mt_rand(0, 3)],
                    'podium_rate' => 5000,
                    'note' => $status === 'BLACKLISTED' ? 'Две неявки подряд без предупреждения' : null,
                ]);
            }
        }
    }

    /**
     * Смены: один официант — один-два стола. Прошедшие банкеты — явка ~94%,
     * будущие — назначения. Старые месяцы выплачены.
     */
    private function seedShifts(Company $company): void
    {
        $waitersByRestaurant = \App\Models\Waiter::where('status', '!=', 'BLACKLISTED')
            ->get()->groupBy('restaurant_id');

        $bookings = EventBooking::with('restaurant:id,seats_per_table')
            ->where('company_id', $company->id)
            ->whereIn('status', ['CONFIRMED', 'COMPLETED'])
            ->get();

        $monthStart = now()->startOfMonth();
        $rows = [];

        foreach ($bookings as $booking) {
            $roster = ($waitersByRestaurant[$booking->restaurant_id] ?? collect())->shuffle()->values();
            if ($roster->isEmpty()) {
                continue;
            }

            $tablesLeft = $booking->tablesCount();
            $isPast = $booking->status === 'COMPLETED';
            $isPaid = $isPast && $booking->date->lt($monthStart);
            $podiumTaken = false;
            $w = 0;

            while ($tablesLeft > 0 && $w < $roster->count()) {
                $waiter = $roster[$w++];
                $tables = min($tablesLeft, mt_rand(1, 2));
                $tablesLeft -= $tables;

                $servesPodium = ! $podiumTaken && $booking->podium_seats > 0;
                $podiumTaken = $podiumTaken || $servesPodium;

                $attendance = $isPast ? (mt_rand(1, 100) <= 94 ? 'SHOWED' : 'NO_SHOW') : 'PLANNED';
                $bonus = $isPast && mt_rand(1, 100) <= 8 ? 3000 : 0;
                $penalty = $isPast && mt_rand(1, 100) <= 5 ? 2000 : 0;

                $payment = $attendance === 'NO_SHOW' ? 0 : round(
                    $tables * (float) $waiter->rate_per_table
                    + ($servesPodium ? (float) $waiter->podium_rate : 0)
                    + $bonus - $penalty, 2);

                $rows[] = [
                    'company_id' => $company->id,
                    'event_booking_id' => $booking->id,
                    'waiter_id' => $waiter->id,
                    'tables_assigned' => $tables,
                    'serves_podium' => $servesPodium,
                    'attendance' => $attendance,
                    'rate_per_table' => $waiter->rate_per_table,
                    'podium_pay' => $waiter->podium_rate,
                    'bonus' => $bonus,
                    'penalty' => $penalty,
                    'payment' => $payment,
                    'paid_at' => $isPaid && $attendance === 'SHOWED' ? $booking->date->copy()->addDays(3) : null,
                    'transaction_id' => null,
                    'note' => null,
                    'created_at' => $booking->date->copy()->subDays(3),
                    'updated_at' => $booking->date,
                ];
            }
        }

        foreach (array_chunk($rows, 500) as $chunk) {
            \Illuminate\Support\Facades\DB::table('waiter_shifts')->insert($chunk);
        }
    }

    /**
     * Отчеты по проведенным банкетам: закрытые месяцы утверждены, прошлый —
     * на утверждении, текущий — черновики. Себестоимость плановая (по нормам),
     * персонал — из смен официантов + ставка поваров на дату банкета,
     * аллокация фиксированных — поровну между банкетами месяца.
     */
    private function seedReports(Company $company, User $owner): void
    {
        // Стоимость одной «тарелко-порции» по версиям меню — считаем один раз.
        $versionCosts = [];
        foreach (\App\Models\BanquetMenuVersion::with('items.menuItem.recipeItems.product')->get() as $version) {
            $perTable = 0.0;
            $perPodium = 0.0;
            foreach ($version->items as $item) {
                if ($item->provided_by === 'client') {
                    continue;
                }
                $unitCost = 0.0;
                foreach ($item->menuItem?->recipeItems ?? [] as $ri) {
                    $unitCost += (float) $ri->quantity * (float) ($ri->product?->avg_price ?? 0);
                }
                $perTable += $unitCost * (int) $item->plates_per_table;
                $perPodium += $unitCost * (int) $item->podium_plates;
            }
            $versionCosts[$version->id] = ['table' => $perTable, 'podium' => $perPodium];
        }

        $fixedSlugs = ['rent', 'payroll', 'utilities'];
        $currentMonth = now()->format('Y-m');
        $prevMonth = now()->subMonthNoOverflow()->format('Y-m');

        // Персонал: официанты — суммой смен с явкой, повара — по ставке даты.
        $waiterTotals = \Illuminate\Support\Facades\DB::table('waiter_shifts')
            ->where('attendance', 'SHOWED')
            ->selectRaw('event_booking_id, SUM(payment) as total')
            ->groupBy('event_booking_id')
            ->pluck('total', 'event_booking_id');
        $cookRateSince = now()->subMonths(3)->startOfMonth();

        $completed = EventBooking::with(['payments', 'restaurant', 'services'])
            ->where('company_id', $company->id)
            ->where('status', 'COMPLETED')
            ->orderBy('date')
            ->get();

        $rows = [];
        foreach ($completed->groupBy(fn ($b) => $b->restaurant_id.'|'.$b->date->format('Y-m')) as $key => $group) {
            [$restaurantId, $month] = explode('|', $key);

            $fixed = (float) Transaction::where('company_id', $company->id)
                ->where('restaurant_id', $restaurantId)
                ->where('type', 'expense')
                ->whereIn('status', ['APPROVED', 'PAID'])
                ->whereBetween('date', [$month.'-01', date('Y-m-t', strtotime($month.'-01'))])
                ->whereHas('category', fn ($q) => $q->whereIn('slug', $fixedSlugs))
                ->sum('amount');

            $peersCount = EventBooking::where('restaurant_id', $restaurantId)
                ->whereIn('status', ['CONFIRMED', 'COMPLETED'])
                ->whereBetween('date', [$month.'-01', date('Y-m-t', strtotime($month.'-01'))])
                ->count();

            $alloc = $peersCount > 0 ? round($fixed / $peersCount, 2) : 0;

            $status = $month === $currentMonth ? 'DRAFT' : ($month === $prevMonth ? 'SUBMITTED' : 'APPROVED');

            foreach ($group as $booking) {
                $vc = $versionCosts[$booking->banquet_menu_version_id] ?? ['table' => 0, 'podium' => 0];
                $tables = $booking->tablesCount();
                $cogsPlan = round($tables * $vc['table'] + ($booking->podium_seats > 0 ? $vc['podium'] : 0), 2);
                $revenue = $booking->invoiceTotal();
                // Персонал: официанты из смен + повара по ставке на дату банкета.
                $cookRate = $booking->date->gte($cookRateSince) ? 250 : 200;
                $staff = round((float) ($waiterTotals[$booking->id] ?? 0) + (int) $booking->seats * $cookRate, 2);
                $gross = round($revenue - $cogsPlan - $staff, 2);

                $rows[] = [
                    'company_id' => $company->id,
                    'restaurant_id' => (int) $restaurantId,
                    'event_booking_id' => $booking->id,
                    'revenue_menu' => $booking->baseAmount(),
                    'revenue_services' => $booking->servicesTotal(),
                    'revenue_extra' => 0,
                    'discount_total' => $booking->discountValue(),
                    'revenue_total' => $revenue,
                    'cogs_plan' => $cogsPlan,
                    'cogs_actual' => 0,
                    'staff_cost' => $staff,
                    'other_direct' => 0,
                    'allocated_fixed' => $alloc,
                    'gross_margin' => $gross,
                    'net_profit' => round($gross - $alloc, 2),
                    'status' => $status,
                    'submitted_by' => $status !== 'DRAFT' ? $booking->manager_id : null,
                    'submitted_at' => $status !== 'DRAFT' ? $booking->date->copy()->addDay() : null,
                    'approved_by' => $status === 'APPROVED' ? $owner->id : null,
                    'approved_at' => $status === 'APPROVED' ? $booking->date->copy()->addDays(3) : null,
                    'created_by' => $booking->manager_id,
                    'created_at' => $booking->date,
                    'updated_at' => $booking->date,
                ];
            }
        }

        foreach (array_chunk($rows, 500) as $chunk) {
            \Illuminate\Support\Facades\DB::table('banquet_reports')->insert($chunk);
        }
    }

    /** Имущество ресторанов + товары клиента на ближайшие банкеты. */
    private function seedAssetsAndClientGoods(Company $company, $restaurants, User $owner): void
    {
        $assetPlan = [
            ['Тарелка банкетная 27 см', 'dishware', 600, 2500],
            ['Бокал для шампанского', 'dishware', 400, 1800],
            ['Стакан хрустальный', 'dishware', 350, 1500],
            ['Скатерть белая 3×3', 'textile', 60, 12000],
            ['Чехол на стул', 'textile', 300, 3500],
            ['Стул банкетный', 'furniture', 280, 18000],
            ['Стол круглый 12 мест', 'furniture', 25, 65000],
            ['LED-экран 3×2', 'electronics', 1, 2500000],
            ['Радиомикрофон', 'electronics', 4, 90000],
        ];

        foreach ($restaurants as $restaurant) {
            foreach ($assetPlan as [$name, $category, $qty, $cost]) {
                \App\Models\Asset::create([
                    'company_id' => $company->id,
                    'restaurant_id' => $restaurant->id,
                    'name' => $name,
                    'category' => $category,
                    'quantity' => (int) round($qty * mt_rand(85, 110) / 100),
                    'broken_quantity' => mt_rand(0, 12),
                    'replacement_cost' => $cost,
                ]);
            }
        }

        // Товары клиента: на несколько ближайших подтвержденных банкетов.
        $upcoming = EventBooking::where('company_id', $company->id)
            ->where('status', 'CONFIRMED')
            ->where('date', '>=', now()->toDateString())
            ->orderBy('date')->limit(8)->get();

        foreach ($upcoming as $i => $booking) {
            \App\Models\ClientGood::create([
                'company_id' => $company->id,
                'event_booking_id' => $booking->id,
                'name' => 'Конина на бешбармак',
                'category' => 'meat',
                'quantity' => mt_rand(25, 60),
                'unit' => 'кг',
                'is_counted' => true,
                'handed_over_by' => 'Представитель заказчика',
                'planned_for' => $booking->date->copy()->subDay()->toDateString(),
            ]);

            if ($i % 2 === 0) {
                \App\Models\ClientGood::create([
                    'company_id' => $company->id,
                    'event_booking_id' => $booking->id,
                    'name' => 'Алкоголь (ассорти)',
                    'category' => 'alcohol',
                    'quantity' => mt_rand(24, 60),
                    'unit' => 'бут',
                    'is_counted' => true,
                    'planned_for' => $booking->date->copy()->subDay()->toDateString(),
                ]);
            }
        }
    }

    /**
     * Помесячные приемки ключевых продуктов на центральный склад: цены
     * дрейфуют вверх (мясо — заметно), питая экран «какой ингредиент
     * подорожал и сколько это стоило марже».
     */
    private function seedPriceHistory(Company $company): void
    {
        $central = \App\Models\Warehouse::where('type', 'central')->first();
        if (! $central) {
            return;
        }

        // [название, месячный дрейф в процентах]
        // Продукты и банкетный персонал сюда не входят: с переходом на учет
        // по потреблению они признаются на дате банкета — продукты выдачей
        // со склада, официанты и повара начислением по сменам и ставке.
        // Месячные заглушки дублировали бы реальные суммы. Оклады штата
        // (администратор, охрана, техничка) остаются: они не сдельные.
        $plan = [
            ['Конина', 2.5], ['Казы', 2.2], ['Говядина вырезка', 1.8], ['Курица фермерская', 1.2],
            ['Лосось охлажденный', 2.8], ['Мука 00', 0.8], ['Картофель', -0.5], ['Томаты розовые', 1.5],
            ['Сливки 33%', 1.0], ['Масло сливочное', 1.6], ['Сок свежевыжатый осн.', 0.6], ['Чай листовой', 0.4],
        ];

        $rows = [];
        foreach ($plan as [$name, $drift]) {
            $product = \App\Models\InventoryProduct::where('company_id', $company->id)->where('name', $name)->first();
            if (! $product) {
                continue;
            }

            // Стартуем от текущей средней и идем 12 месяцев вперед до сегодня.
            $price = (float) $product->avg_price / pow(1 + $drift / 100, 11);

            for ($m = 11; $m >= 0; $m--) {
                $date = now()->subMonths($m)->startOfMonth()->addDays(mt_rand(3, 20));
                $qty = mt_rand(40, 160);
                $unitCost = round($price * (1 + mt_rand(-15, 15) / 1000), 2); // легкий шум

                $rows[] = [
                    'company_id' => $company->id,
                    'warehouse_id' => $central->id,
                    'product_id' => $product->id,
                    'type' => 'RECEIPT',
                    'quantity' => $qty,
                    'unit_cost' => $unitCost,
                    'total_cost' => round($qty * $unitCost, 2),
                    'note' => 'Плановая закупка месяца',
                    'created_at' => $date,
                    'updated_at' => $date,
                ];

                $price *= 1 + $drift / 100;
            }
        }

        foreach (array_chunk($rows, 500) as $chunk) {
            \Illuminate\Support\Facades\DB::table('inventory_movements')->insert($chunk);
        }
    }

    /** Фиксированные расходы каждого месяца: аренда, ФОТ, коммуналка и пр. */
    private function seedMonthlyExpenses(Company $company, Restaurant $restaurant): void
    {
        $rent = match ($restaurant->slug) {
            'absent' => 2500000,
            'diamond' => 2200000,
            default => 1500000,
        };

        $plan = [
            ['rent', $rent, 0],
            ['payroll', (int) ($rent * 1.3), 8],
            ['utilities', 450000, 25],
            ['laundry', 120000, 15],
            ['cleaning', 90000, 20],
            ['marketing', 250000, 35],
            ['delivery', 150000, 25],
        ];

        // Включая текущий месяц: аренда и ФОТ платятся в его начале, и без
        // них экран «Финансы» на периоде по умолчанию показывал расход 0.
        for ($m = 12; $m >= 0; $m--) {
            $monthStart = now()->copy()->subMonths($m)->startOfMonth();

            foreach ($plan as [$slug, $base, $jitter]) {
                $amount = $jitter ? (int) round($base * mt_rand(100 - $jitter, 100 + $jitter) / 100, -3) : $base;
                $date = $monthStart->copy()->addDays(mt_rand(0, 5));
                if ($date->isFuture()) {
                    $date = now()->copy();
                }

                Transaction::create([
                    'company_id' => $company->id,
                    'restaurant_id' => $restaurant->id,
                    'account_id' => $this->bank->id,
                    'category_id' => $this->expenseCat[$slug] ?? $this->expenseCat['other'],
                    'type' => 'expense',
                    'status' => 'PAID',
                    'amount' => $amount,
                    'date' => $date->toDateString(),
                    'paid_date' => $date->toDateString(),
                    'payment_method' => 'cash',
                    'description' => TransactionCategory::find($this->expenseCat[$slug] ?? null)?->name.' — '.$monthStart->translatedFormat('F Y'),
                    'created_at' => $date,
                ]);
            }
        }
    }

    /** Пара заказов поставщикам: один принят (движения + кредиторка), один в пути. */
    private function seedPurchases(Company $company, Restaurant $restaurant, User $admin): void
    {
        $warehouse = \App\Models\Warehouse::where('restaurant_id', $restaurant->id)->first();
        $supplier = \App\Models\Supplier::inRandomOrder()->first();
        $products = \App\Models\InventoryProduct::where('company_id', $company->id)->inRandomOrder()->limit(5)->get();
        if (! $warehouse || ! $supplier || $products->isEmpty()) {
            return;
        }

        $inventory = app(InventoryService::class);

        foreach ([['RECEIVED', 20], ['ORDERED', 3]] as [$target, $daysAgo]) {
            $order = PurchaseOrder::create([
                'company_id' => $company->id,
                'supplier_id' => $supplier->id,
                'warehouse_id' => $warehouse->id,
                'number' => 'PO-'.Str::upper(Str::random(6)),
                'status' => 'ORDERED',
                'order_date' => now()->subDays($daysAgo)->toDateString(),
                'expected_date' => now()->subDays($daysAgo - 2)->toDateString(),
                'created_by' => $admin->id,
            ]);

            $total = 0;
            foreach ($products as $product) {
                $qty = mt_rand(5, 30);
                $price = (float) $product->avg_price * mt_rand(90, 115) / 100;
                $total += $qty * $price;
                $order->items()->create([
                    'product_id' => $product->id,
                    'quantity' => $qty,
                    'unit_price' => round($price, 2),
                    'total' => round($qty * $price, 2),
                ]);
            }
            $order->update(['total' => round($total, 2)]);

            if ($target === 'RECEIVED') {
                $inventory->receivePurchaseOrder($order->fresh('items'), $admin->id);
            }
        }
    }

    /**
     * Складской оборот под учет по потреблению.
     *
     * Расход на продукты теперь возникает в момент выдачи на банкет, а не
     * при оплате поставщику. Без выдач демо показало бы нулевую
     * себестоимость и стопроцентную маржу, поэтому история наполняется
     * тем же путем, которым ходит живой ресторан: приход на склад под
     * потребность месяца, оплата поставщику, выдачи на банкеты и возврат
     * остатков.
     *
     * Потребность считается один раз на версию меню и масштабируется
     * столами: 1931 бронь иначе пересчитывала бы техкарты построчно.
     */
    private function seedConsumptionFlow(Company $company, $restaurants): void
    {
        $inventory = app(InventoryService::class);
        $costs = app(\App\Services\BanquetCostService::class);
        $productsCat = $this->expenseCat['products'] ?? null;

        foreach ($restaurants as $restaurant) {
            $warehouse = \App\Models\Warehouse::where('restaurant_id', $restaurant->id)->first();
            $supplier = \App\Models\Supplier::where('company_id', $company->id)->inRandomOrder()->first();
            if (! $warehouse || ! $supplier) {
                continue;
            }

            $bookings = EventBooking::with('restaurant:id,seats_per_table')
                ->where('restaurant_id', $restaurant->id)
                ->whereIn('status', ['CONFIRMED', 'COMPLETED'])
                ->whereNotNull('banquet_menu_version_id')
                ->orderBy('date')
                ->get();

            // Потребность по месяцам, чтобы приход шел под реальный расход.
            $byMonth = [];
            $demandOf = [];
            foreach ($bookings as $booking) {
                $demand = $this->demandFor($costs, $booking);
                if (! $demand) {
                    continue;
                }
                $demandOf[$booking->id] = $demand;
                $month = $booking->date->format('Y-m');
                foreach ($demand as $productId => $qty) {
                    $byMonth[$month][$productId] = round(($byMonth[$month][$productId] ?? 0) + $qty, 3);
                }
            }

            foreach ($byMonth as $month => $demand) {
                // Приход в начале месяца с запасом: закуп идет вперед расхода.
                $receiptDate = \Carbon\Carbon::parse($month.'-01');
                $total = 0;

                foreach ($demand as $productId => $qty) {
                    $product = \App\Models\InventoryProduct::find($productId);
                    if (! $product) {
                        continue;
                    }
                    $buyQty = round($qty * 1.15, 3);
                    $price = round((float) $product->avg_price * mt_rand(95, 108) / 100, 2);
                    $total += $buyQty * $price;

                    $inventory->applyMovement(
                        companyId: $company->id,
                        warehouseId: $warehouse->id,
                        productId: $product->id,
                        type: 'RECEIPT',
                        quantity: $buyQty,
                        unitCost: $price,
                        note: 'Закуп на '.$receiptDate->translatedFormat('F Y'),
                    );
                }

                if ($total <= 0) {
                    continue;
                }

                // Оплата поставщику - движение денег, не расход.
                Transaction::create([
                    ...\App\Support\LedgerEvent::flags(\App\Support\LedgerEvent::SUPPLIER_PAYMENT),
                    'company_id' => $company->id,
                    'restaurant_id' => $restaurant->id,
                    'account_id' => $this->bank->id,
                    'category_id' => $productsCat,
                    'type' => 'expense',
                    'status' => 'PAID',
                    'amount' => round($total, 2),
                    'date' => $receiptDate->toDateString(),
                    'paid_date' => $receiptDate->toDateString(),
                    'payment_method' => 'cash',
                    'counterparty_name' => $supplier->name,
                    'description' => 'Оплата поставщику за '.$receiptDate->translatedFormat('F Y'),
                    'created_at' => $receiptDate,
                ]);
            }

            // Выдачи на банкеты: расход признается их датой.
            foreach ($bookings as $booking) {
                $demand = $demandOf[$booking->id] ?? null;
                if (! $demand) {
                    continue;
                }

                $items = [];
                foreach ($demand as $productId => $qty) {
                    // Реальная выдача гуляет вокруг нормы: где-то досыпали,
                    // где-то хватило меньше.
                    $items[] = ['product_id' => $productId, 'quantity' => round($qty * mt_rand(92, 108) / 100, 3)];
                }

                $costs->issueToBanquet($booking, $warehouse->id, $items);

                // Примерно каждый четвертый банкет возвращает остатки.
                if (mt_rand(1, 100) <= 25) {
                    $back = array_map(
                        fn ($i) => ['product_id' => $i['product_id'], 'quantity' => round($i['quantity'] * 0.08, 3)],
                        $items
                    );
                    $costs->returnFromBanquet($booking, $warehouse->id, $back);
                }
            }

            // Персонал: смены и ставка повара становятся расходом на дате
            // банкета, а не того месяца, в котором проведут ведомость.
            foreach ($bookings as $booking) {
                $costs->recogniseStaffAccrual($booking);
            }

            // Отмену датируем реалистично: клиент отказывается за несколько
            // дней до события, а не все разом сегодня. Дата отмены — она же
            // дата признания удержанного задатка.
            EventBooking::where('restaurant_id', $restaurant->id)
                ->where('status', 'CANCELLED')
                ->get()
                ->each(function (EventBooking $b) {
                    $cancelledAt = $b->date->copy()->subDays(mt_rand(2, 20));
                    if ($cancelledAt->isFuture()) {
                        $cancelledAt = now()->subDays(mt_rand(0, 5));
                    }
                    $b->timestamps = false;
                    $b->update(['updated_at' => $cancelledAt]);
                    $b->timestamps = true;
                });

            // Выручка признаётся датой мероприятия, платежи остаются кассой.
            // Отменённые дают доход удержанным задатком датой отмены.
            EventBooking::where('restaurant_id', $restaurant->id)
                ->whereIn('status', ['CONFIRMED', 'COMPLETED', 'CANCELLED'])
                ->chunkById(300, function ($chunk) use ($costs) {
                    foreach ($chunk as $booking) {
                        $costs->recogniseRevenue($booking);
                    }
                });
        }
    }

    /** Потребность банкета в продуктах; техкарты считаются один раз на версию меню. */
    private function demandFor(\App\Services\BanquetCostService $costs, EventBooking $booking): array
    {
        static $perVersion = [];

        $versionId = $booking->banquet_menu_version_id;
        $perTable = max((int) ($booking->restaurant->seats_per_table ?? 12), 1);
        $tables = (int) ceil((int) ($booking->seats ?? $booking->guests) / $perTable);
        $hasPodium = (int) $booking->podium_seats > 0;

        if (! isset($perVersion[$versionId])) {
            // Эталон: один стол без подиума и один стол с подиумом - разница
            // между ними дает вклад подиума.
            $probe = clone $booking;
            $probe->seats = $perTable;
            $probe->podium_seats = 0;
            $one = $costs->plannedDemand($probe);

            $probe->podium_seats = 4;
            $withPodium = $costs->plannedDemand($probe);

            $podium = [];
            foreach ($withPodium as $id => $qty) {
                $podium[$id] = round($qty - ($one[$id] ?? 0), 4);
            }
            $perVersion[$versionId] = ['table' => $one, 'podium' => $podium];
        }

        $base = $perVersion[$versionId];
        $demand = [];
        foreach ($base['table'] as $id => $qty) {
            $demand[$id] = round($qty * $tables + ($hasPodium ? ($base['podium'][$id] ?? 0) : 0), 3);
        }

        return array_filter($demand, fn ($q) => $q > 0);
    }
}
