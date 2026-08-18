<?php

namespace App\Console\Commands;

use App\Models\AdminTask;
use App\Models\AppNotification;
use App\Models\ClientGood;
use App\Models\Company;
use App\Models\EventBooking;
use App\Models\EventPayment;
use App\Services\PaymentControlService;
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

        // 1. Жесткое напоминание по предоплате (новое ТЗ): за 2 недели до
        //    банкета администратор обязан собрать 50% суммы на закуп.
        //    «Если осталось 2 недели до банкета, то администратору в красном
        //    цвете должно показываться напоминание, чтобы взял предоплату.»
        $control = app(PaymentControlService::class);
        foreach (Company::all() as $company) {
            $settings = $control->settings($company);

            $upcoming = EventBooking::with(['restaurant:id,name', 'customer:id,name', 'payments', 'services'])
                ->where('company_id', $company->id)
                ->whereIn('status', ['CONFIRMED', 'AGREED'])
                ->whereBetween('date', [now()->toDateString(), now()->addDays($settings['prepayment_days'])->toDateString()])
                ->get();

            foreach ($control->rows($upcoming, $company) as $row) {
                if ($row['prepayment_gap'] > 0) {
                    $created += $this->notify($company->id, 'prepayment_due', $row['id'],
                        "СРОЧНО: возьмите предоплату на закуп — {$row['public_id']}",
                        "{$row['restaurant']}, ".date('d.m.Y', strtotime($row['date']))." — до банкета {$row['days_left']} дн. "
                        .'Не хватает '.number_format($row['prepayment_gap'], 0, ',', ' ').' ₸ до 50% суммы. '
                        .'Без предоплаты закуп делать нельзя.');
                }

                if ($row['at_risk']) {
                    $created += $this->notify($company->id, 'purchase_without_prepayment', $row['id'],
                        "Риск убытка: закуп сделан без 50% — {$row['public_id']}",
                        "{$row['restaurant']}, ".date('d.m.Y', strtotime($row['date']))
                        .'. Выдано со склада на '.number_format($row['issued_cost'], 0, ',', ' ').' ₸, '
                        .'получено от клиента '.number_format($row['paid_total'], 0, ',', ' ').' ₸.');
                }
            }
        }

        // 1b. Наличные на руках администратора старше 2 дней — не переданы владельцу.
        $stale = EventPayment::with('booking.restaurant:id,name')
            ->where('method', 'cash')
            ->whereIn('type', ['deposit', 'purchasing', 'final'])
            ->whereNull('handed_over_at')
            ->whereDate('date', '<=', now()->subDays(2)->toDateString())
            ->get()
            ->groupBy('company_id');
        foreach ($stale as $companyId => $payments) {
            $created += $this->notify((int) $companyId, 'cash_not_handed_over', null,
                'Наличные не переданы владельцу',
                'Платежей на руках: '.$payments->count().' на сумму '
                .number_format((float) $payments->sum('amount'), 0, ',', ' ').' ₸. Панель «Задатки и оплаты».');
        }

        // 1c. Задачи владельца с истекающим сроком.
        $tasksDue = AdminTask::with('restaurant:id,name')
            ->whereIn('status', ['OPEN', 'IN_PROGRESS'])
            ->whereNotNull('due_date')
            ->whereDate('due_date', '<=', now()->addDay()->toDateString())
            ->get();
        foreach ($tasksDue as $task) {
            $overdue = $task->isOverdue();
            $created += $this->notify($task->company_id, 'admin_task_due', $task->id,
                ($overdue ? 'Просрочена задача: ' : 'Завтра срок задачи: ').$task->title,
                ($task->restaurant?->name ? $task->restaurant->name.'. ' : '').'Срок: '.$task->due_date->format('d.m.Y').'.',
                AdminTask::class);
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
    private function notify(int $companyId, string $type, ?int $entityId, string $title, string $message, string $entityType = EventBooking::class): int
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
            'entity_type' => $entityId ? $entityType : null,
            'entity_id' => $entityId,
        ]);

        return 1;
    }
}
