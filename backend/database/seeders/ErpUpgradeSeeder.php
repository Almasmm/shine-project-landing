<?php

namespace Database\Seeders;

use App\Models\Account;
use App\Models\Budget;
use App\Models\CashShift;
use App\Models\Company;
use App\Models\EventBooking;
use App\Models\InventoryProduct;
use App\Models\MenuItem;
use App\Models\Order;
use App\Models\ProductionBatch;
use App\Models\ProductRecipeItem;
use App\Models\PurchaseOrder;
use App\Models\PurchaseRequest;
use App\Models\RecurringExpense;
use App\Models\Restaurant;
use App\Models\TransactionCategory;
use App\Models\User;
use App\Models\Warehouse;
use App\Services\CashShiftService;
use App\Services\InventoryService;
use App\Services\OrderService;
use Illuminate\Database\Seeder;

/**
 * Demo data for the ERP upgrade: real checks with payments, cash shifts,
 * purchase requests, goods receipts, inventory counts, production,
 * budgets, targets, event financials and recurring expenses.
 * Idempotent: safe to run on an already-seeded database.
 */
class ErpUpgradeSeeder extends Seeder
{
    public function run(): void
    {
        mt_srand(20260814);
        $company = Company::first();
        $owner = User::where('role', 'OWNER')->first();
        $restaurants = Restaurant::orderBy('sort_order')->get();
        $orderService = app(OrderService::class);
        $inventory = app(InventoryService::class);

        // Company-level ERP settings
        $company->update(['settings' => array_merge((array) $company->settings, [
            'expense_approval_threshold' => 500000,
            'allow_negative_stock' => false,
            'service_charge_percent' => 0,
        ])]);

        // Public site shows exactly three restaurants, two active halls each.
        Restaurant::whereIn('slug', ['kokoro', 'fiorentina', 'the-cellar'])->update(['is_active' => false]);
        foreach (Restaurant::where('is_active', true)->get() as $r) {
            foreach ($r->eventSpaces()->orderBy('id')->get()->values() as $i => $space) {
                $space->update(['is_active' => $i < 2]);
            }
        }

        // KPI targets per restaurant
        foreach ($restaurants as $i => $r) {
            if (! $r->targets) {
                $r->update(['targets' => [
                    'food_cost' => [30, 34, 32, 33, 36, 28][$i % 6],
                    'payroll' => [24, 23, 27, 26, 30, 34][$i % 6],
                    'net_margin' => 12,
                    'average_check' => (float) $r->average_check,
                ]]);
            }
        }

        // ------------------------------------------------ Real checks (orders)
        if (Order::whereNotNull('number')->doesntExist()) {
            foreach ($restaurants->take(3) as $r) {
                $menu = MenuItem::where(fn ($q) => $q->where('restaurant_id', $r->id)->orWhereNull('restaurant_id'))->get();
                if ($menu->isEmpty()) {
                    continue;
                }

                for ($i = 0; $i < 6; $i++) {
                    $items = $menu->random(mt_rand(1, 3))->map(fn ($m) => [
                        'menu_item_id' => $m->id, 'quantity' => mt_rand(1, 2),
                    ])->all();

                    $order = $orderService->open($r, ['guests' => mt_rand(1, 5)], $items, $owner->id);

                    if ($i < 4) {
                        // Close with a realistic split of payment methods
                        $total = (float) $order->total;
                        $method = ['cash', 'card', 'card', 'kaspi_qr'][mt_rand(0, 3)];
                        $payments = $i === 0 && $total > 10000
                            ? [
                                ['method' => 'cash', 'amount' => round($total * 0.4, 2)],
                                ['method' => 'kaspi_qr', 'amount' => round($total - round($total * 0.4, 2), 2)],
                            ]
                            : [['method' => $method, 'amount' => $total]];

                        try {
                            $order = $orderService->close($order, $payments, $owner->id);
                        } catch (\Throwable) {
                            // ingredient shortage on demo stock — leave the check open
                        }
                    }
                }
            }

            // One refunded order for the demo
            $closed = Order::where('status', 'CLOSED')->whereNotNull('number')->first();
            if ($closed) {
                $orderService->refund($closed, (float) $closed->total, 'Гость остался недоволен подачей', false, $owner->id);
            }
        }

        // ---------------------------------------------------------- Cash shift
        if (CashShift::doesntExist()) {
            $shiftService = app(CashShiftService::class);
            $aurum = $restaurants->first();
            $cashAccount = Account::where('restaurant_id', $aurum->id)->where('type', 'cash_register')->first();
            if ($cashAccount) {
                // A closed shift from yesterday with a small shortage
                $shift = $shiftService->open($company->id, $cashAccount->id, $aurum->id, 100000, $owner->id);
                $shift->movements()->create(['type' => 'OUT', 'amount' => 50000, 'reason' => 'collection', 'comment' => 'Инкассация', 'user_id' => $owner->id]);
                $shiftService->close($shift, (float) app(CashShiftService::class)->expectedCash($shift) - 2000, 'Недостача при пересчете купюр', $owner->id);

                // And a fresh open shift
                $shiftService->open($company->id, $cashAccount->id, $aurum->id, 80000, $owner->id);
            }
        }

        // --------------------------------------- Purchase request + partial GR
        if (PurchaseRequest::doesntExist()) {
            $warehouse = Warehouse::whereNotNull('restaurant_id')->first();
            $products = InventoryProduct::where('is_semi_finished', false)->limit(3)->get();

            $pr = PurchaseRequest::create([
                'company_id' => $company->id,
                'warehouse_id' => $warehouse->id,
                'number' => PurchaseRequest::generateNumber(),
                'status' => 'SUBMITTED',
                'reason' => 'Остатки к выходным на минимуме',
                'required_date' => now()->addDays(2)->toDateString(),
                'created_by' => $owner->id,
            ]);
            foreach ($products as $p) {
                $pr->items()->create(['product_id' => $p->id, 'quantity' => mt_rand(10, 40), 'stock_at_request' => 0]);
            }

            // A PO in ORDERED state partially received through a goods receipt
            $po = PurchaseOrder::where('status', 'ORDERED')->whereHas('items')->first();
            if ($po) {
                $item = $po->items()->first();
                try {
                    $inventory->receiveGoods($po, [[
                        'product_id' => $item->product_id,
                        'received_quantity' => round((float) $item->quantity * 0.6, 3),
                        'rejected_quantity' => 0,
                    ]], $owner->id, 'Первая машина, довоз завтра');
                } catch (\Throwable) {
                    // acceptable in demo
                }
            }
        }

        // ------------------------------------------------ Semi-finished + batch
        if (InventoryProduct::where('is_semi_finished', true)->doesntExist()) {
            $central = Warehouse::where('type', 'central')->first();
            $byName = fn (string $n) => InventoryProduct::where('name', $n)->first();

            $sauce = InventoryProduct::create([
                'company_id' => $company->id, 'category_id' => null,
                'name' => 'Соус томатный (п/ф)', 'sku' => 'SF-0001', 'unit' => 'kg',
                'min_stock' => 5, 'avg_price' => 0, 'is_semi_finished' => true,
            ]);
            foreach ([['Томаты сан-марцано конс.', 0.8], ['Лук репчатый', 0.15], ['Оливковое масло EV', 0.05], ['Чеснок', 0.02]] as [$name, $qty]) {
                if ($ing = $byName($name)) {
                    ProductRecipeItem::create(['product_id' => $sauce->id, 'ingredient_id' => $ing->id, 'quantity' => $qty]);
                }
            }

            $stock = InventoryProduct::create([
                'company_id' => $company->id, 'category_id' => null,
                'name' => 'Бульон говяжий (п/ф)', 'sku' => 'SF-0002', 'unit' => 'l',
                'min_stock' => 10, 'avg_price' => 0, 'is_semi_finished' => true,
            ]);
            foreach ([['Говядина вырезка', 0.2], ['Лук репчатый', 0.1], ['Соль морская', 0.01]] as [$name, $qty]) {
                if ($ing = $byName($name)) {
                    ProductRecipeItem::create(['product_id' => $stock->id, 'ingredient_id' => $ing->id, 'quantity' => $qty]);
                }
            }

            // One completed production batch of sauce on the central warehouse
            if ($central) {
                $batch = ProductionBatch::create([
                    'company_id' => $company->id, 'warehouse_id' => $central->id,
                    'product_id' => $sauce->id, 'number' => ProductionBatch::generateNumber(),
                    'planned_quantity' => 12, 'status' => 'DRAFT', 'created_by' => $owner->id,
                ]);
                try {
                    $inventory->produce($batch, 11.6, $owner->id);
                } catch (\Throwable) {
                    $batch->update(['status' => 'CANCELLED']);
                }
            }
        }

        // -------------------------------------------------------------- Budgets
        if (Budget::doesntExist()) {
            $month = now()->startOfMonth();
            foreach ($restaurants as $r) {
                $lastMonthRevenue = (float) Order::where('restaurant_id', $r->id)
                    ->whereBetween('date', [
                        $month->copy()->subMonthNoOverflow()->toDateString(),
                        $month->copy()->subDay()->toDateString(),
                    ])->sum('total');
                $base = $lastMonthRevenue > 0 ? $lastMonthRevenue : (float) $r->average_check * 1500;

                Budget::create([
                    'company_id' => $company->id,
                    'restaurant_id' => $r->id,
                    'month' => $month->toDateString(),
                    'revenue' => round($base * 1.05, -5),
                    'cogs' => round($base * 0.33, -5),
                    'payroll' => round($base * 0.26, -5),
                    'marketing' => round($base * 0.02, -5),
                    'operating' => round($base * 0.18, -5),
                ]);
            }
        }

        // ---------------------------------------------------- Event financials
        if (\App\Models\EventPayment::doesntExist()) {
            $bank = Account::where('type', 'bank')->first();
            $confirmed = EventBooking::where('status', 'CONFIRMED')
                ->where('date', '>=', now()->toDateString())->limit(2)->get();

            foreach ($confirmed as $ev) {
                $agreed = (float) ($ev->estimated_budget ?? 500000);
                $ev->update(['agreed_amount' => $agreed]);
                $deposit = round($agreed * 0.3, -3);

                $tx = \App\Models\Transaction::create([
                    'company_id' => $company->id, 'restaurant_id' => $ev->restaurant_id,
                    'account_id' => $bank->id,
                    'category_id' => TransactionCategory::where('slug', 'event_income')->where('type', 'income')->value('id'),
                    'type' => 'income', 'status' => 'PAID', 'amount' => $deposit,
                    'date' => now()->subDays(3)->toDateString(), 'paid_date' => now()->subDays(3)->toDateString(),
                    'description' => "Депозит по заявке {$ev->public_id}",
                    'reference_type' => EventBooking::class, 'reference_id' => $ev->id,
                ]);
                $ev->payments()->create([
                    'company_id' => $company->id, 'type' => 'deposit', 'amount' => $deposit,
                    'account_id' => $bank->id, 'date' => now()->subDays(3)->toDateString(),
                    'transaction_id' => $tx->id,
                ]);
                $ev->update(['deposit' => $deposit]);
            }

            // A pipeline event waiting for its deposit
            EventBooking::where('status', 'NEGOTIATION')->limit(2)->get()
                ->each(fn ($e) => $e->update(['status' => 'DEPOSIT_PENDING', 'agreed_amount' => $e->estimated_budget]));
        }

        // --------------------------------------------------- Recurring expenses
        if (RecurringExpense::doesntExist()) {
            $rentCat = TransactionCategory::where('slug', 'rent')->where('type', 'expense')->value('id');
            $otherCat = TransactionCategory::where('slug', 'other')->where('type', 'expense')->value('id');
            foreach ($restaurants as $r) {
                RecurringExpense::create([
                    'company_id' => $company->id, 'restaurant_id' => $r->id, 'category_id' => $rentCat,
                    'name' => 'Аренда — '.$r->name, 'amount' => mt_rand(38, 65) * 100000,
                    'frequency' => 'monthly', 'day_of_month' => 5,
                ]);
            }
            RecurringExpense::create([
                'company_id' => $company->id, 'category_id' => $otherCat,
                'name' => 'Интернет и связь (все рестораны)', 'amount' => 480000,
                'frequency' => 'monthly', 'day_of_month' => 10,
            ]);
        }

        // ------------------------------------- Expenses waiting for approval
        if (\App\Models\Transaction::where('status', 'SUBMITTED')->doesntExist()) {
            $bank = Account::where('type', 'bank')->first();
            $marketing = TransactionCategory::where('slug', 'marketing')->where('type', 'expense')->value('id');
            $repair = TransactionCategory::where('slug', 'repair')->where('type', 'expense')->value('id');
            $manager = User::where('role', 'RESTAURANT_MANAGER')->first();

            foreach ([
                [$marketing, 850000, 'Рекламная кампания к сезону террас'],
                [$repair, 1200000, 'Замена холодильной витрины'],
            ] as [$cat, $amount, $desc]) {
                \App\Models\Transaction::create([
                    'company_id' => $company->id, 'restaurant_id' => $restaurants->first()->id,
                    'account_id' => $bank->id, 'category_id' => $cat,
                    'type' => 'expense', 'status' => 'SUBMITTED', 'amount' => $amount,
                    'date' => now()->toDateString(),
                    'description' => $desc, 'created_by' => $manager?->id,
                ]);
            }
        }
    }
}
