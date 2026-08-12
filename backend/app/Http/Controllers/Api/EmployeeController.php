<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\Employee;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class EmployeeController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-hr');
        $ids = $this->restaurantScope($request);

        $employees = Employee::with('restaurant:id,name')
            ->where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
            ->when($request->query('position'), fn ($q, $p) => $q->where('position', $p))
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            ->when($request->query('search'), fn ($q, $s) => $q->where(fn ($qq) => $qq
                ->where('name', 'like', "%{$s}%")
                ->orWhere('phone', 'like', "%{$s}%")))
            ->orderBy('name')
            ->paginate(min((int) $request->query('per_page', 25), 100));

        return response()->json($employees);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('view-hr');
        $data = $this->validatePayload($request);
        $this->assertRestaurantAccess($request, $data['restaurant_id'] ?? null);

        $employee = Employee::create([...$data, 'company_id' => $request->user()->company_id]);

        return response()->json(['data' => $employee->load('restaurant:id,name')], 201);
    }

    public function update(Request $request, Employee $employee): JsonResponse
    {
        Gate::authorize('view-hr');
        abort_unless($employee->company_id === $request->user()->company_id, 404);
        $data = $this->validatePayload($request);
        $this->assertRestaurantAccess($request, $data['restaurant_id'] ?? null);

        $employee->update($data);

        return response()->json(['data' => $employee->load('restaurant:id,name')]);
    }

    public function destroy(Request $request, Employee $employee): JsonResponse
    {
        Gate::authorize('view-hr');
        abort_unless($employee->company_id === $request->user()->company_id, 404);
        $employee->delete();

        return response()->json(['message' => 'Сотрудник перемещен в архив.']);
    }

    private function validatePayload(Request $request): array
    {
        return $request->validate([
            'restaurant_id' => ['nullable', 'integer', 'exists:restaurants,id'],
            'name' => ['required', 'string', 'max:120'],
            'position' => ['required', 'string', 'max:60'],
            'phone' => ['nullable', 'string', 'max:40'],
            'email' => ['nullable', 'email', 'max:120'],
            'hire_date' => ['nullable', 'date'],
            'termination_date' => ['nullable', 'date'],
            'salary_type' => ['required', 'in:monthly,hourly,shift'],
            'base_salary' => ['required', 'numeric', 'min:0'],
            'status' => ['required', 'in:ACTIVE,ON_LEAVE,TERMINATED'],
        ]);
    }
}
