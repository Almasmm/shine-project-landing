<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Фаза 6 (доводка по ТЗ): услуги (§4 Service).
 *
 * Допы к банкету: оборудование (свет, звук, LED-экран), оформление зала,
 * фуршетный стол, детский стол, доп. сервировка (за человека),
 * 10% сервисный сбор (процентом от счета — в кассу ресторана, §5.9).
 *
 * Привязка к брони снапшотит имя/тип/цену: смена прайса услуг никогда
 * не пересчитывает существующие брони.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('services', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_id')->nullable()->constrained()->cascadeOnDelete(); // null — вся сеть
            $table->string('name', 160);
            $table->string('type', 12)->default('fixed'); // fixed | per_person | percent
            $table->decimal('price', 12, 2); // сумма, цена за место или процент
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('sort_order')->default(0);
            $table->softDeletes();
            $table->timestamps();
            $table->index(['company_id', 'restaurant_id', 'is_active']);
        });

        Schema::create('event_booking_services', function (Blueprint $table) {
            $table->id();
            $table->foreignId('event_booking_id')->constrained()->cascadeOnDelete();
            $table->foreignId('service_id')->nullable()->constrained()->nullOnDelete();
            // Снапшоты на момент привязки — история не дрейфует.
            $table->string('name', 160);
            $table->string('type', 12);
            $table->decimal('price', 12, 2);
            $table->unsignedSmallInteger('quantity')->default(1);
            $table->timestamps();
            $table->index(['event_booking_id']);
        });

        // Выручка от услуг — отдельная строка отчета банкета.
        Schema::table('banquet_reports', function (Blueprint $table) {
            $table->decimal('revenue_services', 14, 2)->default(0)->after('revenue_menu');
        });
    }

    public function down(): void
    {
        Schema::table('banquet_reports', fn (Blueprint $t) => $t->dropColumn('revenue_services'));
        Schema::dropIfExists('event_booking_services');
        Schema::dropIfExists('services');
    }
};
