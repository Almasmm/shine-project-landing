<?php

namespace App\Services;

use App\Models\Debt;
use App\Models\EventBooking;
use App\Models\Order;
use App\Models\Payroll;
use App\Models\RecurringExpense;
use App\Models\Restaurant;
use App\Models\Transaction;
use App\Support\Period;
use Illuminate\Support\Facades\DB;

/**
 * Live "needs attention" engine + short-term cash forecast for the owner.
 */
class AlertsService
{
    public const DEFAULT_TARGETS = [
        'food_cost' => 32.0,
        'payroll' => 27.0,
        'net_margin' => 12.0,
        'average_check' => null,
    ];

    public function attention(int $companyId, array $restaurantIds, ReportService $reports): array
    {
        $alerts = [];
        $period = new Period(now()->subDays(29)->startOfDay(), now()->endOfDay());

        // 1. Overdue supplier invoices
        $overdue = Debt::where('company_id', $companyId)->where('type', 'payable')->where('status', 'OVERDUE')
            ->where(fn ($q) => $q->whereIn('restaurant_id', $restaurantIds)->orWhereNull('restaurant_id'))
            ->selectRaw('COUNT(*) as c, COALESCE(SUM(amount - paid_amount),0) as total')->first();
        if ($overdue->c > 0) {
            $alerts[] = [
                'type' => 'PAYABLE_OVERDUE', 'severity' => 'high', 'link' => '/dashboard/debts',
                'title' => "Просрочено счетов поставщиков: {$overdue->c}",
                'message' => 'К оплате '.number_format((float) $overdue->total, 0, '.', ' ').' ₸.',
            ];
        }

        // 2. Overdue receivables
        $recv = Debt::where('company_id', $companyId)->where('type', 'receivable')->where('status', 'OVERDUE')
            ->selectRaw('COUNT(*) as c, COALESCE(SUM(amount - paid_amount),0) as total')->first();
        if ($recv->c > 0) {
            $alerts[] = [
                'type' => 'RECEIVABLE_OVERDUE', 'severity' => 'medium', 'link' => '/dashboard/debts',
                'title' => "Просроченная дебиторка: {$recv->c} контрагент(а)",
                'message' => number_format((float) $recv->total, 0, '.', ' ').' ₸ ждут поступления.',
            ];
        }

        // 3. Low / out of stock
        $lowStock = DB::table('inventory_stocks')
            ->join('inventory_products', 'inventory_products.id', '=', 'inventory_stocks.product_id')
            ->join('warehouses', 'warehouses.id', '=', 'inventory_stocks.warehouse_id')
            ->where('warehouses.company_id', $companyId)
            ->where(fn ($q) => $q->whereIn('warehouses.restaurant_id', $restaurantIds)->orWhereNull('warehouses.restaurant_id'))
            ->whereColumn('inventory_stocks.quantity', '<=', 'inventory_products.min_stock')
            ->count();
        if ($lowStock > 0) {
            $alerts[] = [
                'type' => 'LOW_STOCK', 'severity' => 'medium', 'link' => '/dashboard/inventory',
                'title' => "Позиций ниже минимального остатка: {$lowStock}",
                'message' => 'Проверьте склад и сформируйте заявку на закупку.',
            ];
        }

        // 4. Food cost / write-offs / revenue vs targets per restaurant
        $performance = $reports->restaurantPerformance($companyId, $restaurantIds, $period);
        foreach ($performance as $row) {
            $targets = array_merge(self::DEFAULT_TARGETS, (array) (Restaurant::find($row['id'])?->targets ?? []));

            if ($targets['food_cost'] && $row['food_cost_percent'] > $targets['food_cost']) {
                $alerts[] = [
                    'type' => 'FOOD_COST_HIGH', 'severity' => 'high', 'link' => '/dashboard/menu',
                    'title' => "{$row['name']}: Food Cost {$row['food_cost_percent']}%",
                    'message' => "Целевой уровень — {$targets['food_cost']}%. Откройте Food Cost Variance.",
                ];
            }
            if ($row['write_offs_percent'] > 2.5) {
                $alerts[] = [
                    'type' => 'WRITE_OFF_HIGH', 'severity' => 'medium', 'link' => '/dashboard/write-offs',
                    'title' => "{$row['name']}: списания {$row['write_offs_percent']}% выручки",
                    'message' => 'Аномальный уровень потерь за 30 дней.',
                ];
            }
            if ($row['trend'] !== null && $row['trend'] < -10) {
                $alerts[] = [
                    'type' => 'REVENUE_DROP', 'severity' => 'high', 'link' => "/dashboard/restaurants/{$row['id']}",
                    'title' => "{$row['name']}: выручка {$row['trend']}%",
                    'message' => 'Падение к прошлому периоду больше 10%.',
                ];
            }
        }

        // 5. Events waiting for deposit
        $pendingDeposits = EventBooking::where('company_id', $companyId)
            ->whereIn('restaurant_id', $restaurantIds)
            ->whereIn('status', ['AGREED'])
            ->where('date', '>=', now()->toDateString())
            ->count();
        if ($pendingDeposits > 0) {
            $alerts[] = [
                'type' => 'EVENT_DEPOSIT_PENDING', 'severity' => 'medium', 'link' => '/dashboard/events',
                'title' => "Мероприятий ждут депозит: {$pendingDeposits}",
                'message' => 'Без депозита дата не защищена от двойного бронирования.',
            ];
        }

        // 5b. Подтвержденные события скоро, а закупочный платеж не получен (§5.2):
        // брони не истекают автоматически — система только предупреждает.
        $purchasingDue = EventBooking::where('company_id', $companyId)
            ->whereIn('restaurant_id', $restaurantIds)
            ->where('status', 'CONFIRMED')
            ->whereBetween('date', [now()->toDateString(), now()->addDays(14)->toDateString()])
            ->whereDoesntHave('payments', fn ($q) => $q->where('type', 'purchasing'))
            ->count();
        if ($purchasingDue > 0) {
            $alerts[] = [
                'type' => 'EVENT_PURCHASING_DUE', 'severity' => 'medium', 'link' => '/dashboard/events',
                'title' => "Ждут закупочный платеж: {$purchasingDue}",
                'message' => 'До события меньше 14 дней, а закупочный платеж не получен.',
            ];
        }

        // 5c. Подтвержденные банкеты в ближайшие 3 дня без официантов (§5.13).
        $unstaffed = EventBooking::where('company_id', $companyId)
            ->whereIn('restaurant_id', $restaurantIds)
            ->where('status', 'CONFIRMED')
            ->whereBetween('date', [now()->toDateString(), now()->addDays(3)->toDateString()])
            ->whereDoesntHave('shifts')
            ->count();
        if ($unstaffed > 0) {
            $alerts[] = [
                'type' => 'EVENT_NO_WAITERS', 'severity' => 'high', 'link' => '/dashboard/events',
                'title' => "Банкетов без официантов: {$unstaffed}",
                'message' => 'До события меньше 3 дней, а официанты не назначены.',
            ];
        }

        // 6. Tomorrow's confirmed events
        $tomorrow = EventBooking::with('restaurant:id,name')
            ->where('company_id', $companyId)
            ->whereIn('restaurant_id', $restaurantIds)
            ->where('status', 'CONFIRMED')
            ->whereDate('date', now()->addDay()->toDateString())
            ->get();
        foreach ($tomorrow as $ev) {
            $alerts[] = [
                'type' => 'EVENT_TOMORROW', 'severity' => 'info', 'link' => '/dashboard/events',
                'title' => "Завтра мероприятие: {$ev->restaurant?->name}",
                'message' => "{$ev->guests} гостей, ".substr((string) $ev->start_time, 0, 5).'.',
            ];
        }

        // 7. Negative cash forecast
        $forecast = $this->cashForecast($companyId, $restaurantIds, 14);
        if ($forecast['projected_closing_balance'] < 0) {
            $alerts[] = [
                'type' => 'NEGATIVE_CASH_FORECAST', 'severity' => 'high', 'link' => '/dashboard/cash-flow',
                'title' => 'Отрицательный прогноз денег через 14 дней',
                'message' => 'Прогнозный остаток: '.number_format($forecast['projected_closing_balance'], 0, '.', ' ').' ₸.',
            ];
        }

        // 8. Новое ТЗ: предоплата на закуп не собрана за 2 недели до банкета,
        //    закуп сделан без 50%, наличные не переданы владельцу, просроченные
        //    задачи владельца. Это те четыре вещи, которые администратор забывает.
        foreach ($this->banquetMoneyAlerts($companyId, $restaurantIds) as $alert) {
            $alerts[] = $alert;
        }

        $order = ['high' => 0, 'medium' => 1, 'info' => 2];

        return collect($alerts)->sortBy(fn ($a) => $order[$a['severity']] ?? 3)->values()->all();
    }

