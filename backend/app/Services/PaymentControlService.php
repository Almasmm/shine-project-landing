<?php

namespace App\Services;

use App\Models\Company;
use App\Models\EventBooking;
use App\Models\InventoryMovement;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * Панель задатков, предоплат и сумм банкетов (новое ТЗ).
 *
 * «Администратор забывает взять предоплату или задаток. Или берет и забывает
 * отдавать хозяину эти деньги. Администратору должно быть видно напоминание
 * очень жесткое по задатку, предоплате и по оплате банкета. Задаток,
 * предоплата для закупа, и последний платеж во время банкета. Если осталось
 * 2 недели до банкета, то администратору в красном цвете должно показываться
 * напоминание, чтобы взял предоплату для закупа.»
 *
 * Плюс риск убытка по вине администратора: закуп и подготовка сделаны,
 * а от клиента получен только задаток — «это уже косяк админа, так как он
 * не взял сперва 50% от суммы банкета».
 */
class PaymentControlService
{
    /** Красная зона по умолчанию: 2 недели до банкета (Приложение Б, памятка Diamond). */
    public const DEFAULT_PREPAYMENT_DAYS = 14;

    /** Предоплата на закуп — 50% от суммы банкета. */
    public const DEFAULT_PREPAYMENT_PERCENT = 50;

    /** Минимальный задаток за бронь (§Этап 3: 50 000 – 100 000 ₸). */
    public const DEFAULT_MIN_DEPOSIT = 50000;

    /**
     * Строки панели по броням: что получено, что просрочено, где красный флаг.
     *
     * @param  Collection<int, EventBooking>  $bookings
     */
    public function rows(Collection $bookings, ?Company $company = null): Collection
    {
        $settings = $this->settings($company);
        $today = now()->startOfDay();

        // Один запрос на все брони: по каким уже выдавали продукты со склада.
        $issued = InventoryMovement::where('reference_type', EventBooking::class)
            ->whereIn('reference_id', $bookings->pluck('id'))
            ->where('type', 'ISSUE')
            ->selectRaw('reference_id, COALESCE(SUM(ABS(total_cost)),0) as total')
            ->groupBy('reference_id')
            ->pluck('total', 'reference_id');

        return $bookings->map(function (EventBooking $booking) use ($settings, $today, $issued) {
            $invoice = $booking->invoiceTotal();
            $paid = $booking->paidTotal();
            $deposit = $booking->paidByPhase('deposit');
            $purchasing = $booking->paidByPhase('purchasing');
            $final = $booking->paidByPhase('final');

            $daysLeft = (int) $today->diffInDays(Carbon::parse($booking->date)->startOfDay(), false);
            $fullyPaid = $invoice > 0 && $paid + 0.01 >= $invoice;

            $prepaymentTarget = round($invoice * $settings['prepayment_percent'] / 100, 2);
            $prepaymentReceived = round($deposit + $purchasing, 2);
            // Счет закрыт целиком — вопрос предоплаты снят, каким бы платежом
            // клиент ни закрыл сумму.
            $prepaymentGap = $fullyPaid
                ? 0.0
                : round(max($prepaymentTarget - $prepaymentReceived, 0), 2);

            $issuedCost = round((float) ($issued[$booking->id] ?? 0), 2);
            $purchaseStarted = $booking->purchase_done_at !== null || $issuedCost > 0;

            $stages = [
                $this->depositStage($booking, $deposit, $settings, $daysLeft),
                $this->prepaymentStage($booking, $prepaymentGap, $prepaymentTarget, $prepaymentReceived, $settings, $daysLeft),
                $this->finalStage($booking, $final, $invoice, $paid, $daysLeft),
            ];

            $severity = $this->worst(array_column($stages, 'severity'));

            return [
                'id' => $booking->id,
                'public_id' => $booking->public_id,
                'date' => $booking->date?->toDateString(),
                'start_time' => $booking->start_time,
                'days_left' => $daysLeft,
                'restaurant' => $booking->restaurant?->name,
                'restaurant_id' => $booking->restaurant_id,
                'space' => $booking->eventSpace?->name,
                'customer' => $booking->customer?->name,
                'customer_phone' => $booking->customer?->phone,
                'event_type' => $booking->event_type,
                'status' => $booking->status,
                'manager' => $booking->manager?->name,
                'seats' => $booking->seatsTotal(),

                'invoice_total' => $invoice,
                'paid_total' => $paid,
                'balance' => round($invoice - $paid, 2),
                'deposit' => $deposit,
                'purchasing' => $purchasing,
                'final' => $final,
                'paid_percent' => $invoice > 0 ? round($paid / $invoice * 100, 1) : 0,

                'prepayment_target' => $prepaymentTarget,
                'prepayment_received' => $prepaymentReceived,
                'prepayment_gap' => $prepaymentGap,
                'prepayment_deadline' => $booking->date
                    ? Carbon::parse($booking->date)->subDays($settings['prepayment_days'])->toDateString()
                    : null,

                // Деньги на руках администратора — не переданы владельцу.
                'cash_on_hand' => $booking->cashOnHand(),

                // Риск убытка: закуп начат, а 50% не собрано.
                'purchase_started' => $purchaseStarted,
                'issued_cost' => $issuedCost,
                'at_risk' => $purchaseStarted && $prepaymentGap > 0 && ! in_array($booking->status, ['COMPLETED', 'CANCELLED', 'LOST'], true),
                'risk_amount' => $purchaseStarted && $prepaymentGap > 0 ? round(max($issuedCost - $paid, 0), 2) : 0.0,

                'admin_fault' => (bool) $booking->admin_fault,
                'admin_fault_note' => $booking->admin_fault_note,
                'admin_fault_loss' => (float) $booking->admin_fault_loss,

                'stages' => $stages,
                'severity' => $severity,
            ];
        })->values();
    }

