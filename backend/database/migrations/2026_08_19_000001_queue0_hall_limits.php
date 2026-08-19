<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Очередь 0, §3 ТЗ: границы зала зависят от типа мероприятия.
 *
 * У зала не одна вместимость, а две — под Ас и под банкет, и у части залов
 * есть нижняя граница, тоже своя для каждого типа (Qurmet Большой:
 * банкет от 84, у Ас нижней границы нет).
 *
 * Ключевое изменение семантики: NULL в capacity_memorial / capacity_banquet
 * теперь означает «зал не принимает этот тип мероприятия», а не «возьми
 * общую вместимость». Караоке-зал Absent закрыт под Ас именно так —
 * отсутствием вместимости, а не нулём: зал не предлагается при подборе
 * под поминки и нигде не выглядит как зал на 0 человек.
 *
 * Чтобы смена семантики не закрыла уже заведенные залы, оба потолка
 * бэкфилятся из общей вместимости там, где они пустые.
 */
return new class extends Migration
{
    /**
     * Залы сети по таблице §3 финального ТЗ.
     * [ресторан, старое имя (для переименования), новое имя, Ас, банкет, мин. Ас, мин. банкет]
     * null во вместимости = зал не работает под этот тип.
     */
    private const HALLS = [
        ['absent', 'Большой зал', 'Большой зал', 600, 360, null, null],
        ['absent', 'Малый зал', 'Малый зал', 84, 60, 36, 36],
        ['absent', null, 'Караоке зал', null, 40, null, null],
        ['diamond', 'Big', 'Большой зал', 220, 160, null, null],
        ['diamond', 'Gold', 'Golden', null, 40, null, 24],
        ['diamond', 'Silver', 'Silver', null, 35, null, 18],
        ['qurmet', 'Той залы', 'Большой зал', 300, 180, null, 84],
        ['qurmet', 'Кіші зал', 'Малый зал', null, 60, null, 24],
    ];

    public function up(): void
    {
        Schema::table('event_spaces', function (Blueprint $table) {
            // Нижняя граница своя для каждого типа: NULL = нижней границы нет.
            $table->unsignedSmallInteger('min_guests_memorial')->nullable()->after('minimum_guests');
            $table->unsignedSmallInteger('min_guests_banquet')->nullable()->after('min_guests_memorial');
        });

        // Пустые потолки до этой миграции значили «как общая вместимость».
        // Переносим их в явные значения, иначе смена семантики закроет залы.
        DB::table('event_spaces')->whereNull('capacity_memorial')->update([
            'capacity_memorial' => DB::raw('capacity'),
        ]);
        DB::table('event_spaces')->whereNull('capacity_banquet')->update([
            'capacity_banquet' => DB::raw('capacity'),
        ]);
        DB::table('event_spaces')->where('minimum_guests', '>', 0)->update([
            'min_guests_memorial' => DB::raw('minimum_guests'),
            'min_guests_banquet' => DB::raw('minimum_guests'),
        ]);

        $this->applyTzHalls();
    }

    public function down(): void
    {
        Schema::table('event_spaces', function (Blueprint $table) {
            $table->dropColumn(['min_guests_memorial', 'min_guests_banquet']);
        });
    }

    /**
     * Приводит залы сети к таблице ТЗ. Идемпотентно и безопасно на пустой
     * базе: чего нет — то пропускается, Караоке-зал досоздается.
     */
    private function applyTzHalls(): void
    {
        foreach (self::HALLS as [$slug, $oldName, $name, $capAs, $capBanquet, $minAs, $minBanquet]) {
            $restaurantId = DB::table('restaurants')->where('slug', $slug)->value('id');
            if (! $restaurantId) {
                continue;
            }

            $seatsPerTable = max((int) DB::table('restaurants')->where('id', $restaurantId)->value('seats_per_table'), 1);

            // Общий минимум — нижняя граница среди тех типов, которые зал
            // реально принимает. У банкетного Golden это 24, а не 0 «за Ас»,
            // под который зал закрыт.
            $applicableMinimums = array_filter([
                $capAs !== null ? (int) $minAs : null,
                $capBanquet !== null ? (int) $minBanquet : null,
            ], fn ($v) => $v !== null);

            $attributes = [
                'capacity' => max((int) $capAs, (int) $capBanquet),
                'capacity_memorial' => $capAs,
                'capacity_banquet' => $capBanquet,
                'min_guests_memorial' => $minAs,
                'min_guests_banquet' => $minBanquet,
                // Столов ставим под банкетный потолок: на Ас сажают плотнее,
                // но столы физически те же (В2, принятое умолчание).
                'tables_count' => (int) ceil(max((int) $capBanquet, 1) / $seatsPerTable),
                'minimum_guests' => $applicableMinimums ? min($applicableMinimums) : 0,
            ];

            $existingId = DB::table('event_spaces')
                ->where('restaurant_id', $restaurantId)
                ->whereIn('name', array_filter([$oldName, $name]))
                ->value('id');

            if ($existingId) {
                DB::table('event_spaces')->where('id', $existingId)->update($attributes + ['name' => $name]);

                continue;
            }

            DB::table('event_spaces')->insert($attributes + [
                'restaurant_id' => $restaurantId,
                'name' => $name,
                'is_active' => true,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        // Вместимость ресторана — потолок его самого большого зала.
        foreach (['absent' => 600, 'diamond' => 220, 'qurmet' => 300] as $slug => $capacity) {
            DB::table('restaurants')->where('slug', $slug)->update(['capacity' => $capacity]);
        }
    }
};
