<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\AdCampaign;
use App\Models\AuditLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

/**
 * Аккаунт таргета (ТЗ, Этап 1): «есть аккаунт таргета и можно его включить
 * и сразу видеть аналитику по таргету по социальным сетям».
 *
 * Кампания = канал + период + расход. Лиды и деньги берутся из броней того
 * же канала — в панели владельца это превращается в стоимость лида,
 * стоимость брони и возврат на рекламу.
 */
class AdCampaignController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');

        $campaigns = AdCampaign::with('restaurant:id,name')
            ->where('company_id', $request->user()->company_id)
            ->orderByDesc('date_from')
            ->get();

        return response()->json([
            'data' => $campaigns,
            'totals' => ['spend' => round((float) $campaigns->sum('spend'), 2)],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-users'); // рекламный бюджет ведет владелец

        $data = $this->rules($request);

        $campaign = AdCampaign::create([
            ...$data,
            'company_id' => $request->user()->company_id,
            'created_by' => $request->user()->id,
        ]);

        AuditLog::write('ad_campaign_created', AdCampaign::class, $campaign->id, null, $data);

        return response()->json(['data' => $campaign->load('restaurant:id,name')], 201);
    }

    public function update(Request $request, AdCampaign $campaign): JsonResponse
    {
        Gate::authorize('manage-users');
        abort_unless($campaign->company_id === $request->user()->company_id, 404);

        $data = $this->rules($request);
        $before = $campaign->only(array_keys($data));
        $campaign->update($data);

        AuditLog::write('ad_campaign_updated', AdCampaign::class, $campaign->id, $before, $data);

        return response()->json(['data' => $campaign->fresh()->load('restaurant:id,name')]);
    }

    public function destroy(Request $request, AdCampaign $campaign): JsonResponse
    {
        Gate::authorize('manage-users');
        abort_unless($campaign->company_id === $request->user()->company_id, 404);

        AuditLog::write('ad_campaign_deleted', AdCampaign::class, $campaign->id, $campaign->toArray(), null);
        $campaign->delete();

        return response()->json(['data' => ['deleted' => true]]);
    }

    private function rules(Request $request): array
    {
        return $request->validate([
            'restaurant_id' => ['nullable', 'integer', 'exists:restaurants,id'],
            'channel' => ['required', 'in:'.implode(',', AdCampaign::CHANNELS)],
            'name' => ['required', 'string', 'max:160'],
            'date_from' => ['required', 'date'],
            'date_to' => ['required', 'date', 'after_or_equal:date_from'],
            'spend' => ['required', 'numeric', 'min:0'],
            'reach' => ['nullable', 'integer', 'min:0'],
            'clicks' => ['nullable', 'integer', 'min:0'],
            'note' => ['nullable', 'string', 'max:300'],
        ]);
    }
}
