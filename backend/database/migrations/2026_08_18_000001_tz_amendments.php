<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Правки по новому ТЗ «Бизнес-процессы сети банкетных ресторанов».
 *
 * 1. Задачи владельца администратору (раздел «Нужно сделать такой панель для
 *    администратора где ставятся задачи от хозяина ресторана»).
 * 2. Контроль задатков/предоплат: передача наличных владельцу и жесткое
 *    напоминание за 2 недели («Администратор забывает взять предоплату…
 *    или берет и забывает отдавать хозяину эти деньги»).
 * 3. Убыток по вине администратора: закуп сделан без 50% предоплаты,
 *    клиент пропал (§ «Это уже явный пример убытка — расхода для ресторана
 *    из-за косяка администратора. Это все детально должно отображаться в панеле»).
 * 4. Раздельная вместимость зала: поминки (Ас) и банкет (§3).
 * 5. Грязный вес в нормах (§Блок 3: «чистыми 800 граммов на стол, но
 *    с учетом грязного веса это 1 килограмм»).
 * 6. Цены поставщика вводит владелец с истории («чек от поставщиков
 *    отправляется хозяину и хозяин сразу пишет и обновляет цены»).
 * 7. Сервисный сбор 10 000 ₸: обязателен, невозвратный, покрывает бой (§Этап 7).
 * 8. Фуршет в подарок: услуга с нулевой ценой, продукты и повар — от ресторана (§5.3).
 * 9. Аналитика по таргету: рекламные кампании Instagram/Facebook (§Этап 1).
 */
return new class extends Migration
{
    public function up(): void
    {
        // 1. Задачи от владельца администратору.
        Schema::create('admin_tasks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_id')->nullable()->constrained()->cascadeOnDelete();
            $table->foreignId('event_booking_id')->nullable()->constrained()->nullOnDelete();
            $table->string('title', 200);
            $table->string('description', 2000)->nullable();
            $table->string('priority', 10)->default('NORMAL');   // LOW | NORMAL | HIGH
            $table->string('status', 12)->default('OPEN');       // OPEN | IN_PROGRESS | DONE | CANCELLED
            $table->date('due_date')->nullable();
            $table->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('result_note', 1000)->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();
            $table->index(['company_id', 'status']);
            $table->index(['assigned_to', 'status']);
            $table->index(['restaurant_id', 'due_date']);
        });

        // 2. Деньги на руках администратора: передача владельцу.
        Schema::table('event_payments', function (Blueprint $table) {
            $table->timestamp('handed_over_at')->nullable()->after('created_by');
            $table->foreignId('handed_over_by')->nullable()->after('handed_over_at')->constrained('users')->nullOnDelete();
            $table->string('handed_over_note', 300)->nullable()->after('handed_over_by');
        });

        // 3. Убыток по вине администратора + фиксация числа гостей.
        Schema::table('event_bookings', function (Blueprint $table) {
            $table->boolean('admin_fault')->default(false)->after('cancelled_reason');
            $table->string('admin_fault_note', 500)->nullable()->after('admin_fault');
            $table->decimal('admin_fault_loss', 14, 2)->default(0)->after('admin_fault_note');
            $table->foreignId('admin_fault_user_id')->nullable()->after('admin_fault_loss')->constrained('users')->nullOnDelete();
            // Закуп уже сделан — с этого момента расходы невозвратны.
            $table->date('purchase_done_at')->nullable()->after('admin_fault_user_id');
            $table->timestamp('guests_locked_at')->nullable()->after('purchase_done_at');
        });

        // 4. Вместимость зала отдельно под поминки (Ас) и под банкет.
        Schema::table('event_spaces', function (Blueprint $table) {
            $table->unsignedSmallInteger('capacity_memorial')->nullable()->after('capacity');
            $table->unsignedSmallInteger('capacity_banquet')->nullable()->after('capacity_memorial');
        });
        // По умолчанию оба лимита равны общей вместимости — поведение не меняется,
        // пока владелец не заполнит раздельные значения.
        DB::table('event_spaces')->update([
            'capacity_memorial' => DB::raw('capacity'),
            'capacity_banquet' => DB::raw('capacity'),
        ]);

        // 5. Грязный вес: норма вводится чистым весом, закуп — с учетом отхода.
        Schema::table('recipe_items', function (Blueprint $table) {
            $table->decimal('waste_percent', 5, 2)->default(0)->after('quantity');
        });

        // 6. История закупочных цен: владелец вводит цену по чеку поставщика.
        Schema::create('product_price_history', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->constrained('inventory_products')->cascadeOnDelete();
            $table->foreignId('supplier_id')->nullable()->constrained()->nullOnDelete();
            $table->decimal('price', 12, 4);
            $table->decimal('previous_price', 12, 4)->nullable();
            $table->date('effective_date');
            $table->string('source', 12)->default('owner'); // owner | receipt
            $table->string('note', 300)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['company_id', 'product_id', 'effective_date']);
        });

        // 7 + 8. Обязательный сервисный сбор и подарочные услуги.
        Schema::table('services', function (Blueprint $table) {
            $table->boolean('is_mandatory')->default(false)->after('is_active');
            $table->boolean('covers_damage')->default(false)->after('is_mandatory'); // сервисный сбор покрывает бой
            $table->boolean('is_refundable')->default(true)->after('covers_damage');
        });
        Schema::table('event_booking_services', function (Blueprint $table) {
            // Фуршет «в подарок»: клиент не платит, продукты и повар — расход ресторана.
            $table->boolean('is_gift')->default(false)->after('quantity');
            $table->decimal('gift_cost', 12, 2)->default(0)->after('is_gift');
            // Снапшот: эта строка — сервисный сбор, покрывающий бой имущества.
            $table->boolean('covers_damage')->default(false)->after('gift_cost');
        });

        // 9. Рекламные кампании (таргет) — стоимость лида и возврат на рекламу.
        Schema::create('ad_campaigns', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_id')->nullable()->constrained()->cascadeOnDelete();
            $table->string('channel', 20); // instagram | facebook | 2gis | other
            $table->string('name', 160);
            $table->date('date_from');
            $table->date('date_to');
            $table->decimal('spend', 14, 2)->default(0);
            $table->unsignedInteger('reach')->nullable();
            $table->unsignedInteger('clicks')->nullable();
            $table->string('note', 300)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['company_id', 'channel', 'date_from']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ad_campaigns');
        Schema::table('event_booking_services', fn (Blueprint $t) => $t->dropColumn(['is_gift', 'gift_cost', 'covers_damage']));
        Schema::table('services', fn (Blueprint $t) => $t->dropColumn(['is_mandatory', 'covers_damage', 'is_refundable']));
        Schema::dropIfExists('product_price_history');
        Schema::table('recipe_items', fn (Blueprint $t) => $t->dropColumn('waste_percent'));
        Schema::table('event_spaces', fn (Blueprint $t) => $t->dropColumn(['capacity_memorial', 'capacity_banquet']));
        Schema::table('event_bookings', function (Blueprint $table) {
            $table->dropConstrainedForeignId('admin_fault_user_id');
            $table->dropColumn(['admin_fault', 'admin_fault_note', 'admin_fault_loss', 'purchase_done_at', 'guests_locked_at']);
        });
        Schema::table('event_payments', function (Blueprint $table) {
            $table->dropConstrainedForeignId('handed_over_by');
            $table->dropColumn(['handed_over_at', 'handed_over_note']);
        });
        Schema::dropIfExists('admin_tasks');
    }
};
