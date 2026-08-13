<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\EventBooking;
use App\Models\InventoryStock;
use App\Models\Payroll;
use App\Models\PurchaseOrder;
use App\Models\Transaction;
use App\Models\WriteOff;
use App\Services\ReportService;
use App\Support\Csv;
use App\Support\Period;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * CSV exports of what the dashboard already shows. Every dataset reuses the
 * same restaurant scope, period and permission gate as its screen, so an
 * export can never reveal more than the page it was launched from.
 */
class ExportController extends Controller
{
    use ResolvesRestaurantScope;

    /** Русские подписи статусов — те же, что в интерфейсе. */
    private const TRANSACTION_STATUS = [
        'DRAFT' => 'Черновик',
        'PENDING' => 'На согласовании',
        'APPROVED' => 'Согласован',
        'REJECTED' => 'Отклонен',
        'PAID' => 'Оплачен',
    ];

    private const EVENT_STATUS = [
        'NEW' => 'Новая заявка',
        'CONTACTED' => 'Связались',
        'PROPOSAL' => 'КП отправлено',
        'CONFIRMED' => 'Подтверждено',
        'DEPOSIT_PAID' => 'Внесен депозит',
        'COMPLETED' => 'Проведено',
        'CANCELLED' => 'Отменено',
    ];

    private const EVENT_TYPE = [
        'BIRTHDAY' => 'День рождения',
        'WEDDING' => 'Свадьба',
        'CORPORATE' => 'Корпоратив',
        'BANQUET' => 'Банкет',
        'BUSINESS_DINNER' => 'Деловой ужин',
        'PRIVATE_DINNER' => 'Частный ужин',
        'PRESENTATION' => 'Презентация',
        'ANNIVERSARY' => 'Юбилей',
        'OTHER' => 'Другое',
    ];

    public function __construct(private readonly ReportService $reports)
    {
    }

    public function __invoke(Request $request, string $dataset): StreamedResponse
    {
        return match ($dataset) {
            'pnl' => $this->pnl($request),
            'cash-flow' => $this->cashFlow($request),
            'restaurants' => $this->restaurants($request),
            'transactions' => $this->transactions($request),
            'inventory' => $this->inventory($request),
            'payroll' => $this->payroll($request),
            'events' => $this->events($request),
            'purchases' => $this->purchases($request),
            'write-offs' => $this->writeOffs($request),
            'banquet-reports' => $this->banquetReports($request),
            'waiter-payouts' => $this->waiterPayouts($request),
            'purchase-list' => $this->purchaseList($request),
            default => abort(404, 'Неизвестный набор данных для экспорта.'),
        };
    }

    /** Лист закупки (§8): потребность банкетов периода минус остатки склада. */
    private function purchaseList(Request $request): StreamedResponse
    {
        Gate::authorize('view-inventory');

        $data = $request->validate([
            'warehouse_id' => ['required', 'integer', 'exists:warehouses,id'],
            'date_from' => ['required', 'date'],
            'date_to' => ['required', 'date', 'after_or_equal:date_from'],
        ]);

        $warehouse = \App\Models\Warehouse::where('company_id', $request->user()->company_id)
            ->findOrFail($data['warehouse_id']);
        if ($warehouse->restaurant_id) {
            $this->assertRestaurantAccess($request, $warehouse->restaurant_id);
        }

        $list = app(\App\Services\BanquetCostService::class)
            ->purchaseList($request->user()->company_id, $warehouse, $data['date_from'], $data['date_to']);

        $rows = $list['rows']->map(fn ($r) => [
            $r['name'],
            $r['sku'],
            $r['unit'].($r['units_per_package'] ? ' ('.($r['package_name'] ?: 'упак').' = '.$r['units_per_package'].')' : ''),
            $r['demand'],
            $r['stock'],
            $r['shortfall'],
            $r['avg_price'],
            $r['estimated_cost'],
        ])->all();

        return Csv::stream(
            sprintf('purchase-list_%s_%s.csv', $data['date_from'], $data['date_to']),
            ['Продукт', 'Артикул', 'Ед. (упаковка)', 'Потребность', 'Остаток', 'Дефицит', 'Средняя цена, ₸', 'Оценка закупки, ₸'],
            $rows
        );
    }

