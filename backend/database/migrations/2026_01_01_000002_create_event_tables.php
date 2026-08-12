<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('event_spaces', function (Blueprint $table) {
            $table->id();
            $table->foreignId('restaurant_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->text('description')->nullable();
            $table->unsignedInteger('capacity')->default(0);
            $table->unsignedInteger('minimum_guests')->default(1);
            $table->string('image')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('customers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('phone', 40)->nullable();
            $table->string('email')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->index(['company_id', 'phone']);
        });

        Schema::create('event_bookings', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 24)->unique();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('event_space_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->date('date');
            $table->time('start_time');
            $table->time('end_time');
            $table->unsignedTinyInteger('duration_hours');
            $table->unsignedInteger('guests');
            $table->string('event_type', 40);
            $table->json('options')->nullable();
            $table->text('comment')->nullable();
            $table->string('status', 20)->default('NEW');
            $table->decimal('estimated_budget', 14, 2)->nullable();
            $table->decimal('deposit', 14, 2)->nullable();
            $table->decimal('final_amount', 14, 2)->nullable();
            $table->foreignId('manager_id')->nullable()->constrained('users')->nullOnDelete();
            $table->boolean('help_choose')->default(false);
            $table->softDeletes();
            $table->timestamps();
            $table->index(['restaurant_id', 'date']);
            $table->index(['company_id', 'status']);
            $table->index(['event_space_id', 'date']);
        });

        Schema::create('contact_messages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->nullable()->constrained()->nullOnDelete();
            $table->string('name');
            $table->string('phone', 40)->nullable();
            $table->string('email')->nullable();
            $table->text('message');
            $table->string('status', 20)->default('NEW');
            $table->timestamps();
            $table->index('status');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contact_messages');
        Schema::dropIfExists('event_bookings');
        Schema::dropIfExists('customers');
        Schema::dropIfExists('event_spaces');
    }
};
