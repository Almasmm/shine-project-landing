<?php

namespace App\Services;

use App\Models\Account;
use App\Models\AuditLog;
use App\Models\Company;
use App\Models\MenuItem;
use App\Models\Order;
use App\Models\Restaurant;
use App\Models\Transaction;
use App\Models\TransactionCategory;
use App\Models\Warehouse;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * The heart of the sales module: closing an order atomically creates revenue,
 * money on accounts, ingredient consumption, COGS snapshot and audit trail.
 */
class OrderService
{
    public function __construct(private readonly InventoryService $inventory)
    {
    }

    /**
     * Create an OPEN order (check) with items priced from the menu.
     */
    public function open(Restaurant $restaurant, array $data, array $items, ?int $userId = null): Order
    {
        return DB::transaction(function () use ($restaurant, $data, $items, $userId) {
            $order = Order::create([
                'company_id' => $restaurant->company_id,
                'restaurant_id' => $restaurant->id,
                'number' => Order::generateNumber(),
                'date' => $data['date'] ?? now()->toDateString(),
                'hour' => (int) now()->format('G'),
                'guests' => $data['guests'] ?? 1,
                'waiter_name' => $data['waiter_name'] ?? null,
                'table_number' => $data['table_number'] ?? null,
                'status' => 'OPEN',
                'opened_at' => now(),
                'payment_method' => 'card',
                'subtotal' => 0,
                'discount' => $data['discount'] ?? 0,
                'service_charge' => 0,
                'total' => 0,
            ]);

            $this->syncItems($order, $items);
            AuditLog::write('created', Order::class, $order->id, null, ['number' => $order->number]);

            return $order->fresh(['items.menuItem']);
        });
    }

    public function syncItems(Order $order, array $items): void
    {
        if ($order->status !== 'OPEN') {
            throw ValidationException::withMessages(['status' => 'Позиции можно менять только в открытом заказе.']);
        }

        $order->items()->delete();
        $subtotal = '0';

        foreach ($items as $row) {
            $menuItem = MenuItem::with('recipeItems.product')->findOrFail($row['menu_item_id']);
            $qty = max((int) $row['quantity'], 1);
            $price = $menuItem->price;
            $lineTotal = bcmul((string) $price, (string) $qty, 2);
            $subtotal = bcadd($subtotal, $lineTotal, 2);

            $order->items()->create([
                'menu_item_id' => $menuItem->id,
                'quantity' => $qty,
                'price' => $price,
                'total' => $lineTotal,
            ]);
        }

        $serviceRate = (string) (Company::find($order->company_id)?->settings['service_charge_percent'] ?? 0);
        $serviceCharge = bcdiv(bcmul($subtotal, $serviceRate, 4), '100', 2);
        $total = bcsub(bcadd($subtotal, $serviceCharge, 2), (string) $order->discount, 2);

        $order->update([
            'subtotal' => $subtotal,
            'service_charge' => $serviceCharge,
            'total' => max((float) $total, 0),
        ]);
    }