    /**
     * Денежные сигналы банкетного контура (новое ТЗ):
     * предоплата, риск убытка, наличные на руках, задачи владельца.
     */
    private function banquetMoneyAlerts(int $companyId, array $restaurantIds): array
    {
        $alerts = [];
        $company = \App\Models\Company::find($companyId);
        $control = app(PaymentControlService::class);
        $settings = $control->settings($company);

        $upcoming = EventBooking::with(['restaurant:id,name', 'payments', 'services'])
            ->where('company_id', $companyId)
            ->whereIn('restaurant_id', $restaurantIds)
            ->whereIn('status', ['CONFIRMED', 'AGREED'])
            ->whereBetween('date', [now()->toDateString(), now()->addDays($settings['prepayment_days'])->toDateString()])
            ->get();

        $rows = $control->rows($upcoming, $company);

        $needPrepayment = $rows->where('prepayment_gap', '>', 0);
        if ($needPrepayment->isNotEmpty()) {
            $alerts[] = [
                'type' => 'PREPAYMENT_DUE', 'severity' => 'high', 'link' => '/dashboard/payment-control',
                'title' => 'Возьмите предоплату на закуп: '.$needPrepayment->count().' банкет(ов)',
                'message' => 'До банкета меньше '.$settings['prepayment_days'].' дней, не хватает '
                    .number_format($needPrepayment->sum('prepayment_gap'), 0, '.', ' ').' ₸ до 50% суммы.',
            ];
        }

        $atRisk = $rows->where('at_risk', true);
        if ($atRisk->isNotEmpty()) {
            $alerts[] = [
                'type' => 'PURCHASE_WITHOUT_PREPAYMENT', 'severity' => 'high', 'link' => '/dashboard/payment-control',
                'title' => 'Закуп сделан без 50%: '.$atRisk->count().' банкет(ов)',
                'message' => 'Если клиент пропадет, это прямой убыток ресторана.',
            ];
        }

        $cash = \App\Models\EventPayment::where('company_id', $companyId)
            ->where('method', 'cash')
            ->whereIn('type', ['deposit', 'purchasing', 'final'])
            ->whereNull('handed_over_at')
            ->whereHas('booking', fn ($q) => $q->whereIn('restaurant_id', $restaurantIds))
            ->selectRaw('COUNT(*) as c, COALESCE(SUM(amount),0) as total')
            ->first();
        if ($cash && (int) $cash->c > 0) {
            $alerts[] = [
                'type' => 'CASH_NOT_HANDED_OVER', 'severity' => 'medium', 'link' => '/dashboard/payment-control',
                'title' => 'Наличные не переданы владельцу: '.number_format((float) $cash->total, 0, '.', ' ').' ₸',
                'message' => 'Платежей на руках: '.(int) $cash->c.'. Отметьте передачу в панели «Задатки и оплаты».',
            ];
        }

        $overdueTasks = \App\Models\AdminTask::where('company_id', $companyId)
            ->whereIn('status', ['OPEN', 'IN_PROGRESS'])
            ->whereNotNull('due_date')
            ->whereDate('due_date', '<', now()->toDateString())
            ->count();
        if ($overdueTasks > 0) {
            $alerts[] = [
                'type' => 'ADMIN_TASKS_OVERDUE', 'severity' => 'medium', 'link' => '/dashboard/tasks',
                'title' => "Просрочено задач от владельца: {$overdueTasks}",
                'message' => 'Закройте задачи или напишите, что мешает.',
            ];
        }

        return $alerts;
    }

