<?php

namespace App\Services;

use App\Models\Company;
use App\Models\EventBooking;
use App\Models\InventoryMovement;
use App\Models\InventoryProduct;
use App\Models\Transaction;
use App\Models\Warehouse;
use App\Support\LedgerEvent;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Деньги банкета (§5.5, §5.6, §5.9):
 *
 * - Плановая себестоимость: порции = столы × тарелок_на_стол (+ подиум × 1),
 *   нормы техкарт × текущая средневзвешенная цена. Считается ДО события.
 * - Фактическая: выдачи со склада на банкет по средней цене на момент выдачи
 *   минус возвраты остатков. Каждый банкет получает свою честную цифру,
 *   «общего котла» нет.
 * - Аллокация фиксированных затрат: норматив в течение месяца, пересчет
 *   при закрытии месяца; метод настраивается (§5.9).
 */
class BanquetCostService
{
    public function __construct(private readonly InventoryService $inventory)
    {
    }

    /* ------------------------------------------------- Плановая себестоимость */

    /**
     * @return array{lines: array, total: float, tables: int, servings_base: int}
     */
    public function plannedCost(EventBooking $booking): array
    {
        $booking->loadMissing(['restaurant', 'menuVersion.items.menuItem.recipeItems.product']);

        if (! $booking->menuVersion) {
            return ['lines' => [], 'total' => 0.0, 'tables' => $booking->tablesCount(), 'servings_base' => 0];
        }

        $tables = $booking->tablesCount();
        $hasPodium = (int) $booking->podium_seats > 0;

        $lines = [];
        $total = '0';

        foreach ($booking->menuVersion->items as $item) {
            // Что приносит клиент — не входит в себестоимость ресторана (§5.7).
            if ($item->provided_by === 'client') {
                continue;
            }

            $dish = $item->menuItem;
            if (! $dish) {
                continue;
            }

            $servings = $tables * (int) $item->plates_per_table
                + ($hasPodium ? (int) $item->podium_plates : 0);

            $unitCost = '0';
            $ingredients = [];
            foreach ($dish->recipeItems as $ri) {
                $price = (string) ($ri->product?->avg_price ?? 0);
                // Норма — чистый вес на порцию; ресторан платит за грязный
                // («чистыми 800 граммов на стол — с учетом грязного веса
                // это 1 килограмм», ТЗ, Блок 3).
                $netQty = (float) $ri->quantity;
                $grossQty = $ri->grossQuantity();
                $unitCost = bcadd($unitCost, bcmul((string) $grossQty, $price, 4), 4);
                $ingredients[] = [
                    'product_id' => $ri->product_id,
                    'name' => $ri->product?->name,
                    'unit' => $ri->product?->unit,
                    'qty_per_serving' => $netQty,
                    'gross_per_serving' => $grossQty,
                    'waste_percent' => (float) $ri->waste_percent,
                    'qty_net_total' => round($netQty * $servings, 3),
                    'qty_total' => round($grossQty * $servings, 3),
                    'avg_price' => (float) $price,
                ];
            }

            $lineTotal = bcmul($unitCost, (string) $servings, 2);
            $total = bcadd($total, $lineTotal, 2);

            $lines[] = [
                'menu_item_id' => $dish->id,
                'name' => $dish->name,
                'servings' => $servings,
                'unit_cost' => (float) $unitCost,
                'total_cost' => (float) $lineTotal,
                'ingredients' => $ingredients,
            ];
        }

        return [
            'lines' => $lines,
            'total' => (float) $total,
            'tables' => $tables,
            'servings_base' => $tables * 2 + ($hasPodium ? 1 : 0),
        ];
    }

    /**
     * Сводная потребность в продуктах по плану банкета: product_id => qty.
     */
    public function plannedDemand(EventBooking $booking): array
    {
        $demand = [];
        foreach ($this->plannedCost($booking)['lines'] as $line) {
            foreach ($line['ingredients'] as $ing) {
                $demand[$ing['product_id']] = round(($demand[$ing['product_id']] ?? 0) + $ing['qty_total'], 3);
            }
        }

        return $demand;
    }

