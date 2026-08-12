<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = User::where('email', $data['email'])->first();

        if (! $user || ! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages([
                'email' => 'Неверный email или пароль.',
            ]);
        }

        if (! $user->is_active) {
            throw ValidationException::withMessages([
                'email' => 'Учетная запись отключена. Обратитесь к администратору.',
            ]);
        }

        $token = $user->createToken('spa')->plainTextToken;

        return response()->json([
            'token' => $token,
            'user' => $this->userPayload($user),
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()->delete();

        return response()->json(['message' => 'Вы вышли из системы.']);
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json(['user' => $this->userPayload($request->user())]);
    }

    public function forgotPassword(Request $request): JsonResponse
    {
        $request->validate(['email' => ['required', 'email']]);

        Password::sendResetLink($request->only('email'));

        // Always the same answer: do not leak which emails exist.
        return response()->json([
            'message' => 'Если такой email зарегистрирован, мы отправили ссылку для восстановления пароля.',
        ]);
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $request->validate([
            'token' => ['required'],
            'email' => ['required', 'email'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $status = Password::reset(
            $request->only('email', 'password', 'password_confirmation', 'token'),
            function (User $user, string $password) {
                $user->forceFill(['password' => $password])->save();
                $user->tokens()->delete();
            }
        );

        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages(['email' => __($status)]);
        }

        return response()->json(['message' => 'Пароль обновлен. Войдите с новым паролем.']);
    }

    private function userPayload(User $user): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'phone' => $user->phone,
            'position' => $user->position,
            'company_id' => $user->company_id,
            'restaurant_ids' => $user->hasCompanyWideAccess() ? null : $user->allowedRestaurantIds(),
            'permissions' => [
                'view_finance' => $user->can('view-finance'),
                'manage_finance' => $user->can('manage-finance'),
                'view_inventory' => $user->can('view-inventory'),
                'manage_inventory' => $user->can('manage-inventory'),
                'view_events' => $user->can('view-events'),
                'manage_events' => $user->can('manage-events'),
                'view_hr' => $user->can('view-hr'),
                'manage_payroll' => $user->can('manage-payroll'),
                'manage_users' => $user->can('manage-users'),
                'manage_restaurants' => $user->can('manage-restaurants'),
                'view_reports' => $user->can('view-reports'),
            ],
        ];
    }
}
