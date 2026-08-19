<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Отдельная дата отмены брони.
 *
 * Удержанный задаток (§7.2 ТЗ) — доход датой отмены: мероприятия не было,
 * и привязывать его к дате, которой не случилось, нельзя. Сначала эта
 * дата бралась из updated_at, но такой носитель ненадёжен: администратор
 * через месяц допишет комментарий к отменённой броне — и доход переедет
 * в другой месяц, задним числом изменив уже закрытую отчётность.
 *
 * Бэкфилл для существующих отмен идёт из updated_at: лучшего источника
 * нет, а на демо-данных это безразлично.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('event_bookings', function (Blueprint $table) {
            $table->timestamp('cancelled_at')->nullable()->after('cancelled_reason');
            $table->index(['company_id', 'cancelled_at']);
        });

        DB::table('event_bookings')
            ->whereIn('status', ['CANCELLED', 'LOST'])
            ->whereNull('cancelled_at')
            ->update(['cancelled_at' => DB::raw('updated_at')]);
    }

    public function down(): void
    {
        Schema::table('event_bookings', function (Blueprint $table) {
            $table->dropIndex(['company_id', 'cancelled_at']);
            $table->dropColumn('cancelled_at');
        });
    }
};