    /* --------------------------------------------- Выдача и возврат на банкет */

    /**
     * Выдать продукты со склада на банкет по средневзвешенной цене на момент
     * выдачи (§5.6.4). Снапшот цены остается в движении навсегда.
     *
     * @param  array  $items  [['product_id' => 1, 'quantity' => 12.5], ...]
     */
    public function issueToBanquet(EventBooking $booking, int $warehouseId, array $items, ?int $userId = null): array
    {
        $warehouse = Warehouse::where('company_id', $booking->company_id)->findOrFail($warehouseId);

        return DB::transaction(function () use ($booking, $warehouse, $items, $userId) {
            $movements = [];
            foreach ($items as $row) {
                $product = InventoryProduct::lockForUpdate()->findOrFail($row['product_id']);
                $qty = (float) $row['quantity'];
                if ($qty <= 0) {
                    continue;
                }

                $movements[] = $this->inventory->applyMovement(
                    companyId: $booking->company_id,
                    warehouseId: $warehouse->id,
                    productId: $product->id,
                    type: 'ISSUE',
                    quantity: -$qty,
                    unitCost: (float) $product->avg_price,
                    referenceType: EventBooking::class,
                    referenceId: $booking->id,
                    note: "Выдача на банкет {$booking->public_id}",
                    userId: $userId,
                );
            }

            $total = round(array_sum(array_map(fn ($m) => (float) $m->total_cost, $movements)), 2);

            // Расход возникает здесь, а не при оплате поставщику: продукты
            // потреблены этим банкетом и его датой (LedgerEvent::BANQUET_COGS).
            $this->recogniseCogs($booking, $total, LedgerEvent::BANQUET_COGS,
                "Себестоимость продуктов банкета {$booking->public_id}", $userId);

            \App\Models\AuditLog::write('banquet_issue', EventBooking::class, $booking->id, null, [
                'warehouse_id' => $warehouse->id,
                'lines' => count($movements),
                'total' => $total,
            ]);

            return $movements;
        });
    }

    /**
     * Вернуть остатки после банкета на склад (§5.6.5): их съест следующий
     * банкет. Возврат уменьшает себестоимость этого банкета.
     */
    public function returnFromBanquet(EventBooking $booking, int $warehouseId, array $items, ?int $userId = null): array
    {
        $warehouse = Warehouse::where('company_id', $booking->company_id)->findOrFail($warehouseId);

        return DB::transaction(function () use ($booking, $warehouse, $items, $userId) {
            $issued = $this->issuedByProduct($booking);
            $movements = [];

            foreach ($items as $row) {
                $product = InventoryProduct::lockForUpdate()->findOrFail($row['product_id']);
                $qty = (float) $row['quantity'];
                if ($qty <= 0) {
                    continue;
                }

                $issuedRow = $issued[$product->id] ?? null;
                $available = ($issuedRow['qty'] ?? 0) - ($issuedRow['returned'] ?? 0);
                if ($qty > $available + 0.001) {
                    throw ValidationException::withMessages([
                        'items' => "По «{$product->name}» на банкет выдано {$available} — вернуть больше нельзя.",
                    ]);
                }

                // Возврат по цене выдачи: себестоимость банкета честно уменьшается.
                $unitCost = $issuedRow['unit_cost'] ?? (float) $product->avg_price;

                $movements[] = $this->inventory->applyMovement(
                    companyId: $booking->company_id,
                    warehouseId: $warehouse->id,
                    productId: $product->id,
                    type: 'RETURN',
                    quantity: $qty,
                    unitCost: $unitCost,
                    referenceType: EventBooking::class,
                    referenceId: $booking->id,
                    note: "Возврат остатков с банкета {$booking->public_id}",
                    userId: $userId,
                );
            }

            // Возврат уменьшает себестоимость этого банкета — сторно тем же
            // событием со знаком минус, чтобы суммы сходились сами собой.
            $returned = round(array_sum(array_map(fn ($m) => (float) $m->total_cost, $movements)), 2);
            $this->recogniseCogs($booking, -$returned, LedgerEvent::BANQUET_COGS_RETURN,
                "Возврат остатков с банкета {$booking->public_id}", $userId);

            \App\Models\AuditLog::write('banquet_return', EventBooking::class, $booking->id, null, [
                'warehouse_id' => $warehouse->id, 'lines' => count($movements), 'total' => $returned,
            ]);

            return $movements;
        });
    }

