<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\BanquetReport;
use App\Models\Debt;
use App\Models\EventBooking;
use App\Models\InventoryMovement;
use App\Support\Period;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

/**
 * Панель владельца (§6.3): читаемые метрики, не стена графиков.
 * Drill-down: сеть → ресторан (селектором) → зал → банкет.
 *
 * Все цифры — из банкетного контура: брони, платежи, отчеты банкетов
 * (gross/net), склад. POS-модуль заморожен и здесь не участвует.
 */
class OwnerAnalyticsController extends Controller
{
    use ResolvesRestaurantScope;

    /** Сводка: KPI сети + рестораны с флагом «работает в минус». */
    public function summary(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);
        $period = Period::fromRequest($request);

        $current = $this->kpis($request, $ids, $period);
        $previous = $this->kpis($request, $ids, $period->previous());

        // По ресторанам: выручка/приход из отчетов, net с флагом убытка.
        $byRestaurant = BanquetReport::join('event_bookings', 'event_bookings.id', '=', 'banquet_reports.event_booking_id')
            ->join('restaurants', 'restaurants.id', '=', 'banquet_reports.restaurant_id')
            ->where('banquet_reports.company_id', $request->user()->company_id)
            ->whereIn('banquet_reports.restaurant_id', $ids)
            ->whereBetween('event_bookings.date', [$period->fromDate(), $period->toDate()])
            ->selectRaw('banquet_reports.restaurant_id, restaurants.name,
                COUNT(*) as banquets,
                COALESCE(SUM(banquet_reports.revenue_total),0) as revenue,
                COALESCE(SUM(banquet_reports.gross_margin),0) as gross,
                COALESCE(SUM(banquet_reports.net_profit),0) as net')
            ->groupBy('banquet_reports.restaurant_id', 'restaurants.name')
            ->orderByDesc('net')
            ->get()
            ->map(fn ($r) => [
                'restaurant_id' => $r->restaurant_id,
                'name' => $r->name,
                'banquets' => (int) $r->banquets,
                'revenue' => round((float) $r->revenue, 2),
                'gross' => round((float) $r->gross, 2),
                'net' => round((float) $r->net, 2),
                'is_loss' => (float) $r->net < 0,
            ]);

        return response()->json(['data' => [
            'current' => $current,
            'previous' => $previous,
            'restaurants' => $byRestaurant,
        ]]);
    }

    /** Залы: банкеты, выручка, net и загрузка — доля занятых дней и слотов. */
    public function halls(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);
        $period = Period::fromRequest($request);
        $days = max($period->lengthInDays(), 1);

        $rows = EventBooking::join('event_spaces', 'event_spaces.id', '=', 'event_bookings.event_space_id')
            ->join('restaurants', 'restaurants.id', '=', 'event_bookings.restaurant_id')
            ->leftJoin('banquet_reports', 'banquet_reports.event_booking_id', '=', 'event_bookings.id')
            ->where('event_bookings.company_id', $request->user()->company_id)
            ->whereIn('event_bookings.restaurant_id', $ids)
            ->whereIn('event_bookings.status', ['CONFIRMED', 'COMPLETED'])
            ->whereBetween('event_bookings.date', [$period->fromDate(), $period->toDate()])
            ->selectRaw('event_spaces.id, event_spaces.name, event_spaces.capacity, restaurants.name as restaurant_name,
                COUNT(*) as banquets,
                COUNT(DISTINCT event_bookings.date) as busy_days,
                COALESCE(SUM(event_bookings.seats + event_bookings.podium_seats),0) as seats,
                COALESCE(SUM(banquet_reports.revenue_total),0) as revenue,
                COALESCE(SUM(banquet_reports.net_profit),0) as net')
            ->groupBy('event_spaces.id', 'event_spaces.name', 'event_spaces.capacity', 'restaurants.name')
            ->orderByDesc('revenue')
            ->get()
            ->map(fn ($r) => [
                'hall_id' => $r->id,
                'name' => $r->name,
                'restaurant' => $r->restaurant_name,
                'capacity' => (int) $r->capacity,
                'banquets' => (int) $r->banquets,
                // День зала вмещает два события (день + вечер) — считаем оба.
                'day_utilization' => round($r->busy_days / $days * 100, 1),
                'slot_utilization' => round(min((int) $r->banquets / ($days * 2), 1) * 100, 1),
                'seats_served' => (int) $r->seats,
                'revenue' => round((float) $r->revenue, 2),
                'net' => round((float) $r->net, 2),
                'is_loss' => (float) $r->net < 0,
            ]);

        return response()->json(['data' => ['days' => $days, 'halls' => $rows]]);
    }

