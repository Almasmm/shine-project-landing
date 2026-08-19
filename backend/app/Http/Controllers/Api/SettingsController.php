<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Company;
use App\Models\ContactMessage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class SettingsController extends Controller
{
    public function company(Request $request): JsonResponse
    {
        $company = Company::findOrFail($request->user()->company_id);

        return response()->json(['data' => $company]);
    }

    public function updateCompany(Request $request): JsonResponse
    {
        Gate::authorize('manage-users');
        $company = Company::findOrFail($request->user()->company_id);

        $data = $request->validate([
            'name' => ['required', 'string', 'max:180'],
            'legal_name' => ['nullable', 'string', 'max:255'],
            'tax_id' => ['nullable', 'string', 'max:40'],
            'phone' => ['nullable', 'string', 'max:40'],
            'email' => ['nullable', 'email', 'max:120'],
            'address' => ['nullable', 'string', 'max:255'],
            // Банкетные параметры — «настраиваемые» правила спеки живут здесь.
            'settings' => ['sometimes', 'array'],
            'settings.booking_gap_minutes' => ['nullable', 'integer', 'min:30', 'max:240'],       // §5.1: буфер между событиями, минимум 30
            'settings.expense_approval_threshold' => ['nullable', 'numeric', 'min:0'],            // §5.9: крупный расход — одобрение владельца
            'settings.allocation_method' => ['nullable', 'in:per_banquet,revenue_share'],         // §12: по умолчанию пропорционально выручке
            'settings.service_charge_percent' => ['nullable', 'numeric', 'min:0', 'max:50'],
            // Контроль задатков и предоплат (новое ТЗ): «за 2 недели до банкета
            // администратору в красном цвете показывается напоминание».
            'settings.min_deposit' => ['nullable', 'numeric', 'min:0'],                           // задаток 50 000 – 100 000 ₸
            'settings.prepayment_percent' => ['nullable', 'numeric', 'min:0', 'max:100'],         // 50% суммы на закуп
            'settings.prepayment_days' => ['nullable', 'integer', 'min:1', 'max:60'],             // за сколько дней краснеет
            'settings.service_fee_amount' => ['nullable', 'numeric', 'min:0'],                    // сервисный сбор 10 000 ₸
            'settings.brand_tagline' => ['nullable', 'string', 'max:120'],                        // подпись под названием сети
            // Дата, с которой расход считается по потреблению, а не по оплате.
            // Историю до нее не пересчитываем: выдач продуктов на прошедшие
            // банкеты не существует, восстановить их неоткуда.
            'settings.consumption_basis_from' => ['nullable', 'date'],
        ]);

        if (array_key_exists('settings', $data)) {
            $old = $company->settings ?? [];
            // Точечное слияние: не затираем ключи, которые форма не прислала.
            $data['settings'] = array_merge($old, array_filter($data['settings'], fn ($v) => $v !== null));
            AuditLog::write('settings_updated', Company::class, $company->id, ['settings' => $old], ['settings' => $data['settings']]);
        }

        $company->update($data);

        return response()->json(['data' => $company]);
    }

    public function contactMessages(Request $request): JsonResponse
    {
        Gate::authorize('view-events');

        $messages = ContactMessage::where('company_id', $request->user()->company_id)
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            ->orderByDesc('id')
            ->paginate(min((int) $request->query('per_page', 20), 100));

        return response()->json($messages);
    }

    public function updateContactMessage(Request $request, ContactMessage $message): JsonResponse
    {
        Gate::authorize('view-events');
        abort_unless($message->company_id === $request->user()->company_id, 404);

        $data = $request->validate(['status' => ['required', 'in:NEW,PROCESSED']]);
        $message->update($data);

        return response()->json(['data' => $message]);
    }

    public function auditLogs(Request $request): JsonResponse
    {
        Gate::authorize('manage-users');

        $logs = AuditLog::with('user:id,name')
            ->where('company_id', $request->user()->company_id)
            ->when($request->query('entity_type'), fn ($q, $t) => $q->where('entity_type', 'like', "%{$t}%"))
            ->when($request->query('action'), fn ($q, $a) => $q->where('action', $a))
            ->orderByDesc('id')
            ->paginate(min((int) $request->query('per_page', 25), 100));

        return response()->json($logs);
    }
}