    /**
     * Признать себестоимость в прибыли, не трогая кассу. Деньги за эти
     * продукты ушли поставщику раньше и учтены отдельной операцией —
     * списать их и там, и тут значило бы посчитать продукты дважды.
     */
    private function recogniseCogs(EventBooking $booking, float $amount, string $event, string $description, ?int $userId): void
    {
        if (abs($amount) < 0.01) {
            return;
        }

        $category = \App\Models\TransactionCategory::firstOrCreate(
            ['company_id' => $booking->company_id, 'slug' => 'products', 'type' => 'expense'],
            ['name' => 'Продукты и напитки', 'cash_flow_section' => 'operating', 'is_system' => true]
        );

        Transaction::create([
            ...LedgerEvent::flags($event),
            'company_id' => $booking->company_id,
            'restaurant_id' => $booking->restaurant_id,
            // Счета нет: начисление деньгами не двигает.
            'account_id' => null,
            'category_id' => $category->id,
            'type' => 'expense',
            'status' => 'APPROVED',
            'amount' => $amount,
            'date' => $booking->date->toDateString(),
            'description' => $description,
            'reference_type' => EventBooking::class,
            'reference_id' => $booking->id,
            'created_by' => $userId,
        ]);
    }


    /* ------------------------------------------------- Признание выручки --- */

    /**
     * Признать выручку банкета в момент, когда услуга оказана.
     *
     * Раньше выручкой считались платежи по дате поступления. Задаток за
     * сентябрьскую свадьбу, полученный в июне, попадал в июньскую выручку,
     * а продукты и персонал этой свадьбы — в сентябрьский расход: одна
     * сторона по кассе, другая по начислению. Месяц с большим числом
     * будущих броней показывал ложный рост.
     *
     * Теперь выручка признаётся датой мероприятия, а платежи клиента —
     * движением денег. Разница между ними и есть дебиторка.
     *
     * Метод идемпотентен: счёт правится (места, услуги, скидка), поэтому
     * признание досчитывается разницей.
     */
    public function recogniseRevenue(EventBooking $booking, ?int $userId = null): void
    {
        $booking->loadMissing(['services', 'payments']);

        if ($booking->status === 'CANCELLED') {
            // Мероприятия не было: выручки нет, а удержанный задаток —
            // доход датой отмены, а не датой, которой не случилось (§7.2).
            $this->syncRevenue($booking, LedgerEvent::BANQUET_REVENUE, 'event_income', 'Доход от мероприятий',
                0.0, $booking->date->toDateString(), '', $userId);

            $kept = round($booking->paidByPhase('deposit') - $booking->paidByPhase('refund'), 2);
            $this->syncRevenue($booking, LedgerEvent::FORFEITED_DEPOSIT, 'forfeited_deposits', 'Удержанные депозиты',
                max($kept, 0), $this->cancellationDate($booking),
                "Удержанный задаток по отменённой броне {$booking->public_id}", $userId);

            return;
        }

        // Услуга оказана — мероприятие состоялось и не потеряно. Будущие
        // брони выручкой не считаются, сколько бы за них ни внесли.
        $delivered = in_array($booking->status, ['CONFIRMED', 'COMPLETED'], true)
            && $booking->date->lte(now()->startOfDay());

        $this->syncRevenue($booking, LedgerEvent::BANQUET_REVENUE, 'event_income', 'Доход от мероприятий',
            $delivered ? $booking->invoiceTotal() : 0.0, $booking->date->toDateString(),
            "Выручка банкета {$booking->public_id}", $userId);
    }