    /**
     * Cash forecast: current money + expected inflows − known obligations.
     */
    public function cashForecast(int $companyId, array $restaurantIds, int $days): array
    {
        $horizon = now()->addDays($days)->toDateString();
        $today = now()->toDateString();

        $opening = (float) DB::table('accounts')->where('company_id', $companyId)->sum('opening_balance');
        $flows = Transaction::where('company_id', $companyId)->where('status', 'PAID')
            ->selectRaw("SUM(CASE WHEN type IN ('income','transfer_in') THEN amount WHEN type IN ('expense','transfer_out') THEN -amount ELSE 0 END) as net")
            ->value('net');
        $currentCash = round($opening + (float) $flows, 2);

        $receivablesDue = (float) Debt::where('company_id', $companyId)->where('type', 'receivable')
            ->whereNot('status', 'PAID')->whereBetween('due_date', [$today, $horizon])
            ->selectRaw('COALESCE(SUM(amount - paid_amount),0) as v')->value('v');

        $payablesDue = (float) Debt::where('company_id', $companyId)->where('type', 'payable')
            ->whereNot('status', 'PAID')
            ->where(fn ($q) => $q->whereBetween('due_date', [$today, $horizon])->orWhere('due_date', '<', $today))
            ->selectRaw('COALESCE(SUM(amount - paid_amount),0) as v')->value('v');

        $pendingPayroll = (float) Payroll::where('company_id', $companyId)
            ->where('status', 'PENDING')->sum('final_salary');

        $approvedExpenses = (float) Transaction::where('company_id', $companyId)
            ->where('type', 'expense')->whereIn('status', ['SUBMITTED', 'APPROVED'])->sum('amount');

        $recurring = (float) RecurringExpense::where('company_id', $companyId)->where('is_active', true)
            ->get()->sum(function ($r) use ($days) {
                $perDay = match ($r->frequency) {
                    'weekly' => (float) $r->amount / 7,
                    'monthly' => (float) $r->amount / 30,
                    'quarterly' => (float) $r->amount / 91,
                    'yearly' => (float) $r->amount / 365,
                    default => 0,
                };

                return $perDay * $days;
            });

        // Expected revenue inflow: average of the last 28 days of paid income.
        $avgDailyIncome = (float) Transaction::where('company_id', $companyId)
            ->where('type', 'income')->where('status', 'PAID')
            ->where('date', '>=', now()->subDays(28)->toDateString())
            ->sum('amount') / 28;
        $projectedSales = round($avgDailyIncome * $days, 2);

        // Confirmed events without full payment: expect the remaining amounts.
        $eventInflow = (float) EventBooking::where('company_id', $companyId)
            ->whereIn('status', ['CONFIRMED'])
            ->whereBetween('date', [$today, $horizon])
            ->get()
            ->sum(function ($e) {
                $expected = (float) ($e->agreed_amount ?? $e->estimated_budget ?? 0);
                $received = (float) $e->payments()->whereIn('type', ['deposit', 'final'])->sum('amount');

                return max($expected - $received, 0);
            });

        $projected = $currentCash + $projectedSales + $receivablesDue + $eventInflow
            - $payablesDue - $pendingPayroll - $approvedExpenses - $recurring;

        return [
            'days' => $days,
            'current_cash' => $currentCash,
            'projected_sales' => $projectedSales,
            'receivables_due' => round($receivablesDue, 2),
            'event_inflow' => round($eventInflow, 2),
            'payables_due' => round($payablesDue, 2),
            'pending_payroll' => round($pendingPayroll, 2),
            'approved_unpaid_expenses' => round($approvedExpenses, 2),
            'recurring_expenses' => round($recurring, 2),
            'projected_closing_balance' => round($projected, 2),
        ];
    }
}