    /* -------------------------------------------------- Банкетный контур ---- */

    /** Отчеты банкетов (§8): gross и net по каждому событию периода. */
    private function banquetReports(Request $request): StreamedResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);
        $period = Period::fromRequest($request);

        $query = \App\Models\BanquetReport::with(['booking.customer:id,name', 'booking:id,public_id,date,event_type,seats,podium_seats,customer_id', 'restaurant:id,name'])
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->whereHas('booking', fn ($q) => $q->whereBetween('date', [$period->fromDate(), $period->toDate()]))
            ->orderBy('id');

        $statusLabels = ['DRAFT' => 'Черновик', 'SUBMITTED' => 'На утверждении', 'APPROVED' => 'Утвержден'];

        $rows = function () use ($query, $statusLabels) {
            foreach ($query->lazy(500) as $r) {
                $cogs = (float) $r->cogs_actual > 0 ? (float) $r->cogs_actual : (float) $r->cogs_plan;
                yield [
                    $r->booking?->public_id,
                    $r->booking?->date?->format('d.m.Y'),
                    $r->restaurant?->name,
                    $r->booking?->customer?->name,
                    (int) ($r->booking?->seats + $r->booking?->podium_seats),
                    (float) $r->revenue_menu,
                    (float) $r->revenue_services,
                    (float) $r->discount_total,
                    (float) $r->penalties_total,
                    (float) $r->revenue_total,
                    $cogs,
                    (float) $r->staff_cost,
                    (float) $r->other_direct,
                    (float) $r->allocated_fixed,
                    (float) $r->gross_margin,
                    (float) $r->net_profit,
                    $statusLabels[$r->status] ?? $r->status,
                ];
            }
        };

        return Csv::stream(
            $this->filename('banquet-reports', $period),
            [
                'Банкет', 'Дата', 'Ресторан', 'Клиент', 'Мест',
                'Меню, ₸', 'Услуги, ₸', 'Скидка, ₸', 'Штрафы, ₸', 'Выручка, ₸',
                'Себестоимость, ₸', 'Персонал, ₸', 'Прямые расходы, ₸', 'Аллокация фикс., ₸',
                'Gross, ₸', 'Net, ₸', 'Статус',
            ],
            $rows
        );
    }

    /** Ведомость официантов за месяц (§8): начислено и к выплате. */
    private function waiterPayouts(Request $request): StreamedResponse
    {
        Gate::authorize('view-hr');
        $ids = $this->restaurantScope($request);
        $month = $request->query('month') ?: now()->format('Y-m');
        [$from, $to] = [$month.'-01', date('Y-m-t', strtotime($month.'-01'))];

        $rows = \App\Models\WaiterShift::join('event_bookings', 'event_bookings.id', '=', 'waiter_shifts.event_booking_id')
            ->join('waiters', 'waiters.id', '=', 'waiter_shifts.waiter_id')
            ->where('waiter_shifts.company_id', $request->user()->company_id)
            ->whereIn('event_bookings.restaurant_id', $ids)
            ->whereBetween('event_bookings.date', [$from, $to])
            ->where('waiter_shifts.attendance', 'SHOWED')
            ->selectRaw('waiters.name, waiters.phone,
                COUNT(*) as shifts,
                SUM(waiter_shifts.tables_assigned) as tables,
                SUM(waiter_shifts.bonus) as bonus,
                SUM(waiter_shifts.penalty) as penalty,
                SUM(waiter_shifts.payment) as total,
                SUM(CASE WHEN waiter_shifts.paid_at IS NULL THEN waiter_shifts.payment ELSE 0 END) as unpaid')
            ->groupBy('waiters.id', 'waiters.name', 'waiters.phone')
            ->orderBy('waiters.name')
            ->get()
            ->map(fn ($r) => [
                $r->name, $r->phone, (int) $r->shifts, (int) $r->tables,
                (float) $r->bonus, (float) $r->penalty, (float) $r->total, (float) $r->unpaid,
            ])->all();

        return Csv::stream(
            'waiter-payouts-'.$month.'.csv',
            ['Официант', 'Телефон', 'Смен', 'Столов', 'Премии, ₸', 'Штрафы, ₸', 'Начислено, ₸', 'К выплате, ₸'],
            $rows
        );
    }

    /* ------------------------------------------------------------- Reports --- */

    private function pnl(Request $request): StreamedResponse
    {
        Gate::authorize('view-reports');
        $period = Period::fromRequest($request);
        $data = $this->reports->profitAndLoss(
            $request->user()->company_id,
            $this->restaurantScope($request),
            $period
        );

        $lines = [
            ['Валовая выручка', 'gross_revenue'],
            ['Скидки', 'discounts'],
            ['Возвраты', 'refunds'],
            ['Чистая выручка', 'revenue'],
            ['Себестоимость (COGS)', 'cogs'],
            ['Валовая прибыль', 'gross_profit'],
            ['Фонд оплаты труда', 'payroll'],
            ['Аренда', 'rent'],
            ['Коммунальные услуги', 'utilities'],
            ['Маркетинг', 'marketing'],
            ['Прочие расходы', 'other_expenses'],
            ['EBITDA', 'ebitda'],
            ['Налоги', 'taxes'],
            ['Чистая прибыль', 'net_profit'],
        ];

        $rows = [];
        foreach ($lines as [$label, $key]) {
            $current = (float) ($data['current'][$key] ?? 0);
            $previous = (float) ($data['previous'][$key] ?? 0);
            $rows[] = [
                $label,
                $current,
                $previous,
                round($current - $previous, 2),
                $previous != 0.0 ? round(($current - $previous) / abs($previous) * 100, 1) : null,
            ];
        }

        return Csv::stream(
            $this->filename('pnl', $period),
            ['Статья', 'Текущий период, ₸', 'Прошлый период, ₸', 'Изменение, ₸', 'Изменение, %'],
            $rows
        );
    }

    private function cashFlow(Request $request): StreamedResponse
    {
        Gate::authorize('view-reports');
        $period = Period::fromRequest($request);
        $data = $this->reports->cashFlow(
            $request->user()->company_id,
            $this->restaurantScope($request),
            $period
        );

        $titles = [
            'operating' => 'Операционная деятельность',
            'investing' => 'Инвестиционная деятельность',
            'financing' => 'Финансовая деятельность',
        ];

        $rows = [['Остаток на начало периода', '', '', (float) $data['opening_balance']]];

        foreach ($data['sections'] as $key => $section) {
            $rows[] = [
                $titles[$key] ?? $key,
                (float) $section['inflows'],
                (float) $section['outflows'],
                (float) $section['net'],
            ];
        }

        $rows[] = ['Итого', (float) $data['total_inflows'], (float) $data['total_outflows'], (float) $data['net_cash_flow']];
        $rows[] = ['Остаток на конец периода', '', '', (float) $data['closing_balance']];

        return Csv::stream(
            $this->filename('cash-flow', $period),
            ['Раздел', 'Поступления, ₸', 'Выплаты, ₸', 'Чистый поток, ₸'],
            $rows
        );
    }

    private function restaurants(Request $request): StreamedResponse
    {
        Gate::authorize('view-reports');
        $period = Period::fromRequest($request);
        $data = $this->reports->restaurantPerformance(
            $request->user()->company_id,
            $this->restaurantScope($request),
            $period
        );

        $rows = array_map(fn ($r) => [
            $r['name'],
            (float) $r['revenue'],
            (float) $r['expenses'],
            (float) $r['profit'],
            (float) $r['margin'],
            (float) $r['average_check'],
            (int) $r['orders'],
            (int) $r['guests'],
            $r['trend'] === null ? null : (float) $r['trend'],
        ], $data);

        return Csv::stream(
            $this->filename('restaurants', $period),
            ['Ресторан', 'Выручка, ₸', 'Расходы, ₸', 'Прибыль, ₸', 'Маржа, %', 'Средний чек, ₸', 'Заказы', 'Гости', 'Тренд, %'],
            $rows
        );
    }

    /* -------------------------------------------------------------- Ledger --- */

    private function transactions(Request $request): StreamedResponse
    {
        Gate::authorize('view-finance');
        $ids = $this->restaurantScope($request);
        $period = Period::fromRequest($request);

        $query = Transaction::with(['account:id,name', 'category:id,name', 'restaurant:id,name'])
            ->where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
            ->when($request->query('type'), fn ($q, $t) => $q->where('type', $t))
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            ->when($request->query('category_id'), fn ($q, $c) => $q->where('category_id', $c))
            ->when($request->query('account_id'), fn ($q, $a) => $q->where('account_id', $a))
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->orderBy('date')->orderBy('id');

        $rows = function () use ($query) {
            foreach ($query->lazy(500) as $t) {
                yield [
                    $t->date?->format('d.m.Y'),
                    $t->type === 'income' ? 'Доход' : 'Расход',
                    $t->category?->name,
                    $t->restaurant?->name ?? 'Вся группа',
                    $t->account?->name,
                    $t->counterparty_name,
                    $t->description,
                    (float) $t->amount,
                    self::TRANSACTION_STATUS[$t->status] ?? $t->status,
                    $t->paid_date?->format('d.m.Y'),
                ];
            }
        };

        return Csv::stream(
            $this->filename('transactions', $period),
            ['Дата', 'Тип', 'Категория', 'Ресторан', 'Счет', 'Контрагент', 'Описание', 'Сумма, ₸', 'Статус', 'Дата оплаты'],
            $rows
        );
    }

    private function payroll(Request $request): StreamedResponse
    {
        Gate::authorize('view-hr');
        $ids = $this->restaurantScope($request);
        $month = $request->query('period')
            ? Carbon::parse($request->query('period'))->startOfMonth()
            : now()->startOfMonth();

        $query = Payroll::with(['employee:id,name,position', 'restaurant:id,name'])
            ->where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
            ->whereDate('period', $month->toDateString())
            ->orderBy('id');

        $rows = function () use ($query) {
            foreach ($query->lazy(500) as $p) {
                yield [
                    $p->employee?->name,
                    $p->employee?->position,
                    $p->restaurant?->name ?? 'Вся группа',
                    (float) $p->base_salary,
                    (float) $p->bonuses,
                    (float) $p->penalties,
                    (float) $p->advances,
                    (float) $p->final_salary,
                    $p->status === 'PAID' ? 'Выплачено' : 'Ожидает выплаты',
                    $p->payment_date?->format('d.m.Y'),
                ];
            }
        };

        return Csv::stream(
            'payroll-'.$month->format('Y-m').'.csv',
            ['Сотрудник', 'Должность', 'Ресторан', 'Оклад, ₸', 'Премии, ₸', 'Удержания, ₸', 'Авансы, ₸', 'К выплате, ₸', 'Статус', 'Дата выплаты'],
            $rows
        );
    }

    /* ----------------------------------------------------------- Operations --- */

    private function inventory(Request $request): StreamedResponse
    {
        Gate::authorize('view-inventory');
        $ids = $this->restaurantScope($request);

        $query = InventoryStock::with(['product:id,name,sku,unit,min_stock,avg_price', 'warehouse:id,name,restaurant_id', 'warehouse.restaurant:id,name'])
            ->whereHas('warehouse', fn ($q) => $q
                ->where('company_id', $request->user()->company_id)
                ->where(fn ($qq) => $qq->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id')))
            ->when($request->query('warehouse_id'), fn ($q, $w) => $q->where('warehouse_id', $w))
            ->orderBy('warehouse_id');

        $rows = function () use ($query) {
            foreach ($query->lazy(500) as $s) {
                $qty = (float) $s->quantity;
                $price = (float) ($s->product?->avg_price ?? 0);
                $min = (float) ($s->product?->min_stock ?? 0);
                yield [
                    $s->product?->name,
                    $s->product?->sku,
                    $s->warehouse?->name,
                    $s->warehouse?->restaurant?->name ?? 'Вся группа',
                    $s->product?->unit,
                    $qty,
                    $min,
                    $price,
                    round($qty * $price, 2),
                    $min > 0 && $qty < $min ? 'Ниже минимума' : 'Норма',
                ];
            }
        };

        return Csv::stream(
            'inventory-'.now()->format('Y-m-d').'.csv',
            ['Продукт', 'Артикул', 'Склад', 'Ресторан', 'Ед.', 'Остаток', 'Минимум', 'Средняя цена, ₸', 'Стоимость остатка, ₸', 'Статус'],
            $rows
        );
    }

    private function purchases(Request $request): StreamedResponse
    {
        Gate::authorize('view-inventory');
        $ids = $this->restaurantScope($request);
        $period = Period::fromRequest($request);

        $query = PurchaseOrder::with(['supplier:id,name', 'warehouse:id,name,restaurant_id', 'warehouse.restaurant:id,name'])
            ->where('company_id', $request->user()->company_id)
            ->whereHas('warehouse', fn ($q) => $q->where(fn ($qq) => $qq
                ->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id')))
            ->whereBetween('order_date', [$period->fromDate(), $period->toDate()])
            ->orderBy('order_date')->orderBy('id');

        $rows = function () use ($query) {
            foreach ($query->lazy(500) as $po) {
                yield [
                    $po->number,
                    $po->order_date?->format('d.m.Y'),
                    $po->supplier?->name,
                    $po->warehouse?->name,
                    $po->warehouse?->restaurant?->name ?? 'Вся группа',
                    (float) $po->total,
                    $po->status,
                    $po->expected_date?->format('d.m.Y'),
                    $po->received_date?->format('d.m.Y'),
                ];
            }
        };

        return Csv::stream(
            $this->filename('purchases', $period),
            ['Номер', 'Дата заказа', 'Поставщик', 'Склад', 'Ресторан', 'Сумма, ₸', 'Статус', 'Ожидается', 'Получен'],
            $rows
        );
    }

    private function writeOffs(Request $request): StreamedResponse
    {
        Gate::authorize('view-inventory');
        $ids = $this->restaurantScope($request);
        $period = Period::fromRequest($request);

        $query = WriteOff::with(['restaurant:id,name', 'warehouse:id,name'])
            ->where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->orderBy('date')->orderBy('id');

        $rows = function () use ($query) {
            foreach ($query->lazy(500) as $w) {
                yield [
                    $w->number,
                    $w->date?->format('d.m.Y'),
                    $w->restaurant?->name ?? 'Вся группа',
                    $w->warehouse?->name,
                    $w->reason,
                    (float) $w->total_cost,
                    $w->comment,
                ];
            }
        };

        return Csv::stream(
            $this->filename('write-offs', $period),
            ['Номер', 'Дата', 'Ресторан', 'Склад', 'Причина', 'Сумма, ₸', 'Комментарий'],
            $rows
        );
    }

    private function events(Request $request): StreamedResponse
    {
        Gate::authorize('view-events');
        $ids = $this->restaurantScope($request);

        $query = EventBooking::with(['restaurant:id,name', 'eventSpace:id,name', 'customer:id,name,phone,email', 'manager:id,name'])
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            ->when($request->query('date_from'), fn ($q, $d) => $q->where('date', '>=', $d))
            ->when($request->query('date_to'), fn ($q, $d) => $q->where('date', '<=', $d))
            ->orderByDesc('date')->orderByDesc('id');

        $rows = function () use ($query) {
            foreach ($query->lazy(500) as $e) {
                yield [
                    $e->public_id,
                    $e->date?->format('d.m.Y'),
                    $e->start_time ? substr((string) $e->start_time, 0, 5) : null,
                    (int) $e->duration_hours,
                    $e->restaurant?->name,
                    $e->eventSpace?->name,
                    self::EVENT_TYPE[$e->event_type] ?? $e->event_type,
                    (int) $e->guests,
                    $e->customer?->name,
                    $e->customer?->phone,
                    $e->customer?->email,
                    self::EVENT_STATUS[$e->status] ?? $e->status,
                    (float) $e->agreed_amount,
                    (float) $e->deposit,
                    (float) $e->final_amount,
                    $e->manager?->name,
                ];
            }
        };

        return Csv::stream(
            'events-'.now()->format('Y-m-d').'.csv',
            [
                'Номер', 'Дата', 'Начало', 'Часов', 'Ресторан', 'Зал', 'Формат', 'Гостей',
                'Клиент', 'Телефон', 'Email', 'Статус', 'Согласовано, ₸', 'Депозит, ₸', 'Итог, ₸', 'Менеджер',
            ],
            $rows
        );
    }

    private function filename(string $prefix, Period $period): string
    {
        return sprintf('%s_%s_%s.csv', $prefix, $period->fromDate(), $period->toDate());
    }
}