    /**
     * Дата отмены — отдельное поле, а не «когда запись трогали последний
     * раз». Иначе правка комментария к отменённой броне переносила бы
     * доход от удержанного задатка в другой месяц.
     */
    private function cancellationDate(EventBooking $booking): string
    {
        return ($booking->cancelled_at ?? $booking->updated_at ?? now())->toDateString();
    }

    /** Довести признанный доход до целевого, не переписывая историю. */
    private function syncRevenue(
        EventBooking $booking,
        string $event,
        string $categorySlug,
        string $categoryName,
        float $target,
        string $date,
        string $description,
        ?int $userId
    ): void {
        $posted = round((float) Transaction::where('reference_type', EventBooking::class)
            ->where('reference_id', $booking->id)
            ->where('ledger_event', $event)
            ->sum('amount'), 2);

        $delta = round($target - $posted, 2);
        if (abs($delta) < 0.01) {
            return;
        }

        $category = \App\Models\TransactionCategory::firstOrCreate(
            ['company_id' => $booking->company_id, 'slug' => $categorySlug, 'type' => 'income'],
            ['name' => $categoryName, 'cash_flow_section' => 'operating', 'is_system' => true]
        );

        Transaction::create([
            ...LedgerEvent::flags($event),
            'company_id' => $booking->company_id,
            'restaurant_id' => $booking->restaurant_id,
            // Счёта нет: признание деньгами не двигает, платежи идут отдельно.
            'account_id' => null,
            'category_id' => $category->id,
            'type' => 'income',
            'status' => 'APPROVED',
            'amount' => $delta,
            'date' => $date,
            'counterparty_name' => $booking->customer?->name,
            'description' => $posted != 0.0 && $description !== '' ? $description.' (уточнение)' : $description,
            'reference_type' => EventBooking::class,
            'reference_id' => $booking->id,
            'created_by' => $userId,
        ]);
    }

    /* ------------------------------------------ Начисление персоналу (§11) */

    /**
     * Признать оплату персонала расходом того банкета, который её породил.
     *
     * Раньше расход появлялся в момент выплаты ведомости — через недели
     * после события. Свежий банкет из-за этого всегда занижал затраты:
     * выручка уже есть, а официантов и поваров ещё нет.
     *
     * Метод идемпотентен и досчитывает разницу, а не пишет заново: смены
     * правятся после банкета, ставка повара может смениться, отчёт
     * пересобирается сколько угодно раз. Повторный вызов без изменений
     * не создаёт ничего.
     */
    public function recogniseStaffAccrual(EventBooking $booking, ?int $userId = null): void
    {
        // До проведения банкета начислять нечего: людей ещё не было.
        if (! in_array($booking->status, ['CONFIRMED', 'COMPLETED'], true)) {
            return;
        }

        $waiters = round((float) $booking->shifts()->where('attendance', '!=', 'NO_SHOW')->get()
            ->sum(fn (\App\Models\WaiterShift $s) => $s->computePayment()), 2);

        $cooks = round($booking->seatsTotal() * \App\Models\CookRate::rateFor(
            $booking->company_id, $booking->restaurant_id, $booking->date->toDateString()
        ), 2);

        $this->syncAccrual($booking, LedgerEvent::WAITER_ACCRUAL, 'waiters', 'Официанты (банкетные)',
            $waiters, "Начисление официантам за банкет {$booking->public_id}", $userId);

        $this->syncAccrual($booking, LedgerEvent::COOK_ACCRUAL, 'cooks', 'Повара (сдельно)',
            $cooks, "Начисление поварам за банкет {$booking->public_id}", $userId);
    }

