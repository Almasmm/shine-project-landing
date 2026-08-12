<?php

namespace Database\Seeders;

use App\Models\Account;
use App\Models\AppNotification;
use App\Models\Company;
use App\Models\Customer;
use App\Models\Debt;
use App\Models\EventBooking;
use App\Models\EventSpace;
use App\Models\InventoryProduct;
use App\Models\MenuItem;
use App\Models\PurchaseOrder;
use App\Models\Restaurant;
use App\Models\Supplier;
use App\Models\TransactionCategory;
use App\Models\User;
use App\Models\Warehouse;
use App\Models\WriteOff;
use Carbon\Carbon;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class HistorySeeder extends Seeder
{
    /** Business profile per restaurant: baseline orders/day, food %, payroll %, rent, write-off level. */
    private array $profiles = [
        'aurum' => ['orders' => 26, 'food' => 0.29, 'payroll' => 0.24, 'rent' => 6500000, 'wo' => 0.006],
        'ember-oak' => ['orders' => 34, 'food' => 0.36, 'payroll' => 0.23, 'rent' => 6000000, 'wo' => 0.008],
        'levantine' => ['orders' => 48, 'food' => 0.32, 'payroll' => 0.27, 'rent' => 5200000, 'wo' => 0.012],
        'kokoro' => ['orders' => 40, 'food' => 0.34, 'payroll' => 0.26, 'rent' => 5600000, 'wo' => 0.009],
        'fiorentina' => ['orders' => 55, 'food' => 0.41, 'payroll' => 0.30, 'rent' => 5000000, 'wo' => 0.024],
        'the-cellar' => ['orders' => 10, 'food' => 0.27, 'payroll' => 0.34, 'rent' => 3800000, 'wo' => 0.005],
    ];

    public function run(): void
    {
        mt_srand(20260813);
        $company = Company::first();
        $restaurants = Restaurant::orderBy('sort_order')->get();
        $categories = TransactionCategory::where('company_id', $company->id)->get()->keyBy(fn ($c) => $c->type.':'.$c->slug);
        $bankAccount = Account::where('type', 'bank')->first();
        $cashAccounts = Account::where('type', 'cash_register')->get()->keyBy('restaurant_id');
        $suppliers = Supplier::all();
        $menuByRestaurant = [];
        foreach ($restaurants as $r) {
            $menuByRestaurant[$r->id] = MenuItem::where(fn ($q) => $q->where('restaurant_id', $r->id)->orWhereNull('restaurant_id'))->get();
        }

        $start = now()->copy()->subMonthsNoOverflow(12)->startOfMonth();
        $end = now()->copy();

        $monthlyRevenue = []; // [restaurant_id][Y-m] => revenue

        // ---------------------------------------------------------------- Orders ---
        $orderRows = [];
        $dailyTotals = []; // [restaurant_id][date] => [total, cash, card, online]

        foreach ($restaurants as $r) {
            $p = $this->profiles[$r->slug];
            $avgCheck = (float) $r->average_check;

            $cursor = $start->copy();
            while ($cursor->lte($end)) {
                $dow = $cursor->dayOfWeekIso; // 1..7
                $mult = [1 => 0.7, 2 => 0.75, 3 => 0.85, 4 => 0.95, 5 => 1.35, 6 => 1.5, 7 => 1.0][$dow];
                $month = (int) $cursor->format('n');
                if ($month === 12) {
                    $mult *= 1.3;
                } elseif ($month === 1) {
                    $mult *= 0.85;
                }
                if (in_array($r->slug, ['levantine', 'aurum']) && in_array($month, [6, 7, 8])) {
                    $mult *= 1.12;
                }

                $count = max(1, (int) round($p['orders'] * $mult * (mt_rand(88, 112) / 100)));
                $date = $cursor->toDateString();

                for ($i = 0; $i < $count; $i++) {
                    // Evening-heavy distribution of serving hours.
                    $hour = [12, 13, 13, 14, 14, 15, 16, 17, 18, 18, 19, 19, 19, 20, 20, 20, 21, 21, 22, 22][mt_rand(0, 19)];
                    $guests = [1, 2, 2, 2, 3, 3, 4, 4, 5, 6][mt_rand(0, 9)];
                    $perGuest = $avgCheck * (mt_rand(70, 135) / 100);
                    $subtotal = round($perGuest * $guests, -1);
                    $discount = mt_rand(1, 100) <= 7 ? round($subtotal * mt_rand(5, 15) / 100, -1) : 0;
                    $refund = mt_rand(1, 1000) <= 4 ? round($subtotal * mt_rand(20, 100) / 100, -1) : 0;
                    $total = max($subtotal - $discount - $refund, 0);
                    $method = ['card', 'card', 'card', 'card', 'card', 'cash', 'cash', 'online'][mt_rand(0, 7)];

                    $orderRows[] = [
                        'company_id' => $company->id,
                        'restaurant_id' => $r->id,
                        'date' => $date,
                        'hour' => $hour,
                        'guests' => $guests,
                        'payment_method' => $method,
                        'subtotal' => $subtotal,
                        'discount' => $discount,
                        'refund' => $refund,
                        'total' => $total,
                        'created_at' => $date.' '.sprintf('%02d:30:00', $hour),
                        'updated_at' => $date.' '.sprintf('%02d:30:00', $hour),
                    ];

                    $dailyTotals[$r->id][$date] = ($dailyTotals[$r->id][$date] ?? 0) + $total;
                    $ym = $cursor->format('Y-m');
                    $monthlyRevenue[$r->id][$ym] = ($monthlyRevenue[$r->id][$ym] ?? 0) + $total;
                }

                $cursor->addDay();
            }
        }

        foreach (array_chunk($orderRows, 2000) as $chunk) {
            DB::table('orders')->insert($chunk);
        }
        unset($orderRows);

        // Order items for the last 120 days (top dishes / categories analytics).
        $itemsFrom = now()->copy()->subDays(120)->toDateString();
        $orders = DB::table('orders')->where('date', '>=', $itemsFrom)->get(['id', 'restaurant_id', 'subtotal']);
        $itemRows = [];
        foreach ($orders as $order) {
            $menu = $menuByRestaurant[$order->restaurant_id];
            if ($menu->isEmpty()) {
                continue;
            }
            $n = mt_rand(1, 3);
            $left = (float) $order->subtotal;
            for ($i = 0; $i < $n; $i++) {
                $dish = $menu[mt_rand(0, $menu->count() - 1)];
                $qty = mt_rand(1, 2);
                $lineTotal = $i === $n - 1 ? max($left, (float) $dish->price) : min((float) $dish->price * $qty, $left);
                $left = max($left - $lineTotal, 0);
                $itemRows[] = [
                    'order_id' => $order->id,
                    'menu_item_id' => $dish->id,
                    'quantity' => $qty,
                    'price' => $dish->price,
                    'total' => round($lineTotal, 2),
                ];
            }
            if (count($itemRows) >= 4000) {
                DB::table('order_items')->insert($itemRows);
                $itemRows = [];
            }
        }
        if ($itemRows) {
            DB::table('order_items')->insert($itemRows);
        }
        unset($itemRows);

        // ------------------------------------------------------- Revenue postings ---
        $txRows = [];
        $salesCat = $categories['income:sales'];
        foreach ($dailyTotals as $restaurantId => $days) {
            $account = $cashAccounts[$restaurantId] ?? $bankAccount;
            foreach ($days as $date => $total) {
                $txRows[] = [
                    'company_id' => $company->id,
                    'restaurant_id' => $restaurantId,
                    'account_id' => $account->id,
                    'category_id' => $salesCat->id,
                    'type' => 'income',
                    'amount' => round($total, 2),
                    'date' => $date,
                    'payment_method' => null,
                    'counterparty_name' => null,
                    'description' => 'Выручка за день',
                    'created_at' => $date.' 23:50:00',
                    'updated_at' => $date.' 23:50:00',
                ];
            }
        }

        // ------------------------------------------------------------- Expenses ----
        $expenseCat = fn (string $slug) => $categories['expense:'.$slug];

        foreach ($restaurants as $r) {
            $p = $this->profiles[$r->slug];

            foreach ($monthlyRevenue[$r->id] ?? [] as $ym => $revenue) {
                $monthStart = Carbon::parse($ym.'-01');
                $isCurrentMonth = $monthStart->isSameMonth(now());
                $daysInMonth = $isCurrentMonth ? max(now()->day, 1) : $monthStart->daysInMonth;

                // Food purchases: several supplier payments through the month.
                $foodTotal = $revenue * $p['food'] * (mt_rand(93, 107) / 100);
                $payments = $isCurrentMonth ? max(1, (int) floor($daysInMonth / 4)) : 8;
                for ($i = 0; $i < $payments; $i++) {
                    $supplier = $suppliers[mt_rand(0, $suppliers->count() - 1)];
                    $day = min(mt_rand(1, max($daysInMonth, 1)), $daysInMonth);
                    $date = $monthStart->copy()->addDays($day - 1)->toDateString();
                    $txRows[] = [
                        'company_id' => $company->id,
                        'restaurant_id' => $r->id,
                        'account_id' => $bankAccount->id,
                        'category_id' => $expenseCat('products')->id,
                        'type' => 'expense',
                        'amount' => round($foodTotal / $payments, 2),
                        'date' => $date,
                        'payment_method' => 'bank_transfer',
                        'counterparty_name' => $supplier->name,
                        'description' => 'Оплата поставки продуктов',
                        'created_at' => $date.' 12:00:00',
                        'updated_at' => $date.' 12:00:00',
                    ];
                }

                // Fixed and semi-variable costs (skip partially for current month).
                $monthlyCosts = [
                    ['rent', $p['rent'], 5, 'Аренда помещения'],
                    ['payroll', $revenue * $p['payroll'], 7, 'Выплата заработной платы'],
                    ['utilities', mt_rand(1400000, 2600000), 12, 'Коммунальные услуги'],
                    ['marketing', ((int) $monthStart->format('n') === 12 ? 1.6 : 1) * mt_rand(900000, 2200000), 15, 'Маркетинг и реклама'],
                    ['delivery', mt_rand(500000, 1100000), 18, 'Логистика и доставка'],
                    ['other', mt_rand(700000, 1900000), 21, 'Прочие операционные расходы'],
                ];

                if (mt_rand(1, 100) <= 30) {
                    $monthlyCosts[] = ['repair', mt_rand(600000, 2800000), mt_rand(3, 25), 'Ремонт и обслуживание оборудования'];
                }

                foreach ($monthlyCosts as [$slug, $amount, $day, $desc]) {
                    if ($isCurrentMonth && $day > now()->day) {
                        continue;
                    }
                    $date = $monthStart->copy()->addDays($day - 1)->toDateString();
                    $txRows[] = [
                        'company_id' => $company->id,
                        'restaurant_id' => $r->id,
                        'account_id' => $bankAccount->id,
                        'category_id' => $expenseCat($slug)->id,
                        'type' => 'expense',
                        'amount' => round($amount, 2),
                        'date' => $date,
                        'payment_method' => 'bank_transfer',
                        'counterparty_name' => null,
                        'description' => $desc,
                        'created_at' => $date.' 14:00:00',
                        'updated_at' => $date.' 14:00:00',
                    ];
                }

                // Quarterly taxes ~3% of revenue.
                if (in_array((int) $monthStart->format('n'), [1, 4, 7, 10]) && ! $isCurrentMonth) {
                    $date = $monthStart->copy()->addDays(24)->toDateString();
                    $txRows[] = [
                        'company_id' => $company->id,
                        'restaurant_id' => $r->id,
                        'account_id' => $bankAccount->id,
                        'category_id' => $expenseCat('taxes')->id,
                        'type' => 'expense',
                        'amount' => round($revenue * 3 * 0.03, 2),
                        'date' => $date,
                        'payment_method' => 'bank_transfer',
                        'counterparty_name' => 'КГД МФ РК',
                        'description' => 'Налоги за квартал',
                        'created_at' => $date.' 10:00:00',
                        'updated_at' => $date.' 10:00:00',
                    ];
                }
            }
        }

        foreach (array_chunk($txRows, 2000) as $chunk) {
            DB::table('transactions')->insert($chunk);
        }
        unset($txRows);

        // ------------------------------------------------------------ Write-offs ---
        $products = InventoryProduct::all();
        $warehouses = Warehouse::whereNotNull('restaurant_id')->get()->keyBy('restaurant_id');
        $woSeq = 1;

        foreach ($restaurants as $r) {
            $p = $this->profiles[$r->slug];
            $warehouse = $warehouses[$r->id];

            foreach ($monthlyRevenue[$r->id] ?? [] as $ym => $revenue) {
                $monthStart = Carbon::parse($ym.'-01');
                $target = $revenue * $p['wo'];
                $docs = mt_rand(3, 6);

                for ($d = 0; $d < $docs; $d++) {
                    $day = mt_rand(1, $monthStart->isSameMonth(now()) ? max(now()->day, 1) : $monthStart->daysInMonth);
                    $date = $monthStart->copy()->addDays($day - 1)->toDateString();
                    if ($date > now()->toDateString()) {
                        continue;
                    }

                    $reason = ['SPOILAGE', 'SPOILAGE', 'KITCHEN', 'STAFF_MEAL', 'DAMAGE', 'ERROR'][mt_rand(0, 5)];
                    $writeOff = WriteOff::create([
                        'company_id' => $company->id,
                        'restaurant_id' => $r->id,
                        'warehouse_id' => $warehouse->id,
                        'number' => sprintf('WO-%s-%04d', Carbon::parse($date)->format('Y'), $woSeq++),
                        'reason' => $reason,
                        'comment' => null,
                        'date' => $date,
                        'total_cost' => 0,
                    ]);

                    $docTarget = $target / $docs;
                    $total = 0;
                    $lines = mt_rand(1, 4);
                    for ($l = 0; $l < $lines; $l++) {
                        $product = $products[mt_rand(0, $products->count() - 1)];
                        $unitCost = (float) $product->avg_price;
                        if ($unitCost <= 0) {
                            continue;
                        }
                        $lineCost = $docTarget / $lines * (mt_rand(60, 140) / 100);
                        $qty = max(round($lineCost / $unitCost, 3), 0.1);
                        $cost = round($qty * $unitCost, 2);
                        $writeOff->items()->create([
                            'product_id' => $product->id,
                            'quantity' => $qty,
                            'unit_cost' => $unitCost,
                            'total_cost' => $cost,
                        ]);
                        $total += $cost;
                    }
                    $writeOff->update(['total_cost' => round($total, 2)]);
                }
            }
        }

        // ------------------------------------------------------------- Purchases ---
        $poSeq = 1;
        $central = Warehouse::where('type', 'central')->first();
        $allWarehouses = Warehouse::all();

        $cursor = $start->copy();
        while ($cursor->lte($end)) {
            if (mt_rand(1, 100) <= 30) {
                $supplier = $suppliers[mt_rand(0, $suppliers->count() - 1)];
                $warehouse = mt_rand(1, 100) <= 40 ? $central : $allWarehouses[mt_rand(0, $allWarehouses->count() - 1)];
                $orderDate = $cursor->toDateString();
                $daysAgo = (int) $cursor->diffInDays(now());

                $status = $daysAgo > 10 ? 'RECEIVED' : ($daysAgo > 5 ? ['RECEIVED', 'PARTIALLY_RECEIVED', 'ORDERED'][mt_rand(0, 2)] : ['ORDERED', 'DRAFT', 'ORDERED'][mt_rand(0, 2)]);

                $po = PurchaseOrder::create([
                    'company_id' => $company->id,
                    'supplier_id' => $supplier->id,
                    'warehouse_id' => $warehouse->id,
                    'number' => sprintf('PO-%s-%04d', $cursor->format('Y'), $poSeq++),
                    'status' => $status,
                    'order_date' => $orderDate,
                    'expected_date' => $cursor->copy()->addDays(mt_rand(2, 7))->toDateString(),
                    'received_date' => $status === 'RECEIVED' ? $cursor->copy()->addDays(mt_rand(2, 6))->toDateString() : null,
                    'total' => 0,
                ]);

                $total = 0;
                $usedProducts = [];
                $lines = mt_rand(3, 8);
                for ($l = 0; $l < $lines; $l++) {
                    $product = $products[mt_rand(0, $products->count() - 1)];
                    if (isset($usedProducts[$product->id])) {
                        continue;
                    }
                    $usedProducts[$product->id] = true;
                    $qty = $product->unit === 'pcs' ? mt_rand(10, 120) : mt_rand(5, 60);
                    $price = (float) $product->avg_price * (mt_rand(90, 112) / 100);
                    $lineTotal = round($qty * $price, 2);
                    $total += $lineTotal;
                    $po->items()->create([
                        'product_id' => $product->id,
                        'quantity' => $qty,
                        'received_quantity' => $status === 'RECEIVED' ? $qty : ($status === 'PARTIALLY_RECEIVED' ? round($qty * 0.5, 3) : 0),
                        'unit_price' => round($price, 4),
                        'total' => $lineTotal,
                    ]);
                }
                $po->update(['total' => round($total, 2)]);
            }
            $cursor->addDay();
        }

        // Movements for recently received POs (visible history in the UI).
        $recentPos = PurchaseOrder::with('items')
            ->where('status', 'RECEIVED')
            ->where('received_date', '>=', now()->subDays(45)->toDateString())
            ->get();
        $movementRows = [];
        foreach ($recentPos as $po) {
            foreach ($po->items as $item) {
                $movementRows[] = [
                    'company_id' => $company->id,
                    'warehouse_id' => $po->warehouse_id,
                    'product_id' => $item->product_id,
                    'type' => 'RECEIPT',
                    'quantity' => $item->quantity,
                    'unit_cost' => $item->unit_price,
                    'total_cost' => $item->total,
                    'reference_type' => PurchaseOrder::class,
                    'reference_id' => $po->id,
                    'note' => 'Приемка по заказу '.$po->number,
                    'created_by' => null,
                    'created_at' => $po->received_date->toDateString().' 11:00:00',
                    'updated_at' => $po->received_date->toDateString().' 11:00:00',
                ];
            }
        }
        foreach (WriteOff::with('items')->where('date', '>=', now()->subDays(45)->toDateString())->get() as $wo) {
            foreach ($wo->items as $item) {
                $movementRows[] = [
                    'company_id' => $company->id,
                    'warehouse_id' => $wo->warehouse_id,
                    'product_id' => $item->product_id,
                    'type' => 'WRITE_OFF',
                    'quantity' => -$item->quantity,
                    'unit_cost' => $item->unit_cost,
                    'total_cost' => $item->total_cost,
                    'reference_type' => WriteOff::class,
                    'reference_id' => $wo->id,
                    'note' => 'Списание '.$wo->number,
                    'created_by' => null,
                    'created_at' => $wo->date->toDateString().' 18:00:00',
                    'updated_at' => $wo->date->toDateString().' 18:00:00',
                ];
            }
        }
        foreach (array_chunk($movementRows, 2000) as $chunk) {
            DB::table('inventory_movements')->insert($chunk);
        }

        // ----------------------------------------------------------------- Debts ---
        foreach ($recentPos->take(8) as $i => $po) {
            $paidShare = [0, 0, 0.3, 0.5, 1, 0, 0.7, 1][$i % 8];
            $due = Carbon::parse($po->received_date)->addDays(14);
            $debt = new Debt([
                'company_id' => $company->id,
                'restaurant_id' => $po->warehouse?->restaurant_id,
                'type' => 'payable',
                'counterparty_type' => Supplier::class,
                'counterparty_id' => $po->supplier_id,
                'counterparty_name' => $po->supplier->name,
                'amount' => $po->total,
                'paid_amount' => round($po->total * $paidShare, 2),
                'due_date' => $due->toDateString(),
                'description' => 'Поставка по заказу '.$po->number,
                'reference_type' => PurchaseOrder::class,
                'reference_id' => $po->id,
            ]);
            $debt->refreshStatus();
            $debt->save();
        }

        $corporateClients = [
            ['ТОО «Казах Инвест Групп»', 4800000, 10, 0.5],
            ['АО «Транс Ойл Сервис»', 2400000, -5, 0],
            ['ТОО «Диджитал Каз Медиа»', 1350000, 20, 0.3],
            ['Фонд «Асар»', 950000, 3, 0],
        ];
        foreach ($corporateClients as [$name, $amount, $dueOffset, $paidShare]) {
            $debt = new Debt([
                'company_id' => $company->id,
                'restaurant_id' => $restaurants[mt_rand(0, 5)]->id,
                'type' => 'receivable',
                'counterparty_name' => $name,
                'amount' => $amount,
                'paid_amount' => round($amount * $paidShare, 2),
                'due_date' => now()->addDays($dueOffset)->toDateString(),
                'description' => 'Корпоративное мероприятие (постоплата)',
            ]);
            $debt->refreshStatus();
            $debt->save();
        }

        // ---------------------------------------------------------------- Events ---
        $this->seedEvents($company, $restaurants);

        // ---------------------------------------------------------- Notifications ---
        $lowStock = DB::table('inventory_stocks')
            ->join('inventory_products', 'inventory_products.id', '=', 'inventory_stocks.product_id')
            ->join('warehouses', 'warehouses.id', '=', 'inventory_stocks.warehouse_id')
            ->leftJoin('restaurants', 'restaurants.id', '=', 'warehouses.restaurant_id')
            ->whereColumn('inventory_stocks.quantity', '<=', 'inventory_products.min_stock')
            ->where('inventory_stocks.quantity', '>', 0)
            ->limit(4)
            ->get(['inventory_products.name as product', 'restaurants.name as restaurant', 'inventory_stocks.quantity']);

        foreach ($lowStock as $row) {
            AppNotification::create([
                'company_id' => $company->id,
                'type' => 'low_stock',
                'title' => 'Остаток ниже минимального',
                'message' => ($row->restaurant ?? 'Центральный склад').': остаток «'.$row->product.'» — '.round($row->quantity, 1).'.',
            ]);
        }

        $overdue = Debt::where('status', 'OVERDUE')->where('type', 'payable')->first();
        if ($overdue) {
            AppNotification::create([
                'company_id' => $company->id,
                'type' => 'overdue_invoice',
                'title' => 'Счет поставщика просрочен',
                'message' => $overdue->counterparty_name.': '.number_format((float) $overdue->amount - (float) $overdue->paid_amount, 0, '.', ' ').' ₸ к оплате.',
                'entity_type' => Debt::class,
                'entity_id' => $overdue->id,
            ]);
        }

        AppNotification::create([
            'company_id' => $company->id,
            'type' => 'food_cost',
            'title' => 'Рост Food Cost',
            'message' => 'Fiorentina: Food Cost за 30 дней вырос до 38%. Проверьте закупочные цены.',
        ]);

        $upcoming = EventBooking::where('status', 'CONFIRMED')->where('date', '>=', now()->toDateString())->orderBy('date')->first();
        if ($upcoming) {
            AppNotification::create([
                'company_id' => $company->id,
                'type' => 'upcoming_event',
                'title' => 'Скоро мероприятие',
                'message' => $upcoming->restaurant->name.': '.Carbon::parse($upcoming->date)->translatedFormat('j F').', '.$upcoming->guests.' гостей.',
                'entity_type' => EventBooking::class,
                'entity_id' => $upcoming->id,
            ]);
        }
    }

    private function seedEvents(Company $company, $restaurants): void
    {
        $manager = User::where('role', 'RESTAURANT_MANAGER')->first();
        $admin = User::where('role', 'OWNER')->first();

        $customerNames = [
            'Айгуль Смагулова', 'Данияр Ахметжанов', 'Мария Ковалева', 'Санжар Ермеков', 'Алия Нурмагамбетова',
            'Виктор Ли', 'Гульмира Таджибаева', 'Ержан Кулибаев', 'Жанар Абишева', 'Игорь Соколов',
            'Карлыгаш Дуйсенова', 'Мурат Байтасов', 'Наталья Ким', 'Олжас Сатыбалды', 'Перизат Ержан',
            'Руслан Оспанов', 'Салтанат Бекзат', 'Талгат Мусабаев', 'Умит Шарипова', 'Шынгыс Абдрахманов',
        ];
        $customers = [];
        foreach ($customerNames as $i => $name) {
            $customers[] = Customer::create([
                'company_id' => $company->id,
                'name' => $name,
                'phone' => '+7 (70'.($i % 9).') '.mt_rand(100, 999).'-'.sprintf('%02d', mt_rand(0, 99)).'-'.sprintf('%02d', mt_rand(0, 99)),
                'email' => 'guest'.($i + 1).'@mail.example',
            ]);
        }

        $types = EventBooking::EVENT_TYPES;
        $optionPool = ['private_hall', 'special_menu', 'decor', 'live_music', 'dj', 'projector', 'screen', 'photographer', 'welcome_drinks'];
        $seq = 1;

        // Past events: mostly completed, December-heavy corporate season.
        for ($i = 0; $i < 55; $i++) {
            $r = $restaurants[mt_rand(0, 5)];
            $spaces = EventSpace::where('restaurant_id', $r->id)->get();
            $space = mt_rand(1, 100) <= 75 ? $spaces[mt_rand(0, $spaces->count() - 1)] : null;

            $daysAgo = mt_rand(5, 360);
            $date = now()->copy()->subDays($daysAgo);
            $type = $date->format('n') === '12' || mt_rand(1, 100) <= 25 ? 'CORPORATE' : $types[mt_rand(0, count($types) - 1)];

            $startHour = [17, 18, 18, 19, 19, 20][mt_rand(0, 5)];
            $duration = mt_rand(2, 5);
            $guests = $space ? mt_rand($space->minimum_guests, $space->capacity) : mt_rand(15, min(80, $r->capacity));
            $budget = $guests * (float) $r->average_check * (mt_rand(90, 140) / 100);
            $status = mt_rand(1, 100) <= 88 ? 'COMPLETED' : 'CANCELLED';

            $this->makeBooking($company, $r, $space, $customers[mt_rand(0, count($customers) - 1)], $seq++, $date, $startHour, $duration, $guests, $type, $optionPool, $status, $budget, $manager, $admin);
        }

        // Upcoming pipeline.
        $statuses = ['NEW', 'NEW', 'CONTACTED', 'CONTACTED', 'NEGOTIATION', 'CONFIRMED', 'CONFIRMED', 'CONFIRMED'];
        for ($i = 0; $i < 22; $i++) {
            $r = $restaurants[mt_rand(0, 5)];
            $spaces = EventSpace::where('restaurant_id', $r->id)->get();
            $space = mt_rand(1, 100) <= 80 ? $spaces[mt_rand(0, $spaces->count() - 1)] : null;

            $date = now()->copy()->addDays(mt_rand(1, 60));
            $type = $types[mt_rand(0, count($types) - 1)];
            $startHour = [17, 18, 18, 19, 19, 20][mt_rand(0, 5)];
            $duration = mt_rand(2, 6);
            $guests = $space ? mt_rand($space->minimum_guests, $space->capacity) : mt_rand(15, min(90, $r->capacity));
            $budget = $guests * (float) $r->average_check * (mt_rand(90, 140) / 100);
            $status = $statuses[mt_rand(0, count($statuses) - 1)];

            $this->makeBooking($company, $r, $space, $customers[mt_rand(0, count($customers) - 1)], $seq++, $date, $startHour, $duration, $guests, $type, $optionPool, $status, $budget, $manager, $admin);
        }
    }

    private function makeBooking($company, $r, $space, $customer, int $seq, Carbon $date, int $startHour, int $duration, int $guests, string $type, array $optionPool, string $status, float $budget, $manager, $admin): void
    {
        $endHour = $startHour + $duration;
        $options = collect($optionPool)->shuffle()->take(mt_rand(0, 4))->values()->all();

        // Confirmed events must not overlap in the same space — shift day until free.
        if ($status === 'CONFIRMED' && $space) {
            $availability = app(\App\Services\AvailabilityService::class);
            $tries = 0;
            while ($tries < 10 && $availability->hasConflict($r->id, $space->id, $date->toDateString(), $startHour, $endHour)) {
                $date = $date->copy()->addDay();
                $tries++;
            }
        }

        EventBooking::create([
            'public_id' => sprintf('EV-%s-%04d', $date->format('Y'), $seq),
            'company_id' => $company->id,
            'restaurant_id' => $r->id,
            'event_space_id' => $space?->id,
            'customer_id' => $customer->id,
            'date' => $date->toDateString(),
            'start_time' => sprintf('%02d:00:00', $startHour),
            'end_time' => $endHour >= 24 ? '23:59:59' : sprintf('%02d:00:00', $endHour),
            'duration_hours' => $duration,
            'guests' => $guests,
            'event_type' => $type,
            'options' => $options,
            'comment' => null,
            'status' => $status,
            'estimated_budget' => round($budget, -3),
            'deposit' => in_array($status, ['CONFIRMED', 'COMPLETED']) ? round($budget * 0.3, -3) : null,
            'final_amount' => $status === 'COMPLETED' ? round($budget * (mt_rand(95, 115) / 100), -3) : null,
            'manager_id' => in_array($status, ['NEW']) ? null : (mt_rand(0, 1) ? $manager?->id : $admin?->id),
        ]);
    }
}
