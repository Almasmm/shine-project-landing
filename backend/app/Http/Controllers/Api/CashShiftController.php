<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\CashMovement;
use App\Models\CashShift;
use App\Services\CashShiftService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class CashShiftController extends Controller
{
    use ResolvesRestaurantScope;

    public function __construct(private readonly CashShiftService $shifts)
    {
    }

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-finance');
        $ids = $this->restaurantScope($request);

        $shifts = CashShift::with(['account:id,name', 'restaurant:id,name', 'opener:id,name'])
            ->withCount('movements')
            ->where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            ->orderByDesc('id')
            ->paginate(min((int) $request->query('per_page', 20), 100));

        return response()->json($shifts);
    }

    public function show(Request $request, CashShift $shift): JsonResponse
    {
        Gate::authorize('view-finance');
        abort_unless($shift->company_id === $request->user()->company_id, 404);

        $data = $shift->load(['account:id,name', 'restaurant:id,name', 'opener:id,name', 'movements.user:id,name'])->toArray();
        if ($shift->status === 'OPEN') {
            $data['live_expected_cash'] = $this->shifts->expectedCash($shift);
        }

        return response()->json(['data' => $data]);
    }

    public function open(Request $request): JsonResponse
    {
        Gate::authorize('view-finance');

        $data = $request->validate([
            'account_id' => ['required', 'integer', 'exists:accounts,id'],
            'opening_cash' => ['required', 'numeric', 'min:0'],
        ]);

        $account = Account::where('company_id', $request->user()->company_id)->findOrFail($data['account_id']);
        if ($account->restaurant_id) {
            $this->assertRestaurantAccess($request, $account->restaurant_id);
        }

        $shift = $this->shifts->open(
            $request->user()->company_id,
            $account->id,
            $account->restaurant_id,
            (float) $data['opening_cash'],
            $request->user()->id,
        );

        return response()->json(['data' => $shift], 201);
    }

    public function close(Request $request, CashShift $shift): JsonResponse
    {
        Gate::authorize('view-finance');
        abort_unless($shift->company_id === $request->user()->company_id, 404);

        $data = $request->validate([
            'actual_cash' => ['required', 'numeric', 'min:0'],
            'comment' => ['nullable', 'string', 'max:1000'],
        ]);

        $shift = $this->shifts->close($shift, (float) $data['actual_cash'], $data['comment'] ?? null, $request->user()->id);

        return response()->json(['data' => $shift]);
    }

    public function addMovement(Request $request, CashShift $shift): JsonResponse
    {
        Gate::authorize('view-finance');
        abort_unless($shift->company_id === $request->user()->company_id, 404);
        abort_unless($shift->status === 'OPEN', 422, 'Смена уже закрыта.');

        $data = $request->validate([
            'type' => ['required', 'in:IN,OUT'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'reason' => ['required', 'in:'.implode(',', CashMovement::REASONS)],
            'comment' => ['nullable', 'string', 'max:500'],
        ]);

        $movement = $shift->movements()->create([...$data, 'user_id' => $request->user()->id]);
        \App\Models\AuditLog::write('cash_movement', CashShift::class, $shift->id, null, $data);

        return response()->json(['data' => $movement->load('user:id,name')], 201);
    }
}