    /** Довести уже признанную сумму по событию до целевой, не переписывая историю. */
    private function syncAccrual(
        EventBooking $booking,
        string $event,
        string $categorySlug,
        string $categoryName,
        float $target,
        string $description,
        ?int $userId
    ): void {
        $posted = round((float) Transaction::where('reference_type', EventBooking::class)
            ->where('reference_id', $booking->id)
            ->where('ledger_event', $event)
            ->sum('amount'), 2);

        $delta = round($target - $posted, 2);
        if (abs($delta) < 0.01) {
            return;
        }

        $category = \App\Models\TransactionCategory::firstOrCreate(
            ['company_id' => $booking->company_id, 'slug' => $categorySlug, 'type' => 'expense'],
            ['name' => $categoryName, 'cash_flow_section' => 'operating', 'is_system' => true]
        );

        Transaction::create([
            ...LedgerEvent::flags($event),
            'company_id' => $booking->company_id,
            'restaurant_id' => $booking->restaurant_id,
            // Счёта нет: начисление деньгами не двигает, ведомость платится позже.
            'account_id' => null,
            'category_id' => $category->id,
            'type' => 'expense',
            'status' => 'APPROVED',
            'amount' => $delta,
            'date' => $booking->date->toDateString(),
            'description' => $posted > 0 ? $description.' (уточнение)' : $description,
            'reference_type' => EventBooking::class,
            'reference_id' => $booking->id,
            'created_by' => $userId,
        ]);
    }

    /** Фактическая себестоимость: Σ выдач − Σ возвратов. */
    public function actualCogs(EventBooking $booking): float
    {
        $issued = (float) InventoryMovement::where('reference_type', EventBooking::class)
            ->where('reference_id', $booking->id)->where('type', 'ISSUE')->sum('total_cost');
        $returned = (float) InventoryMovement::where('reference_type', EventBooking::class)
            ->where('reference_id', $booking->id)->where('type', 'RETURN')->sum('total_cost');

        return round($issued - $returned, 2);
    }

    /** Выдано по продуктам: product_id => [qty, returned, unit_cost последней выдачи]. */
    public function issuedByProduct(EventBooking $booking): array
    {
        $rows = InventoryMovement::where('reference_type', EventBooking::class)
            ->where('reference_id', $booking->id)
            ->whereIn('type', ['ISSUE', 'RETURN'])
            ->orderBy('id')
            ->get();

        $result = [];
        foreach ($rows as $m) {
            $r = &$result[$m->product_id];
            $r ??= ['qty' => 0.0, 'returned' => 0.0, 'unit_cost' => 0.0];
            if ($m->type === 'ISSUE') {
                $r['qty'] = round($r['qty'] + abs((float) $m->quantity), 3);
                $r['unit_cost'] = (float) $m->unit_cost;
            } else {
                $r['returned'] = round($r['returned'] + (float) $m->quantity, 3);
            }
        }

        return $result;
    }

