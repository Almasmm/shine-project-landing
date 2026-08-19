<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Подготовка к учёту по потреблению (см. App\Support\LedgerEvent).
 *
 * Одна строка транзакции до сих пор всегда била и по прибыли, и по кассе
 * сразу — стать «только начислением» или «только движением денег» она не
 * могла. Отсюда и учёт продуктов по оплате: другого способа записать
 * платёж поставщику просто не было.
 *
 * Миграция аддитивная и поведение не меняет: значения по умолчанию
 * повторяют то, как всё работает сейчас — операция признаётся в обеих
 * сторонах. Разводить их начнут следующие коммиты, событие за событием.
 *
 * banquet_reports.basis помечает, по какой модели посчитан отчёт. История
 * до даты отсечки не пересчитывается: восстановить выдачи продуктов на
 * прошедшие банкеты неоткуда, они не велись. Поэтому старые отчёты
 * остаются как есть и честно подписаны.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            // Признанное событие из LedgerEvent::RECOGNITION — там же ответ,
            // что это, когда возникает и какой датой пишется.
            $table->string('ledger_event', 40)->nullable()->after('type');
            // Признаки выставляются только через LedgerEvent::flags().
            $table->boolean('affects_pnl')->default(true)->after('ledger_event');
            $table->boolean('affects_cash')->default(true)->after('affects_pnl');

            $table->index(['company_id', 'affects_pnl', 'date']);
            $table->index(['company_id', 'affects_cash', 'paid_date']);
        });

        Schema::table('banquet_reports', function (Blueprint $table) {
            // payment — расход признавался по оплате (старая база),
            // consumption — по потреблению (после даты отсечки).
            $table->string('basis', 20)->default('payment')->after('status');
        });
    }

    public function down(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->dropIndex(['company_id', 'affects_pnl', 'date']);
            $table->dropIndex(['company_id', 'affects_cash', 'paid_date']);
            $table->dropColumn(['ledger_event', 'affects_pnl', 'affects_cash']);
        });

        Schema::table('banquet_reports', function (Blueprint $table) {
            $table->dropColumn('basis');
        });
    }
};
