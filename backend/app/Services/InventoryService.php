<?php

namespace App\Services;

use App\Models\InventoryMovement;
use App\Models\InventoryProduct;
use App\Models\InventoryStock;
use App\Models\PurchaseOrder;
use App\Models\StockTransfer;
use App\Models\WriteOff;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class InventoryService
{
    /**
     * Apply a signed stock change for a product in a warehouse and record the movement.
     * Positive quantity increases stock, negative decreases.
     */
    public function applyMovement(
        int $companyId,
        int $warehouseId,
        int $productId,
        string $type,
        float $quantity,
        float $unitCost = 0,
        ?string $referenceType = null,
        ?int $referenceId = null,
        ?string $note = null,
        ?int $userId = null,
        bool $allowNegative = false,
    ): InventoryMovement {
        $stock = InventoryStock::lockForUpdate()->firstOrCreate(
            ['warehouse_id' => $warehouseId, 'product_id' => $productId],
            ['quantity' => 0]
        );

        $newQuantity = round((float) $stock->quantity + $quantity, 3);

        if ($newQuantity < -0.0001 && ! $allowNegative) {
            $product = InventoryProduct::find($productId);
            throw ValidationException::withMessages([
                'quantity' => "Недостаточно остатка по позиции «{$product?->name}»: доступно {$stock->quantity}, требуется ".abs($quantity).'.',
            ]);
        }

        if ($newQuantity < -0.0001) {
            // Negative stock is explicitly allowed by company settings — record it and warn.
            \App\Models\AppNotification::create([
                'company_id' => $companyId,
                'type' => 'negative_stock',
                'title' => 'Отрицательный остаток',
                'message' => 'Остаток позиции ушел в минус ('.$newQuantity.'). Проверьте склад #'.$warehouseId.'.',
                'entity_type' => InventoryProduct::class,
                'entity_id' => $productId,
            ]);
        }

        $stock->update(['quantity' => $allowNegative ? $newQuantity : max($newQuantity, 0)]);

        return InventoryMovement::create([
            'company_id' => $companyId,
            'warehouse_id' => $warehouseId,
            'product_id' => $productId,
            'type' => $type,
            'quantity' => $quantity,
            'unit_cost' => $unitCost,
            'total_cost' => round(abs($quantity) * $unitCost, 2),
            'reference_type' => $referenceType,
            'reference_id' => $referenceId,
            'note' => $note,
            'created_by' => $userId,
        ]);
    }

    /**
     * Weighted-average price recalculation when new stock arrives.
     */
    public function updateAveragePrice(InventoryProduct $product, float $incomingQty, float $incomingPrice): void
    {
        $currentQty = (float) InventoryStock::where('product_id', $product->id)->sum('quantity');
        $currentAvg = (float) $product->avg_price;

        if ($currentQty <= 0 || $currentAvg <= 0) {
            $product->update(['avg_price' => $incomingPrice]);

            return;
        }

        $newAvg = (($currentQty * $currentAvg) + ($incomingQty * $incomingPrice)) / ($currentQty + $incomingQty);
        $product->update(['avg_price' => round($newAvg, 4)]);
    }

    /**
     * Receive a purchase order: increase stock, create movements, update avg prices,
     * create a supplier payable. Runs in a DB transaction.
     */
    public function receivePurchaseOrder(PurchaseOrder $order, ?int $userId = null): PurchaseOrder
    {
        if (! in_array($order->status, ['ORDERED', 'PARTIALLY_RECEIVED'])) {
            throw ValidationException::withMessages([
                'status' => 'Принять можно только заказ в статусе «Заказан» или «Частично получен».',
            ]);
        }

        return DB::transaction(function () use ($order, $userId) {
            foreach ($order->items as $item) {
                $remaining = (float) $item->quantity - (float) $item->received_quantity;
                if ($remaining <= 0) {
                    continue;
                }

                $product = InventoryProduct::lockForUpdate()->find($item->product_id);

                $this->updateAveragePrice($product, $remaining, (float) $item->unit_price);

                $this->applyMovement(
                    companyId: $order->company_id,
                    warehouseId: $order->warehouse_id,
                    productId: $item->product_id,
                    type: 'RECEIPT',
                    quantity: $remaining,
                    unitCost: (float) $item->unit_price,
                    referenceType: PurchaseOrder::class,
                    referenceId: $order->id,
                    note: "Приемка по заказу {$order->number}",
                    userId: $userId,
                );

                $item->update(['received_quantity' => $item->quantity]);
            }

            $order->update(['status' => 'RECEIVED', 'received_date' => now()->toDateString()]);

            \App\Models\Debt::create([
                'company_id' => $order->company_id,
                'restaurant_id' => $order->warehouse?->restaurant_id,
                'type' => 'payable',
                'counterparty_type' => \App\Models\Supplier::class,
                'counterparty_id' => $order->supplier_id,
                'counterparty_name' => $order->supplier->name,
                'amount' => $order->total,
                'paid_amount' => 0,
                'due_date' => now()->addDays(14)->toDateString(),
                'status' => 'CURRENT',
                'description' => "Поставка по заказу {$order->number}",
                'reference_type' => PurchaseOrder::class,
                'reference_id' => $order->id,
            ]);

            return $order->fresh(['items.product', 'supplier', 'warehouse']);
        });
    }

    /**
     * Post a write-off document: decrease stock, create movements, fix costs.
     */
    public function createWriteOff(array $data, array $items, ?int $userId = null): WriteOff
    {
        return DB::transaction(function () use ($data, $items, $userId) {
            $writeOff = WriteOff::create([
                ...$data,
                'number' => WriteOff::generateNumber(),
                'total_cost' => 0,
                'created_by' => $userId,
            ]);

            $total = 0;
            foreach ($items as $row) {
                $product = InventoryProduct::findOrFail($row['product_id']);
                $unitCost = (float) $product->avg_price;
                $qty = (float) $row['quantity'];
                $lineCost = round($qty * $unitCost, 2);
                $total += $lineCost;

                $writeOff->items()->create([
                    'product_id' => $product->id,
                    'quantity' => $qty,
                    'unit_cost' => $unitCost,
                    'total_cost' => $lineCost,
                ]);

                $this->applyMovement(
                    companyId: $writeOff->company_id,
                    warehouseId: $writeOff->warehouse_id,
                    productId: $product->id,
                    type: 'WRITE_OFF',
                    quantity: -$qty,
                    unitCost: $unitCost,
                    referenceType: WriteOff::class,
                    referenceId: $writeOff->id,
                    note: "Списание {$writeOff->number}",
                    userId: $userId,
                );
            }

            $writeOff->update(['total_cost' => $total]);

            return $writeOff->fresh(['items.product', 'warehouse', 'restaurant']);
        });
    }

    /**
     * Partial receiving: accept the given quantities (actual weights) against a PO,
     * producing a Goods Receipt document, movements, avg-price updates and a payable.
     *
     * @param  array  $lines  [['product_id' => 1, 'received_quantity' => 19.4, 'rejected_quantity' => 0.6], ...]
     */
    public function receiveGoods(PurchaseOrder $order, array $lines, ?int $userId = null, ?string $note = null): \App\Models\GoodsReceipt
    {
        if (! in_array($order->status, ['ORDERED', 'PARTIALLY_RECEIVED'])) {
            throw ValidationException::withMessages([
                'status' => 'Принимать можно только заказ в статусе «Заказан» или «Частично получен».',
            ]);
        }

        return DB::transaction(function () use ($order, $lines, $userId, $note) {
            $order = PurchaseOrder::whereKey($order->id)->lockForUpdate()->firstOrFail();

            $receipt = \App\Models\GoodsReceipt::create([
                'company_id' => $order->company_id,
                'purchase_order_id' => $order->id,
                'warehouse_id' => $order->warehouse_id,
                'number' => \App\Models\GoodsReceipt::generateNumber(),
                'received_at' => now(),
                'received_by' => $userId,
                'note' => $note,
            ]);

            $receiptTotal = '0';
            foreach ($lines as $line) {
                $qty = (float) $line['received_quantity'];
                if ($qty <= 0) {
                    continue;
                }

                $item = $order->items()->where('product_id', $line['product_id'])->first();
                if (! $item) {
                    throw ValidationException::withMessages(['items' => 'Позиция не входит в заказ.']);
                }

                $remaining = (float) $item->quantity - (float) $item->received_quantity;
                if ($qty > $remaining + 0.001) {
                    throw ValidationException::withMessages([
                        'items' => "По позиции «{$item->product->name}» осталось принять не более {$remaining}.",
                    ]);
                }

                $product = InventoryProduct::lockForUpdate()->find($item->product_id);
                $unitPrice = (float) $item->unit_price;
                $lineTotal = bcmul((string) $qty, (string) $unitPrice, 2);
                $receiptTotal = bcadd($receiptTotal, $lineTotal, 2);

                $receipt->items()->create([
                    'product_id' => $item->product_id,
                    'received_quantity' => $qty,
                    'rejected_quantity' => (float) ($line['rejected_quantity'] ?? 0),
                    'unit_price' => $unitPrice,
                    'total' => $lineTotal,
                ]);

                $this->updateAveragePrice($product, $qty, $unitPrice);

                $this->applyMovement(
                    companyId: $order->company_id,
                    warehouseId: $order->warehouse_id,
                    productId: $item->product_id,
                    type: 'RECEIPT',
                    quantity: $qty,
                    unitCost: $unitPrice,
                    referenceType: \App\Models\GoodsReceipt::class,
                    referenceId: $receipt->id,
                    note: "Приемка {$receipt->number} по заказу {$order->number}",
                    userId: $userId,
                );

                $item->update(['received_quantity' => round((float) $item->received_quantity + $qty, 3)]);
            }

            $receipt->update(['total' => $receiptTotal]);

            // Payable is created per receipt for the actually accepted value.
            \App\Models\Debt::create([
                'company_id' => $order->company_id,
                'restaurant_id' => $order->warehouse?->restaurant_id,
                'type' => 'payable',
                'counterparty_type' => \App\Models\Supplier::class,
                'counterparty_id' => $order->supplier_id,
                'counterparty_name' => $order->supplier->name,
                'amount' => $receiptTotal,
                'paid_amount' => 0,
                'due_date' => now()->addDays(14)->toDateString(),
                'status' => 'CURRENT',
                'description' => "Приемка {$receipt->number} (заказ {$order->number})",
                'reference_type' => \App\Models\GoodsReceipt::class,
                'reference_id' => $receipt->id,
            ]);

            // Order status follows the receiving progress.
            $fullyReceived = $order->items()->whereRaw('received_quantity < quantity - 0.001')->doesntExist();
            $order->update([
                'status' => $fullyReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED',
                'received_date' => $fullyReceived ? now()->toDateString() : $order->received_date,
            ]);

            \App\Models\AuditLog::write('received', PurchaseOrder::class, $order->id, null, [
                'receipt' => $receipt->number, 'total' => $receiptTotal, 'status' => $order->status,
            ]);

            return $receipt->fresh(['items.product', 'order.supplier']);
        });
    }

    /**
     * Ship a transfer: stock leaves the source warehouse, goods become IN_TRANSIT.
     */
    public function shipTransfer(StockTransfer $transfer, ?int $userId = null): StockTransfer
    {
        return DB::transaction(function () use ($transfer, $userId) {
            $transfer = StockTransfer::whereKey($transfer->id)->lockForUpdate()->firstOrFail();

            if ($transfer->status !== 'APPROVED') {
                throw ValidationException::withMessages(['status' => 'Отгрузить можно только утвержденное перемещение.']);
            }
            if ($transfer->shipped_at) {
                throw ValidationException::withMessages(['status' => 'Перемещение уже отгружено.']);
            }

            foreach ($transfer->items as $item) {
                $product = InventoryProduct::findOrFail($item->product_id);
                $unitCost = (float) ($item->unit_cost ?: $product->avg_price);
                $item->update(['unit_cost' => $unitCost]);

                $this->applyMovement(
                    companyId: $transfer->company_id,
                    warehouseId: $transfer->from_warehouse_id,
                    productId: $item->product_id,
                    type: 'TRANSFER_OUT',
                    quantity: -(float) $item->quantity,
                    unitCost: $unitCost,
                    referenceType: StockTransfer::class,
                    referenceId: $transfer->id,
                    note: "Отгрузка по перемещению {$transfer->number}",
                    userId: $userId,
                );
            }

            $transfer->update(['status' => 'IN_TRANSIT', 'shipped_at' => now()]);

            return $transfer->fresh(['items.product', 'fromWarehouse', 'toWarehouse']);
        });
    }

    /**
     * Confirm an inventory count: differences become SURPLUS/SHORTAGE movements.
     */
    public function completeInventoryCount(\App\Models\InventoryCount $count, ?int $userId = null): \App\Models\InventoryCount
    {
        return DB::transaction(function () use ($count, $userId) {
            $count = \App\Models\InventoryCount::whereKey($count->id)->lockForUpdate()->firstOrFail();

            if (! in_array($count->status, ['DRAFT', 'IN_PROGRESS'])) {
                throw ValidationException::withMessages(['status' => 'Инвентаризация уже завершена или отменена.']);
            }

            $surplus = '0';
            $shortage = '0';

            foreach ($count->items()->whereNotNull('actual_quantity')->get() as $item) {
                $diff = round((float) $item->actual_quantity - (float) $item->system_quantity, 3);
                if (abs($diff) < 0.0005) {
                    continue;
                }

                $value = bcmul((string) abs($diff), (string) $item->unit_cost, 2);
                if ($diff > 0) {
                    $surplus = bcadd($surplus, $value, 2);
                } else {
                    $shortage = bcadd($shortage, $value, 2);
                }

                $this->applyMovement(
                    companyId: $count->company_id,
                    warehouseId: $count->warehouse_id,
                    productId: $item->product_id,
                    type: $diff > 0 ? 'INVENTORY_SURPLUS' : 'INVENTORY_SHORTAGE',
                    quantity: $diff,
                    unitCost: (float) $item->unit_cost,
                    referenceType: \App\Models\InventoryCount::class,
                    referenceId: $count->id,
                    note: "Инвентаризация {$count->number}",
                    userId: $userId,
                    allowNegative: true, // count states the observed truth
                );
            }

            $count->update(['status' => 'COMPLETED', 'surplus_value' => $surplus, 'shortage_value' => $shortage]);

            \App\Models\AuditLog::write('inventory_count_completed', \App\Models\InventoryCount::class, $count->id, null, [
                'surplus' => $surplus, 'shortage' => $shortage,
            ]);

            return $count->fresh(['items.product', 'warehouse']);
        });
    }

    /**
     * Produce a semi-finished product: ingredients out, product in, batch cost
     * becomes the product's weighted-average price component.
     */
    public function produce(\App\Models\ProductionBatch $batch, float $actualQuantity, ?int $userId = null): \App\Models\ProductionBatch
    {
        return DB::transaction(function () use ($batch, $actualQuantity, $userId) {
            $batch = \App\Models\ProductionBatch::whereKey($batch->id)->lockForUpdate()->firstOrFail();

            if ($batch->status !== 'DRAFT') {
                throw ValidationException::withMessages(['status' => 'Партия уже произведена или отменена.']);
            }

            $product = InventoryProduct::with('productionRecipe.ingredient')->findOrFail($batch->product_id);
            if ($product->productionRecipe->isEmpty()) {
                throw ValidationException::withMessages(['product_id' => 'У полуфабриката нет рецептуры.']);
            }

            $totalCost = '0';
            foreach ($product->productionRecipe as $line) {
                $needed = round((float) $line->quantity * $actualQuantity, 3);
                $unitCost = (float) $line->ingredient->avg_price;
                $totalCost = bcadd($totalCost, bcmul((string) $needed, (string) $unitCost, 4), 2);

                $this->applyMovement(
                    companyId: $batch->company_id,
                    warehouseId: $batch->warehouse_id,
                    productId: $line->ingredient_id,
                    type: 'PRODUCTION_OUT',
                    quantity: -$needed,
                    unitCost: $unitCost,
                    referenceType: \App\Models\ProductionBatch::class,
                    referenceId: $batch->id,
                    note: "Производство {$batch->number}: {$product->name}",
                    userId: $userId,
                );
            }

            $unitCost = $actualQuantity > 0 ? (float) bcdiv($totalCost, (string) $actualQuantity, 4) : 0;
            $productLocked = InventoryProduct::lockForUpdate()->find($product->id);
            $this->updateAveragePrice($productLocked, $actualQuantity, $unitCost);

            $this->applyMovement(
                companyId: $batch->company_id,
                warehouseId: $batch->warehouse_id,
                productId: $product->id,
                type: 'PRODUCTION_IN',
                quantity: $actualQuantity,
                unitCost: $unitCost,
                referenceType: \App\Models\ProductionBatch::class,
                referenceId: $batch->id,
                note: "Выпуск партии {$batch->number}",
                userId: $userId,
            );

            $batch->update([
                'actual_quantity' => $actualQuantity,
                'total_cost' => $totalCost,
                'status' => 'COMPLETED',
                'produced_at' => now(),
            ]);

            \App\Models\AuditLog::write('produced', \App\Models\ProductionBatch::class, $batch->id, null, [
                'number' => $batch->number, 'quantity' => $actualQuantity, 'cost' => $totalCost,
            ]);

            return $batch->fresh(['product', 'warehouse']);
        });
    }

    /**
     * Move transfer to RECEIVED: move stock between warehouses atomically.
     */
    public function receiveTransfer(StockTransfer $transfer, ?int $userId = null): StockTransfer
    {
        if (in_array($transfer->status, ['RECEIVED', 'CANCELLED'])) {
            throw ValidationException::withMessages(['status' => 'Перемещение уже завершено.']);
        }

        return DB::transaction(function () use ($transfer, $userId) {
            $transfer = StockTransfer::whereKey($transfer->id)->lockForUpdate()->firstOrFail();

            if ($transfer->received_at) {
                throw ValidationException::withMessages(['status' => 'Перемещение уже принято.']);
            }

            $alreadyShipped = (bool) $transfer->shipped_at;

            foreach ($transfer->items as $item) {
                $product = InventoryProduct::findOrFail($item->product_id);
                $unitCost = (float) ($item->unit_cost ?: $product->avg_price);

                // If the transfer was shipped, source stock is already deducted
                // and the goods are IN_TRANSIT — deduct only when receiving directly.
                if (! $alreadyShipped) {
                    $this->applyMovement(
                        companyId: $transfer->company_id,
                        warehouseId: $transfer->from_warehouse_id,
                        productId: $item->product_id,
                        type: 'TRANSFER_OUT',
                        quantity: -(float) $item->quantity,
                        unitCost: $unitCost,
                        referenceType: StockTransfer::class,
                        referenceId: $transfer->id,
                        note: "Перемещение {$transfer->number}",
                        userId: $userId,
                    );
                }

                $this->applyMovement(
                    companyId: $transfer->company_id,
                    warehouseId: $transfer->to_warehouse_id,
                    productId: $item->product_id,
                    type: 'TRANSFER_IN',
                    quantity: (float) $item->quantity,
                    unitCost: $unitCost,
                    referenceType: StockTransfer::class,
                    referenceId: $transfer->id,
                    note: "Перемещение {$transfer->number}",
                    userId: $userId,
                );
            }

            $transfer->update(['status' => 'RECEIVED', 'received_at' => now()]);

            return $transfer->fresh(['items.product', 'fromWarehouse', 'toWarehouse']);
        });
    }
}
