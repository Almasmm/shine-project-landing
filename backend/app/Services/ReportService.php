<?php

namespace App\Services;

use App\Models\Debt;
use App\Models\EventBooking;
use App\Models\InventoryStock;
use App\Models\Order;
use App\Models\Restaurant;
use App\Models\Transaction;
use App\Models\WriteOff;
use App\Support\Period;
use Illuminate\Support\Facades\DB;

class ReportService
{
    /**
     * @param  int[]  $restaurantIds  restaurants the data is scoped to (already authorized)
     */
    public function overviewKpis(int $companyId, array $restaurantIds, Period $period): array
    {
        $current = $this->kpiSet($companyId, $restaurantIds, $period);
        $previous = $this->kpiSet($companyId, $restaurantIds, $period->previous());

        return [
            'period' => ['from' => $period->fromDate(), 'to' => $period->toDate()],
            'current' => $current,
            'previous' => $previous,
        ];
    }

    private function kpiSet(int $companyId, array $restaurantIds, Period $period): array
    {
        /*
         * Выручка — признанная, а не полученная: услуга оказана на дате
         * мероприятия, там же ей и место. Раньше здесь суммировались
         * платежи, из-за чего задаток за сентябрьскую свадьбу попадал
         * в июньскую выручку, а её продукты и персонал — в сентябрьский
         * расход. Одна сторона по кассе, другая по начислению.
         */
        $revenueAgg = (float) Transaction::where('company_id', $companyId)
            ->where('type', 'income')->affectingProfit()
            ->whereIn('status', ['APPROVED', 'PAID'])
            ->where(fn ($q) => $q->whereIn('restaurant_id', $restaurantIds)->orWhereNull('restaurant_id'))
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->sum('amount');

        // Мероприятия и гости — по дате события, в одном ритме с выручкой.
        $heldBookings = EventBooking::where('company_id', $companyId)
            ->whereIn('restaurant_id', $restaurantIds)
            ->whereIn('status', ['CONFIRMED', 'COMPLETED'])
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->get(['id', 'guests', 'seats', 'podium_seats']);

        $guests = (int) $heldBookings->sum('guests');
        $eventsCount = $heldBookings->count();

        $refundsTotal = (float) DB::table('event_payments')
            ->join('event_bookings', 'event_bookings.id', '=', 'event_payments.event_booking_id')
            ->where('event_payments.company_id', $companyId)
            ->whereIn('event_bookings.restaurant_id', $restaurantIds)
            ->where('event_payments.type', 'refund')
            ->whereBetween('event_payments.date', [$period->fromDate(), $period->toDate()])
            ->sum('event_payments.amount');

        // Получено авансом за мероприятия, которых ещё не было: деньги
        // в кассе есть, выручки пока нет. Без этой цифры они выглядят
        // пропавшими.
        $prepaid = (float) DB::table('event_payments')
            ->join('event_bookings', 'event_bookings.id', '=', 'event_payments.event_booking_id')
            ->where('event_payments.company_id', $companyId)
            ->whereIn('event_bookings.restaurant_id', $restaurantIds)
            ->whereNotIn('event_bookings.status', ['CANCELLED', 'LOST'])
            ->where('event_bookings.date', '>', $period->toDate())
            ->whereBetween('event_payments.date', [$period->fromDate(), $period->toDate()])
            ->selectRaw("COALESCE(SUM(CASE WHEN event_payments.type = 'refund' THEN -event_payments.amount ELSE event_payments.amount END),0) as v")
            ->value('v');

        $expenses = (float) Transaction::where('company_id', $companyId)
            ->where('type', 'expense')->affectingProfit()
            ->whereIn('status', ['APPROVED', 'PAID'])
            ->where(fn ($q) => $q->whereIn('restaurant_id', $restaurantIds)->orWhereNull('restaurant_id'))
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->sum('amount');

        $cogs = (float) Transaction::where('company_id', $companyId)
            ->where('type', 'expense')->affectingProfit()
            ->whereIn('status', ['APPROVED', 'PAID'])
            ->where(fn ($q) => $q->whereIn('restaurant_id', $restaurantIds)->orWhereNull('restaurant_id'))
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->whereHas('category', fn ($q) => $q->where('slug', 'products'))
            ->sum('amount');

        $inflow = (float) Transaction::where('company_id', $companyId)
            ->where('type', 'income')->affectingCash()
            ->where('status', 'PAID')
            ->where(fn ($q) => $q->whereIn('restaurant_id', $restaurantIds)->orWhereNull('restaurant_id'))
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->sum('amount');

        $outflow = (float) Transaction::where('company_id', $companyId)
            ->where('type', 'expense')->affectingCash()
            ->where('status', 'PAID')
            ->where(fn ($q) => $q->whereIn('restaurant_id', $restaurantIds)->orWhereNull('restaurant_id'))
            ->whereRaw('COALESCE(paid_date, date) BETWEEN ? AND ?', [$period->fromDate(), $period->toDate()])
            ->sum('amount');

        $revenue = round($revenueAgg, 2);

        return [
            'revenue' => round($revenue, 2),
            'expenses' => round($expenses, 2),
            'gross_profit' => round($revenue - $cogs, 2),
            'net_profit' => round($revenue - $expenses, 2),
            'cash_flow' => round($inflow - $outflow, 2),
            'orders' => $eventsCount,
            'events' => $eventsCount,
            'guests' => $guests,
            'average_check' => $eventsCount > 0 ? round($revenue / $eventsCount, 2) : 0,
            'revenue_per_guest' => $guests > 0 ? round($revenue / $guests, 2) : 0,
            'discounts' => 0,
            'refunds' => round($refundsTotal, 2),
            // Деньги за будущие мероприятия: в кассе есть, в выручке ещё нет.
            'prepaid_future' => round($prepaid, 2),
            'margin' => $revenue > 0 ? round(($revenue - $expenses) / $revenue * 100, 1) : 0,
        ];
    }

