<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\CashShift;
use App\Models\Transaction;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class CashShiftService
{
    public function open(int $companyId, int $accountId, ?int $restaurantId, float $openingCash, int $userId): CashShift
    {
        return DB::transaction(function () use ($companyId, $accountId, $restaurantId, $openingCash, $userId) {
            $alreadyOpen = CashShift::where('account_id', $accountId)
                ->where('status', 'OPEN')
                ->lockForUpdate()
                ->exists();

            if ($alreadyOpen) {
                throw ValidationException::withMessages([
                    'account_id' => 'По этой кассе уже есть открытая смена. Сначала закройте ее.',
                ]);
            }

            $shift = CashShift::create([
                'company_id' => $companyId,
                'restaurant_id' => $restaurantId,
                'account_id' => $accountId,
                'opened_by' => $userId,
                'opened_at' => now(),
                'opening_cash' => $openingCash,
                'status' => 'OPEN',
            ]);

            AuditLog::write('shift_opened', CashShift::class, $shift->id, null, ['opening_cash' => $openingCash]);

            return $shift->load(['account:id,name', 'restaurant:id,name', 'opener:id,name']);
        });
    }

    /**
     * Expected cash = opening + cash sales during the shift + cash in − cash refunds − cash out.
     */
    public function expectedCash(CashShift $shift): string
    {
        $from = $shift->opened_at;
        $to = $shift->closed_at ?? now();

        $cashSales = (string) Transaction::where('account_id', $shift->account_id)
            ->where('type', 'income')
            ->where('payment_method', 'cash')
            ->whereBetween('created_at', [$from, $to])
            ->sum('amount');

        $cashRefunds = (string) Transaction::where('account_id', $shift->account_id)
            ->where('type', 'expense')
            ->where('payment_method', 'cash')
            ->whereBetween('created_at', [$from, $to])
            ->sum('amount');

        $cashIn = (string) $shift->movements()->where('type', 'IN')->sum('amount');
        $cashOut = (string) $shift->movements()->where('type', 'OUT')->sum('amount');

        $expected = bcadd((string) $shift->opening_cash, $cashSales, 2);
        $expected = bcadd($expected, $cashIn, 2);
        $expected = bcsub($expected, $cashRefunds, 2);

        return bcsub($expected, $cashOut, 2);
    }

    public function close(CashShift $shift, float $actualCash, ?string $comment, int $userId): CashShift
    {
        return DB::transaction(function () use ($shift, $actualCash, $comment, $userId) {
            $shift = CashShift::whereKey($shift->id)->lockForUpdate()->firstOrFail();

            if ($shift->status !== 'OPEN') {
                throw ValidationException::withMessages(['status' => 'Смена уже закрыта.']);
            }

            $expected = $this->expectedCash($shift);
            $difference = bcsub((string) $actualCash, $expected, 2);

            if (bccomp($difference, '0', 2) !== 0 && ! $comment) {
                throw ValidationException::withMessages([
                    'comment' => 'Есть расхождение '.$difference.' ₸ — укажите комментарий.',
                ]);
            }

            $shift->update([
                'closed_by' => $userId,
                'closed_at' => now(),
                'expected_cash' => $expected,
                'actual_cash' => $actualCash,
                'difference' => $difference,
                'comment' => $comment,
                'status' => 'CLOSED',
            ]);

            if (bccomp($difference, '0', 2) !== 0) {
                \App\Models\AppNotification::create([
                    'company_id' => $shift->company_id,
                    'type' => 'cash_shift_difference',
                    'title' => 'Расхождение по кассовой смене',
                    'message' => ($shift->restaurant?->name ?? 'Касса').': расхождение '.$difference.' ₸. '.$comment,
                    'entity_type' => CashShift::class,
                    'entity_id' => $shift->id,
                ]);
            }

            AuditLog::write('shift_closed', CashShift::class, $shift->id, null, [
                'expected' => $expected, 'actual' => (string) $actualCash, 'difference' => $difference,
            ]);

            return $shift->fresh(['account:id,name', 'restaurant:id,name', 'opener:id,name', 'movements']);
        });
    }
}
