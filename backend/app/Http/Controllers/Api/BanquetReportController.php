<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\BanquetReport;
use App\Models\EventBooking;
use App\Models\Transaction;
use App\Services\BanquetCostService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

/**
 * Отчет банкета (§5.12): администратор собирает → отправляет владельцу →
 * владелец утверждает. После утверждения отчет заблокирован; reopen —
 * только владелец, с причиной, с записью в аудит-лог.
 *
 * В отчете всегда две цифры (§5.9): gross margin (выручка − прямые затраты)
 * и net profit (после аллокации фиксированных затрат месяца).
 */
class BanquetReportController extends Controller
{
    use ResolvesRestaurantScope;

    public function __construct(private readonly BanquetCostService $costs)
    {
    }

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);

        $reports = BanquetReport::with(['booking:id,public_id,date,event_type,seats,podium_seats,customer_id', 'booking.customer:id,name', 'restaurant:id,name'])
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            ->when($request->query('date_from'), fn ($q, $d) => $q->whereHas('booking', fn ($b) => $b->where('date', '>=', $d)))
            ->when($request->query('date_to'), fn ($q, $d) => $q->whereHas('booking', fn ($b) => $b->where('date', '<=', $d)))
            ->orderByDesc('id')
            ->paginate(min((int) $request->query('per_page', 20), 100));

        return response()->json($reports);
    }

    /**
     * Создать или пересобрать черновик из живых данных брони.
     * Ручные поля (staff_cost, revenue_extra, note) сохраняются.
     */
    public function generate(Request $request, EventBooking $event): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        if (! in_array($event->status, ['CONFIRMED', 'COMPLETED'])) {
            throw ValidationException::withMessages(['status' => 'Отчет собирается по подтвержденному или проведенному банкету.']);
        }

        $report = BanquetReport::firstOrNew(['event_booking_id' => $event->id]);

        if ($report->exists && $report->isLocked()) {
            throw ValidationException::withMessages(['status' => 'Отчет утвержден и заблокирован. Изменения — только через переоткрытие владельцем.']);
        }

        $report->fill([
            'company_id' => $event->company_id,
            'restaurant_id' => $event->restaurant_id,
            'created_by' => $report->created_by ?? $request->user()->id,
            'status' => $report->status ?? 'DRAFT',
        ]);

        $this->recompute($report, $event);
        $report->save();

        AuditLog::write($report->wasRecentlyCreated ? 'created' : 'recalculated', BanquetReport::class, $report->id, null, [
            'booking' => $event->public_id, 'gross' => (string) $report->gross_margin, 'net' => (string) $report->net_profit,
        ]);

        return response()->json(['data' => $report->fresh(['booking.customer:id,name'])], $report->wasRecentlyCreated ? 201 : 200);
    }

    /** Ручные поля — пока отчет не утвержден. */
    public function update(Request $request, BanquetReport $report): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($report->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $report->restaurant_id);
        $this->assertNotLocked($report);

        $data = $request->validate([
            'staff_cost' => ['sometimes', 'numeric', 'min:0'],
            'revenue_extra' => ['sometimes', 'numeric', 'min:0'],
            'note' => ['sometimes', 'nullable', 'string', 'max:1000'],
        ]);

        $old = $report->only(['staff_cost', 'revenue_extra']);
        $report->fill($data);
        $this->recomputeTotals($report);
        $report->save();

        AuditLog::write('updated', BanquetReport::class, $report->id, $old, $report->only(['staff_cost', 'revenue_extra']));

        return response()->json(['data' => $report->fresh()]);
    }

    public function submit(Request $request, BanquetReport $report): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($report->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $report->restaurant_id);

        if ($report->status !== 'DRAFT') {
            throw ValidationException::withMessages(['status' => 'Отправить можно только черновик.']);
        }

        $report->update(['status' => 'SUBMITTED', 'submitted_by' => $request->user()->id, 'submitted_at' => now()]);
        AuditLog::write('submitted', BanquetReport::class, $report->id, ['status' => 'DRAFT'], ['status' => 'SUBMITTED']);

        \App\Models\AppNotification::create([
            'company_id' => $report->company_id,
            'type' => 'report_submitted',
            'title' => 'Отчет банкета ждет утверждения',
            'message' => "Отчет по {$report->booking?->public_id} отправлен на утверждение.",
            'entity_type' => BanquetReport::class,
            'entity_id' => $report->id,
        ]);

        return response()->json(['data' => $report->fresh()]);
    }

    /** Утверждение — только владелец. После него отчет неизменяем. */
    public function approve(Request $request, BanquetReport $report): JsonResponse
    {
        Gate::authorize('approve-reports');
        abort_unless($report->company_id === $request->user()->company_id, 404);

        if ($report->status !== 'SUBMITTED') {
            throw ValidationException::withMessages(['status' => 'Утвердить можно только отправленный отчет.']);
        }

        $report->update(['status' => 'APPROVED', 'approved_by' => $request->user()->id, 'approved_at' => now()]);
        AuditLog::write('approved', BanquetReport::class, $report->id, ['status' => 'SUBMITTED'], ['status' => 'APPROVED']);

        return response()->json(['data' => $report->fresh()]);
    }

    /** Переоткрытие утвержденного отчета: только владелец, причина обязательна. */
    public function reopen(Request $request, BanquetReport $report): JsonResponse
    {
        Gate::authorize('approve-reports');
        abort_unless($report->company_id === $request->user()->company_id, 404);

        $data = $request->validate(['reason' => ['required', 'string', 'max:500']]);

        if ($report->status !== 'APPROVED') {
            throw ValidationException::withMessages(['status' => 'Переоткрыть можно только утвержденный отчет.']);
        }

        $report->update(['status' => 'DRAFT', 'approved_by' => null, 'approved_at' => null]);

        AuditLog::write('reopened', BanquetReport::class, $report->id, ['status' => 'APPROVED'], [
            'status' => 'DRAFT', 'reason' => $data['reason'],
        ]);

        return response()->json(['data' => $report->fresh()]);
    }

    /**
     * Закрытие месяца (§5.9): пересчитать аллокацию фиксированных затрат
     * по фактическим суммам для всех неутвержденных отчетов месяца.
     */
    public function recalcMonth(Request $request): JsonResponse
    {
        Gate::authorize('manage-events');

        $data = $request->validate([
            'month' => ['required', 'date_format:Y-m'],
            'restaurant_id' => ['nullable', 'integer', 'exists:restaurants,id'],
        ]);

        $ids = $this->restaurantScope($request);
        if (! empty($data['restaurant_id'])) {
            abort_unless(in_array((int) $data['restaurant_id'], $ids), 403);
            $ids = [(int) $data['restaurant_id']];
        }

        $from = $data['month'].'-01';
        $to = date('Y-m-t', strtotime($from));

        $reports = BanquetReport::with('booking')
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->where('status', '!=', 'APPROVED')
            ->whereHas('booking', fn ($q) => $q->whereBetween('date', [$from, $to]))
            ->get();

        foreach ($reports as $report) {
            $this->recompute($report, $report->booking);
            $report->save();
        }

        AuditLog::write('month_recalculated', BanquetReport::class, null, null, [
            'month' => $data['month'], 'reports' => $reports->count(),
        ]);

        return response()->json(['data' => ['recalculated' => $reports->count()]]);
    }

    /**
     * Отчетность по отмененным событиям (§5.11): удержанные депозиты — доход,
     * товары остались на складе; система показывает результат честно.
     */
    public function cancelled(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);

        $data = $request->validate([
            'date_from' => ['nullable', 'date'],
            'date_to' => ['nullable', 'date'],
        ]);

        $bookings = EventBooking::with(['customer:id,name', 'restaurant:id,name', 'payments'])
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->where('status', 'CANCELLED')
            ->when($data['date_from'] ?? null, fn ($q, $d) => $q->where('date', '>=', $d))
            ->when($data['date_to'] ?? null, fn ($q, $d) => $q->where('date', '<=', $d))
            ->orderByDesc('date')
            ->get();

        $rows = $bookings->map(function (EventBooking $b) {
            $depositKept = (float) $b->payments->whereIn('type', ['deposit', 'purchasing'])->sum('amount')
                - (float) $b->payments->where('type', 'refund')->sum('amount');
            $losses = $this->costs->actualCogs($b); // невозвращенные выдачи, если были

            return [
                'id' => $b->id,
                'public_id' => $b->public_id,
                'restaurant' => $b->restaurant?->name,
                'customer' => $b->customer?->name,
                'date' => $b->date->toDateString(),
                'reason' => $b->cancelled_reason,
                'deposit_kept' => round(max($depositKept, 0), 2),
                'losses' => $losses,
                'net_result' => round(max($depositKept, 0) - $losses, 2),
            ];
        })->values();

        return response()->json(['data' => [
            'rows' => $rows,
            'totals' => [
                'count' => $rows->count(),
                'deposit_kept' => round($rows->sum('deposit_kept'), 2),
                'losses' => round($rows->sum('losses'), 2),
                'net_result' => round($rows->sum('net_result'), 2),
            ],
        ]]);
    }

    /** Печатная форма отчета банкета (§8): PDF с подписями. */
    public function pdf(Request $request, BanquetReport $report)
    {
        Gate::authorize('view-reports');
        abort_unless($report->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $report->restaurant_id);

        $booking = $report->booking()->with(['restaurant', 'eventSpace', 'customer', 'manager', 'payments', 'services'])->firstOrFail();

        return \Barryvdh\DomPDF\Facade\Pdf::loadView('reports.banquet', [
            'report' => $report,
            'booking' => $booking,
            'restaurant' => $booking->restaurant,
            'company' => \App\Models\Company::find($report->company_id),
            'owner' => \App\Models\User::where('company_id', $report->company_id)->where('role', 'OWNER')->first(),
        ])->setPaper('a4')->download("otchet-{$booking->public_id}.pdf");
    }

    /**
     * «Лист дня» (§8 printing): расписание залов на дату — время, места,
     * меню, официанты с телефонами, товары клиента, остаток к оплате.
     * Печатается для кухни и администратора зала.
     */
    public function daySheet(Request $request)
    {
        Gate::authorize('view-events');
        $ids = $this->restaurantScope($request);

        $data = $request->validate([
            'date' => ['required', 'date'],
            'restaurant_id' => ['nullable', 'integer', 'exists:restaurants,id'],
        ]);
        if (! empty($data['restaurant_id'])) {
            abort_unless(in_array((int) $data['restaurant_id'], $ids), 403);
            $ids = [(int) $data['restaurant_id']];
        }

        $bookings = EventBooking::with([
            'restaurant:id,name,seats_per_table', 'eventSpace:id,name', 'customer:id,name,phone',
            'menuVersion.menu:id,name', 'services', 'shifts.waiter:id,name,phone', 'clientGoods', 'payments',
        ])
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->whereIn('status', ['CONFIRMED', 'COMPLETED'])
            ->whereDate('date', $data['date'])
            ->orderBy('restaurant_id')->orderBy('start_time')
            ->get();

        $typeLabels = [
            'WEDDING' => 'Свадьба', 'ANNIVERSARY' => 'Юбилей', 'KUDALYK' => 'Кудалык', 'AS' => 'Ас',
            'BIRTHDAY' => 'День рождения', 'CORPORATE' => 'Корпоратив', 'BANQUET' => 'Банкет',
            'BUSINESS_DINNER' => 'Деловой ужин', 'PRIVATE_DINNER' => 'Частный ужин',
            'PRESENTATION' => 'Презентация', 'OTHER' => 'Событие',
        ];

        $restaurantName = count($ids) === 1
            ? \App\Models\Restaurant::find($ids[0])?->name
            : null;

        return \Barryvdh\DomPDF\Facade\Pdf::loadView('reports.day-sheet', [
            'date' => $data['date'],
            'bookings' => $bookings,
            'typeLabels' => $typeLabels,
            'restaurantName' => $restaurantName,
            'gapMinutes' => app(\App\Services\AvailabilityService::class)->gapMinutes($ids[0] ?? 0),
        ])->setPaper('a4')->download('list-dnya-'.$data['date'].'.pdf');
    }

    /* ----------------------------------------------------------- Внутреннее - */

    /**
     * По какой модели посчитан отчет. До даты отсечки расход признавался
     * по оплате поставщику, после — по потреблению продуктов на банкете.
     * Старые отчеты не пересчитываются, поэтому подпись обязана быть
     * видимой: иначе владелец сравнит два месяца на разных базах и решит,
     * что бизнес просел.
     */
    private function basisFor(EventBooking $event): string
    {
        $from = \App\Models\Company::find($event->company_id)?->settings['consumption_basis_from'] ?? null;

        return $from && $event->date->toDateString() >= $from ? 'consumption' : 'payment';
    }

    /** Пересборка живых цифр; ручные поля не трогаем. */
    private function recompute(BanquetReport $report, EventBooking $event): void
    {
        $event->loadMissing('payments');
        $report->basis = $this->basisFor($event);

        $report->revenue_menu = $event->baseAmount();
        $report->revenue_services = $event->servicesTotal();
        $report->discount_total = $event->discountValue();
        // Смены и ставки правятся после банкета — начисление досчитывается
        // разницей, поэтому пересборка отчёта его не удваивает.
        $this->costs->recogniseStaffAccrual($event, request()->user()?->id);
        $this->costs->recogniseRevenue($event, request()->user()?->id);

        $report->cogs_plan = $this->costs->plannedCost($event)['total'];
        $report->cogs_actual = $this->costs->actualCogs($event);

        // Персонал (Stage 3): официанты по сменам + повара по ставке «за гостя»
        // на дату банкета. Пока смен нет — остается ручная оценка администратора.
        $waiters = (float) $event->shifts()->where('attendance', '!=', 'NO_SHOW')->get()
            ->sum(fn (\App\Models\WaiterShift $s) => $s->computePayment());
        $cooks = round((int) ($event->seats ?? $event->guests)
            * \App\Models\CookRate::rateFor($event->company_id, $event->restaurant_id, $event->date->toDateString()), 2);
        if ($waiters > 0 || $cooks > 0) {
            $report->staff_cost = round($waiters + $cooks, 2);
        }
        // Прочие прямые расходы банкета: докупки в магазин, доставщик и
        // ручные операции администратора. Начисления себестоимости и
        // персонала сюда попадать не должны — они уже посчитаны выше
        // в cogs_actual и staff_cost, иначе банкет удвоит собственные
        // затраты.
        $report->other_direct = (float) Transaction::where('reference_type', EventBooking::class)
            ->where('reference_id', $event->id)
            ->where('type', 'expense')->affectingProfit()
            ->whereIn('status', ['APPROVED', 'PAID'])
            ->where(fn ($q) => $q->whereNull('ledger_event')
                ->orWhereNotIn('ledger_event', \App\Support\LedgerEvent::accrualOnly()))
            ->whereHas('category', fn ($q) => $q->where('slug', '!=', 'refunds'))
            ->sum('amount');
        // Подарочные услуги (фуршет от ресторана, ТЗ §5.3): клиент не платит,
        // но продукты и работа повара — реальный расход банкета.
        $report->other_direct = round((float) $report->other_direct + $event->giftCost(), 2);

        $report->allocated_fixed = $this->costs->allocatedFixed($event);

        // Бой имущества. Сервисный сбор 10 000 ₸ (ТЗ, Этап 7) уже взят с клиента
        // и покрывает ущерб; доначисляется только то, что вышло за эту сумму:
        // «а если сломано больше 10к, то после банкета с клиента берутся еще деньги».
        $damage = (float) \App\Models\AssetBreakage::where('event_booking_id', $event->id)
            ->where('charge_client', true)->sum('penalty_amount');
        $report->penalties_total = round(max($damage - $event->damageCoverAmount(), 0), 2);

        $this->recomputeTotals($report);
    }

    /** Итоги: gross по факту выдач (или по плану, пока выдач нет), net после аллокации. */
    private function recomputeTotals(BanquetReport $report): void
    {
        $cogs = (float) $report->cogs_actual > 0 ? (float) $report->cogs_actual : (float) $report->cogs_plan;

        $report->revenue_total = round(
            (float) $report->revenue_menu - (float) $report->discount_total
            + (float) $report->revenue_services
            + (float) $report->revenue_extra + (float) $report->penalties_total, 2);
        $report->gross_margin = round((float) $report->revenue_total - $cogs - (float) $report->staff_cost - (float) $report->other_direct, 2);
        $report->net_profit = round((float) $report->gross_margin - (float) $report->allocated_fixed, 2);
    }

    private function assertNotLocked(BanquetReport $report): void
    {
        if ($report->isLocked()) {
            throw ValidationException::withMessages(['status' => 'Отчет утвержден и заблокирован (§5.12). Попросите владельца переоткрыть его с указанием причины.']);
        }
    }
}
