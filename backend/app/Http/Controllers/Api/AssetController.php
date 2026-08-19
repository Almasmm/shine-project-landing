<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\Asset;
use App\Models\AssetBreakage;
use App\Models\AssetStock;
use App\Models\AssetUnit;
use App\Models\AuditLog;
use App\Models\BanquetReport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

/**
 * Имущество (§12.2 ТЗ): посуда, скатерти, мебель, техника.
 *
 * Две природы учёта, потому что вещи разные. Тарелки считаются
 * количеством: «618 шт, бой 7» — осмысленная запись. LED-экран ведётся
 * поштучно: у него инвентарный номер и состояние, и «1 шт, бой 9» —
 * бессмыслица, которую прежняя модель позволяла записать.
 *
 * Бой количественной позиции — число. Бой штучной — смена состояния
 * конкретной единицы. Штраф клиенту в обоих случаях попадает в отчёт
 * банкета отдельной строкой начислений.
 */
class AssetController extends Controller
{
    use ResolvesRestaurantScope;

    /** Каталог с остатками по ресторанам и штучными единицами. */
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory');
        $ids = $this->restaurantScope($request);

        $assets = Asset::with([
            'stocks' => fn ($q) => $q->whereIn('restaurant_id', $ids)->with('restaurant:id,name'),
            'units' => fn ($q) => $q->whereIn('restaurant_id', $ids)->with('restaurant:id,name')->orderBy('inventory_number'),
        ])
            ->where('company_id', $request->user()->company_id)
            ->when($request->query('category'), fn ($q, $c) => $q->where('category', $c))
            ->when($request->query('tracking'), fn ($q, $t) => $q->where('tracking', $t))
            ->when($request->query('search'), fn ($q, $s) => $q->where('name', 'like', "%{$s}%"))
            ->orderBy('category')->orderBy('name')
            ->get()
            ->map(fn (Asset $a) => $this->present($a));

        return response()->json(['data' => $assets]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-inventory');
        $data = $this->validatePayload($request);

        $asset = Asset::create([...$data, 'company_id' => $request->user()->company_id]);

        return response()->json(['data' => $this->present($asset->fresh(['stocks', 'units']))], 201);
    }

    public function update(Request $request, Asset $asset): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($asset->company_id === $request->user()->company_id, 404);

        $data = $this->validatePayload($request);

        // Смена природы учёта на ходу превратила бы остатки в мусор:
        // количество некуда деть, а единицы неоткуда взять.
        if (isset($data['tracking']) && $data['tracking'] !== $asset->tracking) {
            $hasData = $asset->stocks()->where('quantity', '>', 0)->exists() || $asset->units()->exists();
            if ($hasData) {
                throw ValidationException::withMessages([
                    'tracking' => 'Нельзя сменить тип учёта у позиции, по которой уже есть остатки или единицы.',
                ]);
            }
        }

        $asset->update($data);