    /**
     * Предложенный лист закупки (§5.6.1): суммарная плановая потребность
     * подтвержденных банкетов периода минус остаток склада. Используется
     * экраном закупок и CSV-выгрузкой.
     *
     * @return array{bookings: \Illuminate\Support\Collection, rows: \Illuminate\Support\Collection, totals: array}
     */
    public function purchaseList(int $companyId, Warehouse $warehouse, string $dateFrom, string $dateTo): array
    {
        $bookings = EventBooking::with('restaurant')
            ->where('company_id', $companyId)
            ->when($warehouse->restaurant_id, fn ($q) => $q->where('restaurant_id', $warehouse->restaurant_id))
            ->where('status', 'CONFIRMED')
            ->whereNotNull('banquet_menu_version_id')
            ->whereBetween('date', [$dateFrom, $dateTo])
            ->get();

        $demand = [];
        foreach ($bookings as $booking) {
            foreach ($this->plannedDemand($booking) as $productId => $qty) {
                $demand[$productId] = round(($demand[$productId] ?? 0) + $qty, 3);
            }
        }

        $stocks = \App\Models\InventoryStock::where('warehouse_id', $warehouse->id)
            ->whereIn('product_id', array_keys($demand))
            ->pluck('quantity', 'product_id');

        $products = InventoryProduct::whereIn('id', array_keys($demand))
            ->get(['id', 'name', 'sku', 'unit', 'avg_price', 'preferred_supplier_id', 'package_name', 'units_per_package'])
            ->keyBy('id');

        $rows = collect($demand)->map(function ($qty, $productId) use ($stocks, $products) {
            $p = $products[$productId] ?? null;
            if (! $p) {
                return null;
            }
            $stock = (float) ($stocks[$productId] ?? 0);
            $shortfall = round(max($qty - $stock, 0), 3);

            return [
                'product_id' => (int) $productId,
                'name' => $p->name,
                'sku' => $p->sku,
                'unit' => $p->unit,
                'package_name' => $p->package_name,
                'units_per_package' => $p->units_per_package ? (float) $p->units_per_package : null,
                'demand' => $qty,
                'stock' => $stock,
                'shortfall' => $shortfall,
                'avg_price' => (float) $p->avg_price,
                'estimated_cost' => round($shortfall * (float) $p->avg_price, 2),
                'preferred_supplier_id' => $p->preferred_supplier_id,
            ];
        })->filter()->sortByDesc('estimated_cost')->values();

        return [
            'bookings' => $bookings,
            'rows' => $rows,
            'totals' => [
                'positions' => $rows->count(),
                'to_buy' => $rows->where('shortfall', '>', 0)->count(),
                'estimated_cost' => round($rows->sum('estimated_cost'), 2),
            ],
        ];
    }

    /* -------------------------------------------- Аллокация фиксированных (§5.9) */

    /**
     * Доля фиксированных затрат месяца, приходящаяся на банкет.
     * Метод настраивается: per_banquet (поровну) | revenue_share (по выручке).
     */
    public function allocatedFixed(EventBooking $booking): float
    {
        $company = Company::find($booking->company_id);
        // §12 ТЗ: «пропорционально выручке каждого банкета». Деление поровну
        // остается доступным в настройках компании.
        $method = $company?->settings['allocation_method'] ?? 'revenue_share';
        $fixedSlugs = $company?->settings['fixed_cost_slugs'] ?? ['rent', 'payroll', 'utilities'];

        $monthStart = $booking->date->copy()->startOfMonth();
        $monthEnd = $booking->date->copy()->endOfMonth();

        $fixedTotal = (float) Transaction::where('company_id', $booking->company_id)
            ->where('restaurant_id', $booking->restaurant_id)
            ->where('type', 'expense')
            ->whereIn('status', ['APPROVED', 'PAID'])
            ->whereBetween('date', [$monthStart->toDateString(), $monthEnd->toDateString()])
            ->whereHas('category', fn ($q) => $q->whereIn('slug', $fixedSlugs))
            ->sum('amount');

        if ($fixedTotal <= 0) {
            return 0.0;
        }

        // База распределения: проведенные и подтвержденные банкеты месяца.
        $peers = EventBooking::with('payments')
            ->where('restaurant_id', $booking->restaurant_id)
            ->whereIn('status', ['CONFIRMED', 'COMPLETED'])
            ->whereBetween('date', [$monthStart->toDateString(), $monthEnd->toDateString()])
            ->get();

        if ($peers->isEmpty()) {
            return round($fixedTotal, 2);
        }

        if ($method === 'revenue_share') {
            $totalRevenue = $peers->sum(fn (EventBooking $b) => $b->invoiceTotal());
            if ($totalRevenue <= 0) {
                return round($fixedTotal / $peers->count(), 2);
            }

            return round($fixedTotal * $booking->invoiceTotal() / $totalRevenue, 2);
        }

        return round($fixedTotal / $peers->count(), 2);
    }
}
