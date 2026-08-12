<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('employees', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('name');
            $table->string('position', 60);
            $table->string('phone', 40)->nullable();
            $table->string('email')->nullable();
            $table->date('hire_date')->nullable();
            $table->date('termination_date')->nullable();
            $table->string('salary_type', 20)->default('monthly'); // monthly | hourly | shift
            $table->decimal('base_salary', 14, 2)->default(0);
            $table->string('status', 20)->default('ACTIVE'); // ACTIVE | ON_LEAVE | TERMINATED
            $table->softDeletes();
            $table->timestamps();
            $table->index(['company_id', 'restaurant_id', 'status']);
        });

        Schema::create('payrolls', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('employee_id')->constrained()->cascadeOnDelete();
            $table->date('period'); // first day of month
            $table->decimal('base_salary', 14, 2)->default(0);
            $table->decimal('bonuses', 14, 2)->default(0);
            $table->decimal('penalties', 14, 2)->default(0);
            $table->decimal('advances', 14, 2)->default(0);
            $table->decimal('adjustments', 14, 2)->default(0);
            $table->decimal('final_salary', 14, 2)->default(0);
            $table->string('status', 20)->default('PENDING'); // PENDING | PAID
            $table->date('payment_date')->nullable();
            $table->foreignId('account_id')->nullable()->constrained()->nullOnDelete();
            $table->string('note', 500)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['employee_id', 'period']);
            $table->index(['company_id', 'period']);
            $table->index(['restaurant_id', 'period']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payrolls');
        Schema::dropIfExists('employees');
    }
};
