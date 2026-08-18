<?php

namespace Database\Seeders;

use App\Models\AdCampaign;
use App\Models\AdminTask;
use App\Models\Company;
use App\Models\EventBooking;
use App\Models\InventoryProduct;
use App\Models\ProductPriceHistory;
use App\Models\RecipeItem;
use App\Models\Restaurant;
use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Демо-данные под правки нового ТЗ:
 * задачи владельца, таргет, грязный вес в нормах, история цен от владельца,
 * пример убытка по вине администратора.
 */
class TzAmendmentsSeeder extends Seeder
{
    public function run(): void
    {
        mt_srand(20260818);

        $company = Company::first();
        if (! $company) {
            return;
        }

        $owner = User::where('company_id', $company->id)->where('role', 'OWNER')->first();
        $restaurants = Restaurant::where('company_id', $company->id)->get();

        $this->seedCashHandovers($company, $owner);
        $this->seedWastePercents($company);
        $this->seedPriceHistory($company, $owner);
        $this->seedAdCampaigns($company, $owner, $restaurants);
        $this->seedTasks($company, $owner, $restaurants);
        $this->seedAdminFaultCase($company, $owner);
    }

    /**
     * Наличные прошлых банкетов давно переданы владельцу — на руках остаются
     * только свежие платежи. Иначе панель «Наличные на руках» показывала бы
     * годовую историю вместо того, что реально лежит у администратора.
     */
    private function seedCashHandovers(Company $company, ?User $owner): void
    {
        \App\Models\EventPayment::where('company_id', $company->id)
            ->whereNull('handed_over_at')
            ->whereDate('date', '<', now()->subDays(6)->toDateString())
            ->update([
                'handed_over_at' => now()->subDays(5),
                'handed_over_by' => $owner?->id,
                'handed_over_note' => 'Передано владельцу по итогам недели',
            ]);
    }

    /**
     * Грязный вес норм (ТЗ, Блок 3): у овощей и мяса, которые чистят,
     * закупать надо больше, чем закладывается в блюдо.
     */
    private function seedWastePercents(Company $company): void
    {
        // Отход при чистке по группам продуктов — ориентиры кухни.
        $waste = [
            'Картофель' => 25, 'Морковь' => 20, 'Лук репчатый' => 16, 'Свекла' => 20,
            'Капуста' => 20, 'Помидоры' => 5, 'Огурцы' => 5, 'Перец болгарский' => 25,
            'Чеснок' => 22, 'Баклажаны' => 10, 'Цукини' => 12, 'Зелень' => 26,
            'Лимоны' => 10, 'Яблоки' => 12, 'Говядина' => 12, 'Конина' => 14,
            'Баранина' => 14, 'Курица' => 15, 'Лосось охлажденный' => 30,
        ];

        foreach ($waste as $name => $percent) {
            $products = InventoryProduct::where('company_id', $company->id)
                ->where('name', 'like', "%{$name}%")
                ->pluck('id');

            if ($products->isNotEmpty()) {
                RecipeItem::whereIn('product_id', $products)->update(['waste_percent' => $percent]);
            }
        }
    }

    /** История цен: владелец обновлял прайс по чекам поставщика. */
    private function seedPriceHistory(Company $company, ?User $owner): void
    {
        $products = InventoryProduct::where('company_id', $company->id)
            ->where('is_active', true)
            ->inRandomOrder()
            ->limit(20)
            ->get();

        foreach ($products as $product) {
            $current = (float) $product->avg_price;
            if ($current <= 0) {
                continue;
            }

            // Три правки за последние полгода: цены монотонно ползут вверх —
            // владелец должен видеть, что именно подорожало.
            $steps = [mt_rand(3, 9) / 100, mt_rand(3, 9) / 100, mt_rand(3, 9) / 100];
            $start = $current;
            foreach ($steps as $step) {
                $start = $start / (1 + $step);
            }

            $price = round($start, 4);
            foreach ([150, 90, 30] as $i => $daysAgo) {
                $next = $daysAgo === 30 ? $current : round($price * (1 + $steps[$i]), 4);

                ProductPriceHistory::create([
                    'company_id' => $company->id,
                    'product_id' => $product->id,
                    'supplier_id' => $product->preferred_supplier_id,
                    'price' => $next,
                    'previous_price' => $price,
                    'effective_date' => now()->subDays($daysAgo)->toDateString(),
                    'source' => 'owner',
                    'note' => 'По чеку поставщика',
                    'created_by' => $owner?->id,
                ]);

                $price = $next;
            }
        }
    }

