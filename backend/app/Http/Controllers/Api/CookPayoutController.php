<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\AuditLog;
use App\Models\CookPayout;
use App\Models\CookRate;
use App\Models\EventBooking;
use App\Models\Transaction;
use App\Models\TransactionCategory;
use App\Support\LedgerEvent;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

/**
 * Ведомость поваров (§11.5 ТЗ): «повара получают сдельно — ставка за
 * одного гостя».
 *
 * Сумма считалась только внутри отчета банкета и в расходы сети не
 * попадала: выплачивать поваров было нечем и негде. Здесь тот же контур,
 * что у официантов, — начисление считается из живых данных, выплата
 * проводится по кассе и закрывает конкретные банкеты.
 */
class CookPayoutController extends Controller
{
    use ResolvesRestaurantScope;

    /** Начислено и выплачено по банкетам месяца. */
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-hr');

        $month = $this->month($request);
        [$from, $to] = $this->range($month);

        $bookings = $this->payableBookings($request, $from, $to);
        $paid = CookPayout::whereIn('event_booking_id', $bookings->pluck('id'))->get()->keyBy('event_booking_id');

        $rows = $bookings->map(function (EventBooking $booking) use ($paid) {
            $payout = $paid[$booking->id] ?? null;
            $guests = $this->guestsOf($booking);
            $rate = $payout
                ? (float) $payout->rate_per_guest
                : CookRate::rateFor($booking->company_id, $booking->restaurant_id, $booking->date->toDateString());

            return [
                'event_booking_id' => $booking->id,
                'public_id' => $booking->public_id,
                'date' => $booking->date->toDateString(),
                'restaurant' => $booking->restaurant?->name,
                'restaurant_id' => $booking->restaurant_id,
                'event_type' => $booking->event_type,
                'guests' => $guests,
                'rate_per_guest' => $rate,
                'amount' => $payout ? (float) $payout->amount : round($guests * $rate, 2),
                'paid_at' => $payout?->paid_at?->toDateTimeString(),
            ];
        })->values();

