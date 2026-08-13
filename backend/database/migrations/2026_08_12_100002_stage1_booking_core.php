<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Stage 1 (банкетная платформа): ядро бронирования.
 *
 * - Календарь: точность до минут (шаг 30), длительность в минутах.
 * - Оплата за место: места = гости + подиум, снапшот цены за место.
 * - Скидка — отдельная строка с причиной и автором (§5.10).
 * - Источник заявки (§4 Lead) и связанные брони одного клиента (§5.1).
 * - Фазы платежей: депозит → закупочный → финальный, метод нал/терминал (§5.3).
 * - Лист ожидания на занятые даты (§5.2).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('restaurants', function (Blueprint $table) {
            $table->unsignedTinyInteger('seats_per_table')->default(12)->after('capacity');
            $table->string('gis_url')->nullable()->after('email');
        });

        Schema::table('event_spaces', function (Blueprint $table) {
            $table->unsignedSmallInteger('tables_count')->nullable()->after('minimum_guests');
        });

        Schema::table('event_bookings', function (Blueprint $table) {
            $table->unsignedSmallInteger('duration_minutes')->nullable()->after('duration_hours');
            // Места оплачиваются по заявленному количеству, не по факту явки (§5.4).
            $table->unsignedSmallInteger('seats')->nullable()->after('guests');
            $table->unsignedTinyInteger('podium_seats')->default(0)->after('seats');
            $table->decimal('price_per_seat', 12, 2)->nullable()->after('podium_seats');
            $table->decimal('discount_amount', 12, 2)->default(0)->after('agreed_amount');
            $table->decimal('discount_percent', 5, 2)->nullable()->after('discount_amount');
            $table->string('discount_reason', 300)->nullable()->after('discount_percent');
            $table->foreignId('discount_by')->nullable()->after('discount_reason')->constrained('users')->nullOnDelete();
            $table->string('source', 30)->nullable()->after('event_type');
            $table->uuid('related_group_id')->nullable()->after('source');
            $table->string('cancelled_reason', 300)->nullable()->after('status');
            $table->index('related_group_id');
        });

        DB::table('event_bookings')->update([
            'duration_minutes' => DB::raw('duration_hours * 60'),
            'seats' => DB::raw('guests'),
        ]);

        Schema::table('event_payments', function (Blueprint $table) {
            // deposit | purchasing | final | refund — фаза хранится в type.
            $table->string('method', 10)->default('cash')->after('amount'); // cash | card
        });

        Schema::create('waitlist_entries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('event_space_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->date('date');
            $table->time('desired_start')->nullable();
            $table->time('desired_end')->nullable();
            $table->unsignedInteger('guests')->default(0);
            $table->string('note', 500)->nullable();
            $table->string('status', 16)->default('WAITING'); // WAITING | NOTIFIED | CONVERTED | CANCELLED
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['restaurant_id', 'date', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('waitlist_entries');
        Schema::table('event_payments', fn (Blueprint $t) => $t->dropColumn('method'));
        Schema::table('event_bookings', function (Blueprint $table) {
            $table->dropConstrainedForeignId('discount_by');
            $table->dropIndex(['related_group_id']);
            $table->dropColumn([
                'duration_minutes', 'seats', 'podium_seats', 'price_per_seat',
                'discount_amount', 'discount_percent', 'discount_reason',
                'source', 'related_group_id', 'cancelled_reason',
            ]);
        });
        Schema::table('event_spaces', fn (Blueprint $t) => $t->dropColumn('tables_count'));
        Schema::table('restaurants', fn (Blueprint $t) => $t->dropColumn(['seats_per_table', 'gis_url']));
    }
};
