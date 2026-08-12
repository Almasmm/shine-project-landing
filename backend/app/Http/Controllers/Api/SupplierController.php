<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Debt;
use App\Models\PurchaseOrder;
use App\Models\Supplier;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class SupplierController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory');
        $companyId = $request->user()->company_id;

        $suppliers = Supplier::where('company_id', $companyId)
            ->when($request->query('search'), fn ($q, $s) => $q->where(fn ($qq) => $qq
                ->where('name', 'like', "%{$s}%")
                ->orWhere('contact_person', 'like', "%{$s}%")))
            ->when($request->query('status') === 'active', fn ($q) => $q->where('is_active', true))
            ->when($request->query('status') === 'inactive', fn ($q) => $q->where('is_active', false))
            ->orderBy('name')
            ->paginate(min((int) $request->query('per_page', 20), 100));

        $ids = collect($paginatedIds = $suppliers->getCollection()->pluck('id'));

        $purchases = PurchaseOrder::whereIn('supplier_id', $ids)->whereNot('status', 'CANCELLED')
            ->selectRaw('supplier_id, COALESCE(SUM(total),0) as total, MAX(received_date) as last_delivery')
            ->groupBy('supplier_id')->get()->keyBy('supplier_id');

        $debts = Debt::whereIn('counterparty_id', $ids)
            ->where('counterparty_type', Supplier::class)
            ->where('type', 'payable')->whereNot('status', 'PAID')
            ->selectRaw('counterparty_id, COALESCE(SUM(amount - paid_amount),0) as outstanding')
            ->groupBy('counterparty_id')->get()->keyBy('counterparty_id');

        $suppliers->getCollection()->transform(function ($s) use ($purchases, $debts) {
            $s->purchase_total = (float) ($purchases[$s->id]->total ?? 0);
            $s->last_delivery = $purchases[$s->id]->last_delivery ?? null;
            $s->outstanding_debt = (float) ($debts[$s->id]->outstanding ?? 0);

            return $s;
        });

        return response()->json($suppliers);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-inventory');
        $supplier = Supplier::create([...$this->validatePayload($request), 'company_id' => $request->user()->company_id]);

        return response()->json(['data' => $supplier], 201);
    }

    public function update(Request $request, Supplier $supplier): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($supplier->company_id === $request->user()->company_id, 404);
        $supplier->update($this->validatePayload($request));

        return response()->json(['data' => $supplier]);
    }

    public function destroy(Request $request, Supplier $supplier): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($supplier->company_id === $request->user()->company_id, 404);
        $supplier->delete();

        return response()->json(['message' => 'Поставщик перемещен в архив.']);
    }

    private function validatePayload(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:180'],
            'bin' => ['nullable', 'string', 'max:40'],
            'contact_person' => ['nullable', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:40'],
            'email' => ['nullable', 'email', 'max:120'],
            'address' => ['nullable', 'string', 'max:255'],
            'categories' => ['nullable', 'string', 'max:500'],
            'is_active' => ['nullable', 'boolean'],
        ]);
    }
}
