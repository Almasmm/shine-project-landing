<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->string('number', 30)->nullable()->unique()->after('id');
            $table->string('status', 24)->default('CLOSED')->after('total'); // OPEN | CLOSED | CANCELLED | REFUNDED | PARTIALLY_REFUNDED
            $table->timestamp('opened_at')->nullable()->after('status');
            $table->timestamp('closed_at')->nullable()->after('opened_at');
            $table->string('waiter_name', 120)->nullable()->after('closed_at');
            $table->string('table_number', 20)->nullable()->after('waiter_name');
            $table->decimal('service_charge', 12, 2)->default(0)->after('discount');
            $table->decimal('cogs_total', 14, 2)->default(0)->after('total');
            $table->string('refund_reason', 500)->nullable()->after('cogs_total');
            $table->index(['restaurant_id', 'status']);
        });

        Schema::table('order_items', function (Blueprint $table) {
            $table->decimal('discount', 12, 2)->default(0)->after('price');
            // Snapshot of the dish recipe cost at the moment of sale — historical
            // profit must not change when purchase prices change later.
            $table->decimal('unit_cost', 14, 4)->default(0)->after('total');
            $table->decimal('cost_total', 14, 2)->default(0)->after('unit_cost');
        });

        Schema::create('order_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->constrained()->cascadeOnDelete();
            $table->string('method', 24); // cash | card | qr | kaspi_qr | bank_transfer | other
            $table->decimal('amount', 14, 2);
            $table->foreignId('account_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();
            $table->index(['order_id', 'method']);
        });

        Schema::create('cash_shifts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('account_id')->constrained()->cascadeOnDelete(); // cash register
            $table->foreignId('opened_by')->constrained('users')->cascadeOnDelete();
            $table->foreignId('closed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('opened_at');
            $table->timestamp('closed_at')->nullable();
            $table->decimal('opening_cash', 14, 2)->default(0);
            $table->decimal('expected_cash', 14, 2)->nullable();
            $table->decimal('actual_cash', 14, 2)->nullable();
            $table->decimal('difference', 14, 2)->nullable();
            $table->string('comment', 1000)->nullable();
            $table->string('status', 12)->default('OPEN'); // OPEN | CLOSED
            $table->timestamps();
            $table->index(['company_id', 'status']);
            $table->index(['account_id', 'status']);
        });

        Schema::create('cash_movements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('cash_shift_id')->constrained()->cascadeOnDelete();
            $table->string('type', 8); // IN | OUT
            $table->decimal('amount', 14, 2);
            $table->string('reason', 40); // change | collection | advance | refund | other
            $table->string('comment', 500)->nullable();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('cash_movements');
        Schema::dropIfExists('cash_shifts');
        Schema::dropIfExists('order_payments');
        Schema::table('order_items', function (Blueprint $table) {
            $table->dropColumn(['discount', 'unit_cost', 'cost_total']);
        });
        Schema::table('orders', function (Blueprint $table) {
            $table->dropColumn(['number', 'status', 'opened_at', 'closed_at', 'waiter_name', 'table_number', 'service_charge', 'cogs_total', 'refund_reason']);
        });
    }
};
