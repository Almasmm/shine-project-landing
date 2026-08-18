<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\EventBooking;
use App\Models\EventBookingService;
use App\Models\Service;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

/**
 * Услуги (§4 Service): справочник по ресторану и привязка к броням.
 * Привязка снапшотит имя/тип/цену — смена прайса не трогает историю.
 */
class ServiceController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-events');
        $ids = $this->restaurantScope($request);

        $services = Service::with('restaurant:id,name')
            ->where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
            ->when($request->query('active'), fn ($q) => $q->where('is_active', true))
            ->orderBy('sort_order')->orderBy('name')
            ->get();

        return response()->json(['data' => $services]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-events');
        $data = $this->validatePayload($request);
        if (! empty($data['restaurant_id'])) {
            $this->assertRestaurantAccess($request, (int) $data['restaurant_id']);
        }

        $service = Service::create([...$data, 'company_id' => $request->user()->company_id]);

        return response()->json(['data' => $service], 201);
    }

    public function update(Request $request, Service $service): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($service->company_id === $request->user()->company_id, 404);

        $service->update($this->validatePayload($request));

        return response()->json(['data' => $service->fresh()]);
    }

    /* ------------------------------------------------ Привязка к брони ------ */

    public function attach(Request $request, EventBooking $event): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        $data = $request->validate([
            'service_id' => ['required', 'integer', 'exists:services,id'],
            'quantity' => ['nullable', 'integer', 'min:1', 'max:100'],
            // Фуршет в подарок (ТЗ §5.3): клиент не платит, ресторан несет расход.
            'is_gift' => ['nullable', 'boolean'],
            'gift_cost' => ['nullable', 'numeric', 'min:0'],
        ]);

        $service = Service::where('company_id', $event->company_id)->findOrFail($data['service_id']);

        if ($service->restaurant_id && $service->restaurant_id !== $event->restaurant_id) {
            throw ValidationException::withMessages(['service_id' => 'Услуга принадлежит другому ресторану.']);
        }
        if ($event->services()->where('service_id', $service->id)->exists()) {
            throw ValidationException::withMessages(['service_id' => 'Услуга уже добавлена к этой брони.']);
        }

        $isGift = (bool) ($data['is_gift'] ?? false);
        if ($isGift && $service->is_mandatory) {
            throw ValidationException::withMessages(['is_gift' => 'Обязательную услугу нельзя провести подарком.']);
        }

        $row = $event->services()->create([
            'service_id' => $service->id,
            'name' => $service->name,               // снапшот
            'type' => $service->type,               // снапшот
            'price' => $service->price,             // снапшот
            'covers_damage' => (bool) $service->covers_damage, // снапшот
            'quantity' => $data['quantity'] ?? 1,
            'is_gift' => $isGift,
            'gift_cost' => $isGift ? ($data['gift_cost'] ?? 0) : 0,
        ]);

        AuditLog::write('service_attached', EventBooking::class, $event->id, null, [
            'service' => $service->name, 'price' => (string) $service->price,
        ]);

        return response()->json(['data' => $row], 201);
    }

    public function detach(Request $request, EventBookingService $bookingService): JsonResponse
    {
        Gate::authorize('manage-events');
        $event = $bookingService->booking;
        abort_unless($event && $event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        // Сервисный сбор обязателен по регламенту — снять его может только владелец.
        if ($bookingService->service_id
            && Service::where('id', $bookingService->service_id)->value('is_mandatory')
            && ! $request->user()->isOwner()) {
            throw ValidationException::withMessages([
                'service' => 'Услуга обязательна по регламенту сети. Снять ее может только владелец.',
            ]);
        }

        AuditLog::write('service_detached', EventBooking::class, $event->id, null, ['service' => $bookingService->name]);
        $bookingService->delete();

        return response()->json(['message' => 'Услуга снята с брони.']);
    }

    private function validatePayload(Request $request): array
    {
        return $request->validate([
            'restaurant_id' => ['nullable', 'integer', 'exists:restaurants,id'],
            'name' => ['required', 'string', 'max:160'],
            'type' => ['required', 'in:'.implode(',', Service::TYPES)],
            'price' => ['required', 'numeric', 'min:0'],
            'is_active' => ['nullable', 'boolean'],
            'sort_order' => ['nullable', 'integer', 'min:0'],
            // Сервисный сбор (ТЗ, Этап 7): обязателен к добавлению в каждый
            // банкет, не возвращается и покрывает бой имущества.
            'is_mandatory' => ['nullable', 'boolean'],
            'covers_damage' => ['nullable', 'boolean'],
            'is_refundable' => ['nullable', 'boolean'],
        ]);
    }
}
