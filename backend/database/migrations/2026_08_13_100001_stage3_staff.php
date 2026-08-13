<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Stage 3 (банкетная платформа): персонал.
 *
 * - Официанты (§5.8): без аккаунтов, ставка за стол, статусы
 *   постоянный/разовый/черный список. Один официант — один стол на весь
 *   банкет; подиум — доп. назначение с отдельной оплатой.
 * - Смены: назначение столов, явка/неявка (главная боль оператора),
 *   премия/штраф, снапшот ставки, выплата.
 * - Ставки поваров (§5.9): за гостя, меняются во времени — история,
 *   никогда не хардкод.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('waiters', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_id')->nullable()->constrained()->nullOnDelete();
            $table->string('name', 120);
            $table->string('phone', 40);
            $table->string('status', 16)->default('REGULAR'); // REGULAR | OCCASIONAL | BLACKLISTED
            $table->decimal('rate_per_table', 12, 2)->default(0);
            $table->decimal('podium_rate', 12, 2)->default(0); // доплата за подиум
            $table->string('note', 500)->nullable();
            $table->softDeletes();
            $table->timestamps();
            $table->index(['company_id', 'restaurant_id', 'status']);
        });

        Schema::create('waiter_shifts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('event_booking_id')->constrained()->cascadeOnDelete();
            $table->foreignId('waiter_id')->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('tables_assigned')->default(1);
            $table->boolean('serves_podium')->default(false);
            $table->string('attendance', 10)->default('PLANNED'); // PLANNED | SHOWED | NO_SHOW
            // Снапшоты ставок на момент назначения: смена ставки официанта
            // позже не меняет уже сыгранные банкеты.
            $table->decimal('rate_per_table', 12, 2)->default(0);
            $table->decimal('podium_pay', 12, 2)->default(0);
            $table->decimal('bonus', 12, 2)->default(0);
            $table->decimal('penalty', 12, 2)->default(0);
            $table->decimal('payment', 12, 2)->default(0);
            $table->string('note', 300)->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->foreignId('transaction_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();
            $table->unique(['event_booking_id', 'waiter_id']);
            $table->index(['waiter_id', 'attendance']);
            $table->index(['company_id', 'paid_at']);
        });

        Schema::create('cook_rates', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_id')->nullable()->constrained()->cascadeOnDelete();
            $table->decimal('rate_per_guest', 12, 2);
            $table->date('valid_from');
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['company_id', 'restaurant_id', 'valid_from']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('cook_rates');
        Schema::dropIfExists('waiter_shifts');
        Schema::dropIfExists('waiters');
    }
};
