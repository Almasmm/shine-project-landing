<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Имущество: каталог, остатки и штучные единицы (§12.2 ТЗ).
 *
 * Прежняя таблица assets отвечала сразу на три вопроса и ни на один
 * толком: что это, где это и сколько. «Бокал для шампанского» лежал
 * тремя строками — по одной на ресторан, — поэтому «сколько бокалов
 * в сети» не спрашивалось вовсе.
 *
 * Хуже было со штучным. Количественная модель позволяла записать
 * «LED-экран 3×2 — 1 шт, бой 9»: один экран, девять боёв, и он всё ещё
 * на месте. Для тарелок «618 шт, бой 7» осмысленно, для экрана — нет.
 *
 * Разводим природы учёта:
 *
 *   assets       — каталог типов: что это и сколько стоит замена;
 *   asset_stocks — остатки количественных позиций по ресторанам;
 *   asset_units  — штучные позиции: инвентарный номер, состояние, место.
 *
 * Посуда, текстиль, мебель и расходная техника остаются количественными:
 * штучный учёт того, что никто не нумерует, создаёт работу без пользы.
 * Тип помечается штучным осознанно, в панели.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('asset_stocks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('asset_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('quantity')->default(0);
            $table->unsignedInteger('broken_quantity')->default(0);
            $table->timestamps();

            $table->unique(['asset_id', 'restaurant_id']);
        });

        Schema::create('asset_units', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            // Тип из каталога: «LED-экран 3×2». Единица — конкретный экран.
            $table->foreignId('asset_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_id')->nullable()->constrained()->nullOnDelete();
            $table->string('inventory_number', 60);
            // Износ — факт, который фиксирует администратор, а не формула:
            // нормы естественного боя заказчик отменил (ответ на Н24).
            $table->string('condition', 20)->default('WORKING');
            $table->string('note', 500)->nullable();
            $table->date('decommissioned_at')->nullable();
            $table->timestamps();

            $table->unique(['company_id', 'inventory_number']);
            $table->index(['asset_id', 'restaurant_id']);
            $table->index(['company_id', 'condition']);
        });

        Schema::table('assets', function (Blueprint $table) {
            // bulk — считаем количеством, unit — ведём поштучно.
            $table->string('tracking', 10)->default('bulk')->after('category');
        });

        Schema::table('asset_breakages', function (Blueprint $table) {
            // Бой штучной позиции — смена состояния конкретной единицы,
            // а не декремент количества.
            $table->foreignId('asset_unit_id')->nullable()->after('asset_id')
                ->constrained()->nullOnDelete();
        });

        $this->collapseDuplicates();

        Schema::table('assets', function (Blueprint $table) {
            $table->dropConstrainedForeignId('restaurant_id');
            $table->dropColumn(['quantity', 'broken_quantity']);
        });
    }

    public function down(): void
    {
        Schema::table('assets', function (Blueprint $table) {
            $table->foreignId('restaurant_id')->nullable()->after('company_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('quantity')->default(0)->after('tracking');
            $table->unsignedInteger('broken_quantity')->default(0)->after('quantity');
        });

        // Возвращаем остатки в каталог: по одной строке на ресторан взять
        // нельзя, поэтому схлопываем в суммарное количество по сети.
        foreach (DB::table('asset_stocks')->get()->groupBy('asset_id') as $assetId => $rows) {
            DB::table('assets')->where('id', $assetId)->update([
                'restaurant_id' => $rows->first()->restaurant_id,
                'quantity' => $rows->sum('quantity'),
                'broken_quantity' => $rows->sum('broken_quantity'),
            ]);
        }

        Schema::table('asset_breakages', function (Blueprint $table) {
            $table->dropConstrainedForeignId('asset_unit_id');
        });

        Schema::table('assets', function (Blueprint $table) {
            $table->dropColumn('tracking');
        });

        Schema::dropIfExists('asset_units');
        Schema::dropIfExists('asset_stocks');
    }

    /**
     * Одна позиция каталога вместо трёх одинаковых строк по ресторанам;
     * количества уезжают в остатки, бой по каждому ресторану сохраняется.
     */
    private function collapseDuplicates(): void
    {
        $groups = DB::table('assets')
            ->whereNull('deleted_at')
            ->orderBy('id')
            ->get()
            ->groupBy(fn ($a) => $a->company_id.'|'.$a->name.'|'.$a->category);

        foreach ($groups as $rows) {
            $keep = $rows->first();

            foreach ($rows as $row) {
                if ($row->restaurant_id) {
                    DB::table('asset_stocks')->updateOrInsert(
                        ['asset_id' => $keep->id, 'restaurant_id' => $row->restaurant_id],
                        [
                            'quantity' => $row->quantity,
                            'broken_quantity' => $row->broken_quantity,
                            'created_at' => now(),
                            'updated_at' => now(),
                        ]
                    );
                }

                if ($row->id !== $keep->id) {
                    // Журнал боя ведёт на позицию каталога, а не на дубль.
                    DB::table('asset_breakages')->where('asset_id', $row->id)
                        ->update(['asset_id' => $keep->id]);
                    DB::table('assets')->where('id', $row->id)->delete();
                }
            }
        }
    }
};