        return response()->json(['data' => $this->present($asset->fresh(['stocks', 'units']))]);
    }

    /** Остаток количественной позиции в ресторане — правится вручную. */
    public function setStock(Request $request, Asset $asset): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($asset->company_id === $request->user()->company_id, 404);

        if ($asset->isUnitTracked()) {
            throw ValidationException::withMessages([
                'asset' => 'У штучной позиции остаток складывается из единиц — заводите их поштучно.',
            ]);
        }

        $data = $request->validate([
            'restaurant_id' => ['required', 'integer', 'exists:restaurants,id'],
            'quantity' => ['required', 'integer', 'min:0'],
            'broken_quantity' => ['nullable', 'integer', 'min:0'],
        ]);
        $this->assertRestaurantAccess($request, (int) $data['restaurant_id']);

        $stock = AssetStock::updateOrCreate(
            ['asset_id' => $asset->id, 'restaurant_id' => $data['restaurant_id']],
            ['quantity' => $data['quantity'], 'broken_quantity' => $data['broken_quantity'] ?? 0]
        );

        AuditLog::write('asset_stock_set', Asset::class, $asset->id, null, [
            'restaurant_id' => $data['restaurant_id'], 'quantity' => $data['quantity'],
        ]);

        return response()->json(['data' => $stock]);
    }

    /* ------------------------------------------------- Штучные единицы --- */

    public function storeUnit(Request $request, Asset $asset): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($asset->company_id === $request->user()->company_id, 404);

        if (! $asset->isUnitTracked()) {
            throw ValidationException::withMessages([
                'asset' => 'Позиция ведётся количеством — единицы у неё не заводятся.',
            ]);
        }

        $data = $request->validate([
            'restaurant_id' => ['required', 'integer', 'exists:restaurants,id'],
            'inventory_number' => ['required', 'string', 'max:60'],
            'condition' => ['nullable', 'in:'.implode(',', AssetUnit::CONDITIONS)],
            'note' => ['nullable', 'string', 'max:500'],
        ]);
        $this->assertRestaurantAccess($request, (int) $data['restaurant_id']);

        $exists = AssetUnit::where('company_id', $asset->company_id)
            ->where('inventory_number', $data['inventory_number'])->exists();
        if ($exists) {
            throw ValidationException::withMessages([
                'inventory_number' => 'Такой инвентарный номер уже занят.',
            ]);
        }

        $unit = AssetUnit::create([
            ...$data,
            'company_id' => $asset->company_id,
            'asset_id' => $asset->id,
            'condition' => $data['condition'] ?? 'WORKING',
        ]);

        return response()->json(['data' => $unit->load('restaurant:id,name')], 201);
    }

    /**
     * Состояние единицы. Износ — факт, который отмечает администратор:
     * нормы естественного боя заказчик отменил, формулы здесь нет.
     */
    public function updateUnit(Request $request, AssetUnit $unit): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($unit->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $unit->restaurant_id);

        $data = $request->validate([
            'condition' => ['required', 'in:'.implode(',', AssetUnit::CONDITIONS)],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $old = $unit->condition;
        $unit->update([
            ...$data,
            'decommissioned_at' => $data['condition'] === 'DECOMMISSIONED'
                ? ($unit->decommissioned_at ?? now()->toDateString())
                : null,
        ]);

        AuditLog::write('asset_unit_condition', AssetUnit::class, $unit->id,
            ['condition' => $old], ['condition' => $data['condition']]);

        return response()->json(['data' => $unit->fresh('restaurant:id,name')]);
    }

    /* --------------------------------------------------------------- Бой */

    public function breakage(Request $request, Asset $asset): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($asset->company_id === $request->user()->company_id, 404);

        $data = $request->validate([
            // Что именно обязательно, зависит от природы позиции: у штучной
            // нужна единица, у количественной — ресторан и число. Правила
            // ниже это не выразят, поэтому проверяют ветки.
            'restaurant_id' => ['nullable', 'integer', 'exists:restaurants,id'],
            'asset_unit_id' => ['nullable', 'integer', 'exists:asset_units,id'],
            'quantity' => ['nullable', 'integer', 'min:1'],
            'event_booking_id' => ['nullable', 'integer', 'exists:event_bookings,id'],
            'charge_client' => ['nullable', 'boolean'],
            'penalty_amount' => ['nullable', 'numeric', 'min:0'],
            'note' => ['nullable', 'string', 'max:300'],
        ]);

        $chargeClient = (bool) ($data['charge_client'] ?? false);
        if ($chargeClient && empty($data['event_booking_id'])) {
            throw ValidationException::withMessages(['event_booking_id' => 'Штраф клиенту привязывается к банкету.']);
        }

        [$unit, $stock, $quantity] = $asset->isUnitTracked()
            ? $this->prepareUnitBreakage($request, $asset, $data)
            : $this->prepareBulkBreakage($request, $asset, $data);

        $breakage = DB::transaction(function () use ($request, $asset, $data, $chargeClient, $unit, $stock, $quantity) {
            $breakage = AssetBreakage::create([
                'company_id' => $asset->company_id,
                'asset_id' => $asset->id,
                'asset_unit_id' => $unit?->id,
                'event_booking_id' => $data['event_booking_id'] ?? null,
                'quantity' => $quantity,
                'charge_client' => $chargeClient,
                'penalty_amount' => $chargeClient
                    ? ($data['penalty_amount'] ?? $quantity * (float) $asset->replacement_cost)
                    : 0,
                'note' => $data['note'] ?? null,
                'created_by' => $request->user()->id,
            ]);

            if ($unit) {
                // Единица не «уменьшается» — она меняет состояние.
                $unit->update(['condition' => 'NEEDS_REPAIR']);
            } else {
                $stock->update([
                    'quantity' => max($stock->quantity - $quantity, 0),
                    'broken_quantity' => $stock->broken_quantity + $quantity,
                ]);
            }

            $this->pushPenaltyIntoReport($breakage);

            return $breakage;
        });

        AuditLog::write('asset_breakage', Asset::class, $asset->id, null, [
            'qty' => $quantity, 'unit_id' => $unit?->id,
            'penalty' => (string) $breakage->penalty_amount,
            'booking_id' => $breakage->event_booking_id,
        ]);

        return response()->json(['data' => $breakage->load('asset:id,name')], 201);
    }

    public function breakages(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory');
        $ids = $this->restaurantScope($request);

        $rows = AssetBreakage::with(['asset:id,name,tracking', 'unit:id,inventory_number', 'booking:id,public_id'])
            ->where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q
                ->whereHas('unit', fn ($u) => $u->whereIn('restaurant_id', $ids))
                ->orWhereHas('asset', fn ($a) => $a->whereHas('stocks', fn ($s) => $s->whereIn('restaurant_id', $ids))))
            ->orderByDesc('id')
            ->paginate(min((int) $request->query('per_page', 25), 100));

        return response()->json($rows);
    }

    /* ------------------------------------------------------- Внутреннее - */

    /** @return array{0: ?AssetUnit, 1: ?AssetStock, 2: int} */
    private function prepareUnitBreakage(Request $request, Asset $asset, array $data): array
    {
        if (empty($data['asset_unit_id'])) {
            throw ValidationException::withMessages([
                'asset_unit_id' => 'Укажите, какая именно единица сломана: позиция ведётся поштучно.',
            ]);
        }

        $unit = AssetUnit::where('asset_id', $asset->id)->findOrFail($data['asset_unit_id']);
        $this->assertRestaurantAccess($request, $unit->restaurant_id);

        return [$unit, null, 1];
    }

    /** @return array{0: ?AssetUnit, 1: ?AssetStock, 2: int} */
    private function prepareBulkBreakage(Request $request, Asset $asset, array $data): array
    {
        $quantity = (int) ($data['quantity'] ?? 0);
        if ($quantity < 1) {
            throw ValidationException::withMessages(['quantity' => 'Укажите количество разбитого.']);
        }

        if (empty($data['restaurant_id'])) {
            throw ValidationException::withMessages([
                'restaurant_id' => 'Укажите ресторан: остаток количественной позиции ведётся по ресторанам.',
            ]);
        }

        $this->assertRestaurantAccess($request, (int) $data['restaurant_id']);

        $stock = AssetStock::where('asset_id', $asset->id)
            ->where('restaurant_id', $data['restaurant_id'])->first();

        $available = (int) ($stock?->quantity ?? 0);
        if ($quantity > $available) {
            throw ValidationException::withMessages(['quantity' => "В наличии только {$available} шт."]);
        }

        return [null, $stock, $quantity];
    }

    /** Незаблокированный отчёт банкета сразу получает штраф в начисления. */
    private function pushPenaltyIntoReport(AssetBreakage $breakage): void
    {
        if (! $breakage->charge_client || ! $breakage->event_booking_id) {
            return;
        }

        $report = BanquetReport::where('event_booking_id', $breakage->event_booking_id)->first();
        if (! $report || $report->isLocked()) {
            return;
        }

        $penalties = (float) AssetBreakage::where('event_booking_id', $breakage->event_booking_id)
            ->where('charge_client', true)->sum('penalty_amount');

        $report->penalties_total = $penalties;
        $report->revenue_total = round((float) $report->revenue_menu - (float) $report->discount_total
            + (float) $report->revenue_extra + $penalties, 2);
        $cogs = (float) $report->cogs_actual > 0 ? (float) $report->cogs_actual : (float) $report->cogs_plan;
        $report->gross_margin = round((float) $report->revenue_total - $cogs
            - (float) $report->staff_cost - (float) $report->other_direct, 2);
        $report->net_profit = round((float) $report->gross_margin - (float) $report->allocated_fixed, 2);
        $report->save();
    }

    private function present(Asset $asset): array
    {
        $unitTracked = $asset->isUnitTracked();

        return [
            'id' => $asset->id,
            'name' => $asset->name,
            'category' => $asset->category,
            'tracking' => $asset->tracking,
            'replacement_cost' => (float) $asset->replacement_cost,
            'note' => $asset->note,
            // Сколько всего в сети — то, чего раньше нельзя было спросить.
            'total_quantity' => $unitTracked
                ? $asset->units->whereNotIn('condition', ['DECOMMISSIONED'])->count()
                : (int) $asset->stocks->sum('quantity'),
            'total_broken' => $unitTracked
                ? $asset->units->whereIn('condition', ['NEEDS_REPAIR', 'IN_REPAIR'])->count()
                : (int) $asset->stocks->sum('broken_quantity'),
            'stocks' => $unitTracked ? [] : $asset->stocks->map(fn (AssetStock $s) => [
                'restaurant_id' => $s->restaurant_id,
                'restaurant' => $s->restaurant?->name,
                'quantity' => (int) $s->quantity,
                'broken_quantity' => (int) $s->broken_quantity,
            ])->values(),
            'units' => $unitTracked ? $asset->units->map(fn (AssetUnit $u) => [
                'id' => $u->id,
                'inventory_number' => $u->inventory_number,
                'condition' => $u->condition,
                'restaurant_id' => $u->restaurant_id,
                'restaurant' => $u->restaurant?->name,
                'note' => $u->note,
            ])->values() : [],
        ];
    }

    private function validatePayload(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:160'],
            'category' => ['required', 'in:'.implode(',', Asset::CATEGORIES)],
            'tracking' => ['sometimes', 'in:'.implode(',', Asset::TRACKING)],
            'replacement_cost' => ['nullable', 'numeric', 'min:0'],
            'note' => ['nullable', 'string', 'max:300'],
        ]);
    }
}