    /** Таргет: расход по каналам за последние месяцы (ТЗ, Этап 1). */
    private function seedAdCampaigns(Company $company, ?User $owner, $restaurants): void
    {
        for ($m = 5; $m >= 0; $m--) {
            $from = now()->subMonthsNoOverflow($m)->startOfMonth();
            $to = $from->copy()->endOfMonth();

            foreach ([
                ['instagram', 'Instagram — той и свадьбы', mt_rand(180, 320) * 1000],
                ['facebook', 'Facebook — поминальные обеды', mt_rand(40, 90) * 1000],
                ['2gis', '2ГИС — приоритетное размещение', mt_rand(25, 45) * 1000],
            ] as [$channel, $name, $spend]) {
                AdCampaign::create([
                    'company_id' => $company->id,
                    'restaurant_id' => null,
                    'channel' => $channel,
                    'name' => $name.' · '.$from->translatedFormat('F Y'),
                    'date_from' => $from->toDateString(),
                    'date_to' => $to->toDateString(),
                    'spend' => $spend,
                    'reach' => $channel === '2gis' ? null : mt_rand(20000, 90000),
                    'clicks' => $channel === '2gis' ? null : mt_rand(400, 2200),
                    'created_by' => $owner?->id,
                ]);
            }
        }
    }

    /** Поручения владельца администраторам. */
    private function seedTasks(Company $company, ?User $owner, $restaurants): void
    {
        $admins = User::where('company_id', $company->id)->where('role', 'ADMIN')->with('restaurants')->get();

        $templates = [
            ['Собрать предоплату по банкетам следующей недели', 'Пройтись по списку в панели «Задатки и оплаты» и закрыть все красные строки.', 'HIGH', 2, 'OPEN'],
            ['Сдать наличные по банкетам за неделю', 'Все задатки и финальные платежи наличными — передать лично, отметить в панели.', 'HIGH', 1, 'OPEN'],
            ['Пересчитать остатки алкоголя и пустых бутылок', 'Сверить принятое от клиентов с возвратом, отчитаться по расхождениям.', 'NORMAL', 5, 'IN_PROGRESS'],
            ['Обновить состав сезонного меню', 'Согласовать с шефом замену летних салатов и передать граммовки на утверждение.', 'NORMAL', 14, 'OPEN'],
            ['Прозвонить официантов из черного списка выходов', 'Кто согласился и не вышел за последний месяц — выяснить причину, обновить статусы.', 'LOW', 10, 'OPEN'],
            ['Проверить готовность аппаратуры к субботнему тою', 'Свет, звук, LED-экран — прогон за день до банкета.', 'HIGH', 3, 'DONE'],
        ];

        foreach ($admins as $i => $admin) {
            $restaurantId = $admin->restaurants->first()?->id;

            foreach ($templates as $j => [$title, $description, $priority, $inDays, $status]) {
                if (($i + $j) % 2 === 1 && $status !== 'OPEN') {
                    continue;
                }

                AdminTask::create([
                    'company_id' => $company->id,
                    'restaurant_id' => $restaurantId,
                    'title' => $title,
                    'description' => $description,
                    'priority' => $priority,
                    'status' => $status,
                    // Одна задача намеренно просрочена — чтобы панель показывала красное.
                    'due_date' => ($i === 0 && $j === 0)
                        ? now()->subDays(2)->toDateString()
                        : now()->addDays($inDays)->toDateString(),
                    'assigned_to' => $admin->id,
                    'created_by' => $owner?->id,
                    'result_note' => $status === 'DONE' ? 'Проверено, аппаратура исправна.' : null,
                    'completed_at' => $status === 'DONE' ? now()->subDay() : null,
                ]);
            }
        }
    }

    /**
     * Тот самый случай из ТЗ: клиент дал только задаток и пропал, а закуп
     * и подготовка уже сделаны — убыток по вине администратора.
     */
    private function seedAdminFaultCase(Company $company, ?User $owner): void
    {
        $booking = EventBooking::with('payments')
            ->where('company_id', $company->id)
            ->where('status', 'CANCELLED')
            ->orderByDesc('date')
            ->first();

        if (! $booking) {
            return;
        }

        $booking->update([
            'admin_fault' => true,
            'admin_fault_note' => 'Закуп и подготовка зала сделаны до получения 50% предоплаты. '
                .'Клиент перестал отвечать за 2 дня до банкета, из денег — только задаток.',
            'admin_fault_loss' => 185000,
            'admin_fault_user_id' => $booking->manager_id,
            'purchase_done_at' => $booking->date?->copy()->subDays(3)->toDateString(),
        ]);
    }
}
