<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Stage 5 (банкетная платформа): товары клиента и имущество.
 *
 * - Товары клиента (§5.7): отдельная книга учета — мясо, алкоголь, напитки,
 *   расходники. Никогда не входят в себестоимость ресторана. Мясо и алкоголь
 *   под счет при приемке и возврате; пустые бутылки фиксируются.
 * - Имущество (§4 Inventory): посуда, текстиль, мебель, техника. Бой и износ,
 *   штраф клиенту за бой — доп. начислением в отчет банкета.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('client_goods', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('event_booking_id')->constrained()->cascadeOnDelete();
            $table->string('name', 160);
            $table->string('category', 20)->default('other'); // meat | alcohol | drinks | supplies | other
            $table->decimal('quantity', 12, 3);
            $table->string('unit', 20)->default('шт');
            // Мясо и алкоголь принимает и выдает один назначенный человек, под счет.
            $table->boolean('is_counted')->default(false);
            $table->string('handed_over_by', 120)->nullable(); // кто передал со стороны клиента
            $table->foreignId('accepted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->date('planned_for')->nullable();   // когда привезут (для напоминания)
            $table->timestamp('received_at')->nullable();
            $table->decimal('returned_quantity', 12, 3)->default(0);
            $table->timestamp('returned_at')->nullable();
            $table->unsignedInteger('empty_bottles')->nullable(); // алкоголь: пустая тара
            $table->boolean('moved_to_stock')->default(false);    // забытое — в общий склад
            $table->string('note', 300)->nullable();
            $table->timestamps();
            $table->index(['event_booking_id']);
            $table->index(['company_id', 'planned_for']);
        });

        Schema::create('assets', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_id')->constrained()->cascadeOnDelete();
            $table->string('name', 160);
            $table->string('category', 30)->default('dishware'); // dishware | textile | furniture | equipment | electronics
            $table->unsignedInteger('quantity')->default(0);
            $table->unsignedInteger('broken_quantity')->default(0); // накопленный бой/износ
            $table->decimal('replacement_cost', 12, 2)->default(0); // ориентир для штрафа
            $table->string('note', 300)->nullable();
            $table->softDeletes();
            $table->timestamps();
            $table->index(['restaurant_id', 'category']);
        });

        Schema::create('asset_breakages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('asset_id')->constrained()->cascadeOnDelete();
            $table->foreignId('event_booking_id')->nullable()->constrained()->nullOnDelete();
            $table->unsignedInteger('quantity');
            $table->boolean('charge_client')->default(false);
            $table->decimal('penalty_amount', 12, 2)->default(0);
            $table->string('note', 300)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['event_booking_id']);
        });

        // Штрафы за бой и прочие доп. начисления — отдельная строка выручки отчета.
        Schema::table('banquet_reports', function (Blueprint $table) {
            $table->decimal('penalties_total', 14, 2)->default(0)->after('revenue_extra');
        });
    }

    public function down(): void
    {
        Schema::table('banquet_reports', fn (Blueprint $t) => $t->dropColumn('penalties_total'));
        Schema::dropIfExists('asset_breakages');
        Schema::dropIfExists('assets');
        Schema::dropIfExists('client_goods');
    }
};
