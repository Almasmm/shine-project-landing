<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Accrual vs payment separation + expense approval workflow.
        Schema::table('transactions', function (Blueprint $table) {
            $table->string('status', 16)->default('PAID')->after('type'); // DRAFT | SUBMITTED | APPROVED | PAID | REJECTED
            $table->date('paid_date')->nullable()->after('date'); // cash flow date; `date` stays the business/accrual date
            $table->index(['company_id', 'status']);
        });

        Schema::create('event_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('event_booking_id')->constrained()->cascadeOnDelete();
            $table->string('type', 16); // deposit | final | refund
            $table->decimal('amount', 14, 2);
            $table->foreignId('account_id')->constrained()->cascadeOnDelete();
            $table->date('date');
            $table->foreignId('transaction_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['event_booking_id', 'type']);
        });

        Schema::table('event_bookings', function (Blueprint $table) {
            $table->decimal('agreed_amount', 14, 2)->nullable()->after('estimated_budget');
        });

        Schema::create('budgets', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_id')->constrained()->cascadeOnDelete();
            $table->date('month'); // first day of month
            $table->decimal('revenue', 14, 2)->default(0);
            $table->decimal('cogs', 14, 2)->default(0);
            $table->decimal('payroll', 14, 2)->default(0);
            $table->decimal('marketing', 14, 2)->default(0);
            $table->decimal('operating', 14, 2)->default(0);
            $table->timestamps();
            $table->unique(['restaurant_id', 'month']);
        });

        // KPI targets per restaurant (food_cost, payroll, net_margin, average_check).
        Schema::table('restaurants', function (Blueprint $table) {
            $table->json('targets')->nullable()->after('event_options');
        });

        Schema::create('recurring_expenses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('category_id')->nullable()->constrained('transaction_categories')->nullOnDelete();
            $table->string('name');
            $table->decimal('amount', 14, 2);
            $table->string('frequency', 12)->default('monthly'); // weekly | monthly | quarterly | yearly
            $table->unsignedTinyInteger('day_of_month')->default(1);
            $table->boolean('is_active')->default(true);
            $table->date('last_generated')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('recurring_expenses');
        Schema::table('restaurants', fn (Blueprint $t) => $t->dropColumn('targets'));
        Schema::dropIfExists('budgets');
        Schema::table('event_bookings', fn (Blueprint $t) => $t->dropColumn('agreed_amount'));
        Schema::dropIfExists('event_payments');
        Schema::table('transactions', fn (Blueprint $t) => $t->dropColumn(['status', 'paid_date']));
    }
};