    /**
     * Revenue / expenses / profit time series grouped by day, week or month.
     */
    public function revenueSeries(int $companyId, array $restaurantIds, Period $period, string $group = 'day'): array
    {
        [$expr, $format] = match ($group) {
            'week' => ["DATE_FORMAT(DATE_SUB(date, INTERVAL WEEKDAY(date) DAY), '%Y-%m-%d')", 'week'],
            'month' => ["DATE_FORMAT(date, '%Y-%m-01')", 'month'],
            default => ['DATE(date)', 'day'],
        };
        // Выручка и расход строятся по одной базе — признанию, — иначе
        // график сравнивал бы кассу с начислением.
        $revenue = Transaction::where('company_id', $companyId)
            ->where('type', 'income')->affectingProfit()
            ->whereIn('status', ['APPROVED', 'PAID'])
            ->where(fn ($q) => $q->whereIn('restaurant_id', $restaurantIds)->orWhereNull('restaurant_id'))
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->selectRaw("$expr as bucket, COALESCE(SUM(amount),0) as value")
            ->groupBy('bucket')->orderBy('bucket')->pluck('value', 'bucket');

        $expenses = Transaction::where('company_id', $companyId)
            ->where('type', 'expense')->affectingProfit()
            ->whereIn('status', ['APPROVED', 'PAID'])
            ->where(fn ($q) => $q->whereIn('restaurant_id', $restaurantIds)->orWhereNull('restaurant_id'))
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->selectRaw("$expr as bucket, COALESCE(SUM(amount),0) as value")
            ->groupBy('bucket')->orderBy('bucket')->pluck('value', 'bucket');

        $buckets = collect($revenue->keys())->merge($expenses->keys())->unique()->sort()->values();

        return $buckets->map(fn ($bucket) => [
            'date' => $bucket,
            'revenue' => round((float) ($revenue[$bucket] ?? 0), 2),
            'expenses' => round((float) ($expenses[$bucket] ?? 0), 2),
            'profit' => round((float) ($revenue[$bucket] ?? 0) - (float) ($expenses[$bucket] ?? 0), 2),
        ])->all();
    }

