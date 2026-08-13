<?php

namespace App\Console\Commands;

use App\Models\AppNotification;
use App\Models\ClientGood;
use App\Models\EventBooking;
use Illuminate\Console\Command;

/**
 * Напоминания (§5.13) — только in-app, без WhatsApp/SMS/email:
 * закупочный платеж, подтверждение гостей, официанты не назначены,
 * прием товаров клиента завтра, пора собирать лист закупки.
 *
 * Брони не истекают автоматически (§5.2) — система только предупреждает.
 */
class SendBanquetReminders extends Command
{
    protected $signature = 'banquet:reminders';

    protected $description = 'Создать in-app напоминания по банкетам (запускается планировщиком раз в день)';

    public function handle(): int
    {
        $created = 0;

        // 1. Подтвержденные банкеты в ближайшие 14 дней без закупочного платежа.
        $purchasingDue = EventBooking::with('restaurant:id,name')
            ->where('status', 'CONFIRMED')
            ->whereBetween('date', [now()->toDateString(), now()->addDays(14)->toDateString()])
            ->whereDoesntHave('payments', fn ($q) => $q->where('type', 'purchasing'))
            ->get();
        foreach ($purchasingDue as $b) {
            $created += $this->notify($b->company_id, 'purchasing_due', $b->id,
                "Закупочный платеж не получен: {$b->public_id}",
                "{$b->restaurant?->name}, {$b->date->format('d.m.Y')} — до события ".(int) now()->diffInDays($b->date).' дн.');
        }

        // 2. За 7 дней — подтвердить количество гостей (после закупочного — только вверх).
        $confirmGuests = EventBooking::with('restaurant:id,name')
            ->where('status', 'CONFIRMED')
            ->whereDate('date', now()->addDays(7)->toDateString())
            ->get();
        foreach ($confirmGuests as $b) {
            $created += $this->notify($b->company_id, 'confirm_guests', $b->id,
                "Подтвердите количество гостей: {$b->public_id}",
                "{$b->restaurant?->name}, {$b->date->format('d.m.Y')}, заявлено мест: {$b->seatsTotal()}.");
        }

        // 3. За 3 дня — банкет без официантов.
        $noWaiters = EventBooking::with('restaurant:id,name')
            ->where('status', 'CONFIRMED')
            ->whereBetween('date', [now()->toDateString(), now()->addDays(3)->toDateString()])
            ->whereDoesntHave('shifts')
            ->get();
        foreach ($noWaiters as $b) {
            $created += $this->notify($b->company_id, 'no_waiters', $b->id,
                "Официанты не назначены: {$b->public_id}",
                "{$b->restaurant?->name}, {$b->date->format('d.m.Y')} — нужно закрыть {$b->tablesCount()} столов.");
        }

        // 4. Завтра — прием товаров клиента.
        $goods = ClientGood::with('booking.restaurant:id,name')
            ->whereDate('planned_for', now()->addDay()->toDateString())
            ->whereNull('received_at')
            ->get();
        foreach ($goods as $g) {
            $created += $this->notify($g->company_id, 'client_goods_tomorrow', $g->event_booking_id,
                "Завтра прием товаров клиента: {$g->booking?->public_id}",
                "{$g->name}, {$g->quantity} {$g->unit}".($g->is_counted ? ' — под счет' : '').'.');
        }

        // 5. Понедельник — пора собирать лист закупки на ближайшие банкеты.
        if (now()->isMonday()) {
            $upcoming = EventBooking::where('status', 'CONFIRMED')
                ->whereBetween('date', [now()->toDateString(), now()->addDays(14)->toDateString()])
                ->selectRaw('company_id, COUNT(*) as cnt')
                ->groupBy('company_id')
                ->get();
            foreach ($upcoming as $row) {
                $created += $this->notify($row->company_id, 'purchase_list_time', null,
                    'Пора собрать лист закупки',
                    "Подтвержденных банкетов в ближайшие 14 дней: {$row->cnt}. Закупки → «Лист закупки».");
            }
        }

        $this->info("Создано напоминаний: {$created}");

        return self::SUCCESS;
    }

    /** Дедупликация: одно и то же напоминание не создается повторно за день. */
    private function notify(int $companyId, string $type, ?int $entityId, string $title, string $message): int
    {
        $exists = AppNotification::where('company_id', $companyId)
            ->where('type', $type)
            ->when($entityId, fn ($q) => $q->where('entity_id', $entityId))
            ->whereDate('created_at', now()->toDateString())
            ->exists();

        if ($exists) {
            return 0;
        }

        AppNotification::create([
            'company_id' => $companyId,
            'type' => $type,
            'title' => $title,
            'message' => $message,
            'entity_type' => $entityId ? EventBooking::class : null,
            'entity_id' => $entityId,
        ]);

        return 1;
    }
}