    /** Меню: какой пакет зарабатывает, какой тянет вниз. */
    public function menus(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);
        $period = Period::fromRequest($request);

        $rows = BanquetReport::join('event_bookings', 'event_bookings.id', '=', 'banquet_reports.event_booking_id')
            ->join('banquet_menu_versions', 'banquet_menu_versions.id', '=', 'event_bookings.banquet_menu_version_id')
            ->join('banquet_menus', 'banquet_menus.id', '=', 'banquet_menu_versions.banquet_menu_id')
            ->join('restaurants', 'restaurants.id', '=', 'banquet_menus.restaurant_id')
            ->where('banquet_reports.company_id', $request->user()->company_id)
            ->whereIn('banquet_reports.restaurant_id', $ids)
            ->whereBetween('event_bookings.date', [$period->fromDate(), $period->toDate()])
            ->selectRaw('banquet_menus.id, banquet_menus.name, restaurants.name as restaurant_name,
                COUNT(*) as banquets,
                COALESCE(SUM(event_bookings.seats + event_bookings.podium_seats),0) as seats,
                COALESCE(SUM(banquet_reports.revenue_total),0) as revenue,
                COALESCE(SUM(banquet_reports.cogs_plan),0) as cogs,
                COALESCE(SUM(banquet_reports.gross_margin),0) as gross')
            ->groupBy('banquet_menus.id', 'banquet_menus.name', 'restaurants.name')
            ->get()
            ->map(fn ($r) => [
                'menu_id' => $r->id,
                'name' => $r->name,
                'restaurant' => $r->restaurant_name,
                'banquets' => (int) $r->banquets,
                'seats' => (int) $r->seats,
                'revenue' => round((float) $r->revenue, 2),
                'food_cost_percent' => (float) $r->revenue > 0 ? round((float) $r->cogs / (float) $r->revenue * 100, 1) : null,
                'gross' => round((float) $r->gross, 2),
                'margin_percent' => (float) $r->revenue > 0 ? round((float) $r->gross / (float) $r->revenue * 100, 1) : null,
            ])
            ->sortByDesc('gross')->values();

        return response()->json(['data' => $rows]);
    }

    /** Маржа по месяцам: MoM-движение и сезонность (§6.3). */
    public function marginTrend(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);
        $months = min(max((int) $request->query('months', 12), 3), 24);
        $from = now()->subMonths($months - 1)->startOfMonth()->toDateString();

        $rows = BanquetReport::join('event_bookings', 'event_bookings.id', '=', 'banquet_reports.event_booking_id')
            ->where('banquet_reports.company_id', $request->user()->company_id)
            ->whereIn('banquet_reports.restaurant_id', $ids)
            ->where('event_bookings.date', '>=', $from)
            ->selectRaw("SUBSTR(event_bookings.date, 1, 7) as month,
                COUNT(*) as banquets,
                COALESCE(SUM(banquet_reports.revenue_total),0) as revenue,
                COALESCE(SUM(banquet_reports.gross_margin),0) as gross,
                COALESCE(SUM(banquet_reports.net_profit),0) as net")
            ->groupBy('month')->orderBy('month')
            ->get()
            ->map(fn ($r) => [
                'month' => $r->month,
                'banquets' => (int) $r->banquets,
                'revenue' => round((float) $r->revenue, 2),
                'gross' => round((float) $r->gross, 2),
                'net' => round((float) $r->net, 2),
                'net_margin_percent' => (float) $r->revenue > 0 ? round((float) $r->net / (float) $r->revenue * 100, 1) : null,
            ]);

        return response()->json(['data' => $rows]);
    }

    /** Источники: кто приносит брони с деньгами, а не только звонки (§6.3). */
    public function leadSources(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);
        $period = Period::fromRequest($request);