    /**
     * Close the order: split payments -> accounts, recipe consumption -> stock,
     * COGS snapshot, revenue transactions, analytics. Fully atomic + idempotent.
     *
     * @param  array  $payments  [['method' => 'cash', 'amount' => 1000, 'account_id' => null], ...]
     */
    public function close(Order $order, array $payments, ?int $userId = null): Order
    {
        return DB::transaction(function () use ($order, $payments, $userId) {
            $order = Order::whereKey($order->id)->lockForUpdate()->firstOrFail();

            if ($order->status !== 'OPEN') {
                throw ValidationException::withMessages(['status' => 'Заказ уже закрыт или отменен.']);
            }

            // Split payments must add up to the order total exactly.
            $paid = array_reduce($payments, fn ($c, $p) => bcadd($c, (string) $p['amount'], 2), '0');
            if (bccomp($paid, (string) $order->total, 2) !== 0) {
                throw ValidationException::withMessages([
                    'payments' => "Сумма оплат ({$paid} ₸) должна совпадать с суммой заказа ({$order->total} ₸).",
                ]);
            }

            $company = Company::find($order->company_id);
            $allowNegative = (bool) ($company?->settings['allow_negative_stock'] ?? false);
            $warehouse = Warehouse::where('restaurant_id', $order->restaurant_id)->first();

            // Consume ingredients per recipe and snapshot the cost of each line.
            $cogsTotal = '0';
            foreach ($order->items()->with('menuItem.recipeItems.product')->get() as $item) {
                $unitCost = '0';
                foreach ($item->menuItem?->recipeItems ?? [] as $ri) {
                    $ingredientCost = bcmul((string) $ri->quantity, (string) ($ri->product?->avg_price ?? 0), 4);
                    $unitCost = bcadd($unitCost, $ingredientCost, 4);

                    if ($warehouse && $ri->product) {
                        $this->inventory->applyMovement(
                            companyId: $order->company_id,
                            warehouseId: $warehouse->id,
                            productId: $ri->product_id,
                            type: 'SALE_CONSUMPTION',
                            quantity: -((float) $ri->quantity * $item->quantity),
                            unitCost: (float) $ri->product->avg_price,
                            referenceType: Order::class,
                            referenceId: $order->id,
                            note: "Продажа {$order->number}: {$item->menuItem->name}",
                            userId: $userId,
                            allowNegative: $allowNegative,
                        );
                    }
                }

                $costTotal = bcmul($unitCost, (string) $item->quantity, 2);
                $item->update(['unit_cost' => $unitCost, 'cost_total' => $costTotal]);
                $cogsTotal = bcadd($cogsTotal, $costTotal, 2);
            }

            // Money: one transaction per payment, into the right account.
            $salesCategory = TransactionCategory::where('company_id', $order->company_id)
                ->where('type', 'income')->where('slug', 'sales')->first();

            $primaryMethod = collect($payments)->sortByDesc('amount')->first()['method'];
            $mixed = count($payments) > 1;

            foreach ($payments as $payment) {
                $account = $this->resolveAccount($order, $payment);

                $tx = Transaction::create([
                    'company_id' => $order->company_id,
                    'restaurant_id' => $order->restaurant_id,
                    'account_id' => $account->id,
                    'category_id' => $salesCategory?->id,
                    'type' => 'income',
                    'status' => 'PAID',
                    'amount' => $payment['amount'],
                    'date' => $order->date->toDateString(),
                    'paid_date' => now()->toDateString(),
                    'payment_method' => $payment['method'],
                    'description' => "Оплата заказа {$order->number}".($mixed ? " ({$payment['method']})" : ''),
                    'reference_type' => Order::class,
                    'reference_id' => $order->id,
                    'created_by' => $userId,
                ]);

                $order->payments()->create([
                    'method' => $payment['method'],
                    'amount' => $payment['amount'],
                    'account_id' => $account->id,
                ]);
            }

            $order->update([
                'status' => 'CLOSED',
                'closed_at' => now(),
                'cogs_total' => $cogsTotal,
                'payment_method' => $mixed ? 'mixed' : $this->analyticsMethod($primaryMethod),
            ]);

            AuditLog::write('closed', Order::class, $order->id, null, [
                'number' => $order->number, 'total' => (string) $order->total, 'cogs' => $cogsTotal,
            ]);

            return $order->fresh(['items.menuItem', 'payments.account']);
        });
    }

