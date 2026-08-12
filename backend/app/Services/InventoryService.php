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
    ): InventoryMovement {
        $stock = InventoryStock::lockForUpdate()->firstOrCreate(
            ['warehouse_id' => $warehouseId, 'product_id' => $productId],
            ['quantity' => 0]
        );

        $newQuantity = round((float) $stock->quantity + $quantity, 3);

        if ($newQuantity < -0.0001) {
            $product = InventoryProduct::find($productId);
            throw ValidationException::withMessages([
                'quantity' => "Недостаточно остатка по позиции «{$product?->name}»: доступно {$stock->quantity}, требуется ".abs($quantity).'.',
            ]);
        }

        $stock->update(['quantity' => max($newQuantity, 0)]);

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
     * Move transfer to RECEIVED: move stock between warehouses atomically.
     */
    public function receiveTransfer(StockTransfer $transfer, ?int $userId = null): StockTransfer
    {
        if (in_array($transfer->status, ['RECEIVED', 'CANCELLED'])) {
            throw ValidationException::withMessages(['status' => 'Перемещение уже завершено.']);
        }

        return DB::transaction(function () use ($transfer, $userId) {
            foreach ($transfer->items as $item) {
                $product = InventoryProduct::findOrFail($item->product_id);
                $unitCost = (float) ($item->unit_cost ?: $product->avg_price);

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

            $transfer->update(['status' => 'RECEIVED']);

            return $transfer->fresh(['items.product', 'fromWarehouse', 'toWarehouse']);
        });
    }
}