    /** Задаток: без него дата не держится (§Этап 3, §7.1). */
    private function depositStage(EventBooking $booking, float $deposit, array $settings, int $daysLeft): array
    {
        $done = $deposit > 0;
        $min = (float) $settings['min_deposit'];

        return [
            'key' => 'deposit',
            'label' => 'Задаток за бронь',
            'expected' => $min,
            'received' => $deposit,
            'done' => $done,
            'severity' => match (true) {
                $done && $deposit + 0.01 >= $min => 'ok',
                $done => 'warning',                                     // взят, но ниже минимума
                // Без задатка дата не закреплена. Пока до события далеко —
                // это работа с клиентом; в красной зоне — уже проблема.
                $daysLeft <= $settings['prepayment_days'] => 'critical',
                default => 'warning',
            },
            'hint' => $done
                ? ($deposit + 0.01 >= $min ? null : 'Задаток ниже минимума по сети — согласуйте с владельцем.')
                : 'Задаток не взят: дата НЕ закреплена за клиентом (§7.1).',
        ];
    }

    /** Предоплата на закуп: 50% суммы за 2 недели до банкета — красная зона. */
    private function prepaymentStage(EventBooking $booking, float $gap, float $target, float $received, array $settings, int $daysLeft): array
    {
        $done = $gap <= 0.01;
        $inRedZone = $daysLeft <= $settings['prepayment_days'];

        return [
            'key' => 'prepayment',
            'label' => 'Предоплата на закуп (50%)',
            'expected' => $target,
            'received' => $received,
            'done' => $done,
            'severity' => match (true) {
                $done => 'ok',
                $daysLeft < 0 => 'critical',
                $inRedZone => 'critical',                 // ≤ 14 дней и денег нет — жесткое напоминание
                $daysLeft <= $settings['prepayment_days'] + 7 => 'warning',
                default => 'idle',
            },
            'hint' => match (true) {
                $done => null,
                // Банкет уже прошел — предоплату собирать поздно, это долг.
                $daysLeft < 0 => 'Банкет прошел, а 50% так и не были собраны — остаток висит долгом за клиентом.',
                $inRedZone => "До банкета {$daysLeft} дн. — ВОЗЬМИТЕ предоплату для закупа, не хватает ".number_format($gap, 0, ',', ' ').' ₸. Без 50% закуп делать нельзя.',
                default => 'Не хватает '.number_format($gap, 0, ',', ' ').' ₸ до 50% суммы банкета.',
            },
        ];
    }

    /** Финальный платеж: во время банкета, после антракта (§Этап 7). */
    private function finalStage(EventBooking $booking, float $final, float $invoice, float $paid, int $daysLeft): array
    {
        $balance = round($invoice - $paid, 2);
        $done = $balance <= 0.01;

        return [
            'key' => 'final',
            'label' => 'Финальный платеж (после антракта)',
            'expected' => round(max($balance, 0), 2),
            'received' => $final,
            'done' => $done,
            'severity' => match (true) {
                $done => 'ok',
                $daysLeft < 0 => 'critical',              // банкет прошел, деньги не закрыты — дебиторка
                $daysLeft === 0 => 'warning',
                default => 'idle',
            },
            'hint' => $done
                ? null
                : ($daysLeft < 0
                    ? 'Банкет прошел, остаток не закрыт — клиент в должниках (§8).'
                    : null),
        ];
    }

    /** Итоговая тяжесть строки: critical > warning > ok > idle. */
    private function worst(array $severities): string
    {
        foreach (['critical', 'warning', 'ok'] as $level) {
            if (in_array($level, $severities, true)) {
                return $level;
            }
        }

        return 'idle';
    }

    /** Параметры контроля оплат — из настроек компании с дефолтами ТЗ. */
    public function settings(?Company $company): array
    {
        $s = $company?->settings ?? [];

        return [
            'prepayment_days' => (int) ($s['prepayment_days'] ?? self::DEFAULT_PREPAYMENT_DAYS),
            'prepayment_percent' => (float) ($s['prepayment_percent'] ?? self::DEFAULT_PREPAYMENT_PERCENT),
            'min_deposit' => (float) ($s['min_deposit'] ?? self::DEFAULT_MIN_DEPOSIT),
        ];
    }
}
