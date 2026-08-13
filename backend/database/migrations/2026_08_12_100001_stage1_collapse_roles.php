<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Stage 1 (банкетная платформа): роли сокращаются до OWNER и ADMIN.
 * ADMIN — администратор ресторана, скоуп через restaurant_user.
 *
 * ACCOUNTANT и WAREHOUSE_MANAGER имели доступ ко всей компании, поэтому при
 * маппинге в ADMIN им явно назначаются все рестораны компании — иначе они
 * потеряли бы доступ молча. Старое значение роли сохраняется в position
 * (если оно пустое), чтобы маппинг был видим и вручную поправим.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('role', 40)->default('ADMIN')->change();
        });

        $legacy = DB::table('users')
            ->whereIn('role', ['ACCOUNTANT', 'WAREHOUSE_MANAGER'])
            ->get(['id', 'company_id', 'role', 'position']);

        foreach ($legacy as $user) {
            $restaurantIds = DB::table('restaurants')
                ->where('company_id', $user->company_id)
                ->pluck('id');

            foreach ($restaurantIds as $rid) {
                DB::table('restaurant_user')->insertOrIgnore([
                    'restaurant_id' => $rid,
                    'user_id' => $user->id,
                ]);
            }

            DB::table('users')->where('id', $user->id)->update([
                'role' => 'ADMIN',
                'position' => $user->position ?: match ($user->role) {
                    'ACCOUNTANT' => 'Бухгалтер',
                    'WAREHOUSE_MANAGER' => 'Заведующий складом',
                },
            ]);
        }

        // RESTAURANT_MANAGER уже скоупился через restaurant_user — только роль.
        DB::table('users')->where('role', 'RESTAURANT_MANAGER')->update(['role' => 'ADMIN']);
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('role', 40)->default('RESTAURANT_MANAGER')->change();
        });
        // Исходные роли восстановить нельзя (маппинг с потерями) — все
        // сведенные пользователи остаются ADMIN. Привязки restaurant_user
        // безопасны и в старой модели, поэтому не откатываются.
    }
};
