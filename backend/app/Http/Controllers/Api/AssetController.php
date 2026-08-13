<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\Asset;
use App\Models\AssetBreakage;
use App\Models\AuditLog;
use App\Models\BanquetReport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

/**
 * Имущество (§4 Inventory): посуда, скатерти, мебель, техника.
 * Бой уменьшает количество и копит износ; штраф клиенту за бой
 * попадает в отчет банкета отдельной строкой начислений.
 */
class AssetController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory');
        $ids = $this->restaurantScope($request);

        $assets = Asset::with('restaurant:id,name')
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->when($request->query('category'), fn ($q, $c) => $q->where('category', $c))
            ->when($request->query('search'), fn ($q, $s) => $q->where('name', 'like', "%{$s}%"))
            ->orderBy('restaurant_id')->orderBy('category')->orderBy('name')
            ->get();

        return response()->json(['data' => $assets]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-inventory');
        $data = $this->validatePayload($request);
        $this->assertRestaurantAccess($request, (int) $data['restaurant_id']);

        $asset = Asset::create([...$data, 'company_id' => $request->user()->company_id]);

        return response()->json(['data' => $asset], 201);
    }

    public function update(Request $request, Asset $asset): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($asset->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $asset->restaurant_id);

        $asset->update($this->validatePayload($request));

        return response()->json(['data' => $asset->fresh()]);
    }

    /** Бой/износ: минус из наличия; штраф клиенту — в отчет его банкета. */
    public function breakage(Request $request, Asset $asset): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($asset->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $asset->restaurant_id);

        $data = $request->validate([
            'quantity' => ['required', 'integer', 'min:1'],
            'event_booking_id' => ['nullable', 'integer', 'exists:event_bookings,id'],
            'charge_client' => ['nullable', 'boolean'],
            'penalty_amount' => ['nullable', 'numeric', 'min:0'],
            'note' => ['nullable', 'string', 'max:300'],
        ]);

        if ($data['quantity'] > $asset->quantity) {
            throw ValidationException::withMessages(['quantity' => "В наличии только {$asset->quantity} шт."]);
        }

        $chargeClient = (bool) ($data['charge_client'] ?? false);
        if ($chargeClient && empty($data['event_booking_id'])) {
            throw ValidationException::withMessages(['event_booking_id' => 'Штраф клиенту привязывается к банкету.']);
        }

        $breakage = DB::transaction(function () use ($request, $asset, $data, $chargeClient) {
            $breakage = AssetBreakage::create([
                'company_id' => $asset->company_id,
                'asset_id' => $asset->id,
                'event_booking_id' => $data['event_booking_id'] ?? null,
                'quantity' => $data['quantity'],
                'charge_client' => $chargeClient,
                'penalty_amount' => $chargeClient ? ($data['penalty_amount'] ?? $data['quantity'] * (float) $asset->replacement_cost) : 0,
                'note' => $data['note'] ?? null,
                'created_by' => $request->user()->id,
            ]);

            $asset->update([
                'quantity' => $asset->quantity - $data['quantity'],
                'broken_quantity' => $asset->broken_quantity + $data['quantity'],
            ]);

            // Незаблокированный отчет банкета сразу получает штраф в начисления.
            if ($chargeClient && $breakage->event_booking_id) {
                $report = BanquetReport::where('event_booking_id', $breakage->event_booking_id)->first();
                if ($report && ! $report->isLocked()) {
                    $penalties = (float) AssetBreakage::where('event_booking_id', $breakage->event_booking_id)
                        ->where('charge_client', true)->sum('penalty_amount');
                    $report->penalties_total = $penalties;
                    $report->revenue_total = round((float) $report->revenue_menu - (float) $report->discount_total + (float) $report->revenue_extra + $penalties, 2);
                    $cogs = (float) $report->cogs_actual > 0 ? (float) $report->cogs_actual : (float) $report->cogs_plan;
                    $report->gross_margin = round((float) $report->revenue_total - $cogs - (float) $report->staff_cost - (float) $report->other_direct, 2);
                    $report->net_profit = round((float) $report->gross_margin - (float) $report->allocated_fixed, 2);
                    $report->save();
                }
            }

            return $breakage;
        });

        AuditLog::write('asset_breakage', Asset::class, $asset->id, null, [
            'qty' => $data['quantity'], 'penalty' => (string) $breakage->penalty_amount,
            'booking_id' => $breakage->event_booking_id,
        ]);

        return response()->json(['data' => $breakage->load('asset:id,name')], 201);
    }

    public function breakages(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory');
        $ids = $this->restaurantScope($request);

        $rows = AssetBreakage::with(['asset:id,name,restaurant_id', 'booking:id,public_id'])
            ->where('company_id', $request->user()->company_id)
            ->whereHas('asset', fn ($q) => $q->whereIn('restaurant_id', $ids))
            ->orderByDesc('id')
            ->paginate(min((int) $request->query('per_page', 25), 100));

        return response()->json($rows);
    }

    private function validatePayload(Request $request): array
    {
        return $request->validate([
            'restaurant_id' => ['required', 'integer', 'exists:restaurants,id'],
            'name' => ['required', 'string', 'max:160'],
            'category' => ['required', 'in:'.implode(',', Asset::CATEGORIES)],
            'quantity' => ['required', 'integer', 'min:0'],
            'replacement_cost' => ['nullable', 'numeric', 'min:0'],
            'note' => ['nullable', 'string', 'max:300'],
        ]);
    }
}
