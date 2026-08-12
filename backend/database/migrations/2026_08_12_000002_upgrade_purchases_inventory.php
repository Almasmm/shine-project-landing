<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('purchase_requests', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('warehouse_id')->constrained()->cascadeOnDelete();
            $table->string('number', 30)->unique();
            $table->string('status', 24)->default('SUBMITTED'); // DRAFT | SUBMITTED | APPROVED | REJECTED | CONVERTED_TO_PO
            $table->string('reason', 500)->nullable();
            $table->date('required_date')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('purchase_order_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();
            $table->index(['company_id', 'status']);
        });

        Schema::create('purchase_request_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('purchase_request_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->constrained('inventory_products')->cascadeOnDelete();
            $table->decimal('quantity', 14, 3);
            $table->decimal('stock_at_request', 14, 3)->default(0);
            $table->timestamps();
        });

        Schema::create('goods_receipts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('purchase_order_id')->constrained()->cascadeOnDelete();
            $table->foreignId('warehouse_id')->constrained()->cascadeOnDelete();
            $table->string('number', 30)->unique();
            $table->timestamp('received_at');
            $table->foreignId('received_by')->nullable()->constrained('users')->nullOnDelete();
            $table->decimal('total', 14, 2)->default(0);
            $table->string('note', 1000)->nullable();
            $table->timestamps();
            $table->index(['purchase_order_id']);
        });

        Schema::create('goods_receipt_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('goods_receipt_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->constrained('inventory_products')->cascadeOnDelete();
            $table->decimal('received_quantity', 14, 3); // actual weight/quantity accepted
            $table->decimal('rejected_quantity', 14, 3)->default(0);
            $table->decimal('unit_price', 14, 4);
            $table->decimal('total', 14, 2);
            $table->timestamps();
        });

        Schema::table('stock_transfers', function (Blueprint $table) {
            $table->timestamp('shipped_at')->nullable()->after('note');
            $table->timestamp('received_at')->nullable()->after('shipped_at');
        });

        Schema::create('inventory_counts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('warehouse_id')->constrained()->cascadeOnDelete();
            $table->string('number', 30)->unique();
            $table->date('date');
            $table->string('status', 20)->default('IN_PROGRESS'); // DRAFT | IN_PROGRESS | COMPLETED | CANCELLED
            $table->decimal('surplus_value', 14, 2)->default(0);
            $table->decimal('shortage_value', 14, 2)->default(0);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['company_id', 'status']);
        });

        Schema::create('inventory_count_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('inventory_count_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->constrained('inventory_products')->cascadeOnDelete();
            $table->decimal('system_quantity', 14, 3)->default(0);
            $table->decimal('actual_quantity', 14, 3)->nullable();
            $table->decimal('unit_cost', 14, 4)->default(0);
            $table->timestamps();
            $table->unique(['inventory_count_id', 'product_id']);
        });

        // Semi-finished production
        Schema::table('inventory_products', function (Blueprint $table) {
            $table->boolean('is_semi_finished')->default(false)->after('is_active');
        });

        Schema::create('product_recipe_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained('inventory_products')->cascadeOnDelete(); // the semi-finished product
            $table->foreignId('ingredient_id')->constrained('inventory_products')->cascadeOnDelete();
            $table->decimal('quantity', 12, 4); // per 1 unit of output
            $table->timestamps();
            $table->unique(['product_id', 'ingredient_id']);
        });

        Schema::create('production_batches', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('warehouse_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->constrained('inventory_products')->cascadeOnDelete();
            $table->string('number', 30)->unique();
            $table->decimal('planned_quantity', 14, 3);
            $table->decimal('actual_quantity', 14, 3)->nullable();
            $table->decimal('total_cost', 14, 2)->default(0);
            $table->string('status', 20)->default('DRAFT'); // DRAFT | COMPLETED | CANCELLED
            $table->timestamp('produced_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        // Recipe waste handling: quantity stays the NET quantity used in cost,
        // gross_quantity/waste_percent document the production reality.
        Schema::table('recipe_items', function (Blueprint $table) {
            $table->decimal('gross_quantity', 12, 4)->nullable()->after('quantity');
            $table->decimal('waste_percent', 5, 2)->default(0)->after('gross_quantity');
        });
    }

    public function down(): void
    {
        Schema::table('recipe_items', fn (Blueprint $t) => $t->dropColumn(['gross_quantity', 'waste_percent']));
        Schema::dropIfExists('production_batches');
        Schema::dropIfExists('product_recipe_items');
        Schema::table('inventory_products', fn (Blueprint $t) => $t->dropColumn('is_semi_finished'));
        Schema::dropIfExists('inventory_count_items');
        Schema::dropIfExists('inventory_counts');
        Schema::table('stock_transfers', fn (Blueprint $t) => $t->dropColumn(['shipped_at', 'received_at']));
        Schema::dropIfExists('goods_receipt_items');
        Schema::dropIfExists('goods_receipts');
        Schema::dropIfExists('purchase_request_items');
        Schema::dropIfExists('purchase_requests');
    }
};
