<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Stage 2 (банкетная платформа): денежный контур.
 *
 * - Банкетное меню — пакет с ценой за место и составом по блюдам,
 *   версионируется (§4 Menu): смена цены/состава создает новую версию,
 *   проведенные банкеты навсегда остаются на своей версии.
 * - Отчет банкета (§5.12): draft → submitted → approved, после утверждения
 *   редактирование заблокировано, reopen только с причиной в аудит-лог.
 * - Упаковки (§5.6.7): «2 ящика колы» разворачиваются в бутылки.
 * - §7: коэффициенты потерь gross/net удаляются — нормы вводятся как
 *   фактический расход, точка.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('banquet_menus', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('description', 500)->nullable();
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('sort_order')->default(0);
            $table->softDeletes();
            $table->timestamps();
            $table->index(['restaurant_id', 'is_active']);
        });

        Schema::create('banquet_menu_versions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('banquet_menu_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('version');
            $table->decimal('price_per_seat', 12, 2);
            $table->date('valid_from')->nullable();
            $table->date('valid_to')->nullable(); // сезонность меню
            $table->string('note', 300)->nullable();
            $table->boolean('is_current')->default(true);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['banquet_menu_id', 'version']);
        });

        Schema::create('banquet_menu_version_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('banquet_menu_version_id')->constrained()->cascadeOnDelete();
            $table->foreignId('menu_item_id')->constrained()->cascadeOnDelete();
            // Обычный стол получает 2 тарелки каждого блюда, подиум — 1 (§5.5).
            $table->unsignedTinyInteger('plates_per_table')->default(2);
            $table->unsignedTinyInteger('podium_plates')->default(1);
            $table->string('provided_by', 12)->default('restaurant'); // restaurant | client
            $table->unsignedInteger('sort_order')->default(0);
            $table->timestamps();
            $table->unique(['banquet_menu_version_id', 'menu_item_id'], 'bmvi_version_item_unique');
        });

        Schema::table('event_bookings', function (Blueprint $table) {
            $table->foreignId('banquet_menu_version_id')->nullable()->after('price_per_seat')
                ->constrained('banquet_menu_versions')->nullOnDelete();
        });

        Schema::create('banquet_reports', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('event_booking_id')->unique()->constrained()->cascadeOnDelete();
            // Выручка
            $table->decimal('revenue_menu', 14, 2)->default(0);      // места × цена за место
            $table->decimal('revenue_extra', 14, 2)->default(0);     // доп. начисления (бой, доп. стулья)
            $table->decimal('discount_total', 14, 2)->default(0);
            $table->decimal('revenue_total', 14, 2)->default(0);
            // Затраты
            $table->decimal('cogs_plan', 14, 2)->default(0);         // по нормам до события
            $table->decimal('cogs_actual', 14, 2)->default(0);       // по выдачам со склада
            $table->decimal('staff_cost', 14, 2)->default(0);        // официанты/повара (ввод админа до Stage 3)
            $table->decimal('other_direct', 14, 2)->default(0);      // расходы, привязанные к банкету
            $table->decimal('allocated_fixed', 14, 2)->default(0);   // аллокация фикс. затрат месяца
            // Итоги: всегда две цифры (§5.9)
            $table->decimal('gross_margin', 14, 2)->default(0);
            $table->decimal('net_profit', 14, 2)->default(0);
            $table->string('status', 12)->default('DRAFT'); // DRAFT | SUBMITTED | APPROVED
            $table->string('note', 1000)->nullable();
            $table->foreignId('submitted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('submitted_at')->nullable();
            $table->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('approved_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['company_id', 'status']);
            $table->index(['restaurant_id', 'status']);
        });

        // Упаковки: «ящик 12 бутылок» — конвертация в базовую единицу.
        Schema::table('inventory_products', function (Blueprint $table) {
            $table->string('package_name', 40)->nullable()->after('unit');   // ящик | упаковка | мешок
            $table->decimal('units_per_package', 10, 3)->nullable()->after('package_name');
        });

        // §7: коэффициенты потерь запрещены спецификацией.
        Schema::table('recipe_items', function (Blueprint $table) {
            $table->dropColumn(['gross_quantity', 'waste_percent']);
        });
    }

    public function down(): void
    {
        Schema::table('recipe_items', function (Blueprint $table) {
            $table->decimal('gross_quantity', 12, 4)->nullable()->after('quantity');
            $table->decimal('waste_percent', 5, 2)->default(0)->after('gross_quantity');
        });
        Schema::table('inventory_products', fn (Blueprint $t) => $t->dropColumn(['package_name', 'units_per_package']));
        Schema::dropIfExists('banquet_reports');
        Schema::table('event_bookings', fn (Blueprint $t) => $t->dropConstrainedForeignId('banquet_menu_version_id'));
        Schema::dropIfExists('banquet_menu_version_items');
        Schema::dropIfExists('banquet_menu_versions');
        Schema::dropIfExists('banquet_menus');
    }
};
