<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Сдельная оплата поваров (§11.5 ТЗ): ставка за одного гостя, начисляется
 * по каждому банкету.
 *
 * До сих пор эта сумма считалась только внутри отчета банкета и никуда
 * дальше не шла: выплаты поварам не существовало ни маршрута, ни записи,
 * поэтому реальные деньги уходили, а в расходах сети их не было. Это
 * ощутимо завышало прибыль — на демо-данных повара стоят 3,65 млн ₸
 * в месяц при 25 млн ₸ всех учтенных расходов.
 *
 * Одна строка на банкет: сумма фиксируется на момент выплаты вместе со
 * ставкой и числом гостей, чтобы позднее изменение ставки не переписывало
 * историю. Уникальность по банкету делает выплату идемпотентной.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('cook_payouts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('event_booking_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('guests');
            $table->decimal('rate_per_guest', 12, 2);
            $table->decimal('amount', 14, 2);
            $table->foreignId('transaction_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamp('paid_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique('event_booking_id');
            $table->index(['company_id', 'paid_at']);
            $table->index(['restaurant_id', 'paid_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('cook_payouts');
    }
};