        $rows = EventBooking::where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->whereBetween(DB::raw('DATE(created_at)'), [$period->fromDate(), $period->toDate()])
            ->selectRaw("COALESCE(source, 'other') as source,
                COUNT(*) as leads,
                SUM(status IN ('CONFIRMED','COMPLETED')) as booked,
                SUM(status = 'LOST') as lost")
            ->groupBy('source')
            ->get();

        // Деньги источника — по инвойсам добравшихся до депозита.
        $revenue = EventBooking::with('payments')
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->whereIn('status', ['CONFIRMED', 'COMPLETED'])
            ->whereBetween(DB::raw('DATE(created_at)'), [$period->fromDate(), $period->toDate()])
            ->get()
            ->groupBy(fn ($b) => $b->source ?? 'other')
            ->map(fn ($group) => round($group->sum(fn ($b) => $b->invoiceTotal()), 2));

        // Расход на таргет за тот же период — по каналам (ТЗ, Этап 1:
        // «есть аккаунт таргета… сразу видеть аналитику по таргету»).
        $spend = \App\Models\AdCampaign::where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereNull('restaurant_id')->orWhereIn('restaurant_id', $ids))
            ->where('date_from', '<=', $period->toDate())
            ->where('date_to', '>=', $period->fromDate())
            ->selectRaw('channel, COALESCE(SUM(spend),0) as total')
            ->groupBy('channel')
            ->pluck('total', 'channel');

        $data = $rows->map(function ($r) use ($revenue, $spend) {
            $leads = (int) $r->leads;
            $booked = (int) $r->booked;
            $rev = (float) ($revenue[$r->source] ?? 0);
            $cost = (float) ($spend[$r->source] ?? 0);

            return [
                'source' => $r->source,
                'leads' => $leads,
                'booked' => $booked,
                'lost' => (int) $r->lost,
                'conversion_percent' => $leads > 0 ? round($booked / $leads * 100, 1) : 0,
                'revenue' => $rev,
                // Реклама: сколько стоил лид, сколько стоила бронь, что вернулось.
                'ad_spend' => round($cost, 2),
                'cost_per_lead' => $cost > 0 && $leads > 0 ? round($cost / $leads, 2) : null,
                'cost_per_booking' => $cost > 0 && $booked > 0 ? round($cost / $booked, 2) : null,
                'romi_percent' => $cost > 0 ? round(($rev - $cost) / $cost * 100, 1) : null,
            ];
        })->sortByDesc('revenue')->values();