        return response()->json([
            'data' => $rows,
            'summary' => [
                'month' => $month,
                'accrued' => round($rows->sum('amount'), 2),
                'paid' => round($rows->where('paid_at', '!=', null)->sum('amount'), 2),
                'unpaid' => round($rows->where('paid_at', null)->sum('amount'), 2),
                'events' => $rows->count(),
                'guests' => (int) $rows->sum('guests'),
            ],
        ]);
    }

    /**
     * Выплатить поварам за месяц: одна операция по кассе на ресторан,
     * закрывающая все неоплаченные банкеты периода.
     */
    public function pay(Request $request): JsonResponse
    {
        Gate::authorize('manage-payroll');

        $data = $request->validate([
            'month' => ['required', 'date_format:Y-m'],
            'restaurant_id' => ['required', 'integer', 'exists:restaurants,id'],
            'account_id' => ['required', 'integer', 'exists:accounts,id'],
        ]);

        $this->assertRestaurantAccess($request, (int) $data['restaurant_id']);
        [$from, $to] = $this->range($data['month']);

        $companyId = $request->user()->company_id;
        $account = Account::where('company_id', $companyId)->findOrFail($data['account_id']);

        $result = DB::transaction(function () use ($request, $data, $from, $to, $companyId, $account) {
            $bookings = EventBooking::with('restaurant:id,name')
                ->where('company_id', $companyId)
                ->where('restaurant_id', $data['restaurant_id'])
                ->whereIn('status', ['CONFIRMED', 'COMPLETED'])
                ->whereBetween('date', [$from, $to])
                ->whereDoesntHave('cookPayout')
                ->lockForUpdate()
                ->get();

            $lines = $bookings->map(fn (EventBooking $b) => [
                'booking' => $b,
                'guests' => $this->guestsOf($b),
                'rate' => CookRate::rateFor($companyId, $b->restaurant_id, $b->date->toDateString()),
            ])->filter(fn ($l) => $l['guests'] > 0 && $l['rate'] > 0);

            $amount = round($lines->sum(fn ($l) => $l['guests'] * $l['rate']), 2);

            if ($amount <= 0) {
                throw ValidationException::withMessages([
                    'month' => 'За этот месяц нечего выплачивать: нет банкетов без выплаты либо не задана ставка поваров.',
                ]);
            }

            // Деньги не должны уходить раньше, чем признан расход. Банкет мог
            // не пройти через переход статуса — тогда начисления ещё нет.
            // Метод идемпотентен: где начислено, там ничего не добавится.
            $costs = app(\App\Services\BanquetCostService::class);
            foreach ($lines as $line) {
                $costs->recogniseStaffAccrual($line['booking'], $request->user()->id);
            }

            $category = TransactionCategory::firstOrCreate(
                ['company_id' => $companyId, 'slug' => 'cooks', 'type' => 'expense'],
                ['name' => 'Повара (сдельно)', 'cash_flow_section' => 'operating', 'is_system' => true]
            );

            $restaurantName = $lines->first()['booking']->restaurant?->name;

            // Выплата — движение денег: расход признан начислением на дату
            // каждого банкета, здесь деньги просто уходят из кассы.
            $tx = Transaction::create([
                ...LedgerEvent::flags(LedgerEvent::STAFF_PAYOUT),
                'company_id' => $companyId,
                'restaurant_id' => (int) $data['restaurant_id'],
                'account_id' => $account->id,
                'category_id' => $category->id,
                'type' => 'expense',
                'status' => 'PAID',
                'amount' => $amount,
                'date' => now()->toDateString(),
                'paid_date' => now()->toDateString(),
                'payment_method' => 'cash',
                'counterparty_name' => 'Повара — '.$restaurantName,
                'description' => "Сдельная оплата поваров за {$data['month']}: {$lines->count()} банкетов, ".
                    (int) $lines->sum('guests').' гостей',
                'created_by' => $request->user()->id,
            ]);

            foreach ($lines as $line) {
                CookPayout::create([
                    'company_id' => $companyId,
                    'restaurant_id' => $line['booking']->restaurant_id,
                    'event_booking_id' => $line['booking']->id,
                    'guests' => $line['guests'],
                    'rate_per_guest' => $line['rate'],
                    'amount' => round($line['guests'] * $line['rate'], 2),
                    'transaction_id' => $tx->id,
                    'paid_at' => now(),
                    'created_by' => $request->user()->id,
                ]);
            }

            AuditLog::write('cooks_paid', Transaction::class, $tx->id, null, [
                'month' => $data['month'],
                'restaurant_id' => (int) $data['restaurant_id'],
                'amount' => $amount,
                'events' => $lines->count(),
            ]);

            return ['amount' => $amount, 'events' => $lines->count(), 'transaction_id' => $tx->id];
        });

        return response()->json(['data' => $result], 201);
    }

    /** Банкеты месяца, за которые поварам положена оплата. */
    private function payableBookings(Request $request, string $from, string $to)
    {
        return EventBooking::with('restaurant:id,name')
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $this->restaurantScope($request))
            ->whereIn('status', ['CONFIRMED', 'COMPLETED'])
            ->whereBetween('date', [$from, $to])
            ->orderBy('date')
            ->get();
    }

    /** Повара готовят на посадочные места, включая подиум. */
    private function guestsOf(EventBooking $booking): int
    {
        return (int) ($booking->seats ?? $booking->guests) + (int) $booking->podium_seats;
    }

    private function month(Request $request): string
    {
        $month = (string) $request->query('month', now()->format('Y-m'));

        return preg_match('/^\d{4}-\d{2}$/', $month) ? $month : now()->format('Y-m');
    }

    /** @return array{0: string, 1: string} */
    private function range(string $month): array
    {
        return [$month.'-01', date('Y-m-t', strtotime($month.'-01'))];
    }
}
