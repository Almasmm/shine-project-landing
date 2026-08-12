<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Services\ReportService;
use App\Support\Period;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DashboardController extends Controller
{
    use ResolvesRestaurantScope;

    public function __construct(private readonly ReportService $reports)
    {
    }

    public function overview(Request $request): JsonResponse
    {
        $user = $request->user();
        $ids = $this->restaurantScope($request);
        $period = Period::fromRequest($request);

        return response()->json([
            'data' => $this->reports->overviewKpis($user->company_id, $ids, $period),
        ]);
    }

    public function revenue(Request $request): JsonResponse
    {
        $user = $request->user();
        $ids = $this->restaurantScope($request);
        $period = Period::fromRequest($request);
        $group = in_array($request->query('group'), ['day', 'week', 'month']) ? $request->query('group') : 'day';

        return response()->json([
            'data' => $this->reports->revenueSeries($user->company_id, $ids, $period, $group),
        ]);
    }

    public function restaurantPerformance(Request $request): JsonResponse
    {
        $user = $request->user();
        $ids = $this->restaurantScope($request);
        $period = Period::fromRequest($request);

        return response()->json([
            'data' => $this->reports->restaurantPerformance($user->company_id, $ids, $period),
        ]);
    }

    public function restaurantDetail(Request $request, int $restaurant): JsonResponse
    {
        $this->assertRestaurantAccess($request, $restaurant);
        $period = Period::fromRequest($request);

        return response()->json([
            'data' => $this->reports->restaurantDetail($request->user()->company_id, $restaurant, $period),
        ]);
    }

    /** Live "needs attention" feed for the owner dashboard. */
    public function attention(Request $request, \App\Services\AlertsService $alerts): JsonResponse
    {
        $ids = $this->restaurantScope($request);

        return response()->json([
            'data' => $alerts->attention($request->user()->company_id, $ids, $this->reports),
        ]);
    }

    public function sales(Request $request): JsonResponse
    {
        $user = $request->user();
        $ids = $this->restaurantScope($request);
        $period = Period::fromRequest($request);

        return response()->json([
            'data' => [
                'kpis' => $this->reports->overviewKpis($user->company_id, $ids, $period),
                'analytics' => $this->reports->salesAnalytics($user->company_id, $ids, $period),
            ],
        ]);
    }
}