    /**
     * Refund a closed order (full or partial), with optional return to inventory
     * when the whole order comes back.
     */
    public function refund(Order $order, float $amount, string $reason, bool $returnToInventory = false, ?int $userId = null): Order
    {
        return DB::transaction(function () use ($order, $amount, $reason, $returnToInventory, $userId) {
            $order = Order::whereKey($order->id)->lockForUpdate()->firstOrFail();

            if (! in_array($order->status, ['CLOSED', 'PARTIALLY_REFUNDED'])) {
                throw ValidationException::withMessages(['status' => 'Возврат возможен только по закрытому заказу.']);
            }

            $alreadyRefunded = (string) $order->refund;
            $available = bcsub((string) $order->total, $alreadyRefunded, 2);
            if (bccomp((string) $amount, $available, 2) === 1) {
                throw ValidationException::withMessages(['amount' => "Доступно к возврату: {$available} ₸."]);
            }

            $isFull = bccomp((string) $amount, $available, 2) === 0;

            // Reversal: money leaves the account it originally arrived at.
            $refundCategory = TransactionCategory::firstOrCreate(
                ['company_id' => $order->company_id, 'slug' => 'refunds', 'type' => 'expense'],
                ['name' => 'Возвраты гостям', 'cash_flow_section' => 'operating', 'is_system' => true]
            );

            $firstPayment = $order->payments()->orderByDesc('amount')->first();
            $account = $firstPayment?->account_id
                ? Account::find($firstPayment->account_id)
                : Account::where('company_id', $order->company_id)->where('type', 'bank')->first();

            Transaction::create([
                'company_id' => $order->company_id,
                'restaurant_id' => $order->restaurant_id,
                'account_id' => $account->id,
                'category_id' => $refundCategory->id,
                'type' => 'expense',
                'status' => 'PAID',
                'amount' => $amount,
                'date' => now()->toDateString(),
                'paid_date' => now()->toDateString(),
                'payment_method' => $firstPayment?->method,
                'description' => "Возврат по заказу {$order->number}: {$reason}",
                'reference_type' => Order::class,
                'reference_id' => $order->id,
                'created_by' => $userId,
            ]);

            // Explicit decision: goods may or may not physically return to stock.
            if ($returnToInventory && $isFull) {
                $warehouse = Warehouse::where('restaurant_id', $order->restaurant_id)->first();
                foreach ($order->items()->with('menuItem.recipeItems.product')->get() as $item) {
                    foreach ($item->menuItem?->recipeItems ?? [] as $ri) {
                        if ($warehouse && $ri->product) {
                            $this->inventory->applyMovement(
                                companyId: $order->company_id,
                                warehouseId: $warehouse->id,
                                productId: $ri->product_id,
                                type: 'RETURN',
                                quantity: (float) $ri->quantity * $item->quantity,
                                unitCost: (float) $ri->product->avg_price,
                                referenceType: Order::class,
                                referenceId: $order->id,
                                note: "Возврат по заказу {$order->number}",
                                userId: $userId,
                            );
                        }
                    }
                }
            }

            $order->update([
                'refund' => bcadd($alreadyRefunded, (string) $amount, 2),
                'status' => $isFull ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
                'refund_reason' => $reason,
            ]);

            AuditLog::write('refunded', Order::class, $order->id, ['refund' => $alreadyRefunded], [
                'refund' => (string) $order->refund, 'reason' => $reason,
            ]);

            return $order->fresh(['items.menuItem', 'payments']);
        });
    }

    private function resolveAccount(Order $order, array $payment): Account
    {
        if (! empty($payment['account_id'])) {
            return Account::where('company_id', $order->company_id)->findOrFail($payment['account_id']);
        }

        if ($payment['method'] === 'cash') {
            $cash = Account::where('company_id', $order->company_id)
                ->where('restaurant_id', $order->restaurant_id)
                ->where('type', 'cash_register')->first();
            if ($cash) {
                return $cash;
            }
        }

        return Account::where('company_id', $order->company_id)->where('type', 'bank')->firstOrFail();
    }

    /** Map detailed payment methods onto the analytics buckets used by charts. */
    private function analyticsMethod(string $method): string
    {
        return match ($method) {
            'cash' => 'cash',
            'card' => 'card',
            'qr', 'kaspi_qr' => 'online',
            default => 'card',
        };
    }
}