        return response()->json([
            'data' => $data,
            'totals' => [
                'ad_spend' => round((float) $spend->sum(), 2),
                'revenue' => round((float) $data->sum('revenue'), 2),
                'leads' => (int) $data->sum('leads'),
                'booked' => (int) $data->sum('booked'),
            ],
        ]);
    }

    /**
     * Динамика закупочных цен (§6.3): какой ингредиент подорожал, насколько,
     * и сколько это стоило марже (Δцены × объем расхода периода).
     */
    public function ingredientPrices(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');
        $period = Period::fromRequest($request);

        // Цены прихода по месяцам из журнала движений (§4 Ingredient: история цен).
        $receipts = InventoryMovement::join('inventory_products', 'inventory_products.id', '=', 'inventory_movements.product_id')
            ->where('inventory_movements.company_id', $request->user()->company_id)
            ->where('inventory_movements.type', 'RECEIPT')
            ->whereBetween(DB::raw('DATE(inventory_movements.created_at)'), [$period->fromDate(), $period->toDate()])
            ->selectRaw("inventory_movements.product_id, inventory_products.name, inventory_products.unit,
                SUBSTR(inventory_movements.created_at, 1, 7) as month,
                SUM(inventory_movements.quantity) as qty,
                SUM(inventory_movements.total_cost) / NULLIF(SUM(ABS(inventory_movements.quantity)), 0) as avg_price")
            ->groupBy('inventory_movements.product_id', 'inventory_products.name', 'inventory_products.unit', 'month')
            ->orderBy('month')
            ->get()
            ->groupBy('product_id');

        // Потребление периода: выдачи на банкеты + продажи.
        $consumed = InventoryMovement::where('company_id', $request->user()->company_id)
            ->whereIn('type', ['ISSUE', 'SALE_CONSUMPTION'])
            ->whereBetween(DB::raw('DATE(created_at)'), [$period->fromDate(), $period->toDate()])
            ->selectRaw('product_id, SUM(ABS(quantity)) as qty')
            ->groupBy('product_id')
            ->pluck('qty', 'product_id');

        $rows = $receipts->map(function ($months, $productId) use ($consumed) {
            $first = $months->first();
            $last = $months->last();
            $firstPrice = (float) $first->avg_price;
            $lastPrice = (float) $last->avg_price;
            if ($firstPrice <= 0 || $months->count() < 2) {
                return null;
            }

            $usage = (float) ($consumed[$productId] ?? $months->sum('qty'));

            return [
                'product_id' => (int) $productId,
                'name' => $first->name,
                'unit' => $first->unit,
                'first_month' => $first->month,
                'last_month' => $last->month,
                'first_price' => round($firstPrice, 2),
                'last_price' => round($lastPrice, 2),
                'change_percent' => round(($lastPrice - $firstPrice) / $firstPrice * 100, 1),
                // Влияние на маржу: во что обошлось удорожание на объеме периода.
                'margin_impact' => round(($lastPrice - $firstPrice) * $usage, 2),
                'usage' => round($usage, 1),
            ];
        })->filter()->sortByDesc('margin_impact')->values();

        return response()->json(['data' => [
            'rows' => $rows->take(25),
            'total_impact' => round($rows->where('margin_impact', '>', 0)->sum('margin_impact'), 2),
        ]]);
    }

    /** Дебиторка: кто и сколько должен (§6.3). */
    public function receivables(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);

        $rows = Debt::with('restaurant:id,name')
            ->where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
            ->where('type', 'receivable')
            ->whereNot('status', 'PAID')
            ->orderByDesc(DB::raw('amount - paid_amount'))
            ->get()
            ->map(fn (Debt $d) => [
                'id' => $d->id,
                'counterparty' => $d->counterparty_name,
                'restaurant' => $d->restaurant?->name,
                'description' => $d->description,
                'outstanding' => round((float) $d->amount - (float) $d->paid_amount, 2),
                'due_date' => $d->due_date ? \Carbon\Carbon::parse($d->due_date)->toDateString() : null,
                'days_overdue' => $d->due_date && now()->gt($d->due_date)
                    ? (int) \Carbon\Carbon::parse($d->due_date)->diffInDays(now())
                    : 0,
            ]);

        return response()->json(['data' => [
            'rows' => $rows->take(50),
            'total' => round($rows->sum('outstanding'), 2),
        ]]);
    }

    /* ----------------------------------------------------------- Внутреннее - */

    private function kpis(Request $request, array $ids, Period $period): array
    {
        $companyId = $request->user()->company_id;

        $reports = BanquetReport::join('event_bookings', 'event_bookings.id', '=', 'banquet_reports.event_booking_id')
            ->where('banquet_reports.company_id', $companyId)
            ->whereIn('banquet_reports.restaurant_id', $ids)
            ->whereBetween('event_bookings.date', [$period->fromDate(), $period->toDate()])
            ->selectRaw('COUNT(*) as banquets,
                COALESCE(SUM(banquet_reports.revenue_total),0) as revenue,
                COALESCE(SUM(banquet_reports.gross_margin),0) as gross,
                COALESCE(SUM(banquet_reports.net_profit),0) as net,
                COALESCE(SUM(event_bookings.seats + event_bookings.podium_seats),0) as seats')
            ->first();

        $receivables = (float) Debt::where('company_id', $companyId)
            ->where(fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
            ->where('type', 'receivable')->whereNot('status', 'PAID')
            ->selectRaw('COALESCE(SUM(amount - paid_amount),0) as v')->value('v');

        $queue = BanquetReport::where('company_id', $companyId)
            ->whereIn('restaurant_id', $ids)
            ->where('status', 'SUBMITTED')->count();

        return [
            'banquets' => (int) $reports->banquets,
            'revenue' => round((float) $reports->revenue, 2),
            'gross' => round((float) $reports->gross, 2),
            'net' => round((float) $reports->net, 2),
            'seats' => (int) $reports->seats,
            'revenue_per_seat' => (int) $reports->seats > 0 ? round((float) $reports->revenue / (int) $reports->seats, 0) : 0,
            'receivables' => round($receivables, 2),
            'reports_queue' => $queue,
        ];
    }
}
