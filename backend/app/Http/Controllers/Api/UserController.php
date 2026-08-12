<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class UserController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('manage-users');

        $users = User::with('restaurants:id,name')
            ->where('company_id', $request->user()->company_id)
            ->when($request->query('role'), fn ($q, $r) => $q->where('role', $r))
            ->when($request->query('search'), fn ($q, $s) => $q->where(fn ($qq) => $qq
                ->where('name', 'like', "%{$s}%")->orWhere('email', 'like', "%{$s}%")))
            ->orderBy('name')
            ->paginate(min((int) $request->query('per_page', 25), 100));

        return response()->json($users);
    }

    public function roles(): JsonResponse
    {
        return response()->json(['data' => [
            ['value' => 'OWNER', 'label' => 'Владелец', 'description' => 'Полный доступ ко всем данным компании.'],
            ['value' => 'ADMIN', 'label' => 'Администратор', 'description' => 'Управление системой и всеми модулями.'],
            ['value' => 'ACCOUNTANT', 'label' => 'Бухгалтер', 'description' => 'Финансы, отчеты, зарплаты по всей компании.'],
            ['value' => 'RESTAURANT_MANAGER', 'label' => 'Менеджер ресторана', 'description' => 'Работа только с назначенными ресторанами.'],
            ['value' => 'WAREHOUSE_MANAGER', 'label' => 'Заведующий складом', 'description' => 'Склад, закупки, поставщики, списания.'],
        ]]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-users');

        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:120', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8'],
            'role' => ['required', Rule::in(User::ROLES)],
            'phone' => ['nullable', 'string', 'max:40'],
            'position' => ['nullable', 'string', 'max:120'],
            'is_active' => ['nullable', 'boolean'],
            'restaurant_ids' => ['nullable', 'array'],
            'restaurant_ids.*' => ['integer', 'exists:restaurants,id'],
        ]);

        if ($data['role'] === 'OWNER' && $request->user()->role !== 'OWNER') {
            throw ValidationException::withMessages(['role' => 'Только владелец может создавать владельцев.']);
        }

        $user = User::create([
            'company_id' => $request->user()->company_id,
            'name' => $data['name'],
            'email' => $data['email'],
            'password' => $data['password'],
            'role' => $data['role'],
            'phone' => $data['phone'] ?? null,
            'position' => $data['position'] ?? null,
            'is_active' => $data['is_active'] ?? true,
        ]);

        $user->restaurants()->sync($data['restaurant_ids'] ?? []);

        AuditLog::write('created', User::class, $user->id, null, ['email' => $user->email, 'role' => $user->role]);

        return response()->json(['data' => $user->load('restaurants:id,name')], 201);
    }

    public function update(Request $request, User $user): JsonResponse
    {
        Gate::authorize('manage-users');
        abort_unless($user->company_id === $request->user()->company_id, 404);

        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:120', Rule::unique('users', 'email')->ignore($user->id)],
            'password' => ['nullable', 'string', 'min:8'],
            'role' => ['required', Rule::in(User::ROLES)],
            'phone' => ['nullable', 'string', 'max:40'],
            'position' => ['nullable', 'string', 'max:120'],
            'is_active' => ['nullable', 'boolean'],
            'restaurant_ids' => ['nullable', 'array'],
            'restaurant_ids.*' => ['integer', 'exists:restaurants,id'],
        ]);

        if ($user->role === 'OWNER' && $request->user()->role !== 'OWNER') {
            throw ValidationException::withMessages(['role' => 'Изменять владельца может только владелец.']);
        }

        $old = $user->only(['role', 'is_active']);

        $user->fill([
            'name' => $data['name'],
            'email' => $data['email'],
            'role' => $data['role'],
            'phone' => $data['phone'] ?? null,
            'position' => $data['position'] ?? null,
            'is_active' => $data['is_active'] ?? $user->is_active,
        ]);
        if (! empty($data['password'])) {
            $user->password = $data['password'];
        }
        $user->save();
        $user->restaurants()->sync($data['restaurant_ids'] ?? []);

        AuditLog::write('updated', User::class, $user->id, $old, $user->only(['role', 'is_active']));

        return response()->json(['data' => $user->load('restaurants:id,name')]);
    }

    public function destroy(Request $request, User $user): JsonResponse
    {
        Gate::authorize('manage-users');
        abort_unless($user->company_id === $request->user()->company_id, 404);

        if ($user->id === $request->user()->id) {
            throw ValidationException::withMessages(['user' => 'Нельзя удалить собственную учетную запись.']);
        }
        if ($user->role === 'OWNER') {
            throw ValidationException::withMessages(['user' => 'Учетную запись владельца нельзя удалить.']);
        }

        $user->tokens()->delete();
        $user->update(['is_active' => false]);
        $user->delete();

        AuditLog::write('deleted', User::class, $user->id, ['email' => $user->email], null);

        return response()->json(['message' => 'Пользователь деактивирован и перемещен в архив.']);
    }
}