    /**
     * Per-restaurant performance table for the owner overview.
     */
    public function restaurantPerformance(int $companyId, array $restaurantIds, Period $period): array
    {
        $restaurants = Restaurant::where('company_id', $companyId)
            ->whereIn('id', $restaurantIds)
            ->orderBy('sort_order')
            ->get(['id', 'name', 'slug', 'cuisine', 'cover_image']);

        // Выручка — признанная на дате мероприятия, в одном ритме с расходом.
        $revenueQuery = fn (Period $p) => Transaction::where('company_id', $companyId)
            ->where('type', 'income')->affectingProfit()
            ->whereIn('status', ['APPROVED', 'PAID'])
            ->whereIn('restaurant_id', $restaurantIds)
            ->whereBetween('date', [$p->fromDate(), $p->toDate()])
            ->selectRaw('restaurant_id, COALESCE(SUM(amount),0) as revenue')
            ->groupBy('restaurant_id')->get()->keyBy('restaurant_id');

        $paymentAgg = $revenueQuery($period);

        $eventAgg = EventBooking::where('company_id', $companyId)
            ->whereIn('restaurant_id', $restaurantIds)
            ->whereIn('status', ['CONFIRMED', 'COMPLETED'])
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->selectRaw('restaurant_id, COUNT(*) as events_count, COALESCE(SUM(guests),0) as guests,
                COALESCE(SUM(COALESCE(seats, guests) + COALESCE(podium_seats, 0)),0) as seats')
            ->groupBy('restaurant_id')->get()->keyBy('restaurant_id');

        $prev = $period->previous();
        $prevAgg = $revenueQuery($prev);

        $expenseAgg = Transaction::where('type', 'expense')->affectingProfit()
            ->whereIn('restaurant_id', $restaurantIds)
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->selectRaw('restaurant_id, COALESCE(SUM(amount),0) as expenses')
            ->groupBy('restaurant_id')->get()->keyBy('restaurant_id');

        $foodCostAgg = Transaction::where('type', 'expense')->affectingProfit()
            ->whereIn('restaurant_id', $restaurantIds)
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->whereHas('category', fn ($q) => $q->where('slug', 'products'))
            ->selectRaw('restaurant_id, COALESCE(SUM(amount),0) as v')
            ->groupBy('restaurant_id')->get()->keyBy('restaurant_id');

        /*
          * ФОТ — это все люди, а не только штат. На банкетной площадке
          * основные затраты на персонал сдельные: официанты по сменам и
          * повара по ставке за гостя. Метрика, показывающая одни оклады,
          * отвечает не на тот вопрос, который владелец задаёт, глядя на
          * эту строку; разбивка остаётся рядом.
          */
        $salaryAgg = Transaction::where('type', 'expense')->affectingProfit()
            ->whereIn('restaurant_id', $restaurantIds)
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->whereHas('category', fn ($q) => $q->where('slug', 'payroll'))
            ->selectRaw('restaurant_id, COALESCE(SUM(amount),0) as v')
            ->groupBy('restaurant_id')->get()->keyBy('restaurant_id');

        $pieceRateAgg = Transaction::where('type', 'expense')->affectingProfit()
            ->whereIn('restaurant_id', $restaurantIds)
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->whereHas('category', fn ($q) => $q->whereIn('slug', ['waiters', 'cooks']))
            ->selectRaw('restaurant_id, COALESCE(SUM(amount),0) as v')
            ->groupBy('restaurant_id')->get()->keyBy('restaurant_id');

        $writeOffAgg = WriteOff::whereIn('restaurant_id', $restaurantIds)
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->selectRaw('restaurant_id, COALESCE(SUM(total_cost),0) as v')
            ->groupBy('restaurant_id')->get()->keyBy('restaurant_id');

        return $restaurants->map(function ($r) use ($paymentAgg, $eventAgg, $prevAgg, $expenseAgg, $foodCostAgg, $salaryAgg, $pieceRateAgg, $writeOffAgg) {
            $revenue = (float) ($paymentAgg[$r->id]->revenue ?? 0);
            $expenses = (float) ($expenseAgg[$r->id]->expenses ?? 0);
            $prevRevenue = (float) ($prevAgg[$r->id]->revenue ?? 0);
            $events = (int) ($eventAgg[$r->id]->events_count ?? 0);
            $guests = (int) ($eventAgg[$r->id]->guests ?? 0);
            // Платят за посадочные места вместе с подиумом, а не за явку.
            $seats = (int) ($eventAgg[$r->id]->seats ?? 0);
            $foodCost = (float) ($foodCostAgg[$r->id]->v ?? 0);
            $salary = (float) ($salaryAgg[$r->id]->v ?? 0);
            $pieceRate = (float) ($pieceRateAgg[$r->id]->v ?? 0);
            $payroll = $salary + $pieceRate;
            $writeOffs = (float) ($writeOffAgg[$r->id]->v ?? 0);
            $profit = $revenue - $expenses;

            return [
                'id' => $r->id,
                'name' => $r->name,
                'slug' => $r->slug,
                'cuisine' => $r->cuisine,
                'cover_image' => $r->cover_image,
                'revenue' => round($revenue, 2),
                'expenses' => round($expenses, 2),
                'profit' => round($profit, 2),
                'margin' => $revenue > 0 ? round($profit / $revenue * 100, 1) : 0,
                'orders' => $events,
                'events' => $events,
                'guests' => $guests,
                'seats' => $seats,
                'average_check' => $events > 0 ? round($revenue / $events, 2) : 0,
                'food_cost_percent' => $revenue > 0 ? round($foodCost / $revenue * 100, 1) : 0,
                'payroll' => round($payroll, 2),
                'payroll_salary' => round($salary, 2),
                'payroll_piece_rate' => round($pieceRate, 2),
                'payroll_percent' => $revenue > 0 ? round($payroll / $revenue * 100, 1) : 0,
                'write_offs' => round($writeOffs, 2),
                'write_offs_percent' => $revenue > 0 ? round($writeOffs / $revenue * 100, 1) : 0,
                'trend' => $prevRevenue > 0 ? round(($revenue - $prevRevenue) / $prevRevenue * 100, 1) : null,
            ];
        })->all();
    }

    /**
     * Management P&L with % of revenue and previous-period comparison.
     */
    public function profitAndLoss(int $companyId, array $restaurantIds, Period $period): array
    {
        $build = function (Period $p) use ($companyId, $restaurantIds) {
            $orderAgg = Order::where('company_id', $companyId)
                ->whereIn('restaurant_id', $restaurantIds)
                ->whereBetween('date', [$p->fromDate(), $p->toDate()])
                ->whereNotIn('status', ['CANCELLED'])
                ->selectRaw('COALESCE(SUM(total),0) as total, COALESCE(SUM(discount),0) as discounts, COALESCE(SUM(refund),0) as refunds')
                ->first();

            $grossRevenue = (float) $orderAgg->total + (float) $orderAgg->discounts + (float) $orderAgg->refunds;
            $discounts = (float) $orderAgg->discounts;
            $refunds = (float) $orderAgg->refunds;
            $revenue = (float) $orderAgg->total; // net revenue after discounts/refunds

            $byCategory = Transaction::where('transactions.company_id', $companyId)
                ->where('transactions.type', 'expense')
                ->where('transactions.affects_pnl', true)
                ->whereIn('transactions.status', ['APPROVED', 'PAID'])
                ->where(fn ($q) => $q->whereIn('transactions.restaurant_id', $restaurantIds)->orWhereNull('transactions.restaurant_id'))
                ->whereBetween('transactions.date', [$p->fromDate(), $p->toDate()])
                ->join('transaction_categories', 'transaction_categories.id', '=', 'transactions.category_id')
                ->selectRaw('transaction_categories.slug, COALESCE(SUM(transactions.amount),0) as total')
                ->groupBy('transaction_categories.slug')
                ->pluck('total', 'slug')
                ->map(fn ($v) => (float) $v);

            // Refunds already netted in revenue via orders; the ledger 'refunds'
            // category must not be double-counted as an operating expense.
            unset($byCategory['refunds']);

            $cogs = $byCategory['products'] ?? 0;
            $payroll = $byCategory['payroll'] ?? 0;
            $rent = $byCategory['rent'] ?? 0;
            $utilities = $byCategory['utilities'] ?? 0;
            $marketing = $byCategory['marketing'] ?? 0;
            $taxes = $byCategory['taxes'] ?? 0;
            $known = $cogs + $payroll + $rent + $utilities + $marketing + $taxes;
            $other = max(array_sum($byCategory->all()) - $known, 0);

            $grossProfit = $revenue - $cogs;
            $ebitda = $grossProfit - $payroll - $rent - $utilities - $marketing - $other;
            $netProfit = $ebitda - $taxes;

            return [
                'gross_revenue' => round($grossRevenue, 2),
                'discounts' => round($discounts, 2),
                'refunds' => round($refunds, 2),
                'revenue' => round($revenue, 2),
                'cogs' => round($cogs, 2),
                'gross_profit' => round($grossProfit, 2),
                'payroll' => round($payroll, 2),
                'rent' => round($rent, 2),
                'utilities' => round($utilities, 2),
                'marketing' => round($marketing, 2),
                'other_expenses' => round($other, 2),
                'ebitda' => round($ebitda, 2),
                'taxes' => round($taxes, 2),
                'net_profit' => round($netProfit, 2),
            ];
        };

        return [
            'period' => ['from' => $period->fromDate(), 'to' => $period->toDate()],
            'current' => $build($period),
            'previous' => $build($period->previous()),
        ];
    }

    /**
     * Cash flow by activity section with opening/closing balances.
     */
    public function cashFlow(int $companyId, array $restaurantIds, Period $period): array
    {
        $scoped = fn ($q) => $q->where('transactions.company_id', $companyId)
            ->where('transactions.status', 'PAID')
            ->where('transactions.affects_cash', true)
            ->where(fn ($qq) => $qq->whereIn('transactions.restaurant_id', $restaurantIds)->orWhereNull('transactions.restaurant_id'));

        // Cash flow follows actual money movement: paid_date (fallback to date).
        $cashDate = 'COALESCE(transactions.paid_date, transactions.date)';

        $openingIncome = (float) Transaction::where('type', 'income')->tap($scoped)
            ->whereRaw("$cashDate < ?", [$period->fromDate()])->sum('amount');
        $openingExpense = (float) Transaction::where('type', 'expense')->tap($scoped)
            ->whereRaw("$cashDate < ?", [$period->fromDate()])->sum('amount');

        $openingAccounts = (float) \App\Models\Account::where('company_id', $companyId)
            ->where(fn ($q) => $q->whereIn('restaurant_id', $restaurantIds)->orWhereNull('restaurant_id'))
            ->sum('opening_balance');

        $opening = $openingAccounts + $openingIncome - $openingExpense;

        $sections = [];
        $totalIn = 0;
        $totalOut = 0;

        foreach (['operating', 'investing', 'financing'] as $section) {
            $in = (float) Transaction::where('type', 'income')->tap($scoped)
                ->whereRaw("$cashDate BETWEEN ? AND ?", [$period->fromDate(), $period->toDate()])
                ->where(fn ($q) => $q
                    ->whereHas('category', fn ($c) => $c->where('cash_flow_section', $section))
                    ->orWhere(fn ($qq) => $qq->whereNull('category_id')->whereRaw('? = ?', [$section, 'operating'])))
                ->sum('amount');

            $out = (float) Transaction::where('type', 'expense')->tap($scoped)
                ->whereRaw("$cashDate BETWEEN ? AND ?", [$period->fromDate(), $period->toDate()])
                ->where(fn ($q) => $q
                    ->whereHas('category', fn ($c) => $c->where('cash_flow_section', $section))
                    ->orWhere(fn ($qq) => $qq->whereNull('category_id')->whereRaw('? = ?', [$section, 'operating'])))
                ->sum('amount');

            $sections[$section] = [
                'inflows' => round($in, 2),
                'outflows' => round($out, 2),
                'net' => round($in - $out, 2),
            ];
            $totalIn += $in;
            $totalOut += $out;
        }

        return [
            'period' => ['from' => $period->fromDate(), 'to' => $period->toDate()],
            'opening_balance' => round($opening, 2),
            'sections' => $sections,
            'total_inflows' => round($totalIn, 2),
            'total_outflows' => round($totalOut, 2),
            'net_cash_flow' => round($totalIn - $totalOut, 2),
            'closing_balance' => round($opening + $totalIn - $totalOut, 2),
        ];
    }

    /**
     * Sales analytics: by day, by hour, by restaurant, payment methods, top dishes.
     */
    public function salesAnalytics(int $companyId, array $restaurantIds, Period $period): array
    {
        $base = fn () => Order::where('company_id', $companyId)
            ->whereIn('restaurant_id', $restaurantIds)
            ->whereBetween('date', [$period->fromDate(), $period->toDate()]);

        $byDay = $base()->selectRaw('date, COALESCE(SUM(total),0) as revenue, COUNT(*) as orders')
            ->groupBy('date')->orderBy('date')->get()
            ->map(fn ($r) => ['date' => $r->date->toDateString(), 'revenue' => (float) $r->revenue, 'orders' => (int) $r->orders]);

        $byHour = $base()->selectRaw('hour, COUNT(*) as orders, COALESCE(SUM(total),0) as revenue')
            ->groupBy('hour')->orderBy('hour')->get()
            ->map(fn ($r) => ['hour' => (int) $r->hour, 'orders' => (int) $r->orders, 'revenue' => (float) $r->revenue]);

        $byRestaurant = Order::where('orders.company_id', $companyId)
            ->whereIn('orders.restaurant_id', $restaurantIds)
            ->whereBetween('orders.date', [$period->fromDate(), $period->toDate()])
            ->join('restaurants', 'restaurants.id', '=', 'orders.restaurant_id')
            ->selectRaw('restaurants.name, COALESCE(SUM(orders.total),0) as revenue')
            ->groupBy('restaurants.name')->orderByDesc('revenue')->get()
            ->map(fn ($r) => ['name' => $r->name, 'revenue' => (float) $r->revenue]);

        $byPayment = $base()->selectRaw('payment_method, COALESCE(SUM(total),0) as revenue, COUNT(*) as orders')
            ->groupBy('payment_method')->get()
            ->map(fn ($r) => ['method' => $r->payment_method, 'revenue' => (float) $r->revenue, 'orders' => (int) $r->orders]);

        $topDishes = DB::table('order_items')
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->join('menu_items', 'menu_items.id', '=', 'order_items.menu_item_id')
            ->where('orders.company_id', $companyId)
            ->whereIn('orders.restaurant_id', $restaurantIds)
            ->whereBetween('orders.date', [$period->fromDate(), $period->toDate()])
            ->selectRaw('menu_items.name, SUM(order_items.quantity) as qty, COALESCE(SUM(order_items.total),0) as revenue')
            ->groupBy('menu_items.name')->orderByDesc('revenue')->limit(10)->get()
            ->map(fn ($r) => ['name' => $r->name, 'quantity' => (int) $r->qty, 'revenue' => (float) $r->revenue]);

        $topCategories = DB::table('order_items')
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->join('menu_items', 'menu_items.id', '=', 'order_items.menu_item_id')
            ->leftJoin('menu_categories', 'menu_categories.id', '=', 'menu_items.category_id')
            ->where('orders.company_id', $companyId)
            ->whereIn('orders.restaurant_id', $restaurantIds)
            ->whereBetween('orders.date', [$period->fromDate(), $period->toDate()])
            ->selectRaw("COALESCE(menu_categories.name, 'Без категории') as name, COALESCE(SUM(order_items.total),0) as revenue")
            ->groupBy('menu_categories.name')->orderByDesc('revenue')->get()
            ->map(fn ($r) => ['name' => $r->name, 'revenue' => (float) $r->revenue]);

        return [
            'by_day' => $byDay,
            'by_hour' => $byHour,
            'by_restaurant' => $byRestaurant,
            'by_payment_method' => $byPayment,
            'top_dishes' => $topDishes,
            'by_category' => $topCategories,
        ];
    }

    /**
     * Detail dashboard for a single restaurant.
     */
    public function restaurantDetail(int $companyId, int $restaurantId, Period $period): array
    {
        $kpis = $this->kpiSet($companyId, [$restaurantId], $period);
        $prev = $this->kpiSet($companyId, [$restaurantId], $period->previous());
        $performance = $this->restaurantPerformance($companyId, [$restaurantId], $period)[0] ?? null;

        $inventoryValue = (float) InventoryStock::whereHas('warehouse', fn ($q) => $q->where('restaurant_id', $restaurantId))
            ->join('inventory_products', 'inventory_products.id', '=', 'inventory_stocks.product_id')
            ->selectRaw('COALESCE(SUM(inventory_stocks.quantity * inventory_products.avg_price),0) as v')
            ->value('v');

        $upcomingEvents = EventBooking::where('restaurant_id', $restaurantId)
            ->whereIn('status', ['NEW', 'CONTACTED', 'VISITED', 'AGREED', 'CONFIRMED'])
            ->where('date', '>=', now()->toDateString())
            ->orderBy('date')->limit(5)
            ->with(['customer:id,name', 'eventSpace:id,name'])
            ->get();

        $payables = (float) Debt::where('restaurant_id', $restaurantId)->where('type', 'payable')
            ->whereNot('status', 'PAID')->selectRaw('COALESCE(SUM(amount - paid_amount),0) as v')->value('v');
        $receivables = (float) Debt::where('restaurant_id', $restaurantId)->where('type', 'receivable')
            ->whereNot('status', 'PAID')->selectRaw('COALESCE(SUM(amount - paid_amount),0) as v')->value('v');

        return [
            'kpis' => ['current' => $kpis, 'previous' => $prev],
            'performance' => $performance,
            'inventory_value' => round($inventoryValue, 2),
            'upcoming_events' => $upcomingEvents,
            'payables' => round($payables, 2),
            'receivables' => round($receivables, 2),
            'series' => $this->revenueSeries($companyId, [$restaurantId], $period, $period->lengthInDays() > 92 ? 'month' : 'day'),
        ];
    }
}
