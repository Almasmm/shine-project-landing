<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Начисление не проходит через счёт.
 *
 * Себестоимость продуктов и начисление персоналу возникают в момент
 * потребления, деньгами при этом никто не двигает — они ушли раньше
 * (поставщику) или уйдут позже (по ведомости). Требовать для таких строк
 * счёт значит подсовывать ложный: касса ресторана в этой операции
 * не участвует.
 *
 * Поэтому account_id становится необязательным. Для операций с деньгами
 * он по-прежнему обязателен — это проверяется на входе в API, а не
 * схемой: у схемы нет способа отличить одно от другого.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->foreignId('account_id')->nullable()->change();
        });
    }

    public function down(): void
    {
        // Строки начислений счёта не имеют — вернуть NOT NULL можно только
        // после их удаления, иначе откат упрётся в существующие данные.
        \Illuminate\Support\Facades\DB::table('transactions')->whereNull('account_id')->delete();

        Schema::table('transactions', function (Blueprint $table) {
            $table->foreignId('account_id')->nullable(false)->change();
        });
    }
};
